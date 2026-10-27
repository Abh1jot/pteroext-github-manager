<?php

namespace GithubManager\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use GithubManager\Services\ExtensionDeployerService;
use Exception;

class GithubWebhookController extends Controller
{
    protected ExtensionDeployerService $deployer;

    public function __construct(ExtensionDeployerService $deployer)
    {
        $this->deployer = $deployer;
    }

    /**
     * Handle incoming GitHub webhook events.
     */
    public function handle(Request $request): JsonResponse
    {
        $event = $request->header('X-GitHub-Event');
        if (empty($event)) {
            return response()->json(['error' => 'Missing X-GitHub-Event header.'], 400);
        }

        // 1. Verify Webhook Secret Signature (HMAC SHA-256)
        $secretSetting = DB::table('ext_github_settings')->where('key', 'webhook_secret')->first();
        $secret = $secretSetting->value ?? null;

        if (!empty($secret)) {
            $signature = $request->header('X-Hub-Signature-256');
            if (empty($signature)) {
                return response()->json(['error' => 'Missing signature header (X-Hub-Signature-256).'], 401);
            }

            $rawPayload = $request->getContent();
            $expectedSignature = 'sha256=' . hash_hmac('sha256', $rawPayload, $secret);

            if (!hash_equals($expectedSignature, $signature)) {
                return response()->json(['error' => 'Invalid webhook signature.'], 403);
            }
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
            $repoFullName = $request->input('repository.full_name');
            $ref = $request->input('ref', '');
            $branch = str_replace('refs/heads/', '', $ref);

            if (empty($repoFullName) || empty($branch)) {
                return response()->json(['error' => 'Malformed push event payload: missing repository or ref.'], 400);
            }

            // Find matching tracked extension with auto_deploy enabled
            $trackedList = DB::table('ext_github_repos')
                ->whereRaw('LOWER(repo_name) = ?', [strtolower($repoFullName)])
                ->where('branch', $branch)
                ->where('auto_deploy', true)
                ->get();

            if ($trackedList->isEmpty()) {
                return response()->json([
                    'success' => true,
                    'message' => "Push event received for {$repoFullName}:{$branch}, but continuous auto-deploy is disabled or repo is not tracked.",
                ]);
            }

            $headCommit = $request->input('head_commit', []);
            $commitInfo = [
                'sha' => $headCommit['id'] ?? $request->input('after', ''),
                'short_sha' => substr($headCommit['id'] ?? $request->input('after', ''), 0, 7),
                'message' => $headCommit['message'] ?? 'Webhook push',
                'author' => $headCommit['author']['name'] ?? $headCommit['author']['username'] ?? 'GitHub Webhook',
                'date' => $headCommit['timestamp'] ?? now()->toIso8601String(),
            ];

            $parts = explode('/', $repoFullName);
            $owner = $parts[0];
            $repo = $parts[1];

            $deployments = [];
            foreach ($trackedList as $tracked) {
                try {
                    $res = $this->deployer->deploy(
                        $owner,
                        $repo,
                        $branch,
                        'webhook',
                        $commitInfo
                    );
                    $deployments[] = $res;
                } catch (Exception $e) {
                    $deployments[] = [
                        'extension_id' => $tracked->extension_id,
                        'success' => false,
                        'error' => $e->getMessage(),
                    ];
                }
            }

            return response()->json([
                'success' => true,
                'event' => 'push',
                'repository' => $repoFullName,
                'branch' => $branch,
                'deployments' => $deployments,
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => "Ignored event type: {$event}.",
        ]);
    }
}
