<?php

namespace GithubManager\Services;

use Exception;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;

class PanelExtensionsService
{
    protected ExtensionDeployerService $deployer;

    public function __construct(ExtensionDeployerService $deployer)
    {
        $this->deployer = $deployer;
    }

    /**
     * Discover all extensions installed on the panel and enrich with GitHub tracking state.
     */
    public function getInstalledExtensions(): array
    {
        $extensions = [];
        $extensionsRoot = $this->deployer->getExtensionsDirectory();

        // 1. Scan panel extensions directory
        if (File::exists($extensionsRoot) && File::isDirectory($extensionsRoot)) {
            $dirs = File::directories($extensionsRoot);
            foreach ($dirs as $dir) {
                $manifestFile = $dir . DIRECTORY_SEPARATOR . 'extension.json';
                if (File::exists($manifestFile)) {
                    $manifest = json_decode(File::get($manifestFile), true);
                    if (is_array($manifest) && !empty($manifest['id'])) {
                        $id = (string) $manifest['id'];
                        $extensions[$id] = [
                            'id' => $id,
                            'name' => $manifest['name'] ?? $id,
                            'version' => $manifest['version'] ?? '1.0.0',
                            'description' => $manifest['description'] ?? '',
                            'author' => $manifest['author'] ?? 'Unknown',
                            'icon' => $manifest['icon'] ?? 'Box',
                            'installed_path' => $dir,
                            'is_installed' => true,
                        ];
                    }
                }
            }
        }

        // 2. Also check parent directory if in development environment (e.g. projects directory)
        $parent = dirname(base_path());
        if (File::exists($parent) && File::isDirectory($parent)) {
            $projectDirs = File::directories($parent);
            foreach ($projectDirs as $pDir) {
                if (str_starts_with(basename($pDir), 'pteroext-')) {
                    $manifestFile = $pDir . DIRECTORY_SEPARATOR . 'extension.json';
                    if (File::exists($manifestFile)) {
                        $manifest = json_decode(File::get($manifestFile), true);
                        if (is_array($manifest) && !empty($manifest['id'])) {
                            $id = (string) $manifest['id'];
                            if (!isset($extensions[$id])) {
                                $extensions[$id] = [
                                    'id' => $id,
                                    'name' => $manifest['name'] ?? $id,
                                    'version' => $manifest['version'] ?? '1.0.0',
                                    'description' => $manifest['description'] ?? '',
                                    'author' => $manifest['author'] ?? 'Unknown',
                                    'icon' => $manifest['icon'] ?? 'Box',
                                    'installed_path' => $pDir,
                                    'is_installed' => true,
                                ];
                            }
                        }
                    }
                }
            }
        }

        // 3. Enrich with database tracked repos
        $trackedRepos = [];
        try {
            $dbRows = DB::table('ext_github_repos')->get();
            foreach ($dbRows as $row) {
                $trackedRepos[$row->extension_id] = $row;
            }
        } catch (Exception $e) {
            // Table may not yet be migrated
        }

        $result = [];
        foreach ($extensions as $id => $ext) {
            $tracked = $trackedRepos[$id] ?? null;
            $hasUpdate = false;
            if ($tracked && !empty($tracked->latest_commit)) {
                $hasUpdate = empty($tracked->current_commit) || ($tracked->current_commit !== $tracked->latest_commit);
            }

            $result[] = [
                'id' => $ext['id'],
                'name' => $ext['name'],
                'version' => $ext['version'],
                'description' => $ext['description'],
                'author' => $ext['author'],
                'icon' => $ext['icon'],
                'installed_path' => $ext['installed_path'],
                'is_tracked' => (bool) $tracked,
                'repo_id' => $tracked->id ?? null,
                'repo_name' => $tracked->repo_name ?? null,
                'branch' => $tracked->branch ?? 'main',
                'repo_path' => $tracked->repo_path ?? '',
                'current_commit' => $tracked->current_commit ?? null,
                'current_commit_message' => $tracked->current_commit_message ?? null,
                'latest_commit' => $tracked->latest_commit ?? null,
                'latest_commit_message' => $tracked->latest_commit_message ?? null,
                'latest_commit_author' => $tracked->latest_commit_author ?? null,
                'is_private' => (bool) ($tracked->is_private ?? false),
                'auto_deploy' => (bool) ($tracked->auto_deploy ?? false),
                'status' => $tracked->status ?? 'idle',
                'has_update' => $hasUpdate,
                'is_enabled' => $this->isExtensionEnabled($ext['id']),
                'last_deploy_at' => $tracked->last_deploy_at ?? null,
                'last_sync_at' => $tracked->last_sync_at ?? null,
                'last_error' => $tracked->last_error ?? null,
            ];
        }

        // 4. Add any tracked repos not detected on disk yet (e.g. pending install)
        foreach ($trackedRepos as $id => $tracked) {
            if (!isset($extensions[$id])) {
                $hasUpdate = !empty($tracked->latest_commit)
                    && (empty($tracked->current_commit) || $tracked->current_commit !== $tracked->latest_commit);

                $result[] = [
                    'id' => $id,
                    'name' => $tracked->extension_name ?: $id,
                    'version' => '1.0.0',
                    'description' => 'Tracked extension from GitHub repository',
                    'author' => 'GitHub',
                    'icon' => 'GitBranch',
                    'installed_path' => $tracked->installed_path,
                    'is_tracked' => true,
                    'repo_id' => $tracked->id,
                    'repo_name' => $tracked->repo_name,
                    'branch' => $tracked->branch,
                    'repo_path' => $tracked->repo_path ?? '',
                    'current_commit' => $tracked->current_commit,
                    'current_commit_message' => $tracked->current_commit_message,
                    'latest_commit' => $tracked->latest_commit,
                    'latest_commit_message' => $tracked->latest_commit_message,
                    'latest_commit_author' => $tracked->latest_commit_author,
                    'is_private' => (bool) $tracked->is_private,
                    'auto_deploy' => (bool) $tracked->auto_deploy,
                    'status' => $tracked->status,
                    'has_update' => $hasUpdate,
                    'is_enabled' => $this->isExtensionEnabled($id),
                    'last_deploy_at' => $tracked->last_deploy_at,
                    'last_sync_at' => $tracked->last_sync_at,
                    'last_error' => $tracked->last_error,
                ];
            }
        }

        return $result;
    }

