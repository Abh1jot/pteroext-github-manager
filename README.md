# GitHub Extension Hub & Continuous Auto-Deployer (`pteroext-github-manager`)

A Pterodactyl Panel v2 extension that allows root administrators to centrally manage, auto-detect, 1-click install (**including multiple extensions from the same repository across different subdirectory trees and branches**), and continuously auto-deploy panel extensions directly from public and private GitHub repositories.

---

## Key Features

1. **Multi-Tree Monorepo & Multi-Branch Installation**:
   - Install **multiple extensions from the same GitHub repository** simultaneously:
     - **Different subdirectory trees** on the same branch (e.g., `owner/monorepo` → `extensions/alpha` and `extensions/beta`, or `pterodactyl/extensions` → `announcements`, `custom-buttons`, `dark-theme`, `redirect`).
     - **Different branches / refs / tags** in the same repository (e.g., `owner/repo` on branch `ext-a` and branch `ext-b`).
     - **Direct GitHub tree URLs** (e.g., `https://github.com/owner/repo/tree/main/packages/my-ext` or `/blob/.../extension.json`).
   - **Auto-Discovery Tree Picker**: Detecting a multi-extension repository lists every valid `extension.json` discovered across the git tree with install status badges, individual **Install** buttons, and **Select All / Install Selected (N)** batch installation.
   - **Smart Repo Discovery**: Account scanning tracks how many extensions are already installed from each repository and provides a **Browse Trees** button so you can always add more extensions from the same repo.
   - **Branch Selection & API Caching**: Branch autocomplete populated from the GitHub API, and update checks cache the HEAD commit per `repo + branch` so monorepos use a single API call per branch.

2. **GitHub Integration & PAT Authorization**:
   - Supports both GitHub Classic PATs (`repo` scope) and Fine-Grained PATs (`Contents: Read`, `Metadata: Read`).
   - Stored **encrypted at rest** using Laravel `Crypt`.
   - Built-in connection verification showing GitHub username, avatar, public/private repo counts, and remaining API rate limits, plus a **Remove** button to clear a saved token.

3. **Continuous Auto-Deploy on Git Push (Monorepo-Aware)**:
   - Rate-limited webhook endpoints:
     - `/api/public/extensions/github-manager/webhook` (`POST` delivery, `GET` health check)
     - `/api/webhooks/extensions/github` (`POST` delivery, `GET` health check)
   - **Fail-closed HMAC SHA-256 verification** (`X-Hub-Signature-256`): unsigned deliveries or requests when no secret is configured are rejected.
   - **Smart tree filtering**: For monorepos, a single webhook updates **only** the tracked subdirectory trees whose files changed in the push.
   - Built-in **Show/Hide**, **Copy**, and **Regenerate Secret** controls.

4. **Management of Installed Extensions & Safe Updates**:
   - Discovers installed extensions and accurately reads active/disabled state from Pterodactyl's `extensions` table (`identifier` column).
   - Link pre-existing local extensions to a GitHub repo, branch, and optional subdirectory `tree` path.
   - Real-time **Check Updates** with amber **Update Available** badges, 1-click **Update Now**, and safe sequential **Update All**.
   - **Automatic Pre-Update Backups**: When enabled (default `true`), snapshots existing extension files to `storage/app/backups/extensions/` before overwriting, retaining the latest 3 snapshots per extension.

5. **Deployment Audit Logs**:
   - Records timestamp, extension ID, repository branch & tree path, commit hash/message, author, trigger, execution duration, status, and full console trace.
   - Includes a modal trace viewer and **Clear Logs** button.

---

## Security Hardening (v1.1.0)

- **Strict Admin & 2FA Middleware**: All admin routes (including the legacy `/api/admin/extensions/github-manager` alias) run behind Pterodactyl's full `api`, `RequireTwoFactorAuthentication`, `admin-api`, `throttle:api.admin`, and `EnsureExtensionIsAvailable` middleware stack.
- **Fail-Closed Webhooks**: Missing/empty webhook secret rejects requests (`403`); invalid signatures fail `hash_equals` verification; `GET` health checks never leak secrets; endpoints are rate-limited (`throttle:60,1`).
- **Encryption at Rest**: Both `github_pat` and `webhook_secret` are encrypted using Laravel `Crypt::encryptString()` (`enc:` prefix) with graceful reading of legacy plaintext values until re-saved.
- **Zip Slip, Symlink & Zip Bomb Protection**: Every archive entry is validated before extraction (blocks `..`, absolute paths, drive prefixes, null bytes, Unix symlinks, >10,000 entries, and >200 MB uncompressed size) and verified again post-extraction.
- **Path Traversal & CLI Injection Prevention**: Extension IDs are strictly validated against Pterodactyl v2's `^[a-z][a-z0-9-]{0,47}$` pattern (and reserved IDs rejected); GitHub owner/repo names, refs, and subdirectory tree paths are strictly validated; `realpath()` containment is enforced; Artisan commands always use structured argument arrays.
- **HTTPS-Only Zipball Downloads**: Enforces `CURLPROTO_HTTPS` / `CURLPROTO_REDIR_PROTOCOLS`, strips `Authorization` on cross-domain S3/codeload redirects (`CURLOPT_UNRESTRICTED_AUTH = false`), and caps archive downloads at 100 MB.
- **No-Cache Sensitive Responses**: Admin dashboard and secret regeneration responses send `Cache-Control: no-store, private`.
- **Safe URL & CSRF Handling**: Frontend validates external `http(s)` links, sends both `X-CSRF-TOKEN` and `X-XSRF-TOKEN` with `credentials: 'same-origin'`, and falls back safely on non-JSON responses.

