<?php

namespace GithubManager\Services;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use ZipArchive;
use Exception;

class ExtensionDeployerService
{
    protected GithubApiService $github;

    public function __construct(GithubApiService $github)
    {
        $this->github = $github;
    }

    /**
     * Locate the panel extensions root folder.
     */
    public function getExtensionsDirectory(): string
    {
        // 1. Try standard base_path('extensions')
        $path = base_path('extensions');
        if (File::exists($path) && File::isDirectory($path)) {
            return $path;
        }

        // 2. Try creating base_path('extensions')
        try {
            if (!File::exists($path)) {
                File::makeDirectory($path, 0755, true);
                return $path;
            }
        } catch (Exception $e) {
            // Ignore and try fallback
        }

        // 3. Fallback: check sibling or parent directories
        $parent = dirname(base_path()) . DIRECTORY_SEPARATOR . 'extensions';
        if (File::exists($parent) && File::isDirectory($parent)) {
            return $parent;
        }

        return $path;
    }

    /**
     * Download, extract, validate, and deploy an extension from GitHub.
     */
    public function deploy(string $owner, string $repo, string $branch = 'main', string $trigger = 'manual_update', ?array $knownCommit = null): array
    {
        $startTime = microtime(true);
        $outputLines = [];
        $repoFullName = "{$owner}/{$repo}";

        $logOutput = function (string $msg) use (&$outputLines) {
            $timestamp = date('H:i:s');
            $line = "[{$timestamp}] {$msg}";
            $outputLines[] = $line;
        };

        $logOutput("Initializing deployment for repository: {$repoFullName} (branch: {$branch}, trigger: {$trigger})");

        // Prepare temporary files
        $tempDir = storage_path('app/temp/github_' . uniqid());
        if (!File::exists(dirname($tempDir))) {
            File::makeDirectory(dirname($tempDir), 0755, true);
        }
        File::makeDirectory($tempDir, 0755, true);

        $zipPath = $tempDir . DIRECTORY_SEPARATOR . 'archive.zip';
        $extractDir = $tempDir . DIRECTORY_SEPARATOR . 'extracted';
        File::makeDirectory($extractDir, 0755, true);

        $dbRepo = DB::table('ext_github_repos')->where('repo_name', $repoFullName)->first();
        if ($dbRepo) {
            DB::table('ext_github_repos')->where('id', $dbRepo->id)->update([
                'status' => 'deploying',
                'updated_at' => now(),
            ]);
        }

        try {
            // 1. Fetch latest commit metadata if not provided
            $commit = $knownCommit;
            if (!$commit) {
                $logOutput("Querying GitHub API for latest commit on branch '{$branch}'...");
                $commit = $this->github->getLatestCommit($owner, $repo, $branch);
            }
            $logOutput("Target commit: " . substr($commit['sha'] ?? 'unknown', 0, 7) . " by " . ($commit['author'] ?? 'Unknown'));
            $logOutput("Commit message: " . trim(strtok($commit['message'] ?? 'No message', "\n")));

            // 2. Download zipball from GitHub
            $logOutput("Downloading repository archive from GitHub API...");
            $this->github->downloadZipball($owner, $repo, $commit['sha'] ?? $branch, $zipPath);
            $zipSizeKb = round(filesize($zipPath) / 1024, 1);
            $logOutput("Archive downloaded successfully ({$zipSizeKb} KB).");

            // 3. Extract zip archive
            $logOutput("Extracting archive...");
            $zip = new ZipArchive();
            $res = $zip->open($zipPath);
            if ($res !== true) {
                throw new Exception("Failed to open downloaded zip archive (ZipArchive error code: {$res}).");
            }
            $zip->extractTo($extractDir);
            $zip->close();

            // GitHub zipballs nest files in an outer folder (e.g., owner-repo-sha)
            $extractedItems = File::directories($extractDir);
            $sourceDir = $extractDir;
            if (count($extractedItems) === 1) {
                $sourceDir = $extractedItems[0];
            }

            // 4. Validate extension.json
            $manifestPath = $sourceDir . DIRECTORY_SEPARATOR . 'extension.json';
            if (!File::exists($manifestPath)) {
                // Search recursively for nested extension.json
                $allManifests = File::glob($sourceDir . '/**/extension.json');
                if (!empty($allManifests)) {
                    $manifestPath = $allManifests[0];
                    $sourceDir = dirname($manifestPath);
                } else {
                    throw new Exception("Archive validation failed: 'extension.json' not found in repository root.");
                }
            }

            $rawManifest = File::get($manifestPath);
            $manifest = json_decode($rawManifest, true);
            if (!is_array($manifest) || empty($manifest['id'])) {
                throw new Exception("Invalid 'extension.json' manifest: missing 'id' attribute.");
            }

            $extensionId = trim($manifest['id']);
            $extensionName = $manifest['name'] ?? $extensionId;
            $extensionVersion = $manifest['version'] ?? '1.0.0';
            $logOutput("Verified extension: {$extensionName} (id: {$extensionId}, version: {$extensionVersion})");

            // 5. Determine target folder in panel extensions directory
            $extensionsRoot = $this->getExtensionsDirectory();
            $targetDir = $extensionsRoot . DIRECTORY_SEPARATOR . $extensionId;
            $logOutput("Deploying files to destination: {$targetDir}");

            if (!File::exists($targetDir)) {
                File::makeDirectory($targetDir, 0755, true);
            }

            // Copy files recursively into target directory
            $this->copyDirectory($sourceDir, $targetDir);
            $logOutput("Files successfully copied into extension directory.");

            // Sync client dist assets into public directories for direct web serving
            $this->syncPublicAssets($extensionId, $targetDir, $logOutput);

            // 6. Run database migrations if present
            $migrationsDir = $targetDir . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . 'migrations';
            if (File::exists($migrationsDir) && File::isDirectory($migrationsDir)) {
                $logOutput("Running extension database migrations...");
                try {
                    $relativeMigrations = str_replace(base_path() . DIRECTORY_SEPARATOR, '', $migrationsDir);
                    Artisan::call('migrate', [
                        '--path' => $relativeMigrations,
                        '--force' => true,
                    ]);
                    $artisanOutput = trim(Artisan::output());
                    if (!empty($artisanOutput)) {
                        $logOutput("Migration output:\n" . $artisanOutput);
                    } else {
                        $logOutput("Migrations completed.");
                    }
                } catch (Exception $migrateEx) {
                    $logOutput("Warning: Migration command encountered an issue: " . $migrateEx->getMessage());
                }
            }

            // 7. Ensure extension is enabled and active in Pterodactyl
            $this->activateExtension($extensionId, $targetDir, $logOutput);

            // 8. Clear panel view, route, config, and application caches
            $logOutput("Refreshing panel application caches...");
            try {
                Artisan::call('view:clear');
                Artisan::call('cache:clear');
                Artisan::call('route:clear');
                Artisan::call('config:clear');
                try {
                    Artisan::call('optimize:clear');
                } catch (\Throwable $optEx) {}
                $logOutput("All application caches cleared.");
            } catch (Exception $cacheEx) {
                $logOutput("Cache clear warning: " . $cacheEx->getMessage());
            }

            // 9. Reset OPcache and update client asset modification timestamps
            if (function_exists('opcache_reset')) {
                @opcache_reset();
                $logOutput("OPcache bytecode cache reset.");
            }

            $clientAsset = $targetDir . DIRECTORY_SEPARATOR . 'dist' . DIRECTORY_SEPARATOR . 'client.js';
            if (File::exists($clientAsset)) {
                @touch($clientAsset);
            }

            $durationMs = (int)round((microtime(true) - $startTime) * 1000);
            $logOutput("Deployment completed successfully in {$durationMs} ms. Changes are live.");

            // 8. Update database tracking
            $repoData = [
                'extension_id' => $extensionId,
                'extension_name' => $extensionName,
                'repo_name' => $repoFullName,
                'branch' => $branch,
                'installed_path' => $targetDir,
                'current_commit' => $commit['sha'] ?? '',
                'current_commit_message' => $commit['message'] ?? '',
                'latest_commit' => $commit['sha'] ?? '',
                'latest_commit_message' => $commit['message'] ?? '',
                'latest_commit_author' => $commit['author'] ?? '',
                'status' => 'synced',
                'last_deploy_at' => now(),
                'last_sync_at' => now(),
                'last_error' => null,
                'updated_at' => now(),
            ];

            if ($dbRepo) {
                DB::table('ext_github_repos')->where('id', $dbRepo->id)->update($repoData);
                $repoId = $dbRepo->id;
            } else {
                $repoData['auto_deploy'] = true;
                $repoData['created_at'] = now();
                $repoId = DB::table('ext_github_repos')->insertGetId($repoData);
            }

            // 9. Record deployment log
            $logId = DB::table('ext_github_deploy_logs')->insertGetId([
                'repo_id' => $repoId,
                'extension_id' => $extensionId,
                'commit_hash' => $commit['sha'] ?? '',
                'commit_message' => $commit['message'] ?? '',
                'author' => $commit['author'] ?? 'Unknown',
                'trigger' => $trigger,
                'status' => 'success',
                'output' => implode("\n", $outputLines),
                'duration_ms' => $durationMs,
                'created_at' => now(),
            ]);

            return [
                'success' => true,
                'extension_id' => $extensionId,
                'extension_name' => $extensionName,
                'version' => $extensionVersion,
                'commit' => $commit['sha'] ?? '',
                'log_id' => $logId,
                'duration_ms' => $durationMs,
                'output' => implode("\n", $outputLines),
            ];
        } catch (Exception $e) {
            $durationMs = (int)round((microtime(true) - $startTime) * 1000);
            $logOutput("ERROR: " . $e->getMessage());

            if ($dbRepo) {
                DB::table('ext_github_repos')->where('id', $dbRepo->id)->update([
                    'status' => 'error',
                    'last_error' => $e->getMessage(),
                    'updated_at' => now(),
                ]);
            }

            DB::table('ext_github_deploy_logs')->insert([
                'repo_id' => $dbRepo->id ?? null,
                'extension_id' => $dbRepo->extension_id ?? 'unknown',
                'commit_hash' => $knownCommit['sha'] ?? null,
                'commit_message' => $knownCommit['message'] ?? null,
                'author' => $knownCommit['author'] ?? 'Unknown',
                'trigger' => $trigger,
                'status' => 'failed',
                'output' => implode("\n", $outputLines),
                'duration_ms' => $durationMs,
                'created_at' => now(),
            ]);

            throw new Exception($e->getMessage());
        } finally {
            // Clean up temporary files
            try {
                if (File::exists($tempDir)) {
                    File::deleteDirectory($tempDir);
                }
            } catch (Exception $cleanupEx) {
                // Ignore cleanup errors
            }
        }
    }

