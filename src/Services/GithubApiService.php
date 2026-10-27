<?php

namespace GithubManager\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Exception;

class GithubApiService
{
    protected string $apiBase = 'https://api.github.com';

    /**
     * Retrieve the configured Personal Access Token.
     */
    public function getToken(): ?string
    {
        try {
            $setting = DB::table('ext_github_settings')->where('key', 'github_pat')->first();
            if ($setting && !empty($setting->value)) {
                return trim($setting->value);
            }
        } catch (Exception $e) {
            // Fallback if migration not yet run
        }

        return env('GITHUB_PERSONAL_ACCESS_TOKEN');
    }

    /**
     * Prepare HTTP client headers with GitHub PAT and custom User-Agent.
     */
    protected function client(?string $overrideToken = null)
    {
        $token = $overrideToken ?: $this->getToken();
        $headers = [
            'Accept' => 'application/vnd.github.v3+json',
            'User-Agent' => 'Pterodactyl-Github-Extension-Manager/1.0',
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
                        'remaining' => $rateLimitRemaining ? (int)$rateLimitRemaining : null,
                        'limit' => $rateLimitLimit ? (int)$rateLimitLimit : null,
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
     * Parse repository string (owner/repo or full github URL) into ['owner', 'repo'].
     */
    public function parseRepo(string $input): array
    {
        $clean = trim($input);
        $clean = preg_replace('#^https?://github\.com/#i', '', $clean);
        $clean = preg_replace('#\.git$#i', '', $clean);
        $parts = explode('/', trim($clean, '/'));

        if (count($parts) >= 2) {
            return [
                'owner' => $parts[0],
                'repo' => $parts[1],
                'full_name' => "{$parts[0]}/{$parts[1]}",
            ];
        }

        throw new Exception("Invalid repository format: '{$input}'. Expected format: 'owner/repo' or 'https://github.com/owner/repo'.");
    }

    /**
     * Get repository metadata.
     */
    public function getRepository(string $owner, string $repo): array
    {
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
            'private' => (bool)($data['private'] ?? false),
            'default_branch' => $data['default_branch'] ?? 'main',
            'description' => $data['description'] ?? '',
            'html_url' => $data['html_url'] ?? "https://github.com/{$owner}/{$repo}",
            'updated_at' => $data['updated_at'] ?? null,
        ];
    }

    /**
     * Get the latest commit for a specific branch.
     */
    public function getLatestCommit(string $owner, string $repo, string $branch = 'main'): array
    {
        $response = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/commits/{$branch}");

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
     * Auto-detect and parse extension.json in the repository.
     */
    public function detectExtension(string $owner, string $repo, ?string $ref = null): array
    {
        $refParam = $ref ? "?ref={$ref}" : '';
        $response = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/contents/extension.json{$refParam}");

        if ($response->successful()) {
            $fileData = $response->json();
            if (isset($fileData['content'])) {
                $rawJson = base64_decode($fileData['content']);
                $manifest = json_decode($rawJson, true);
                if (is_array($manifest) && isset($manifest['id'])) {
                    return [
                        'found' => true,
                        'path' => 'extension.json',
                        'manifest' => $manifest,
                    ];
                }
            }
        }

        // If not in root, try checking the repository git tree for any nested extension.json
        try {
            $treeBranch = $ref ?: 'main';
            $treeResponse = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/git/trees/{$treeBranch}?recursive=1");
            if ($treeResponse->successful()) {
                $tree = $treeResponse->json()['tree'] ?? [];
                foreach ($tree as $item) {
                    if (basename($item['path']) === 'extension.json') {
                        $blobResponse = $this->client()->get("{$this->apiBase}/repos/{$owner}/{$repo}/contents/{$item['path']}{$refParam}");
                        if ($blobResponse->successful()) {
                            $blobData = $blobResponse->json();
                            $manifest = json_decode(base64_decode($blobData['content'] ?? ''), true);
                            if (is_array($manifest) && isset($manifest['id'])) {
                                return [
                                    'found' => true,
                                    'path' => $item['path'],
                                    'manifest' => $manifest,
                                ];
                            }
                        }
                    }
                }
            }
        } catch (Exception $e) {
            // Ignore tree search errors
        }

        return [
            'found' => false,
            'manifest' => null,
            'error' => 'extension.json not found in repository. Ensure your extension has a valid extension.json file.',
        ];
    }

    /**
     * Download the repository zipball to a local destination file.
     * Uses cURL to correctly handle GitHub 302 redirects without sending the auth header to codeload.github.com.
     */
    public function downloadZipball(string $owner, string $repo, string $ref, string $destinationPath): void
    {
        $token = $this->getToken();
        $url = "{$this->apiBase}/repos/{$owner}/{$repo}/zipball/{$ref}";

        $fp = fopen($destinationPath, 'w+');
        if (!$fp) {
            throw new Exception("Unable to open destination file for writing: {$destinationPath}");
        }

        $ch = curl_init($url);
        curl_setopt($ch, CURLOPT_TIMEOUT, 120);
        curl_setopt($ch, CURLOPT_FILE, $fp);
        curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
        curl_setopt($ch, CURLOPT_MAXREDIRS, 5);
        curl_setopt($ch, CURLOPT_USERAGENT, 'Pterodactyl-Github-Extension-Manager/1.0');
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);

        // When redirected to AWS S3/codeload.github.com, GitHub signs the S3 URL.
        // Sending the GitHub Authorization header to AWS S3 returns 400 Bad Request.
        // CURLOPT_UNRESTRICTED_AUTH = false ensures auth headers are NOT forwarded to third-party domains.
        curl_setopt($ch, CURLOPT_UNRESTRICTED_AUTH, false);

        $headers = [
            'Accept: application/vnd.github.v3+json',
        ];
        if (!empty($token)) {
            $headers[] = 'Authorization: Bearer ' . $token;
        }
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

        $success = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlError = curl_error($ch);
        curl_close($ch);
        fclose($fp);

        if (!$success || $httpCode < 200 || $httpCode >= 300) {
            if (file_exists($destinationPath)) {
                @unlink($destinationPath);
            }
            throw new Exception("Failed to download repository zip archive from GitHub (HTTP {$httpCode}). {$curlError}");
        }

        if (filesize($destinationPath) < 100) {
            @unlink($destinationPath);
            throw new Exception("Downloaded file is too small or corrupt. Check repository permissions and PAT scopes.");
        }
    }

    /**
     * Scan user and organization repositories to find extensions.
     */
    public function scanUserRepositories(int $page = 1, int $perPage = 50): array
    {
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
                'private' => (bool)$repo['private'],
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