    /**
     * Check whether an extension is marked as active / enabled in Pterodactyl.
     */
    public function isExtensionEnabled(string $id): bool
    {
        // 1. Check container service app('extensions')
        if (app()->has('extensions')) {
            try {
                $manager = app('extensions');
                if (method_exists($manager, 'get')) {
                    $ext = $manager->get($id);
                    if ($ext && method_exists($ext, 'isEnabled')) {
                        return (bool) $ext->isEnabled();
                    }
                }
            } catch (\Throwable $e) {
            }
        }

        // 2. Check 'extensions' database table (prefer official 'identifier' column, NOT auto-increment 'id')
        if (Schema::hasTable('extensions')) {
            try {
                $cols = Schema::getColumnListing('extensions');
                $idCol = in_array('identifier', $cols, true)
                    ? 'identifier'
                    : (in_array('extension_id', $cols, true)
                        ? 'extension_id'
                        : (in_array('key', $cols, true) ? 'key' : 'id'));
                $row = DB::table('extensions')->where($idCol, $id)->first();
                if ($row) {
                    if (isset($row->enabled)) {
                        return (bool) $row->enabled;
                    }
                    if (isset($row->status)) {
                        return strtolower((string) $row->status) === 'enabled';
                    }
                }
            } catch (\Throwable $e) {
            }
        }

        // 3. Check 'settings' database table
        if (Schema::hasTable('settings')) {
            try {
                $setting = DB::table('settings')->where('key', "extension:{$id}:enabled")->first();
                if ($setting) {
                    return in_array(strtolower((string) $setting->value), ['true', '1', 'yes'], true);
                }
            } catch (\Throwable $e) {
            }
        }

        // Default to true if files are present
        return true;
    }
}
