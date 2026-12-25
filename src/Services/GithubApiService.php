<?php

namespace GithubManager\Services;

use Exception;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class GithubApiService
{
    protected string $apiBase = 'https://api.github.com';

    /** Maximum zipball download size (100 MB). */
    public const MAX_ZIPBALL_BYTES = 104857600;

    /** Maximum manifests inspected during recursive repository scan. */
    public const MAX_DETECTED_EXTENSIONS = 50;

    /**
     * Read a setting from ext_github_settings, optionally decrypting it at rest.
     * Gracefully reads legacy plaintext values if decryption fails.
     */
    public function getSetting(string $key, ?string $default = null, bool $encrypted = false): ?string
    {
        try {
            $setting = DB::table('ext_github_settings')->where('key', $key)->first();
            if (!$setting || $setting->value === null || $setting->value === '') {
                return $default;
            }

            $value = (string) $setting->value;
            if (!$encrypted) {
                return trim($value);
            }

            if (str_starts_with($value, 'enc:')) {
                try {
                    return trim(Crypt::decryptString(substr($value, 4)));
                } catch (DecryptException $e) {
                    return $default;
                }
            }

            // Legacy unencrypted value saved before encryption-at-rest was enabled
            return trim($value);
        } catch (\Throwable $e) {
            return $default;
        }
    }

    /**
     * Save a setting in ext_github_settings, optionally encrypting it at rest.
     */
    public function setSetting(string $key, ?string $value, bool $encrypted = false): void
    {
        $stored = $value;
        if ($encrypted && $value !== null && $value !== '') {
            $stored = 'enc:' . Crypt::encryptString($value);
        }

        $exists = DB::table('ext_github_settings')->where('key', $key)->exists();
        if ($exists) {
            DB::table('ext_github_settings')->where('key', $key)->update([
                'value' => $stored,
                'updated_at' => now(),
            ]);
        } else {
            DB::table('ext_github_settings')->insert([
                'key' => $key,
                'value' => $stored,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    /**
     * Retrieve the configured Personal Access Token.
     */
    public function getToken(): ?string
    {
        $stored = $this->getSetting('github_pat', null, true);
        if (!empty($stored)) {
            return $stored;
        }

        $fallback = config('services.github.token') ?: env('GITHUB_PERSONAL_ACCESS_TOKEN');

        return is_string($fallback) && trim($fallback) !== '' ? trim($fallback) : null;
    }

    /**
     * Retrieve the configured webhook HMAC secret (decrypted).
     */
    public function getWebhookSecret(): ?string
    {
        $secret = $this->getSetting('webhook_secret', null, true);

        return !empty($secret) ? $secret : null;
    }

    /**
     * Safely mask a secret token without exposing short tokens verbatim.
     */
    public function maskSecret(?string $secret): string
    {
        if (empty($secret)) {
            return '';
        }

        $len = strlen($secret);
        if ($len <= 10) {
            return str_repeat('•', max(8, $len));
        }

        return substr($secret, 0, 4) . '••••••••' . substr($secret, -4);
    }

    /**
     * Validate a GitHub owner or repository name segment.
     */
    public function validateRepoSegment(string $segment, string $label): string
    {
        $segment = trim($segment);
        if (
            $segment === '' ||
            $segment === '.' ||
            $segment === '..' ||
            preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/', $segment) !== 1
        ) {
            throw new Exception("Invalid GitHub {$label}: '{$segment}'.");
        }

        return $segment;
    }

    /**
     * Validate a Git branch, tag, or commit ref.
     */
    public function validateRef(string $ref): string
    {
        $ref = trim($ref);
        if (
            $ref === '' ||
            strlen($ref) > 255 ||
            str_starts_with($ref, '-') ||
            str_starts_with($ref, '/') ||
            str_ends_with($ref, '/') ||
            str_ends_with($ref, '.lock') ||
            str_contains($ref, '..') ||
            str_contains($ref, '//') ||
            preg_match('/[\x00-\x20\x7f~^:?*\[\\\\#&]/', $ref) === 1
        ) {
            throw new Exception("Invalid Git ref / branch name: '{$ref}'.");
        }

        return $ref;
    }

    /**
     * Encode a slash-delimited path or ref segment by segment for GitHub API URLs.
     */
    public function encodePath(string $path): string
    {
        $segments = array_filter(explode('/', $path), fn (string $s) => $s !== '');

        return implode('/', array_map('rawurlencode', $segments));
    }

    /**
     * Prepare HTTP client headers with GitHub PAT and custom User-Agent.
     */
    protected function client(?string $overrideToken = null)
    {
        $token = $overrideToken ?: $this->getToken();
        $headers = [
            'Accept' => 'application/vnd.github.v3+json',
            'User-Agent' => 'Pterodactyl-Github-Extension-Manager/1.1',
        ];

        if (!empty($token)) {
            $headers['Authorization'] = 'Bearer ' . $token;
        }

        return Http::withHeaders($headers)->timeout(25);
    }

    /**
     * Test connection to GitHub API and retrieve user profile.
     */
    public function testConnection(?string $overrideToken = null): array
    {
        try {
            $response = $this->client($overrideToken)->get("{$this->apiBase}/user");

            $rateLimitRemaining = $response->header('X-RateLimit-Remaining');
            $rateLimitLimit = $response->header('X-RateLimit-Limit');

            if ($response->successful()) {
                $user = $response->json();

                return [
                    'success' => true,
                    'authenticated' => true,
                    'user' => [
                        'login' => $user['login'] ?? 'Unknown',
                        'name' => $user['name'] ?? $user['login'] ?? 'GitHub User',
                        'avatar_url' => $user['avatar_url'] ?? '',
                        'html_url' => $user['html_url'] ?? '',
                        'public_repos' => $user['public_repos'] ?? 0,
                        'total_private_repos' => $user['total_private_repos'] ?? 0,
                    ],
                    'rate_limit' => [
                        'remaining' => $rateLimitRemaining !== '' ? (int) $rateLimitRemaining : null,
                        'limit' => $rateLimitLimit !== '' ? (int) $rateLimitLimit : null,
                    ],
                ];
            }

            return [
                'success' => false,
                'authenticated' => false,
                'status' => $response->status(),
                'error' => $response->json()['message'] ?? 'Failed to authenticate with GitHub API (Status: ' . $response->status() . ')',
            ];
        } catch (Exception $e) {
            return [
                'success' => false,
                'authenticated' => false,
                'error' => $e->getMessage(),
            ];
        }
    }

    /**
     * Parse repository string:
     *   - owner/repo
     *   - https://github.com/owner/repo(.git)
     *   - https://github.com/owner/repo/tree/{branch}(/{subpath...})
     *   - https://github.com/owner/repo/blob/{branch}(/{subpath...})/extension.json
     */
    public function parseRepo(string $input): array
    {
        $raw = trim($input);
        if ($raw === '') {
            throw new Exception("Repository cannot be empty. Expected 'owner/repo' or 'https://github.com/owner/repo'.");
        }

        // Reject explicit URLs that do not target github.com
        if (preg_match('#^[a-zA-Z][a-zA-Z0-9+.-]*://#', $raw) === 1) {
            $parsedUrl = parse_url($raw);
            $host = strtolower($parsedUrl['host'] ?? '');
            if ($host !== 'github.com' && $host !== 'www.github.com') {
                throw new Exception("Only GitHub repositories (github.com) are supported. Received host: '{$host}'.");
            }
            $scheme = strtolower($parsedUrl['scheme'] ?? '');
            if ($scheme !== 'https' && $scheme !== 'http') {
                throw new Exception("Unsupported URL scheme: '{$scheme}'.");
            }
            $clean = trim($parsedUrl['path'] ?? '', '/');
        } elseif (str_starts_with(strtolower($raw), 'github.com/')) {
            $clean = trim(substr($raw, strlen('github.com/')), '/');
        } else {
            $clean = trim($raw, '/');
        }

        // Strip trailing query/fragment if any remained
        $clean = preg_replace('/[?#].*$/', '', $clean);
        $clean = preg_replace('/\.git$/i', '', $clean);
        $parts = array_values(array_filter(explode('/', $clean), fn (string $s) => $s !== ''));

        if (count($parts) < 2) {
            throw new Exception("Invalid repository format: '{$input}'. Expected format: 'owner/repo' or 'https://github.com/owner/repo(/tree/branch/path)'.");
        }

        $owner = $this->validateRepoSegment($parts[0], 'owner');
        $repo = $this->validateRepoSegment($parts[1], 'repository');

        $branch = null;
        $repoPath = '';

        // Parse optional /tree/{branch}/{subpath...} or /blob/{branch}/{subpath...}
        if (count($parts) >= 4 && in_array(strtolower($parts[2]), ['tree', 'blob'], true)) {
            $mode = strtolower($parts[2]);
            $branch = $this->validateRef(rawurldecode($parts[3]));
            $subParts = array_map('rawurldecode', array_slice($parts, 4));

            if ($mode === 'blob' && !empty($subParts) && strtolower(end($subParts)) === 'extension.json') {
                array_pop($subParts);
            }

            if (!empty($subParts)) {
                $repoPath = ExtensionDeployerService::normalizeRepoPath(implode('/', $subParts));
            }
        }

        return [
            'owner' => $owner,
            'repo' => $repo,
            'full_name' => "{$owner}/{$repo}",
            'branch' => $branch,
            'repo_path' => $repoPath,
        ];
    }

    /**
     * Get repository metadata.
     */
    public function getRepository(string $owner, string $repo): array
    {
        $owner = $this->validateRepoSegment($owner, 'owner');
        $repo = $this->validateRepoSegment($repo, 'repository');

        $response = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}");

        if (!$response->successful()) {
            $msg = $response->json()['message'] ?? 'Repository not found or access denied.';
            throw new Exception("GitHub API Error ({$response->status()}): {$msg}");
        }

        $data = $response->json();

        return [
            'id' => $data['id'] ?? null,
            'name' => $data['name'] ?? $repo,
            'full_name' => $data['full_name'] ?? "{$owner}/{$repo}",
            'private' => (bool) ($data['private'] ?? false),
            'default_branch' => $data['default_branch'] ?? 'main',
            'description' => $data['description'] ?? '',
            'html_url' => $data['html_url'] ?? "https://github.com/{$owner}/{$repo}",
            'updated_at' => $data['updated_at'] ?? null,
        ];
    }

    /**
     * List repository branches for multi-branch tree selection.
     */
    public function listBranches(string $owner, string $repo, int $perPage = 100): array
    {
        $owner = $this->validateRepoSegment($owner, 'owner');
        $repo = $this->validateRepoSegment($repo, 'repository');
        $perPage = max(1, min(100, $perPage));

        try {
            $response = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/branches", [
                'per_page' => $perPage,
            ]);

            if (!$response->successful()) {
                return [];
            }

            $branches = [];
            foreach ($response->json() ?? [] as $branch) {
                if (!empty($branch['name'])) {
                    $branches[] = [
                        'name' => (string) $branch['name'],
                        'sha' => (string) ($branch['commit']['sha'] ?? ''),
                        'protected' => (bool) ($branch['protected'] ?? false),
                    ];
                }
            }

            return $branches;
        } catch (\Throwable $e) {
            return [];
        }
    }

    /**
     * Get the latest commit for a specific branch/ref.
     */
    public function getLatestCommit(string $owner, string $repo, string $branch = 'main'): array
    {
        $owner = $this->validateRepoSegment($owner, 'owner');
        $repo = $this->validateRepoSegment($repo, 'repository');
        $branch = $this->validateRef($branch);
        $encodedRef = $this->encodePath($branch);

        $response = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/commits/{$encodedRef}");

        if (!$response->successful()) {
            $msg = $response->json()['message'] ?? 'Failed to fetch branch commit.';
            throw new Exception("GitHub API Error ({$response->status()}): {$msg}");
        }

        $data = $response->json();

        return [
            'sha' => $data['sha'] ?? '',
            'short_sha' => substr($data['sha'] ?? '', 0, 7),
            'message' => $data['commit']['message'] ?? '',
            'author' => $data['commit']['author']['name'] ?? $data['author']['login'] ?? 'Unknown',
            'date' => $data['commit']['author']['date'] ?? null,
            'html_url' => $data['html_url'] ?? '',
        ];
    }

    /**
     * Fetch and decode a single extension.json manifest at a given path inside the repo.
     */
    protected function fetchManifestAtPath(string $owner, string $repo, string $manifestPath, ?string $ref = null): ?array
    {
        $encodedPath = $this->encodePath($manifestPath);
        $query = $ref ? ['ref' => $ref] : [];

        $response = $this->client()->get(
            "{$this->apiBase}/repos/{$owner}/{$repo}/contents/{$encodedPath}",
            $query
        );

        if (!$response->successful()) {
            return null;
        }

        $fileData = $response->json();
        if (!is_array($fileData) || !isset($fileData['content'])) {
            return null;
        }

        $rawJson = base64_decode((string) $fileData['content'], true);
        if ($rawJson === false) {
            return null;
        }

        $manifest = json_decode($rawJson, true);
        if (!is_array($manifest) || empty($manifest['id']) || !is_string($manifest['id'])) {
            return null;
        }

        $id = trim($manifest['id']);
        $validationError = null;
        try {
            ExtensionDeployerService::validateExtensionId($id);
        } catch (Exception $e) {
            $validationError = $e->getMessage();
        }

        $dir = dirname($manifestPath);
        $repoPath = ($dir === '.' || $dir === '') ? '' : ExtensionDeployerService::normalizeRepoPath($dir);

        return [
            'path' => $manifestPath,
            'repo_path' => $repoPath,
            'manifest' => $manifest,
            'valid' => $validationError === null,
            'error' => $validationError,
        ];
    }

    /**
     * Auto-detect and parse all extension.json manifests in the repository / ref.
     * Supports single-extension repos, specific subdirectory paths, and multi-extension monorepos.
     */
    public function detectExtension(string $owner, string $repo, ?string $ref = null, ?string $repoPath = null): array
    {
        $owner = $this->validateRepoSegment($owner, 'owner');
        $repo = $this->validateRepoSegment($repo, 'repository');
        $ref = $ref !== null && trim($ref) !== '' ? $this->validateRef($ref) : null;
        $normalizedPath = ExtensionDeployerService::normalizeRepoPath($repoPath);

        // 1. If an explicit tree/subdirectory path was requested, inspect it directly
        if ($normalizedPath !== '') {
            $manifestPath = $normalizedPath . '/extension.json';
            $entry = $this->fetchManifestAtPath($owner, $repo, $manifestPath, $ref);
            if ($entry) {
                return [
                    'found' => $entry['valid'],
                    'multiple' => false,
                    'truncated' => false,
                    'path' => $entry['path'],
                    'repo_path' => $entry['repo_path'],
                    'manifest' => $entry['manifest'],
                    'extensions' => [$entry],
                    'error' => $entry['error'],
                ];
            }

            return [
                'found' => false,
                'multiple' => false,
                'truncated' => false,
                'path' => $manifestPath,
                'repo_path' => $normalizedPath,
                'manifest' => null,
                'extensions' => [],
                'error' => "No valid extension.json found at '{$manifestPath}'.",
            ];
        }

        // 2. Scan the full recursive git tree to discover root AND all nested extensions
        $found = [];
        $truncated = false;
        $treeBranch = $ref;
        if (!$treeBranch) {
            try {
                $meta = $this->getRepository($owner, $repo);
                $treeBranch = $meta['default_branch'] ?? 'main';
            } catch (Exception $e) {
                $treeBranch = 'main';
            }
        }

        try {
            $encodedTreeRef = $this->encodePath($treeBranch);
            $treeResponse = $this->client()->get(
                "{$this->apiBase}/repos/{$owner}/{$repo}/git/trees/{$encodedTreeRef}",
                ['recursive' => '1']
            );

            if ($treeResponse->successful()) {
                $treePayload = $treeResponse->json();
                $truncated = (bool) ($treePayload['truncated'] ?? false);
                $tree = $treePayload['tree'] ?? [];

                $manifestPaths = [];
                foreach ($tree as $item) {
                    if (($item['type'] ?? '') !== 'blob') {
                        continue;
                    }
                    $itemPath = (string) ($item['path'] ?? '');
                    if (basename($itemPath) !== 'extension.json') {
                        continue;
                    }

                    // Skip dependency/build/VCS directories
                    if (preg_match('#(^|/)(node_modules|vendor|\.git|dist)(/|$)#', $itemPath) === 1) {
                        continue;
                    }

                    $manifestPaths[] = $itemPath;
                    if (count($manifestPaths) >= self::MAX_DETECTED_EXTENSIONS) {
                        break;
                    }
                }

                // Prefer root extension.json first, then alphabetical order
                usort($manifestPaths, function (string $a, string $b) {
                    if ($a === 'extension.json') {
                        return -1;
                    }
                    if ($b === 'extension.json') {
                        return 1;
                    }

                    return strcmp($a, $b);
                });

                foreach ($manifestPaths as $path) {
                    $entry = $this->fetchManifestAtPath($owner, $repo, $path, $treeBranch);
                    if ($entry) {
                        $found[] = $entry;
                    }
                }
            }
        } catch (Exception $e) {
            // Fall through to direct root check below
        }

        // 3. Fallback direct check for root extension.json if tree API failed
        if (empty($found)) {
            $rootEntry = $this->fetchManifestAtPath($owner, $repo, 'extension.json', $treeBranch);
            if ($rootEntry) {
                $found[] = $rootEntry;
            }
        }

        if (!empty($found)) {
            $validEntries = array_values(array_filter($found, fn (array $e) => $e['valid']));
            $primary = $validEntries[0] ?? $found[0];

            return [
                'found' => count($validEntries) > 0,
                'multiple' => count($found) > 1,
                'truncated' => $truncated,
                'path' => $primary['path'],
                'repo_path' => $primary['repo_path'],
                'manifest' => $primary['manifest'],
                'extensions' => $found,
                'error' => count($validEntries) === 0 ? ($primary['error'] ?? 'Invalid extension.json manifest.') : null,
            ];
        }

        return [
            'found' => false,
            'multiple' => false,
            'truncated' => $truncated,
            'manifest' => null,
            'extensions' => [],
            'error' => 'extension.json not found in repository. Ensure your extension (or subdirectory tree) has a valid extension.json file.',
        ];
    }

    /**
     * Download the repository zipball to a local destination file.
     * Enforces HTTPS-only redirects, strips Authorization on cross-domain redirects,
     * and caps total download size to prevent disk exhaustion.
     */
    public function downloadZipball(string $owner, string $repo, string $ref, string $destinationPath): void
    {
        $owner = $this->validateRepoSegment($owner, 'owner');
        $repo = $this->validateRepoSegment($repo, 'repository');
        $ref = $this->validateRef($ref);
        $encodedRef = $this->encodePath($ref);

        $token = $this->getToken();
        $url = "{$this->apiBase}/repos/{$owner}/{$repo}/zipball/{$encodedRef}";

        $fp = fopen($destinationPath, 'w+');
        if (!$fp) {
            throw new Exception("Unable to open destination file for writing: {$destinationPath}");
        }

        $maxBytes = self::MAX_ZIPBALL_BYTES;
        $abortedForSize = false;
        $ch = curl_init($url);

        try {
            curl_setopt($ch, CURLOPT_TIMEOUT, 120);
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 15);
            curl_setopt($ch, CURLOPT_FILE, $fp);
            curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
            curl_setopt($ch, CURLOPT_MAXREDIRS, 5);
            curl_setopt($ch, CURLOPT_USERAGENT, 'Pterodactyl-Github-Extension-Manager/1.1');
            curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
            curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);

            if (defined('CURLPROTO_HTTPS')) {
                curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
                curl_setopt($ch, CURLOPT_REDIR_PROTOCOLS, CURLPROTO_HTTPS);
            }

            // Do NOT forward the GitHub Authorization header to AWS S3 / codeload redirects
            curl_setopt($ch, CURLOPT_UNRESTRICTED_AUTH, false);

            curl_setopt($ch, CURLOPT_NOPROGRESS, false);
            curl_setopt($ch, CURLOPT_PROGRESSFUNCTION, function ($resource, $dlTotal, $dlNow) use ($maxBytes, &$abortedForSize) {
                if ($dlTotal > $maxBytes || $dlNow > $maxBytes) {
                    $abortedForSize = true;

                    return 1; // Abort transfer
                }

                return 0;
            });

            $headers = [
                'Accept: application/vnd.github.v3+json',
            ];
            if (!empty($token)) {
                $headers[] = 'Authorization: Bearer ' . $token;
            }
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

            $success = curl_exec($ch);
            $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlError = curl_error($ch);
        } finally {
            curl_close($ch);
            fclose($fp);
        }

        if ($abortedForSize) {
            @unlink($destinationPath);
            throw new Exception('Repository archive exceeds maximum allowed size (100 MB).');
        }

        if (!$success || $httpCode < 200 || $httpCode >= 300) {
            if (file_exists($destinationPath)) {
                @unlink($destinationPath);
            }
            throw new Exception("Failed to download repository zip archive from GitHub (HTTP {$httpCode}). {$curlError}");
        }

        if (!file_exists($destinationPath) || filesize($destinationPath) < 100) {
            @unlink($destinationPath);
            throw new Exception('Downloaded file is too small or corrupt. Check repository permissions and PAT scopes.');
        }

        if (filesize($destinationPath) > $maxBytes) {
            @unlink($destinationPath);
            throw new Exception('Repository archive exceeds maximum allowed size (100 MB).');
        }
    }

    /**
     * Scan user and organization repositories to find extensions.
     */
    public function scanUserRepositories(int $page = 1, int $perPage = 50): array
    {
        $page = max(1, $page);
        $perPage = max(1, min(100, $perPage));

        $response = $this->client()->get("{$this->apiBase}/user/repos", [
            'type' => 'all',
            'sort' => 'updated',
            'direction' => 'desc',
            'per_page' => $perPage,
            'page' => $page,
        ]);

        if (!$response->successful()) {
            $msg = $response->json()['message'] ?? 'Failed to list user repositories.';
            throw new Exception("GitHub API Error ({$response->status()}): {$msg}");
        }

        $repos = $response->json();
        $results = [];

        foreach ($repos as $repo) {
            $results[] = [
                'id' => $repo['id'],
                'name' => $repo['name'],
                'full_name' => $repo['full_name'],
                'owner' => $repo['owner']['login'] ?? '',
                'private' => (bool) $repo['private'],
                'default_branch' => $repo['default_branch'] ?? 'main',
                'description' => $repo['description'] ?? '',
                'html_url' => $repo['html_url'],
                'updated_at' => $repo['updated_at'],
                'is_probable_extension' => (
                    str_contains(strtolower($repo['name']), 'ptero') ||
                    str_contains(strtolower($repo['name']), 'extension') ||
                    str_contains(strtolower($repo['description'] ?? ''), 'pterodactyl')
                ),
            ];
        }

        return $results;
    }
}