---

## Installing Multiple Extensions from the Same Repository

### Option A: Monorepo (Same Branch, Different Subdirectory Trees)
1. Go to **GitHub Extension Hub** → **Install from GitHub**.
2. Enter `owner/monorepo` (or paste `https://github.com/owner/monorepo/tree/main/my-ext`).
3. Leave **Tree / Subdirectory Path** blank and click **Detect Trees & Inspect**.
4. Select one or more discovered extensions using the checkboxes and click **Install Selected (N)** (or click **Install** on any individual card).
5. Each extension is tracked independently by its `(repo_name, branch, repo_path)` tuple and unique `extension_id`.

### Option B: Multi-Branch Repository (Same Repo, Different Branches/Tags)
1. Enter `owner/repo` and specify Branch `ext-one` (then click **Detect Trees & Inspect** → **Install**).
2. Repeat with Branch `ext-two` — both extensions stay installed and independently tracked.

---

## Installation & Upgrade

1. Place this extension in `extensions/github-extension-manager/` on your Pterodactyl v2 panel.
2. Enable it (which runs migrations automatically):
   ```bash
   php artisan p:extension:enable github-extension-manager
   ```
3. **Upgrading from v1.0.0**: Pull/copy the updated files and run migrations to add `repo_path` support (no data is lost):
   ```bash
   php artisan migrate --path=extensions/github-extension-manager/database/migrations --force
   php artisan view:clear && php artisan cache:clear && php artisan route:clear && php artisan config:clear
   ```
4. Re-save your PAT in **Settings & PAT** (and optionally regenerate your webhook secret) to re-encrypt legacy plaintext values at rest.

---

## Webhook Setup (GitHub)

1. In your GitHub repository, navigate to **Settings** → **Webhooks** → **Add webhook**.
2. **Payload URL**: `https://your-panel-domain.com/api/public/extensions/github-manager/webhook`
3. **Content type**: `application/json`
4. **Secret**: Copy the secret token from the **Webhooks & Auto-Deploy** tab in the panel.
5. **Which events**: Select **Just the push event**.
6. Ensure **Active** is checked and click **Add webhook**.

---

## Admin API Endpoints

Mounted at `/api/admin/extensions/github-extension-manager` (and legacy alias `/api/admin/extensions/github-manager`):

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/dashboard` | Fetch connection status, settings, installed extensions, and recent logs |
| `POST` | `/settings` | Save encrypted PAT / clear PAT, default branch, and auto-backup toggle |
| `POST` | `/regenerate-webhook-secret` | Rotate the encrypted HMAC SHA-256 webhook secret |
| `POST` | `/test-connection` | Verify a PAT against the GitHub API |
| `POST` | `/detect-repo` | Scan a repo/branch/tree URL and return all discovered extensions and branches |
| `POST` | `/install-repo` | Install a single extension from a repo, branch, and optional `repo_path` |
| `POST` | `/install-batch` | Install multiple selected `paths[]` from the same repo & branch |
| `POST` | `/update-repo/{id}` | Update a tracked extension from its exact `(repo, branch, repo_path)` |
| `POST` | `/update-all` | Sequentially update all pending (or selected) tracked extensions |
| `POST` | `/check-updates` | Check upstream HEAD commits (cached per `repo + branch`) |
| `POST` | `/link-existing` | Link a local extension to a GitHub repo, branch, and optional `repo_path` |
| `DELETE` | `/unlink-repo/{id}` | Stop tracking a repository without deleting local files |
| `POST` | `/toggle-auto-deploy/{id}` | Enable/disable webhook auto-deploy for a tracked extension |
| `GET` | `/scan-github` | List account repositories with installed extension counts |
| `POST` | `/toggle-extension/{id}` | Enable or disable an installed extension |
| `GET` | `/logs` | Paginated deployment audit logs |
| `DELETE` | `/logs` | Clear deployment audit logs |

---

## Directory Structure

```
pteroext-github-manager/
├── database/
│   └── migrations/
│       ├── 2026_10_27_000000_create_github_manager_tables.php
│       └── 2026_12_25_000001_add_repo_path_to_github_manager_tables.php
├── dist/
│   ├── client.js
│   └── github-manager.css
├── routes/
│   └── admin.php
├── src/
│   ├── GithubManagerProvider.php
│   ├── Http/
│   │   └── Controllers/
│   │       ├── AdminGithubManagerController.php
│   │       └── GithubWebhookController.php
│   ├── Services/
│   │   ├── ExtensionDeployerService.php
│   │   ├── GithubApiService.php
│   │   └── PanelExtensionsService.php
│   └── client/
│       ├── screens/
│       │   └── AdminGithubManagerScreen.tsx
│       ├── index.tsx
│       ├── styles.css
│       └── vite-env.d.ts
├── composer.json
├── extension.json
├── package.json
├── tsconfig.json
└── vite.config.mjs
```

---

## Building from Source

```bash
npm install
npm run build
```

Outputs `dist/client.js` and `dist/github-manager.css` with Pterodactyl runtime modules kept external.

---

## License & Attribution

Developed by Azion for Pterodactyl Panel v2.
MIT License.
