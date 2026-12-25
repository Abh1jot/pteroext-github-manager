<?php

namespace GithubManager\Services;

use Exception;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use ZipArchive;

class ExtensionDeployerService
{
    /** Official Pterodactyl v2 extension identifier pattern. */
    public const EXTENSION_ID_REGEX = '/^[a-z][a-z0-9-]{0,47}$/D';

    /** Reserved identifiers that must never be overwritten. */
    public const RESERVED_IDS = ['pterodactyl', 'panel', 'core', 'classic'];

    /** Zip extraction safety limits. */
    public const MAX_ZIP_ENTRIES = 10000;
    public const MAX_EXTRACTED_BYTES = 209715200; // 200 MB

    /** Number of pre-update backups retained per extension. */
    public const MAX_BACKUPS_PER_EXTENSION = 3;

    protected GithubApiService $github;
    protected ?bool $repoPathColumnExists = null;
    protected ?bool $logTreeColumnsExist = null;

    public function __construct(GithubApiService $github)
    {
        $this->github = $github;
    }

    /**
     * Validate an extension ID against Pterodactyl v2 rules to prevent path traversal and CLI injection.
     */
    public static function validateExtensionId(string $id): string
    {
        $id = trim($id);
        if (preg_match(self::EXTENSION_ID_REGEX, $id) !== 1) {
            throw new Exception("Invalid extension ID '{$id}'. Must start with a lowercase letter and contain only lowercase letters, digits, and hyphens (max 48 chars).");
        }

        if (in_array($id, self::RESERVED_IDS, true)) {
            throw new Exception("Extension ID '{$id}' is reserved by Pterodactyl.");
        }

        return $id;
    }

    /**
     * Normalize and validate a repository subdirectory / tree path.
     * Returns '' for repository root.
     */
    public static function normalizeRepoPath(?string $path): string
    {
        if ($path === null) {
            return '';
        }

        $clean = str_replace('\\', '/', trim($path));
        if ($clean === '' || $clean === '/' || $clean === '.') {
            return '';
        }

        if (str_contains($clean, "\0") || preg_match('/[\x00-\x1f\x7f]/', $clean) === 1) {
            throw new Exception('Invalid repository tree path: control characters are not allowed.');
        }

        if (preg_match('/^[A-Za-z]:/', $clean) === 1) {
            throw new Exception('Invalid repository tree path: drive prefixes are not allowed.');
        }

        $clean = trim($clean, '/');
        if (strlen($clean) > 255) {
            throw new Exception('Invalid repository tree path: exceeds maximum length of 255 characters.');
        }

        $segments = explode('/', $clean);
        $safe = [];
        foreach ($segments as $segment) {
            if ($segment === '') {
                continue;
            }
            if ($segment === '.' || $segment === '..') {
                throw new Exception("Invalid repository tree path '{$path}': directory traversal segments are not allowed.");
            }
            $safe[] = $segment;
        }

        return implode('/', $safe);
    }

