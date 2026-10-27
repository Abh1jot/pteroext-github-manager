<?php

namespace GithubManager\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use GithubManager\Services\GithubApiService;
use GithubManager\Services\ExtensionDeployerService;
use GithubManager\Services\PanelExtensionsService;
use Exception;

class AdminGithubManagerController extends Controller
{
    protected GithubApiService $github;
    protected ExtensionDeployerService $deployer;
    protected PanelExtensionsService $panelExtensions;

    public function __construct(
        GithubApiService $github,
        ExtensionDeployerService $deployer,
        PanelExtensionsService $panelExtensions
    ) {
        $this->github = $github;
        $this->deployer = $deployer;
        $this->panelExtensions = $panelExtensions;
    }

    /**
     * Ensure the authenticated user has root administrator permissions.
     */
    protected function authorizeAdmin(Request $request): ?JsonResponse
    {
        $user = $request->user();
        if (!$user || !$user->root_admin) {
            return response()->json(['error' => 'Unauthorized. Root administrator privileges required.'], 403);
        }

        return null;
    }

    /**
     * Get dashboard data: connection status, installed extensions, settings, and logs.
     */
    public function getDashboard(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $pat = $this->github->getToken();
        $configured = !empty($pat);
        $userProfile = null;

        if ($configured) {
            $conn = $this->github->testConnection();
            if ($conn['success']) {
                $userProfile = $conn['user'] ?? null;
            }
        }

        // Webhook settings
        $webhookSecretSetting = DB::table('ext_github_settings')->where('key', 'webhook_secret')->first();
        $webhookSecret = $webhookSecretSetting->value ?? null;
        if (empty($webhookSecret)) {
            $webhookSecret = Str::random(32);
            DB::table('ext_github_settings')->updateOrInsert(
                ['key' => 'webhook_secret'],
                ['value' => $webhookSecret, 'created_at' => now(), 'updated_at' => now()]
            );
        }

        $webhookUrl = url('/api/public/extensions/github-manager/webhook');

        $extensions = $this->panelExtensions->getInstalledExtensions();

        $recentLogs = DB::table('ext_github_deploy_logs')
            ->orderBy('id', 'desc')
            ->limit(20)
            ->get();

        return response()->json([
            'github_configured' => $configured,
            'github_user' => $userProfile,
            'masked_pat' => $configured ? (substr($pat, 0, 4) . '••••••••' . substr($pat, -4)) : '',
            'webhook_url' => $webhookUrl,
            'webhook_secret' => $webhookSecret,
            'extensions' => $extensions,
            'recent_logs' => $recentLogs,
            'total_installed' => count($extensions),
            'total_tracked' => count(array_filter($extensions, fn($e) => $e['is_tracked'])),
            'updates_available' => count(array_filter($extensions, fn($e) => !empty($e['has_update']))),
        ]);
    }

    /**
     * Save GitHub settings (PAT, Webhook Secret, Default Branch).
     */
    public function saveSettings(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $validated = $request->validate([
            'github_pat' => 'nullable|string',
            'webhook_secret' => 'nullable|string',
            'default_branch' => 'nullable|string',
        ]);

        if (isset($validated['github_pat']) && !str_contains($validated['github_pat'], '••••')) {
            DB::table('ext_github_settings')->updateOrInsert(
                ['key' => 'github_pat'],
                ['value' => trim($validated['github_pat']), 'updated_at' => now()]
            );
        }

        if (!empty($validated['webhook_secret'])) {
            DB::table('ext_github_settings')->updateOrInsert(
                ['key' => 'webhook_secret'],
                ['value' => trim($validated['webhook_secret']), 'updated_at' => now()]
            );
        }

        if (!empty($validated['default_branch'])) {
            DB::table('ext_github_settings')->updateOrInsert(
                ['key' => 'default_branch'],
                ['value' => trim($validated['default_branch']), 'updated_at' => now()]
            );
        }

        return response()->json([
            'success' => true,
            'message' => 'GitHub integration settings saved successfully.',
        ]);
    }

    /**
     * Test connection to GitHub API using provided or stored token.
     */
    public function testConnection(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $token = $request->input('github_pat');
        if (str_contains((string)$token, '••••')) {
            $token = null;
        }

        $result = $this->github->testConnection($token);

        return response()->json($result);
    }