    /**
     * Recursively copy files and directories from source to destination.
     */
    protected function copyDirectory(string $source, string $dest): void
    {
        if (!File::exists($dest)) {
            File::makeDirectory($dest, 0755, true);
        }

        $items = File::allFiles($source, true);
        foreach ($items as $item) {
            $relPath = substr($item->getPathname(), strlen($source) + 1);
            $targetPath = $dest . DIRECTORY_SEPARATOR . $relPath;

            $targetDir = dirname($targetPath);
            if (!File::exists($targetDir)) {
                File::makeDirectory($targetDir, 0755, true);
            }

            File::copy($item->getPathname(), $targetPath);
        }
    }

    /**
     * Synchronize extension client dist assets to public web directories.
     */
    protected function syncPublicAssets(string $extensionId, string $targetDir, callable $logOutput): void
    {
        $distDir = $targetDir . DIRECTORY_SEPARATOR . 'dist';
        if (!File::exists($distDir) || !File::isDirectory($distDir)) {
            return;
        }

        $publicDestinations = [
            public_path('extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'dist'),
            public_path('extensions' . DIRECTORY_SEPARATOR . $extensionId),
            public_path('assets' . DIRECTORY_SEPARATOR . 'extensions' . DIRECTORY_SEPARATOR . $extensionId),
            public_path('assets' . DIRECTORY_SEPARATOR . 'extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'dist'),
        ];

        foreach ($publicDestinations as $dest) {
            try {
                if (!File::exists($dest)) {
                    File::makeDirectory($dest, 0755, true);
                }
                $this->copyDirectory($distDir, $dest);
                $pubClient = $dest . DIRECTORY_SEPARATOR . 'client.js';
                if (File::exists($pubClient)) {
                    @touch($pubClient);
                }
            } catch (\Throwable $e) {
                // Ignore non-fatal public sync issues
            }
        }

        // Copy icon.png if present
        $iconFile = $targetDir . DIRECTORY_SEPARATOR . 'icon.png';
        if (File::exists($iconFile)) {
            foreach ([
                public_path('extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'icon.png'),
                public_path('assets' . DIRECTORY_SEPARATOR . 'extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'icon.png'),
            ] as $iconDest) {
                try {
                    if (!File::exists(dirname($iconDest))) {
                        File::makeDirectory(dirname($iconDest), 0755, true);
                    }
                    File::copy($iconFile, $iconDest);
                } catch (\Throwable $e) {}
            }
        }

        $logOutput("Synchronized client assets to public web directories.");
    }

    /**
     * Activate / enable an extension across all Pterodactyl subsystems and registers.
     */
    public function activateExtension(string $extensionId, string $targetDir, callable $logOutput): void
    {
        $logOutput("Activating and enabling extension '{$extensionId}' in Pterodactyl...");

        $commands = [];
        try {
            $commands = Artisan::all();
        } catch (\Throwable $e) {
            $logOutput("Notice: Could not list all Artisan commands: " . $e->getMessage());
        }

        // 1. Try p:extension:install if available
        if (isset($commands['p:extension:install'])) {
            $cmd = $commands['p:extension:install'];
            $args = $cmd->getDefinition()->getArguments();
            $firstArg = array_key_first($args) ?? 'extension';

            $installAttempts = [
                "p:extension:install {$extensionId} --enable --no-interaction",
                "p:extension:install {$targetDir} --enable --no-interaction",
                "p:extension:install extensions/{$extensionId} --enable --no-interaction",
            ];
            foreach ($installAttempts as $cmdStr) {
                try {
                    Artisan::call($cmdStr);
                    $out = trim(Artisan::output());
                    if (!empty($out)) {
                        $logOutput("Ran '{$cmdStr}': " . $out);
                    }
                    break;
                } catch (\Throwable $e) {
                    // Try next
                }
            }

            try {
                Artisan::call('p:extension:install', [
                    $firstArg => $extensionId,
                    '--enable' => true,
                ]);
                $out = trim(Artisan::output());
                if (!empty($out)) {
                    $logOutput("Executed p:extension:install [{$firstArg} => {$extensionId}]: " . $out);
                }
            } catch (\Throwable $e) {}
        }

        // 2. Try p:extension:enable if available
        if (isset($commands['p:extension:enable'])) {
            $cmd = $commands['p:extension:enable'];
            $args = $cmd->getDefinition()->getArguments();
            $firstArg = array_key_first($args) ?? 'extension';

            $logOutput("Invoking 'p:extension:enable' (argument: {$firstArg})...");
            $enableSuccess = false;

            // Attempt A: Direct positional string
            try {
                Artisan::call("p:extension:enable {$extensionId} --no-interaction");
                $out = trim(Artisan::output());
                $logOutput("Executed 'p:extension:enable {$extensionId}': " . ($out ?: 'OK'));
                $enableSuccess = true;
            } catch (\Throwable $e) {
                $logOutput("String invocation notice: " . $e->getMessage());
            }

            // Attempt B: Named argument array
            if (!$enableSuccess) {
                try {
                    Artisan::call('p:extension:enable', [$firstArg => $extensionId]);
                    $out = trim(Artisan::output());
                    $logOutput("Executed 'p:extension:enable [{$firstArg} => {$extensionId}]': " . ($out ?: 'OK'));
                    $enableSuccess = true;
                } catch (\Throwable $e2) {
                    $logOutput("Named parameter invocation notice: " . $e2->getMessage());
                }
            }
        }

        // 2b. Automatically activate if extension is a theme
        $manifestFile = $targetDir . DIRECTORY_SEPARATOR . 'extension.json';
        $isTheme = false;
        if (File::exists($manifestFile)) {
            try {
                $manifestData = json_decode(File::get($manifestFile), true);
                $isTheme = is_array($manifestData) && (($manifestData['type'] ?? '') === 'theme');
            } catch (\Throwable $mEx) {}
        }

        if ($isTheme && isset($commands['p:theme:activate'])) {
            try {
                Artisan::call("p:theme:activate {$extensionId} --no-interaction");
                $out = trim(Artisan::output());
                $logOutput("Activated theme via 'p:theme:activate {$extensionId}': " . ($out ?: 'OK'));
            } catch (\Throwable $thEx) {
                $logOutput("Notice from theme activation: " . $thEx->getMessage());
            }
        }

        // 3. Try container service app('extensions')
        if (app()->has('extensions')) {
            try {
                $extService = app('extensions');
                if (method_exists($extService, 'enable')) {
                    $extService->enable($extensionId);
                    $logOutput("Invoked app('extensions')->enable('{$extensionId}').");
                }
                if (method_exists($extService, 'discover')) {
                    $extService->discover();
                    $logOutput("Invoked app('extensions')->discover().");
                }
                if (method_exists($extService, 'refresh')) {
                    $extService->refresh();
                }
                if (method_exists($extService, 'get')) {
                    $extObj = $extService->get($extensionId);
                    if ($extObj) {
                        if (method_exists($extObj, 'enable')) {
                            $extObj->enable();
                            $logOutput("Invoked extension instance ->enable().");
                        }
                        if (method_exists($extObj, 'setEnabled')) {
                            $extObj->setEnabled(true);
                            $logOutput("Invoked extension instance ->setEnabled(true).");
                        }
                    }
                }
            } catch (\Throwable $extEx) {
                $logOutput("Notice from extension service: " . $extEx->getMessage());
            }
        }

        // 4. Update 'extensions' database table
        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('extensions')) {
                $cols = \Illuminate\Support\Facades\Schema::getColumnListing('extensions');
                $matchKey = in_array('identifier', $cols) ? 'identifier' : (in_array('extension_id', $cols) ? 'extension_id' : (in_array('key', $cols) ? 'key' : 'id'));

                $payload = ['updated_at' => now()];
                if (in_array('identifier', $cols)) {
                    $payload['identifier'] = $extensionId;
                }
                if (in_array('extension_id', $cols)) {
                    $payload['extension_id'] = $extensionId;
                }
                if (in_array('enabled', $cols)) {
                    $payload['enabled'] = 1;
                }
                if (in_array('status', $cols)) {
                    $payload['status'] = 'enabled';
                }

                $updated = DB::table('extensions')->where($matchKey, $extensionId)->update($payload);
                if (!$updated) {
                    $exists = DB::table('extensions')->where($matchKey, $extensionId)->exists();
                    if (!$exists) {
                        $insertData = array_merge([$matchKey => $extensionId], $payload);
                        DB::table('extensions')->insert($insertData);
                    }
                }
                $logOutput("Updated active state in 'extensions' table ({$matchKey}={$extensionId}).");
            }
        } catch (\Throwable $dbEx) {
            $logOutput("Notice on extensions table update: " . $dbEx->getMessage());
        }

        // 5. Update 'settings' database table
        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('settings')) {
                $settingsToUpdate = [
                    "extension:{$extensionId}:enabled",
                    "settings::extension:{$extensionId}:enabled",
                    "extensions:{$extensionId}:enabled",
                ];
                foreach ($settingsToUpdate as $k) {
                    DB::table('settings')->updateOrInsert(['key' => $k], ['value' => 'true']);
                }

                // Check list/array settings
                $listSettings = DB::table('settings')->whereIn('key', [
                    'pterodactyl:extensions:enabled',
                    'extensions:enabled',
                    'enabled_extensions',
                ])->get();
                foreach ($listSettings as $ls) {
                    $list = json_decode((string)$ls->value, true) ?: [];
                    if (!in_array($extensionId, $list)) {
                        $list[] = $extensionId;
                        DB::table('settings')->where('id', $ls->id)->update(['value' => json_encode($list)]);
                        $logOutput("Added {$extensionId} to settings array '{$ls->key}'.");
                    }
                }
            }
        } catch (\Throwable $settingsEx) {
            $logOutput("Warning updating settings table: " . $settingsEx->getMessage());
        }

        // 6. Check storage/app/extensions.json
        $extJson = storage_path('app/extensions.json');
        if (File::exists($extJson)) {
            try {
                $data = json_decode(File::get($extJson), true) ?: [];
                $data[$extensionId] = array_merge($data[$extensionId] ?? [], ['enabled' => true]);
                File::put($extJson, json_encode($data, JSON_PRETTY_PRINT));
                $logOutput("Updated 'storage/app/extensions.json' (enabled = true).");
            } catch (\Throwable $jsonEx) {}
        }
    }

