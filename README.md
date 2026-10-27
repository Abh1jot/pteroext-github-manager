# GitHub Extension Hub & Continuous Auto-Deployer (`pteroext-github-manager`)

An enterprise-grade Pterodactyl v2 extension that allows administrators to centrally manage, 1-click install, auto-detect, and continuously auto-deploy panel extensions directly from public and private GitHub repositories with GitHub Personal Access Token (PAT) authorization and Webhooks.

---

## Key Features

1. **GitHub Integration & PAT Authorization**:
   - Supports both GitHub Classic Personal Access Tokens and Fine-Grained Personal Access Tokens.
   - Authorizes private repositories seamlessly for manifest inspection, git tree scanning, and zipball downloads.
   - Built-in connection verification displaying GitHub username, avatar, public/private repository counts, and remaining API rate limits.

2. **1-Click Extension Installation & Auto-Detection**:
   - Install any extension directly using its repository name (`owner/repo`) or full URL (`https://github.com/owner/repo`).
   - Auto-detects and validates `extension.json` in repository root or nested subdirectories before installing.
   - Live preview card displays extension ID, name, version, author, description, and target branch.
   - Unpacks, verifies manifest, moves files to `extensions/{id}/`, executes database migrations, and flushes panel caches.

3. **Auto-Discovery of Account Repositories**:
   - Scans all repositories belonging to the authenticated user and their organizations.
   - Highlights probable Pterodactyl extensions and displays current status (`Installed` or `Available`).
   - 1-click "Install" directly from the repository catalog without copy-pasting URLs.

4. **Continuous Auto-Deploy on Git Push**:
   - Dedicated webhook endpoint: `/api/public/extensions/github-manager/webhook` and `/api/webhooks/extensions/github`.
   - Cryptographic payload signature verification using HMAC SHA-256 (`X-Hub-Signature-256`).
   - Automatically pulls new commits, deploys files, runs migrations, and clears caches upon receiving a GitHub `push` event.
   - Per-repository auto-deploy toggles.

5. **Management of Installed Extensions**:
   - Discovers all currently installed extensions on the panel.
   - Connect any pre-existing extension to a GitHub upstream repository and branch.
   - Real-time "Check for Updates" compares local installed commit SHA against the upstream repository HEAD.
   - Glowing amber "Update Available" badge with commit summary and 1-click "Update Now".

6. **Deployment Audit Logs**:
   - Detailed history of every installation, manual update, and webhook trigger.
   - Captures timestamp, extension ID, commit hash, commit message, author, execution duration, and full terminal output trace.
   - Modal viewer for inspection and troubleshooting.

---

## Directory Structure

```
pteroext-github-manager/
├── database/
│   └── migrations/
│       └── 2026_10_27_000000_create_github_manager_tables.php
├── dist/
│   ├── client.js
│   ├── github-manager.css
│   └── chunk.AdminGithubManagerScreen.*.js
├── routes/
│   └── admin.php
├── src/
│   ├── GithubManagerProvider.php
│   ├── Http/
│   │   └── Controllers/
│   │       ├── AdminGithubManagerController.php
│   │       └── GithubWebhookController.php
│   ├── Services/
│   │   ├── GithubApiService.php
│   │   ├── ExtensionDeployerService.php
│   │   └── PanelExtensionsService.php
│   └── client/
│       ├── screens/
│       │   └── AdminGithubManagerScreen.tsx
│       ├── index.tsx
│       └── styles.css
├── composer.json
├── extension.json
├── package.json
└── vite.config.mjs
```

---

## Webhook Setup (GitHub)

1. In your GitHub repository, navigate to **Settings** → **Webhooks** → **Add webhook**.
2. **Payload URL**: `https://your-panel-domain.com/api/public/extensions/github-manager/webhook`
3. **Content type**: `application/json`
4. **Secret**: Paste the HMAC secret token from the Webhooks tab in the panel.
5. **Which events**: Select **Just the push event**.
6. Ensure **Active** is checked and click **Add webhook**.

---

## License & Attribution

Developed by Azion for Pterodactyl Panel v2.
MIT License.