    /**
     * Auto-detect and preview an extension repository from GitHub before installing.
     */
    public function detectRepo(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'repo' => 'required|string',
            'branch' => 'nullable|string',
        ]);

        try {
            $parsed = $this->github->parseRepo($request->input('repo'));
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);
            $branch = $request->input('branch') ?: ($repoMeta['default_branch'] ?? 'main');

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);
            $detection = $this->github->detectExtension($parsed['owner'], $parsed['repo'], $branch);

            return response()->json([
                'success' => true,
                'repo' => $repoMeta,
                'branch' => $branch,
                'commit' => $commit,
                'detection' => $detection,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Install an extension directly from a GitHub repository.
     */
    public function installRepo(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'repo' => 'required|string',
            'branch' => 'nullable|string',
            'auto_deploy' => 'nullable|boolean',
        ]);

        try {
            $parsed = $this->github->parseRepo($request->input('repo'));
            $branch = $request->input('branch', 'main');
            $autoDeploy = $request->boolean('auto_deploy', true);

            // Fetch repo to confirm branch
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);
            if (empty($branch)) {
                $branch = $repoMeta['default_branch'] ?? 'main';
            }

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);

            $result = $this->deployer->deploy(
                $parsed['owner'],
                $parsed['repo'],
                $branch,
                'manual_install',
                $commit
            );

            // Update auto deploy preference
            DB::table('ext_github_repos')->where('extension_id', $result['extension_id'])->update([
                'auto_deploy' => $autoDeploy,
                'is_private' => (bool)($repoMeta['private'] ?? false),
            ]);

            return response()->json([
                'success' => true,
                'message' => "Extension '{$result['extension_name']}' installed successfully!",
                'deployment' => $result,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Update an existing tracked extension to its latest GitHub commit.
     */
    public function updateRepo(Request $request, int $id): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $tracked = DB::table('ext_github_repos')->where('id', $id)->first();
        if (!$tracked) {
            return response()->json(['error' => 'Tracked extension record not found.'], 404);
        }

        try {
            $parsed = $this->github->parseRepo($tracked->repo_name);
            $branch = $tracked->branch ?: 'main';

            $result = $this->deployer->deploy(
                $parsed['owner'],
                $parsed['repo'],
                $branch,
                'manual_update'
            );

            return response()->json([
                'success' => true,
                'message' => "Extension '{$result['extension_name']}' updated successfully to latest commit!",
                'deployment' => $result,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Batch update all or selected tracked extensions safely and sequentially.
     */
    public function updateAll(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        // Optional list of specific tracked IDs to update
        $targetIds = $request->input('ids');
        $query = DB::table('ext_github_repos');
        if (!empty($targetIds) && is_array($targetIds)) {
            $query->whereIn('id', array_map('intval', $targetIds));
        } else {
            // By default, update all that have an update available
            $query->where('status', 'update_available')
                  ->orWhereRaw('current_commit != latest_commit');
        }

        $pending = $query->get();
        if ($pending->isEmpty()) {
            return response()->json([
                'success' => true,
                'message' => 'No extensions currently require an update.',
                'total' => 0,
                'updated' => [],
                'failed' => [],
            ]);
        }

        $updated = [];
        $failed = [];

        foreach ($pending as $tracked) {
            try {
                $parsed = $this->github->parseRepo($tracked->repo_name);
                $branch = $tracked->branch ?: 'main';

                $result = $this->deployer->deploy(
                    $parsed['owner'],
                    $parsed['repo'],
                    $branch,
                    'batch_update'
                );

                $updated[] = [
                    'id' => $tracked->id,
                    'extension_id' => $result['extension_id'],
                    'extension_name' => $result['extension_name'],
                    'version' => $result['version'] ?? '',
                    'commit' => substr($result['commit'] ?? '', 0, 7),
                ];
            } catch (Exception $e) {
                $failed[] = [
                    'id' => $tracked->id,
                    'extension_id' => $tracked->extension_id,
                    'extension_name' => $tracked->extension_name,
                    'error' => $e->getMessage(),
                ];
            }
        }

        // Final application cache refresh after entire batch
        try {
            \Illuminate\Support\Facades\Artisan::call('view:clear');
            \Illuminate\Support\Facades\Artisan::call('cache:clear');
            \Illuminate\Support\Facades\Artisan::call('route:clear');
            \Illuminate\Support\Facades\Artisan::call('config:clear');
        } catch (\Throwable $e) {}

        return response()->json([
            'success' => count($failed) === 0,
            'message' => sprintf(
                'Batch update complete: %d updated, %d failed out of %d total.',
                count($updated),
                count($failed),
                $pending->count()
            ),
            'total' => $pending->count(),
            'updated' => $updated,
            'failed' => $failed,
        ]);
    }

    /**
     * Check for updates across all tracked repositories.
     */
    public function checkAllUpdates(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $trackedList = DB::table('ext_github_repos')->get();
        $updatesFound = 0;
        $errors = [];

        foreach ($trackedList as $tracked) {
            try {
                $parsed = $this->github->parseRepo($tracked->repo_name);
                $branch = $tracked->branch ?: 'main';

                $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);

                $status = ($tracked->current_commit === $commit['sha']) ? 'synced' : 'update_available';
                if ($status === 'update_available') {
                    $updatesFound++;
                }

                DB::table('ext_github_repos')->where('id', $tracked->id)->update([
                    'latest_commit' => $commit['sha'],
                    'latest_commit_message' => $commit['message'],
                    'latest_commit_author' => $commit['author'],
                    'status' => $status,
                    'last_sync_at' => now(),
                    'last_error' => null,
                ]);
            } catch (Exception $e) {
                $errors[$tracked->extension_id] = $e->getMessage();
                DB::table('ext_github_repos')->where('id', $tracked->id)->update([
                    'status' => 'error',
                    'last_error' => $e->getMessage(),
                    'last_sync_at' => now(),
                ]);
            }
        }

        return response()->json([
            'success' => true,
            'total_checked' => count($trackedList),
            'updates_found' => $updatesFound,
            'errors' => $errors,
        ]);
    }

    /**
     * Link an already installed panel extension to a GitHub repository.
     */
    public function linkExisting(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'extension_id' => 'required|string',
            'repo' => 'required|string',
            'branch' => 'nullable|string',
            'auto_deploy' => 'nullable|boolean',
        ]);

        try {
            $extensionId = $request->input('extension_id');
            $parsed = $this->github->parseRepo($request->input('repo'));
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);
            $branch = $request->input('branch') ?: ($repoMeta['default_branch'] ?? 'main');
            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);

            $extensionsRoot = $this->deployer->getExtensionsDirectory();
            $installedPath = $extensionsRoot . DIRECTORY_SEPARATOR . $extensionId;

            $record = [
                'extension_id' => $extensionId,
                'extension_name' => $repoMeta['name'] ?? $extensionId,
                'repo_name' => $parsed['full_name'],
                'branch' => $branch,
                'installed_path' => $installedPath,
                'current_commit' => $commit['sha'] ?? '',
                'current_commit_message' => $commit['message'] ?? '',
                'latest_commit' => $commit['sha'] ?? '',
                'latest_commit_message' => $commit['message'] ?? '',
                'latest_commit_author' => $commit['author'] ?? '',
                'is_private' => (bool)($repoMeta['private'] ?? false),
                'auto_deploy' => $request->boolean('auto_deploy', true),
                'status' => 'synced',
                'last_sync_at' => now(),
                'updated_at' => now(),
            ];

            DB::table('ext_github_repos')->updateOrInsert(
                ['extension_id' => $extensionId],
                array_merge($record, ['created_at' => now()])
            );

            return response()->json([
                'success' => true,
                'message' => "Extension '{$extensionId}' linked to GitHub repository {$parsed['full_name']} successfully!",
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * Unlink a GitHub repository from an extension.
     */
    public function unlinkRepo(Request $request, int $id): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        DB::table('ext_github_repos')->where('id', $id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'GitHub repository unlinked successfully.',
        ]);
    }

    /**
     * Toggle auto deploy setting for a tracked repository.
     */
    public function toggleAutoDeploy(Request $request, int $id): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $repo = DB::table('ext_github_repos')->where('id', $id)->first();
        if (!$repo) {
            return response()->json(['error' => 'Record not found.'], 404);
        }

        $newState = !$repo->auto_deploy;
        DB::table('ext_github_repos')->where('id', $id)->update([
            'auto_deploy' => $newState,
            'updated_at' => now(),
        ]);

        return response()->json([
            'success' => true,
            'auto_deploy' => $newState,
            'message' => $newState ? 'Continuous auto-deploy enabled.' : 'Continuous auto-deploy disabled.',
        ]);
    }

    /**
     * Scan user's GitHub account repositories to discover extension candidates.
     */
    public function scanGithub(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        try {
            $page = (int)$request->input('page', 1);
            $repos = $this->github->scanUserRepositories($page, 60);

            // Cross-reference with installed extensions
            $installed = $this->panelExtensions->getInstalledExtensions();
            $installedMap = [];
            foreach ($installed as $ext) {
                if (!empty($ext['repo_name'])) {
                    $installedMap[strtolower($ext['repo_name'])] = $ext;
                }
            }

            foreach ($repos as &$r) {
                $match = $installedMap[strtolower($r['full_name'])] ?? null;
                $r['is_installed'] = (bool)$match;
                $r['installed_extension_id'] = $match['id'] ?? null;
            }

            return response()->json([
                'success' => true,
                'repositories' => $repos,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get deployment audit logs.
     */
    public function getLogs(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $logs = DB::table('ext_github_deploy_logs')
            ->orderBy('id', 'desc')
            ->paginate(30);

        return response()->json($logs);
    }

    /**
     * Clear all deployment logs.
     */
    public function clearLogs(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        DB::table('ext_github_deploy_logs')->truncate();

        return response()->json([
            'success' => true,
            'message' => 'Deployment audit logs cleared.',
        ]);
    }

    /**
     * Explicitly toggle an extension enabled/disabled state.
     */
    public function toggleExtensionState(Request $request, string $id): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $enable = (bool) $request->input('enabled', true);
        $extensionsRoot = $this->deployer->getExtensionsDirectory();
        $targetDir = $extensionsRoot . DIRECTORY_SEPARATOR . $id;

        $output = [];
        $logger = function (string $msg) use (&$output) {
            $output[] = "[" . date('H:i:s') . "] " . $msg;
        };

        try {
            if ($enable) {
                $this->deployer->activateExtension($id, $targetDir, $logger);
            } else {
                $this->deployer->deactivateExtension($id, $logger);
            }

            return response()->json([
                'success' => true,
                'extension_id' => $id,
                'is_enabled' => $enable,
                'message' => "Extension '{$id}' successfully " . ($enable ? 'enabled' : 'disabled') . ".",
                'output' => $output,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => "Failed to toggle extension: " . $e->getMessage(),
                'output' => $output,
            ], 500);
        }
    }
}
