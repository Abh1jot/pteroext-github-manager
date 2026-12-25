<?php

namespace GithubManager\Http\Controllers;

use Exception;
use GithubManager\Services\ExtensionDeployerService;
use GithubManager\Services\GithubApiService;
use GithubManager\Services\PanelExtensionsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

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
        if (!$user) {
            return response()->json(['error' => 'Unauthenticated. Please sign in as a root administrator.'], 401);
        }

        if (!$user->root_admin) {
            return response()->json(['error' => 'Unauthorized. Root administrator privileges required.'], 403);
        }

        return null;
    }

    /**
     * Apply no-store caching headers to sensitive admin responses.
     */
    protected function secureJson(array $payload, int $status = 200): JsonResponse
    {
        return response()->json($payload, $status, [
            'Cache-Control' => 'no-store, no-cache, must-revalidate, private',
            'Pragma' => 'no-cache',
        ]);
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
        $rateLimit = null;

        if ($configured) {
            $conn = $this->github->testConnection();
            if ($conn['success']) {
                $userProfile = $conn['user'] ?? null;
                $rateLimit = $conn['rate_limit'] ?? null;
            }
        }

        // Webhook secret (stored encrypted at rest)
        $webhookSecret = $this->github->getWebhookSecret();
        if (empty($webhookSecret)) {
            $webhookSecret = Str::random(40);
            $this->github->setSetting('webhook_secret', $webhookSecret, true);
        }

        $defaultBranch = $this->github->getSetting('default_branch', 'main', false) ?: 'main';
        $autoBackupRaw = $this->github->getSetting('auto_backup', 'true', false);
        $autoBackup = !in_array(strtolower((string) $autoBackupRaw), ['0', 'false', 'no', 'off'], true);

        $webhookUrl = url('/api/public/extensions/github-manager/webhook');
        $extensions = $this->panelExtensions->getInstalledExtensions();

        $recentLogs = DB::table('ext_github_deploy_logs')
            ->orderBy('id', 'desc')
            ->limit(30)
            ->get();

        return $this->secureJson([
            'github_configured' => $configured,
            'github_user' => $userProfile,
            'rate_limit' => $rateLimit,
            'masked_pat' => $this->github->maskSecret($pat),
            'default_branch' => $defaultBranch,
            'auto_backup' => $autoBackup,
            'webhook_url' => $webhookUrl,
            'webhook_secret' => $webhookSecret,
            'extensions' => $extensions,
            'recent_logs' => $recentLogs,
            'total_installed' => count($extensions),
            'total_tracked' => count(array_filter($extensions, fn ($e) => $e['is_tracked'])),
            'updates_available' => count(array_filter($extensions, fn ($e) => !empty($e['has_update']))),
        ]);
    }

    /**
     * Save GitHub settings (encrypted PAT, encrypted Webhook Secret, Default Branch, Auto Backup).
     */
    public function saveSettings(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $validated = $request->validate([
            'github_pat' => 'nullable|string|max:512',
            'clear_pat' => 'nullable|boolean',
            'webhook_secret' => 'nullable|string|min:16|max:256',
            'default_branch' => 'nullable|string|max:128',
            'auto_backup' => 'nullable|boolean',
        ]);

        try {
            if (!empty($validated['clear_pat'])) {
                $this->github->setSetting('github_pat', '', true);
            } elseif (isset($validated['github_pat']) && trim($validated['github_pat']) !== '' && !str_contains($validated['github_pat'], '••••')) {
                $this->github->setSetting('github_pat', trim($validated['github_pat']), true);
            }

            if (isset($validated['webhook_secret']) && trim($validated['webhook_secret']) !== '' && !str_contains($validated['webhook_secret'], '••••')) {
                $this->github->setSetting('webhook_secret', trim($validated['webhook_secret']), true);
            }

            if (isset($validated['default_branch']) && trim($validated['default_branch']) !== '') {
                $branch = $this->github->validateRef($validated['default_branch']);
                $this->github->setSetting('default_branch', $branch, false);
            }

            if (array_key_exists('auto_backup', $validated) && $validated['auto_backup'] !== null) {
                $this->github->setSetting('auto_backup', $validated['auto_backup'] ? 'true' : 'false', false);
            }
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 422);
        }

        return response()->json([
            'success' => true,
            'message' => 'GitHub integration settings saved securely.',
        ]);
    }

    /**
     * Generate and persist a new cryptographically secure webhook secret.
     */
    public function regenerateWebhookSecret(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $newSecret = Str::random(40);
        $this->github->setSetting('webhook_secret', $newSecret, true);

        return $this->secureJson([
            'success' => true,
            'webhook_secret' => $newSecret,
            'message' => 'New webhook secret generated. Update your GitHub webhook settings to match.',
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
        if (!is_string($token) || trim($token) === '' || str_contains($token, '••••')) {
            $token = null;
        }

        $result = $this->github->testConnection($token);

        return response()->json($result);
    }

    /**
     * Auto-detect and preview all extension(s) inside a GitHub repository / branch / tree path.
     */
    public function detectRepo(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'repo' => 'required|string|max:512',
            'branch' => 'nullable|string|max:255',
            'repo_path' => 'nullable|string|max:255',
        ]);

        try {
            $parsed = $this->github->parseRepo($request->input('repo'));
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);

            $inputBranch = trim((string) $request->input('branch', ''));
            $branch = $inputBranch !== ''
                ? $this->github->validateRef($inputBranch)
                : ($parsed['branch'] ?: ($repoMeta['default_branch'] ?? 'main'));

            $inputPath = $request->input('repo_path');
            $repoPath = ($inputPath !== null && trim((string) $inputPath) !== '')
                ? ExtensionDeployerService::normalizeRepoPath((string) $inputPath)
                : $parsed['repo_path'];

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);
            $detection = $this->github->detectExtension($parsed['owner'], $parsed['repo'], $branch, $repoPath);
            $branches = $this->github->listBranches($parsed['owner'], $parsed['repo']);

            // Annotate each discovered extension with its local install / tracking status
            $installed = $this->panelExtensions->getInstalledExtensions();
            $installedById = [];
            foreach ($installed as $ext) {
                $installedById[$ext['id']] = $ext;
            }

            if (!empty($detection['extensions']) && is_array($detection['extensions'])) {
                foreach ($detection['extensions'] as &$item) {
                    $extId = $item['manifest']['id'] ?? null;
                    $existing = $extId ? ($installedById[$extId] ?? null) : null;
                    $item['is_installed'] = (bool) $existing;
                    $item['installed_version'] = $existing['version'] ?? null;
                    $item['installed_repo_name'] = $existing['repo_name'] ?? null;
                    $item['installed_branch'] = $existing['branch'] ?? null;
                    $item['installed_repo_path'] = $existing['repo_path'] ?? '';
                    $item['same_source'] = (
                        $existing !== null
                        && !empty($existing['repo_name'])
                        && strtolower($existing['repo_name']) === strtolower($parsed['full_name'])
                        && ($existing['branch'] ?? '') === $branch
                        && ($existing['repo_path'] ?? '') === ($item['repo_path'] ?? '')
                    );
                }
                unset($item);
            }

            return response()->json([
                'success' => true,
                'repo' => $repoMeta,
                'branch' => $branch,
                'repo_path' => $repoPath,
                'branches' => $branches,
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
     * Install an extension directly from a GitHub repository, branch, and optional tree path.
     */
    public function installRepo(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'repo' => 'required|string|max:512',
            'branch' => 'nullable|string|max:255',
            'repo_path' => 'nullable|string|max:255',
            'auto_deploy' => 'nullable|boolean',
        ]);

        try {
            $parsed = $this->github->parseRepo($request->input('repo'));
            $autoDeploy = $request->boolean('auto_deploy', true);

            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);
            $inputBranch = trim((string) $request->input('branch', ''));
            $branch = $inputBranch !== ''
                ? $this->github->validateRef($inputBranch)
                : ($parsed['branch'] ?: ($repoMeta['default_branch'] ?? 'main'));

            $inputPath = $request->input('repo_path');
            $repoPath = ($inputPath !== null && trim((string) $inputPath) !== '')
                ? ExtensionDeployerService::normalizeRepoPath((string) $inputPath)
                : $parsed['repo_path'];

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);

            $result = $this->deployer->deploy(
                $parsed['owner'],
                $parsed['repo'],
                $branch,
                'manual_install',
                $commit,
                $repoPath
            );

            DB::table('ext_github_repos')->where('id', $result['tracked_id'])->update([
                'auto_deploy' => $autoDeploy,
                'is_private' => (bool) ($repoMeta['private'] ?? false),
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
     * Install multiple extensions from different subdirectory trees in the same repository/branch.
     */
    public function installBatch(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $validated = $request->validate([
            'repo' => 'required|string|max:512',
            'branch' => 'nullable|string|max:255',
            'auto_deploy' => 'nullable|boolean',
            'paths' => 'required|array|min:1|max:50',
            'paths.*' => 'nullable|string|max:255',
        ]);

        try {
            $parsed = $this->github->parseRepo($validated['repo']);
            $autoDeploy = $request->boolean('auto_deploy', true);
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);

            $inputBranch = trim((string) ($validated['branch'] ?? ''));
            $branch = $inputBranch !== ''
                ? $this->github->validateRef($inputBranch)
                : ($parsed['branch'] ?: ($repoMeta['default_branch'] ?? 'main'));

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 422);
        }

        $installed = [];
        $failed = [];
        $seenPaths = [];

        foreach ($validated['paths'] as $rawPath) {
            try {
                $repoPath = ExtensionDeployerService::normalizeRepoPath($rawPath ?? '');
                if (in_array($repoPath, $seenPaths, true)) {
                    continue;
                }
                $seenPaths[] = $repoPath;

                $result = $this->deployer->deploy(
                    $parsed['owner'],
                    $parsed['repo'],
                    $branch,
                    'manual_install',
                    $commit,
                    $repoPath
                );

                DB::table('ext_github_repos')->where('id', $result['tracked_id'])->update([
                    'auto_deploy' => $autoDeploy,
                    'is_private' => (bool) ($repoMeta['private'] ?? false),
                ]);

                $installed[] = $result;
            } catch (Exception $e) {
                $failed[] = [
                    'repo_path' => (string) ($rawPath ?? ''),
                    'error' => $e->getMessage(),
                ];
            }
        }

        return response()->json([
            'success' => count($failed) === 0,
            'message' => sprintf(
                'Installed %d of %d selected extension(s) from %s@%s.',
                count($installed),
                count($installed) + count($failed),
                $parsed['full_name'],
                $branch
            ),
            'installed' => $installed,
            'failed' => $failed,
        ]);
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
            $repoPath = (string) ($tracked->repo_path ?? '');

            $result = $this->deployer->deploy(
                $parsed['owner'],
                $parsed['repo'],
                $branch,
                'manual_update',
                null,
                $repoPath,
                (int) $tracked->id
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

        $targetIds = $request->input('ids');
        $query = DB::table('ext_github_repos');
        if (!empty($targetIds) && is_array($targetIds)) {
            $query->whereIn('id', array_map('intval', $targetIds));
        } else {
            $query->where(function ($q) {
                $q->where('status', 'update_available')
                    ->orWhere(function ($q2) {
                        $q2->whereNotNull('latest_commit')
                            ->where('latest_commit', '!=', '')
                            ->where(function ($q3) {
                                $q3->whereNull('current_commit')
                                    ->orWhere('current_commit', '=', '')
                                    ->orWhereColumn('current_commit', '!=', 'latest_commit');
                            });
                    });
            });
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
                $repoPath = (string) ($tracked->repo_path ?? '');

                $result = $this->deployer->deploy(
                    $parsed['owner'],
                    $parsed['repo'],
                    $branch,
                    'batch_update',
                    null,
                    $repoPath,
                    (int) $tracked->id
                );

                $updated[] = [
                    'id' => $tracked->id,
                    'extension_id' => $result['extension_id'],
                    'extension_name' => $result['extension_name'],
                    'repo_path' => $result['repo_path'],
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

        try {
            Artisan::call('view:clear');
            Artisan::call('cache:clear');
            Artisan::call('route:clear');
            Artisan::call('config:clear');
        } catch (\Throwable $e) {
        }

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
     * Caches latest commit per repo+branch within a request to avoid redundant GitHub API calls on monorepos.
     */
    public function checkAllUpdates(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $trackedList = DB::table('ext_github_repos')->get();
        $updatesFound = 0;
        $errors = [];
        $commitCache = [];

        foreach ($trackedList as $tracked) {
            try {
                $parsed = $this->github->parseRepo($tracked->repo_name);
                $branch = $tracked->branch ?: 'main';
                $cacheKey = strtolower($parsed['full_name']) . '|' . $branch;

                if (!isset($commitCache[$cacheKey])) {
                    $commitCache[$cacheKey] = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);
                }
                $commit = $commitCache[$cacheKey];

                $status = (!empty($tracked->current_commit) && $tracked->current_commit === $commit['sha'])
                    ? 'synced'
                    : 'update_available';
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
     * Link an already installed panel extension to a GitHub repository, branch, and optional tree path.
     */
    public function linkExisting(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        $request->validate([
            'extension_id' => 'required|string|max:48',
            'repo' => 'required|string|max:512',
            'branch' => 'nullable|string|max:255',
            'repo_path' => 'nullable|string|max:255',
            'auto_deploy' => 'nullable|boolean',
        ]);

        try {
            $extensionId = ExtensionDeployerService::validateExtensionId($request->input('extension_id'));
            $parsed = $this->github->parseRepo($request->input('repo'));
            $repoMeta = $this->github->getRepository($parsed['owner'], $parsed['repo']);

            $inputBranch = trim((string) $request->input('branch', ''));
            $branch = $inputBranch !== ''
                ? $this->github->validateRef($inputBranch)
                : ($parsed['branch'] ?: ($repoMeta['default_branch'] ?? 'main'));

            $inputPath = $request->input('repo_path');
            $repoPath = ($inputPath !== null && trim((string) $inputPath) !== '')
                ? ExtensionDeployerService::normalizeRepoPath((string) $inputPath)
                : $parsed['repo_path'];

            $commit = $this->github->getLatestCommit($parsed['owner'], $parsed['repo'], $branch);

            // Preserve existing extension display name from local manifest when available
            $extensionName = $repoMeta['name'] ?? $extensionId;
            $extensionsRoot = $this->deployer->getExtensionsDirectory();
            $installedPath = $extensionsRoot . DIRECTORY_SEPARATOR . $extensionId;
            $localManifest = $installedPath . DIRECTORY_SEPARATOR . 'extension.json';
            if (is_file($localManifest)) {
                $manifestData = json_decode((string) file_get_contents($localManifest), true);
                if (is_array($manifestData) && !empty($manifestData['name'])) {
                    $extensionName = (string) $manifestData['name'];
                }
            }

            $record = [
                'extension_id' => $extensionId,
                'extension_name' => $extensionName,
                'repo_name' => $parsed['full_name'],
                'branch' => $branch,
                'installed_path' => $installedPath,
                'current_commit' => $commit['sha'] ?? '',
                'current_commit_message' => $commit['message'] ?? '',
                'latest_commit' => $commit['sha'] ?? '',
                'latest_commit_message' => $commit['message'] ?? '',
                'latest_commit_author' => $commit['author'] ?? '',
                'is_private' => (bool) ($repoMeta['private'] ?? false),
                'auto_deploy' => $request->boolean('auto_deploy', true),
                'status' => 'synced',
                'last_sync_at' => now(),
                'last_error' => null,
                'updated_at' => now(),
            ];
            if ($this->deployer->hasRepoPathColumn()) {
                $record['repo_path'] = $repoPath;
            }

            $exists = DB::table('ext_github_repos')->where('extension_id', $extensionId)->exists();
            if ($exists) {
                DB::table('ext_github_repos')->where('extension_id', $extensionId)->update($record);
            } else {
                $record['created_at'] = now();
                DB::table('ext_github_repos')->insert($record);
            }

            $suffix = $repoPath !== '' ? " (tree: {$repoPath})" : '';

            return response()->json([
                'success' => true,
                'message' => "Extension '{$extensionId}' linked to {$parsed['full_name']}@{$branch}{$suffix} successfully!",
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

        $deleted = DB::table('ext_github_repos')->where('id', $id)->delete();
        if (!$deleted) {
            return response()->json(['error' => 'Tracked extension record not found.'], 404);
        }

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
     * Supports multiple installed extensions per repository (multi-tree monorepos & multi-branch repos).
     */
    public function scanGithub(Request $request): JsonResponse
    {
        if ($authError = $this->authorizeAdmin($request)) {
            return $authError;
        }

        try {
            $page = max(1, (int) $request->input('page', 1));
            $repos = $this->github->scanUserRepositories($page, 60);

            $installed = $this->panelExtensions->getInstalledExtensions();
            $installedMap = [];
            foreach ($installed as $ext) {
                if (!empty($ext['repo_name'])) {
                    $key = strtolower($ext['repo_name']);
                    $installedMap[$key][] = [
                        'id' => $ext['id'],
                        'name' => $ext['name'],
                        'branch' => $ext['branch'] ?? 'main',
                        'repo_path' => $ext['repo_path'] ?? '',
                    ];
                }
            }

            foreach ($repos as &$r) {
                $matches = $installedMap[strtolower($r['full_name'])] ?? [];
                $r['is_installed'] = count($matches) > 0;
                $r['installed_count'] = count($matches);
                $r['installed_extensions'] = $matches;
                $r['installed_extension_id'] = $matches[0]['id'] ?? null;
            }
            unset($r);

            return response()->json([
                'success' => true,
                'repositories' => $repos,
                'page' => $page,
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

        DB::table('ext_github_deploy_logs')->delete();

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

        try {
            $id = ExtensionDeployerService::validateExtensionId($id);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
            ], 422);
        }

        $enable = $request->boolean('enabled', true);
        $extensionsRoot = $this->deployer->getExtensionsDirectory();
        $targetDir = $extensionsRoot . DIRECTORY_SEPARATOR . $id;

        $output = [];
        $logger = function (string $msg) use (&$output) {
            $output[] = '[' . date('H:i:s') . '] ' . $msg;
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
                'message' => "Extension '{$id}' successfully " . ($enable ? 'enabled' : 'disabled') . '.',
                'output' => $output,
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'error' => 'Failed to toggle extension: ' . $e->getMessage(),
                'output' => $output,
            ], 500);
        }
    }
}