    /**
     * Verify that a resolved path resides strictly within an allowed base directory.
     */
    protected function assertWithinDirectory(string $baseDir, string $candidatePath, string $label = 'path'): void
    {
        $realBase = realpath($baseDir);
        $realCandidate = realpath($candidatePath);

        if ($realBase === false || $realCandidate === false) {
            throw new Exception("Unable to resolve {$label} safely.");
        }

        $normalizedBase = rtrim($realBase, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
        if ($realCandidate !== $realBase && !str_starts_with($realCandidate . DIRECTORY_SEPARATOR, $normalizedBase)) {
            throw new Exception("Security violation: resolved {$label} escapes allowed directory.");
        }
    }

    /**
     * Check whether the repo_path column exists on ext_github_repos (cached per instance).
     */
    public function hasRepoPathColumn(): bool
    {
        if ($this->repoPathColumnExists === null) {
            try {
                $this->repoPathColumnExists = Schema::hasTable('ext_github_repos')
                    && Schema::hasColumn('ext_github_repos', 'repo_path');
            } catch (\Throwable $e) {
                $this->repoPathColumnExists = false;
            }
        }

        return $this->repoPathColumnExists;
    }

    /**
     * Check whether the tree tracking columns exist on ext_github_deploy_logs.
     */
    protected function hasLogTreeColumns(): bool
    {
        if ($this->logTreeColumnsExist === null) {
            try {
                $this->logTreeColumnsExist = Schema::hasTable('ext_github_deploy_logs')
                    && Schema::hasColumn('ext_github_deploy_logs', 'repo_path')
                    && Schema::hasColumn('ext_github_deploy_logs', 'branch')
                    && Schema::hasColumn('ext_github_deploy_logs', 'repo_name');
            } catch (\Throwable $e) {
                $this->logTreeColumnsExist = false;
            }
        }

        return $this->logTreeColumnsExist;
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
     * Download, validate, extract, and deploy an extension from GitHub.
     * Supports installing multiple extensions from the same repository across different
     * subdirectory tree paths ($repoPath) and/or different branches ($branch).
     */
    public function deploy(
        string $owner,
        string $repo,
        string $branch = 'main',
        string $trigger = 'manual_update',
        ?array $knownCommit = null,
        string $repoPath = '',
        ?int $trackedId = null
    ): array {
        $startTime = microtime(true);
        $outputLines = [];

        $owner = $this->github->validateRepoSegment($owner, 'owner');
        $repo = $this->github->validateRepoSegment($repo, 'repository');
        $branch = $this->github->validateRef($branch);
        $repoPath = self::normalizeRepoPath($repoPath);
        $repoFullName = "{$owner}/{$repo}";

        $logOutput = function (string $msg) use (&$outputLines) {
            $timestamp = date('H:i:s');
            $outputLines[] = "[{$timestamp}] {$msg}";
        };

        $treeDesc = $repoPath !== '' ? ", tree: {$repoPath}" : '';
        $logOutput("Initializing deployment for repository: {$repoFullName} (branch: {$branch}{$treeDesc}, trigger: {$trigger})");

        // Prepare temporary files
        $tempDir = storage_path('app/temp/github_' . bin2hex(random_bytes(8)));
        if (!File::exists(dirname($tempDir))) {
            File::makeDirectory(dirname($tempDir), 0755, true);
        }
        File::makeDirectory($tempDir, 0755, true);

        $zipPath = $tempDir . DIRECTORY_SEPARATOR . 'archive.zip';
        $extractDir = $tempDir . DIRECTORY_SEPARATOR . 'extracted';
        File::makeDirectory($extractDir, 0755, true);

        // Locate existing tracked record accurately for multi-tree repos
        $dbRepo = $this->findTrackedRepo($repoFullName, $branch, $repoPath, $trackedId);
        if ($dbRepo) {
            DB::table('ext_github_repos')->where('id', $dbRepo->id)->update([
                'status' => 'deploying',
                'updated_at' => now(),
            ]);
        }

        $extensionId = $dbRepo->extension_id ?? 'unknown';

        try {
            // 1. Fetch latest commit metadata if not provided
            $commit = $knownCommit;
            if (!$commit || empty($commit['sha'])) {
                $logOutput("Querying GitHub API for latest commit on branch '{$branch}'...");
                $commit = $this->github->getLatestCommit($owner, $repo, $branch);
            }
            $logOutput('Target commit: ' . substr($commit['sha'] ?? 'unknown', 0, 7) . ' by ' . ($commit['author'] ?? 'Unknown'));
            $logOutput('Commit message: ' . trim((string) strtok($commit['message'] ?? 'No message', "\n")));

            // 2. Download zipball from GitHub (pinned to commit SHA when available)
            $downloadRef = !empty($commit['sha']) ? $commit['sha'] : $branch;
            $logOutput('Downloading repository archive from GitHub API...');
            $this->github->downloadZipball($owner, $repo, $downloadRef, $zipPath);
            $zipSizeKb = round(filesize($zipPath) / 1024, 1);
            $logOutput("Archive downloaded successfully ({$zipSizeKb} KB).");

            // 3. Safely validate and extract zip archive (Zip Slip & symlink protection)
            $logOutput('Validating and extracting archive...');
            $this->safeExtractZip($zipPath, $extractDir);

            // GitHub zipballs nest files in an outer folder (e.g., owner-repo-sha)
            $extractedItems = File::directories($extractDir);
            $extractedFiles = File::files($extractDir);
            $repoRoot = (count($extractedItems) === 1 && count($extractedFiles) === 0)
                ? $extractedItems[0]
                : $extractDir;

            // 4. Resolve source directory and extension.json manifest
            $resolvedRepoPath = $repoPath;
            if ($repoPath !== '') {
                $sourceDir = $repoRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $repoPath);
                if (!File::exists($sourceDir) || !File::isDirectory($sourceDir)) {
                    throw new Exception("Tree path '{$repoPath}' does not exist in {$repoFullName}@{$branch}.");
                }
                $this->assertWithinDirectory($repoRoot, $sourceDir, 'repository tree path');
                $manifestPath = $sourceDir . DIRECTORY_SEPARATOR . 'extension.json';
                if (!File::exists($manifestPath)) {
                    throw new Exception("Archive validation failed: 'extension.json' not found inside tree path '{$repoPath}'.");
                }
            } else {
                $manifestPath = $repoRoot . DIRECTORY_SEPARATOR . 'extension.json';
                $sourceDir = $repoRoot;

                if (!File::exists($manifestPath)) {
                    $allManifests = $this->findManifestsInDirectory($repoRoot);
                    if (count($allManifests) === 1) {
                        $manifestPath = $allManifests[0];
                        $sourceDir = dirname($manifestPath);
                        $rel = ltrim(substr($sourceDir, strlen($repoRoot)), DIRECTORY_SEPARATOR);
                        $resolvedRepoPath = self::normalizeRepoPath(str_replace(DIRECTORY_SEPARATOR, '/', $rel));
                        $logOutput("Auto-detected single extension at tree path: '{$resolvedRepoPath}'.");
                    } elseif (count($allManifests) > 1) {
                        $candidates = array_map(function (string $p) use ($repoRoot) {
                            $dir = ltrim(substr(dirname($p), strlen($repoRoot)), DIRECTORY_SEPARATOR);

                            return str_replace(DIRECTORY_SEPARATOR, '/', $dir);
                        }, $allManifests);
                        throw new Exception(
                            'Multiple extensions found in this repository (' . implode(', ', array_slice($candidates, 0, 10)) . '). '
                            . 'Please specify a tree / subdirectory path to choose which extension to install.'
                        );
                    } else {
                        throw new Exception("Archive validation failed: 'extension.json' not found in repository.");
                    }
                }
            }

            $this->assertWithinDirectory($repoRoot, $manifestPath, 'manifest file');

            $rawManifest = File::get($manifestPath);
            $manifest = json_decode($rawManifest, true);
            if (!is_array($manifest) || empty($manifest['id']) || !is_string($manifest['id'])) {
                throw new Exception("Invalid 'extension.json' manifest: missing 'id' attribute.");
            }

            $extensionId = self::validateExtensionId($manifest['id']);
            $extensionName = (string) ($manifest['name'] ?? $extensionId);
            $extensionVersion = (string) ($manifest['version'] ?? '1.0.0');
            $logOutput("Verified extension: {$extensionName} (id: {$extensionId}, version: {$extensionVersion})");

            // Also match existing DB row by extension_id if we weren't matched earlier
            if (!$dbRepo) {
                $dbRepo = DB::table('ext_github_repos')->where('extension_id', $extensionId)->first();
            }

            // 5. Determine target folder in panel extensions directory (strict containment)
            $extensionsRoot = $this->getExtensionsDirectory();
            $targetDir = $extensionsRoot . DIRECTORY_SEPARATOR . $extensionId;
            $logOutput("Deploying files to destination: {$targetDir}");

            if (!File::exists($targetDir)) {
                File::makeDirectory($targetDir, 0755, true);
            }
            $this->assertWithinDirectory($extensionsRoot, $targetDir, 'extension destination directory');

            // 5b. Create backup snapshot before overwriting if auto_backup is enabled
            $autoBackup = $this->isAutoBackupEnabled();
            if ($autoBackup && $this->directoryHasFiles($targetDir)) {
                $this->createBackup($extensionId, $targetDir, $logOutput);
            }

            // Copy files recursively into target directory
            $this->copyDirectory($sourceDir, $targetDir);
            $logOutput('Files successfully copied into extension directory.');

            // Sync client dist assets into public directories for direct web serving
            $this->syncPublicAssets($extensionId, $targetDir, $logOutput);

            // 6. Run database migrations if present
            $migrationsDir = $targetDir . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . 'migrations';
            if (File::exists($migrationsDir) && File::isDirectory($migrationsDir)) {
                $logOutput('Running extension database migrations...');
                try {
                    $basePath = rtrim(base_path(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
                    $params = ['--force' => true];
                    if (str_starts_with($migrationsDir, $basePath)) {
                        $params['--path'] = substr($migrationsDir, strlen($basePath));
                    } else {
                        $params['--path'] = $migrationsDir;
                        $params['--realpath'] = true;
                    }
                    Artisan::call('migrate', $params);
                    $artisanOutput = trim(Artisan::output());
                    $logOutput($artisanOutput !== '' ? "Migration output:\n" . $artisanOutput : 'Migrations completed.');
                } catch (Exception $migrateEx) {
                    $logOutput('Warning: Migration command encountered an issue: ' . $migrateEx->getMessage());
                }
            }

            // 7. Ensure extension is enabled and active in Pterodactyl
            $this->activateExtension($extensionId, $targetDir, $logOutput);

            // 8. Clear panel view, route, config, and application caches
            $logOutput('Refreshing panel application caches...');
            try {
                Artisan::call('view:clear');
                Artisan::call('cache:clear');
                Artisan::call('route:clear');
                Artisan::call('config:clear');
                try {
                    Artisan::call('optimize:clear');
                } catch (\Throwable $optEx) {
                }
                $logOutput('All application caches cleared.');
            } catch (Exception $cacheEx) {
                $logOutput('Cache clear warning: ' . $cacheEx->getMessage());
            }

            // 9. Reset OPcache and update client asset modification timestamps
            if (function_exists('opcache_reset')) {
                @opcache_reset();
                $logOutput('OPcache bytecode cache reset.');
            }

            $clientAsset = $targetDir . DIRECTORY_SEPARATOR . 'dist' . DIRECTORY_SEPARATOR . 'client.js';
            if (File::exists($clientAsset)) {
                @touch($clientAsset);
            }

            $durationMs = (int) round((microtime(true) - $startTime) * 1000);
            $logOutput("Deployment completed successfully in {$durationMs} ms. Changes are live.");

            // 10. Update database tracking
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
            if ($this->hasRepoPathColumn()) {
                $repoData['repo_path'] = $resolvedRepoPath;
            }

            if ($dbRepo) {
                DB::table('ext_github_repos')->where('id', $dbRepo->id)->update($repoData);
                $repoId = (int) $dbRepo->id;
            } else {
                $repoData['auto_deploy'] = true;
                $repoData['created_at'] = now();
                $repoId = (int) DB::table('ext_github_repos')->insertGetId($repoData);
            }

            // 11. Record deployment log
            $logData = [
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
            ];
            if ($this->hasLogTreeColumns()) {
                $logData['repo_name'] = $repoFullName;
                $logData['branch'] = $branch;
                $logData['repo_path'] = $resolvedRepoPath;
            }
            $logId = DB::table('ext_github_deploy_logs')->insertGetId($logData);

            return [
                'success' => true,
                'tracked_id' => $repoId,
                'extension_id' => $extensionId,
                'extension_name' => $extensionName,
                'version' => $extensionVersion,
                'repo_name' => $repoFullName,
                'branch' => $branch,
                'repo_path' => $resolvedRepoPath,
                'commit' => $commit['sha'] ?? '',
                'log_id' => $logId,
                'duration_ms' => $durationMs,
                'output' => implode("\n", $outputLines),
            ];
        } catch (Exception $e) {
            $durationMs = (int) round((microtime(true) - $startTime) * 1000);
            $logOutput('ERROR: ' . $e->getMessage());

            if ($dbRepo) {
                DB::table('ext_github_repos')->where('id', $dbRepo->id)->update([
                    'status' => 'error',
                    'last_error' => $e->getMessage(),
                    'updated_at' => now(),
                ]);
            }

            $failLog = [
                'repo_id' => $dbRepo->id ?? null,
                'extension_id' => $extensionId,
                'commit_hash' => $knownCommit['sha'] ?? null,
                'commit_message' => $knownCommit['message'] ?? null,
                'author' => $knownCommit['author'] ?? 'Unknown',
                'trigger' => $trigger,
                'status' => 'failed',
                'output' => implode("\n", $outputLines),
                'duration_ms' => $durationMs,
                'created_at' => now(),
            ];
            if ($this->hasLogTreeColumns()) {
                $failLog['repo_name'] = $repoFullName;
                $failLog['branch'] = $branch;
                $failLog['repo_path'] = $repoPath;
            }
            DB::table('ext_github_deploy_logs')->insert($failLog);

            throw new Exception($e->getMessage(), 0, $e);
        } finally {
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
     * Find an existing tracked repo record precisely matching tracked ID or (repo_name, branch, repo_path).
     */
    protected function findTrackedRepo(string $repoFullName, string $branch, string $repoPath, ?int $trackedId = null): ?object
    {
        if ($trackedId !== null && $trackedId > 0) {
            $row = DB::table('ext_github_repos')->where('id', $trackedId)->first();
            if ($row) {
                return $row;
            }
        }

        $query = DB::table('ext_github_repos')
            ->whereRaw('LOWER(repo_name) = ?', [strtolower($repoFullName)])
            ->where('branch', $branch);

        if ($this->hasRepoPathColumn()) {
            $query->where('repo_path', $repoPath);
        }

        return $query->first();
    }

    /**
     * Extract a zip archive safely after rejecting path traversal, symlinks, and zip bombs.
     */
    protected function safeExtractZip(string $zipPath, string $extractDir): void
    {
        $zip = new ZipArchive();
        $res = $zip->open($zipPath);
        if ($res !== true) {
            throw new Exception("Failed to open downloaded zip archive (ZipArchive error code: {$res}).");
        }

        try {
            $entryCount = $zip->numFiles;
            if ($entryCount > self::MAX_ZIP_ENTRIES) {
                throw new Exception("Archive rejected: contains too many entries ({$entryCount} > " . self::MAX_ZIP_ENTRIES . ').');
            }

            $totalSize = 0;
            $realExtract = realpath($extractDir);
            if ($realExtract === false) {
                throw new Exception('Unable to resolve temporary extraction directory.');
            }
            $extractPrefix = rtrim($realExtract, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;

            for ($i = 0; $i < $entryCount; $i++) {
                $stat = $zip->statIndex($i);
                if (!is_array($stat)) {
                    throw new Exception("Archive validation failed at entry index {$i}.");
                }

                $name = (string) ($stat['name'] ?? '');
                $size = (int) ($stat['size'] ?? 0);

                if ($name === '' || str_contains($name, "\0")) {
                    throw new Exception('Archive rejected: invalid or null-byte entry name detected.');
                }

                // Normalize slashes and block absolute paths, drive prefixes, and traversal segments
                $normalized = str_replace('\\', '/', $name);
                if (str_starts_with($normalized, '/') || preg_match('/^[A-Za-z]:/', $normalized) === 1) {
                    throw new Exception("Archive rejected: absolute path entry '{$name}'.");
                }

                foreach (explode('/', $normalized) as $segment) {
                    if ($segment === '..') {
                        throw new Exception("Archive rejected: path traversal entry '{$name}'.");
                    }
                }

                // Block Unix symlinks (mode 0120000)
                $opsys = 0;
                $attr = 0;
                if ($zip->getExternalAttributesIndex($i, $opsys, $attr)) {
                    if ($opsys === ZipArchive::OPSYS_UNIX) {
                        $mode = ($attr >> 16) & 0170000;
                        if ($mode === 0120000) {
                            throw new Exception("Archive rejected: symbolic link entry '{$name}' is not allowed.");
                        }
                    }
                }

                $totalSize += $size;
                if ($totalSize > self::MAX_EXTRACTED_BYTES) {
                    throw new Exception('Archive rejected: uncompressed size exceeds maximum limit (200 MB).');
                }
            }

            // Perform extraction now that all entries passed validation
            if (!$zip->extractTo($extractDir)) {
                throw new Exception('Failed to extract repository zip archive.');
            }

            // Post-extract sanity check: confirm no symlinks exist anywhere inside extractDir
            $iterator = new \RecursiveIteratorIterator(
                new \RecursiveDirectoryIterator($extractDir, \FilesystemIterator::SKIP_DOTS),
                \RecursiveIteratorIterator::SELF_FIRST
            );
            foreach ($iterator as $fileInfo) {
                if ($fileInfo->isLink()) {
                    throw new Exception('Archive rejected: symbolic link detected after extraction.');
                }
                $realPath = realpath($fileInfo->getPathname());
                if ($realPath === false || !str_starts_with($realPath . DIRECTORY_SEPARATOR, $extractPrefix)) {
                    throw new Exception('Archive rejected: extracted file escaped destination directory.');
                }
            }
        } finally {
            $zip->close();
        }
    }

    /**
     * Recursively find extension.json files inside a directory, ignoring VCS/vendor/node_modules/dist.
     */
    protected function findManifestsInDirectory(string $rootDir): array
    {
        $results = [];
        $ignored = ['.git', 'node_modules', 'vendor', 'dist', '__MACOSX'];

        $dirIterator = new \RecursiveDirectoryIterator($rootDir, \FilesystemIterator::SKIP_DOTS);
        $filterIterator = new \RecursiveCallbackFilterIterator($dirIterator, function ($current) use ($ignored) {
            if ($current->isDir() && in_array($current->getFilename(), $ignored, true)) {
                return false;
            }

            return true;
        });
        $iterator = new \RecursiveIteratorIterator($filterIterator);

        foreach ($iterator as $fileInfo) {
            if ($fileInfo->isFile() && $fileInfo->getFilename() === 'extension.json') {
                $results[] = $fileInfo->getPathname();
            }
        }

        sort($results);

        return $results;
    }

    /**
     * Check whether pre-update extension backups are enabled.
     */
    protected function isAutoBackupEnabled(): bool
    {
        $val = $this->github->getSetting('auto_backup', 'true', false);

        return !in_array(strtolower((string) $val), ['0', 'false', 'no', 'off'], true);
    }

    /**
     * Check whether a directory contains at least one file or subdirectory.
     */
    protected function directoryHasFiles(string $dir): bool
    {
        if (!File::isDirectory($dir)) {
            return false;
        }

        $items = @scandir($dir);
        if (!is_array($items)) {
            return false;
        }

        foreach ($items as $item) {
            if ($item !== '.' && $item !== '..') {
                return true;
            }
        }

        return false;
    }

    /**
     * Back up an existing extension directory before overwriting it and prune old backups.
     */
    protected function createBackup(string $extensionId, string $targetDir, callable $logOutput): void
    {
        try {
            $backupRoot = storage_path('app/backups/extensions');
            if (!File::exists($backupRoot)) {
                File::makeDirectory($backupRoot, 0755, true);
            }

            $backupDir = $backupRoot . DIRECTORY_SEPARATOR . $extensionId . '_' . date('Ymd_His');
            $this->copyDirectory($targetDir, $backupDir);
            $logOutput("Created pre-update backup at: {$backupDir}");

            // Prune older backups for this extension ID
            $existing = array_values(array_filter(
                File::directories($backupRoot),
                fn (string $d) => str_starts_with(basename($d), $extensionId . '_')
            ));
            sort($existing);
            while (count($existing) > self::MAX_BACKUPS_PER_EXTENSION) {
                $oldest = array_shift($existing);
                File::deleteDirectory($oldest);
            }
        } catch (\Throwable $e) {
            $logOutput('Backup warning: ' . $e->getMessage());
        }
    }

    /**
     * Recursively copy files from source to destination, skipping VCS/OS metadata.
     */
    protected function copyDirectory(string $source, string $dest): void
    {
        if (!File::exists($dest)) {
            File::makeDirectory($dest, 0755, true);
        }

        $realSource = realpath($source);
        if ($realSource === false) {
            throw new Exception("Source directory does not exist: {$source}");
        }

        $ignored = ['.git', '__MACOSX', '.DS_Store'];
        $dirIterator = new \RecursiveDirectoryIterator($realSource, \FilesystemIterator::SKIP_DOTS);
        $filterIterator = new \RecursiveCallbackFilterIterator($dirIterator, function ($current) use ($ignored) {
            return !in_array($current->getFilename(), $ignored, true);
        });
        $iterator = new \RecursiveIteratorIterator($filterIterator, \RecursiveIteratorIterator::SELF_FIRST);

        foreach ($iterator as $item) {
            if ($item->isLink()) {
                continue;
            }

            $relPath = substr($item->getPathname(), strlen($realSource) + 1);
            $targetPath = $dest . DIRECTORY_SEPARATOR . $relPath;

            if ($item->isDir()) {
                if (!File::exists($targetPath)) {
                    File::makeDirectory($targetPath, 0755, true);
                }
            } elseif ($item->isFile()) {
                $targetDir = dirname($targetPath);
                if (!File::exists($targetDir)) {
                    File::makeDirectory($targetDir, 0755, true);
                }
                File::copy($item->getPathname(), $targetPath);
            }
        }
    }

    /**
     * Synchronize extension client dist assets to public web directories.
     */
    protected function syncPublicAssets(string $extensionId, string $targetDir, callable $logOutput): void
    {
        $extensionId = self::validateExtensionId($extensionId);
        $distDir = $targetDir . DIRECTORY_SEPARATOR . 'dist';
        if (!File::exists($distDir) || !File::isDirectory($distDir)) {
            return;
        }

        $publicDestinations = [
            public_path('extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'dist'),
            public_path('extensions' . DIRECTORY_SEPARATOR . $extensionId),
            public_path('assets' . DIRECTORY_SEPARATOR . 'extensions' . DIRECTORY_SEPARATOR . $extensionId),
            public_path('assets' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'dist'),
        ];

        // Keep standard Pterodactyl v2 asset path too
        $publicDestinations[3] = public_path('assets' . DIRECTORY_SEPARATOR . 'extensions' . DIRECTORY_SEPARATOR . $extensionId . DIRECTORY_SEPARATOR . 'dist');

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
                } catch (\Throwable $e) {
                }
            }
        }

        $logOutput('Synchronized client assets to public web directories.');
    }

    /**
     * Activate / enable an extension across all Pterodactyl subsystems and registers.
     * Always passes structured argument arrays to Artisan::call() to prevent option/command injection.
     */
    public function activateExtension(string $extensionId, string $targetDir, callable $logOutput): void
    {
        $extensionId = self::validateExtensionId($extensionId);
        $logOutput("Activating and enabling extension '{$extensionId}' in Pterodactyl...");

        $manifestVersion = '1.0.0';
        $isTheme = false;
        $manifestFile = $targetDir . DIRECTORY_SEPARATOR . 'extension.json';
        if (File::exists($manifestFile)) {
            try {
                $manifestData = json_decode(File::get($manifestFile), true);
                if (is_array($manifestData)) {
                    $isTheme = (($manifestData['type'] ?? '') === 'theme');
                    if (!empty($manifestData['version']) && is_string($manifestData['version'])) {
                        $manifestVersion = trim($manifestData['version']);
                    }
                }
            } catch (\Throwable $mEx) {
            }
        }

        $commands = [];
        try {
            $commands = Artisan::all();
        } catch (\Throwable $e) {
            $logOutput('Notice: Could not list all Artisan commands: ' . $e->getMessage());
        }

        // 1. Register via p:extension:enable (safe array argument form)
        if (isset($commands['p:extension:enable'])) {
            $cmd = $commands['p:extension:enable'];
            $args = $cmd->getDefinition()->getArguments();
            $firstArg = array_key_first($args) ?? 'id';

            try {
                Artisan::call('p:extension:enable', [$firstArg => $extensionId]);
                $out = trim(Artisan::output());
                $logOutput("Executed 'p:extension:enable [{$firstArg} => {$extensionId}]': " . ($out ?: 'OK'));
            } catch (\Throwable $e) {
                $logOutput('Notice from p:extension:enable: ' . $e->getMessage());
            }
        }

        // 2. Automatically activate if extension is a theme
        if ($isTheme && isset($commands['p:theme:activate'])) {
            $cmd = $commands['p:theme:activate'];
            $args = $cmd->getDefinition()->getArguments();
            $firstArg = array_key_first($args) ?? 'id';

            try {
                Artisan::call('p:theme:activate', [$firstArg => $extensionId]);
                $out = trim(Artisan::output());
                $logOutput("Activated theme via 'p:theme:activate [{$firstArg} => {$extensionId}]': " . ($out ?: 'OK'));
            } catch (\Throwable $thEx) {
                $logOutput('Notice from theme activation: ' . $thEx->getMessage());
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
                            $logOutput('Invoked extension instance ->enable().');
                        }
                        if (method_exists($extObj, 'setEnabled')) {
                            $extObj->setEnabled(true);
                            $logOutput('Invoked extension instance ->setEnabled(true).');
                        }
                    }
                }
            } catch (\Throwable $extEx) {
                $logOutput('Notice from extension service: ' . $extEx->getMessage());
            }
        }

        // 4. Update 'extensions' database table (prefer official 'identifier' column)
        try {
            if (Schema::hasTable('extensions')) {
                $cols = Schema::getColumnListing('extensions');
                $matchKey = in_array('identifier', $cols, true)
                    ? 'identifier'
                    : (in_array('extension_id', $cols, true)
                        ? 'extension_id'
                        : (in_array('key', $cols, true) ? 'key' : 'id'));

                $payload = ['updated_at' => now()];
                if (in_array('identifier', $cols, true)) {
                    $payload['identifier'] = $extensionId;
                }
                if (in_array('extension_id', $cols, true)) {
                    $payload['extension_id'] = $extensionId;
                }
                if (in_array('version', $cols, true)) {
                    $payload['version'] = $manifestVersion;
                }
                if (in_array('enabled', $cols, true)) {
                    $payload['enabled'] = 1;
                }
                if (in_array('error', $cols, true)) {
                    $payload['error'] = null;
                }
                if (in_array('status', $cols, true)) {
                    $payload['status'] = 'enabled';
                }

                $exists = DB::table('extensions')->where($matchKey, $extensionId)->exists();
                if ($exists) {
                    DB::table('extensions')->where($matchKey, $extensionId)->update($payload);
                } else {
                    $insertData = array_merge([$matchKey => $extensionId, 'created_at' => now()], $payload);
                    DB::table('extensions')->insert($insertData);
                }
                $logOutput("Updated active state in 'extensions' table ({$matchKey}={$extensionId}).");
            }
        } catch (\Throwable $dbEx) {
            $logOutput('Notice on extensions table update: ' . $dbEx->getMessage());
        }

        // 5. Update 'settings' database table (if legacy key-value entries exist)
        try {
            if (Schema::hasTable('settings')) {
                $settingsToUpdate = [
                    "extension:{$extensionId}:enabled",
                    "settings::extension:{$extensionId}:enabled",
                    "extensions:{$extensionId}:enabled",
                ];
                foreach ($settingsToUpdate as $k) {
                    DB::table('settings')->updateOrInsert(['key' => $k], ['value' => 'true']);
                }

                $listSettings = DB::table('settings')->whereIn('key', [
                    'pterodactyl:extensions:enabled',
                    'extensions:enabled',
                    'enabled_extensions',
                ])->get();
                foreach ($listSettings as $ls) {
                    $list = json_decode((string) $ls->value, true) ?: [];
                    if (!in_array($extensionId, $list, true)) {
                        $list[] = $extensionId;
                        DB::table('settings')->where('id', $ls->id)->update(['value' => json_encode($list)]);
                        $logOutput("Added {$extensionId} to settings array '{$ls->key}'.");
                    }
                }
            }
        } catch (\Throwable $settingsEx) {
            $logOutput('Warning updating settings table: ' . $settingsEx->getMessage());
        }

        // 6. Update storage/app/extensions.json if present
        $extJson = storage_path('app/extensions.json');
        if (File::exists($extJson)) {
            try {
                $data = json_decode(File::get($extJson), true) ?: [];
                $data[$extensionId] = array_merge($data[$extensionId] ?? [], ['enabled' => true]);
                File::put($extJson, json_encode($data, JSON_PRETTY_PRINT));
                $logOutput("Updated 'storage/app/extensions.json' (enabled = true).");
            } catch (\Throwable $jsonEx) {
            }
        }
    }

    /**
     * Deactivate / disable an extension across Pterodactyl subsystems.
     */
    public function deactivateExtension(string $extensionId, callable $logOutput): void
    {
        $extensionId = self::validateExtensionId($extensionId);
        $logOutput("Deactivating extension '{$extensionId}' in Pterodactyl...");

        try {
            $commands = Artisan::all();
            if (isset($commands['p:extension:disable'])) {
                $args = $commands['p:extension:disable']->getDefinition()->getArguments();
                $firstArg = array_key_first($args) ?? 'id';
                Artisan::call('p:extension:disable', [$firstArg => $extensionId]);
                $out = trim(Artisan::output());
                $logOutput("Executed 'p:extension:disable [{$firstArg} => {$extensionId}]': " . ($out ?: 'OK'));
            }
        } catch (\Throwable $e) {
            $logOutput('Notice from p:extension:disable: ' . $e->getMessage());
        }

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
            } catch (\Throwable $e) {
            }
        }

        try {
            if (Schema::hasTable('extensions')) {
                $cols = Schema::getColumnListing('extensions');
                $matchKey = in_array('identifier', $cols, true)
                    ? 'identifier'
                    : (in_array('extension_id', $cols, true)
                        ? 'extension_id'
                        : (in_array('key', $cols, true) ? 'key' : 'id'));
                $payload = ['updated_at' => now()];
                if (in_array('enabled', $cols, true)) {
                    $payload['enabled'] = 0;
                }
                if (in_array('status', $cols, true)) {
                    $payload['status'] = 'disabled';
                }
                DB::table('extensions')->where($matchKey, $extensionId)->update($payload);
            }
        } catch (\Throwable $e) {
        }

        try {
            if (Schema::hasTable('settings')) {
                DB::table('settings')->whereIn('key', [
                    "extension:{$extensionId}:enabled",
                    "settings::extension:{$extensionId}:enabled",
                    "extensions:{$extensionId}:enabled",
                ])->update(['value' => 'false']);
            }
        } catch (\Throwable $e) {
        }

        try {
            Artisan::call('view:clear');
            Artisan::call('cache:clear');
            Artisan::call('route:clear');
            Artisan::call('config:clear');
        } catch (\Throwable $e) {
        }
    }
}
