<?php

namespace GithubManager\Http\Controllers;

use Exception;
use GithubManager\Services\ExtensionDeployerService;
use GithubManager\Services\GithubApiService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;

class GithubWebhookController extends Controller
{
    protected ExtensionDeployerService $deployer;
    protected GithubApiService $github;

    public function __construct(ExtensionDeployerService $deployer, GithubApiService $github)
    {
        $this->deployer = $deployer;
        $this->github = $github;
    }

    /**
     * Safe health-check endpoint for GET requests (browser verification).
     * Never exposes secrets or configuration details.
     */
    public function status(): JsonResponse
    {
        $configured = !empty($this->github->getWebhookSecret());

        return response()->json([
            'ok' => true,
            'service' => 'Pterodactyl GitHub Extension Hub Webhook',
            'webhook_secret_configured' => $configured,
        ]);
    }

    /**
     * Handle incoming GitHub webhook events with strict fail-closed HMAC SHA-256 verification.
     * Supports multi-tree monorepos by only redeploying tracked tree paths touched by the push.
     */
    public function handle(Request $request): JsonResponse
    {
        // 1. Verify Webhook Secret Signature (HMAC SHA-256) — FAIL CLOSED if secret is missing
        $secret = $this->github->getWebhookSecret();
        if (empty($secret)) {
            return response()->json([
                'error' => 'Webhook secret is not configured. Refusing unauthenticated webhook delivery.',
            ], 403);
        }

        $signature = $request->header('X-Hub-Signature-256');
        if (empty($signature) || !is_string($signature)) {
            return response()->json(['error' => 'Missing signature header (X-Hub-Signature-256).'], 401);
        }

        $rawPayload = $request->getContent();
        $expectedSignature = 'sha256=' . hash_hmac('sha256', $rawPayload, $secret);

        if (!hash_equals($expectedSignature, $signature)) {
            return response()->json(['error' => 'Invalid webhook signature.'], 403);
        }

        $event = $request->header('X-GitHub-Event');
        if (empty($event)) {
            return response()->json(['error' => 'Missing X-GitHub-Event header.'], 400);
        }

        // 2. Handle Ping Event
        if ($event === 'ping') {
            return response()->json([
                'success' => true,
                'message' => 'Pterodactyl GitHub Extension Hub webhook handshake successful. PONG!',
                'hook_id' => $request->input('hook_id'),
            ]);
        }

        // 3. Handle Push Event
        if ($event === 'push') {
            $repoFullName = (string) $request->input('repository.full_name', '');
            $ref = (string) $request->input('ref', '');

            if (!str_starts_with($ref, 'refs/heads/')) {
                return response()->json([
                    'success' => true,
                    'message' => "Ignored non-branch ref push: {$ref}.",
                ]);
            }

            $branch = substr($ref, strlen('refs/heads/'));

            try {
                $parsed = $this->github->parseRepo($repoFullName);
                $branch = $this->github->validateRef($branch);
            } catch (Exception $e) {
                return response()->json(['error' => 'Malformed push event payload: ' . $e->getMessage()], 400);
            }

            // Find all matching tracked extensions on this repo + branch with auto_deploy enabled
            $trackedList = DB::table('ext_github_repos')
                ->whereRaw('LOWER(repo_name) = ?', [strtolower($parsed['full_name'])])
                ->where('branch', $branch)
                ->where('auto_deploy', true)
                ->get();

            if ($trackedList->isEmpty()) {
                return response()->json([
                    'success' => true,
                    'message' => "Push event received for {$parsed['full_name']}:{$branch}, but continuous auto-deploy is disabled or no tree is tracked.",
                ]);
            }

            // Collect changed file paths from commits for smart monorepo filtering
            $commits = $request->input('commits', []);
            $changedFiles = [];
            $hasReliableChangedFiles = false;
            if (is_array($commits) && count($commits) > 0) {
                foreach ($commits as $c) {
                    if (!is_array($c)) {
                        continue;
                    }
                    foreach (['added', 'modified', 'removed'] as $key) {
                        if (isset($c[$key]) && is_array($c[$key])) {
                            $hasReliableChangedFiles = true;
                            foreach ($c[$key] as $filePath) {
                                if (is_string($filePath) && $filePath !== '') {
                                    $changedFiles[] = ltrim(str_replace('\\', '/', $filePath), '/');
                                }
                            }
                        }
                    }
                }
            }
            $changedFiles = array_values(array_unique($changedFiles));

            $headCommit = $request->input('head_commit', []);
            $commitSha = (string) ($headCommit['id'] ?? $request->input('after', ''));
            $commitInfo = [
                'sha' => $commitSha,
                'short_sha' => substr($commitSha, 0, 7),
                'message' => (string) ($headCommit['message'] ?? 'Webhook push'),
                'author' => (string) ($headCommit['author']['name'] ?? $headCommit['author']['username'] ?? 'GitHub Webhook'),
                'date' => (string) ($headCommit['timestamp'] ?? now()->toIso8601String()),
            ];

            $deployments = [];
            foreach ($trackedList as $tracked) {
                $repoPath = '';
                try {
                    $repoPath = ExtensionDeployerService::normalizeRepoPath($tracked->repo_path ?? '');
                } catch (Exception $e) {
                    $deployments[] = [
                        'extension_id' => $tracked->extension_id,
                        'success' => false,
                        'error' => $e->getMessage(),
                    ];
                    continue;
                }

                // For subdirectory trees, skip redeployment if none of the changed files touch this tree
                if ($repoPath !== '' && $hasReliableChangedFiles && !$this->treeWasModified($repoPath, $changedFiles)) {
                    $deployments[] = [
                        'extension_id' => $tracked->extension_id,
                        'repo_path' => $repoPath,
                        'skipped' => true,
                        'reason' => "No files changed in tree path '{$repoPath}'.",
                    ];
                    continue;
                }

                try {
                    $deployments[] = $this->deployer->deploy(
                        $parsed['owner'],
                        $parsed['repo'],
                        $branch,
                        'webhook',
                        $commitInfo,
                        $repoPath,
                        (int) $tracked->id
                    );
                } catch (Exception $e) {
                    $deployments[] = [
                        'extension_id' => $tracked->extension_id,
                        'repo_path' => $repoPath,
                        'success' => false,
                        'error' => $e->getMessage(),
                    ];
                }
            }

            return response()->json([
                'success' => true,
                'event' => 'push',
                'repository' => $parsed['full_name'],
                'branch' => $branch,
                'deployments' => $deployments,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => "Ignored event type: {$event}.",
        ]);
    }

    /**
     * Determine whether any changed file path resides inside the given repository tree path.
     */
    protected function treeWasModified(string $repoPath, array $changedFiles): bool
    {
        $prefix = $repoPath . '/';
        foreach ($changedFiles as $file) {
            if ($file === $repoPath || str_starts_with($file, $prefix)) {
                return true;
            }
        }

        return false;
    }
}