    /**
     * Deactivate / disable an extension across Pterodactyl subsystems.
     */
    public function deactivateExtension(string $extensionId, callable $logOutput): void
    {
        $logOutput("Deactivating extension '{$extensionId}' in Pterodactyl...");

        try {
            Artisan::call("p:extension:disable {$extensionId} --no-interaction");
            $out = trim(Artisan::output());
            $logOutput("Executed 'p:extension:disable {$extensionId}': " . ($out ?: 'OK'));
        } catch (\Throwable $e) {}

        if (app()->has('extensions')) {
            try {
                $extService = app('extensions');
                if (method_exists($extService, 'disable')) {
                    $extService->disable($extensionId);
                    $logOutput("Invoked app('extensions')->disable('{$extensionId}').");
                }
                if (method_exists($extService, 'get')) {
                    $extObj = $extService->get($extensionId);
                    if ($extObj && method_exists($extObj, 'disable')) {
                        $extObj->disable();
                    }
                }
            } catch (\Throwable $e) {}
        }

        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('extensions')) {
                $cols = \Illuminate\Support\Facades\Schema::getColumnListing('extensions');
                $idCol = in_array('id', $cols) ? 'id' : (in_array('extension_id', $cols) ? 'extension_id' : 'key');
                $payload = ['updated_at' => now()];
                if (in_array('enabled', $cols)) $payload['enabled'] = 0;
                if (in_array('status', $cols)) $payload['status'] = 'disabled';
                DB::table('extensions')->where($idCol, $extensionId)->update($payload);
            }
        } catch (\Throwable $e) {}

        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('settings')) {
                DB::table('settings')->where('key', "extension:{$extensionId}:enabled")->update(['value' => 'false']);
                DB::table('settings')->where('key', "settings::extension:{$extensionId}:enabled")->update(['value' => 'false']);
            }
        } catch (\Throwable $e) {}

        // Clear caches
        try {
            Artisan::call('view:clear');
            Artisan::call('cache:clear');
            Artisan::call('route:clear');
            Artisan::call('config:clear');
        } catch (\Throwable $e) {}
    }
}
