import React, { useState, useEffect, useCallback } from 'react';
import { toast } from '@pterodactyl/sdk';

interface ExtensionItem {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    icon: string;
    installed_path: string;
    is_tracked: boolean;
    repo_id?: number | null;
    repo_name?: string | null;
    branch?: string;
    repo_path?: string;
    current_commit?: string | null;
    current_commit_message?: string | null;
    latest_commit?: string | null;
    latest_commit_message?: string | null;
    latest_commit_author?: string | null;
    is_private?: boolean;
    auto_deploy?: boolean;
    status: string;
    has_update?: boolean;
    last_deploy_at?: string | null;
    last_sync_at?: string | null;
    last_error?: string | null;
    is_enabled?: boolean;
}

interface DeployLogItem {
    id: number;
    extension_id: string;
    repo_name?: string | null;
    branch?: string | null;
    repo_path?: string | null;
    commit_hash?: string | null;
    commit_message?: string | null;
    author?: string | null;
    trigger: string;
    status: string;
    output?: string | null;
    duration_ms?: number | null;
    created_at: string;
}

interface GithubUser {
    login: string;
    name: string;
    avatar_url: string;
    html_url: string;
    public_repos: number;
    total_private_repos: number;
}

interface RateLimitInfo {
    remaining: number | null;
    limit: number | null;
}

interface ScannedRepo {
    id: number;
    name: string;
    full_name: string;
    owner: string;
    private: boolean;
    default_branch: string;
    description: string;
    html_url: string;
    updated_at: string;
    is_probable_extension: boolean;
    is_installed: boolean;
    installed_count?: number;
    installed_extensions?: Array<{ id: string; name: string; branch: string; repo_path: string }>;
    installed_extension_id?: string | null;
}

interface DetectedExtensionEntry {
    path: string;
    repo_path: string;
    valid: boolean;
    error?: string | null;
    is_installed?: boolean;
    installed_version?: string | null;
    installed_repo_name?: string | null;
    installed_branch?: string | null;
    installed_repo_path?: string;
    same_source?: boolean;
    manifest: {
        id: string;
        name?: string;
        version?: string;
        description?: string;
        author?: string;
    };
}

interface BranchEntry {
    name: string;
    sha: string;
    protected: boolean;
}

const API_BASE = '/api/admin/extensions/github-extension-manager';
const API_FALLBACK = '/api/admin/extensions/github-manager';

function safeExternalUrl(url?: string | null): string {
    if (!url) return '#';
    try {
        const parsed = new URL(url, window.location.origin);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.href;
        }
    } catch {
        // Ignore malformed URLs
    }
    return '#';
}

function buildGithubTreeUrl(repoName?: string | null, branch?: string | null, repoPath?: string | null): string {
    if (!repoName) return '#';
    const base = `https://github.com/${repoName}`;
    if (!branch && !repoPath) return safeExternalUrl(base);
    const encodedBranch = (branch || 'main').split('/').map(encodeURIComponent).join('/');
    if (!repoPath) return safeExternalUrl(`${base}/tree/${encodedBranch}`);
    const encodedPath = repoPath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    return safeExternalUrl(`${base}/tree/${encodedBranch}/${encodedPath}`);
}

export default function AdminGithubManagerScreen() {
    const isRootAdmin = Boolean(
        typeof window !== 'undefined' && (
            (window as any).PterodactylUser?.root_admin === true ||
            (window as any).PterodactylUser?.root_admin === 1 ||
            (window as any).PterodactylUser?.admin === true ||
            (window as any).store?.getState?.()?.user?.data?.rootAdmin === true
        )
    );

    const [activeTab, setActiveTab] = useState<'installed' | 'install' | 'discover' | 'webhooks' | 'logs' | 'settings'>('installed');
    const [loading, setLoading] = useState(true);
    const [extensions, setExtensions] = useState<ExtensionItem[]>([]);
    const [recentLogs, setRecentLogs] = useState<DeployLogItem[]>([]);
    const [githubUser, setGithubUser] = useState<GithubUser | null>(null);
    const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);
    const [githubConfigured, setGithubConfigured] = useState(false);
    const [maskedPat, setMaskedPat] = useState('');
    const [webhookUrl, setWebhookUrl] = useState('');
    const [webhookSecret, setWebhookSecret] = useState('');
    const [showWebhookSecret, setShowWebhookSecret] = useState(false);
    const [regeneratingSecret, setRegeneratingSecret] = useState(false);

    // Action states
    const [checkingUpdates, setCheckingUpdates] = useState(false);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [updatingAll, setUpdatingAll] = useState(false);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const [clearingLogs, setClearingLogs] = useState(false);
    const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; currentName: string }>({ current: 0, total: 0, currentName: '' });

    // Install Tab State (multi-tree aware)
    const [installRepoInput, setInstallRepoInput] = useState('');
    const [installBranchInput, setInstallBranchInput] = useState('');
    const [installPathInput, setInstallPathInput] = useState('');
    const [installAutoDeploy, setInstallAutoDeploy] = useState(true);
    const [detecting, setDetecting] = useState(false);
    const [detectedData, setDetectedData] = useState<any>(null);
    const [selectedTreePaths, setSelectedTreePaths] = useState<string[]>([]);
    const [installing, setInstalling] = useState(false);
    const [installingPath, setInstallingPath] = useState<string | null>(null);

    // Discover Tab State
    const [scanning, setScanning] = useState(false);
    const [scannedRepos, setScannedRepos] = useState<ScannedRepo[]>([]);

    // Settings Tab State
    const [patInput, setPatInput] = useState('');
    const [showPat, setShowPat] = useState(false);
    const [defaultBranchInput, setDefaultBranchInput] = useState('main');
    const [autoBackup, setAutoBackup] = useState(true);
    const [verifyingPat, setVerifyingPat] = useState(false);
    const [savingSettings, setSavingSettings] = useState(false);
    const [clearingPat, setClearingPat] = useState(false);

    // Modals
    const [consoleModalOpen, setConsoleModalOpen] = useState(false);
    const [consoleTitle, setConsoleTitle] = useState('');
    const [consoleOutput, setConsoleOutput] = useState('');

    const [linkModalOpen, setLinkModalOpen] = useState(false);
    const [linkTargetExt, setLinkTargetExt] = useState<ExtensionItem | null>(null);
    const [linkRepoInput, setLinkRepoInput] = useState('');
    const [linkBranchInput, setLinkBranchInput] = useState('');
    const [linkPathInput, setLinkPathInput] = useState('');
    const [linkAutoDeploy, setLinkAutoDeploy] = useState(true);
    const [linking, setLinking] = useState(false);

    const [copiedWebhook, setCopiedWebhook] = useState(false);
    const [copiedSecret, setCopiedSecret] = useState(false);

    const getCsrfHeaders = (): Record<string, string> => {
        const headers: Record<string, string> = {};
        if (typeof document === 'undefined') return headers;
        const meta = document.querySelector('meta[name="csrf-token"]');
        const metaToken = meta?.getAttribute('content');
        if (metaToken) {
            headers['X-CSRF-TOKEN'] = metaToken;
        }
        const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
        if (match) {
            try {
                headers['X-XSRF-TOKEN'] = decodeURIComponent(match[1]);
            } catch {
                headers['X-XSRF-TOKEN'] = match[1];
            }
        }
        return headers;
    };

    const apiFetch = useCallback(async (endpoint: string, options: RequestInit = {}) => {
        const buildHeaders = (): Record<string, string> => ({
            'Accept': 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...getCsrfHeaders(),
            ...((options.headers as Record<string, string>) || {}),
        });

        let res = await fetch(`${API_BASE}${endpoint}`, {
            credentials: 'same-origin',
            ...options,
            headers: buildHeaders(),
        });

        if (res.status === 404) {
            res = await fetch(`${API_FALLBACK}${endpoint}`, {
                credentials: 'same-origin',
                ...options,
                headers: buildHeaders(),
            });
        }

        const text = await res.text();
        let data: any = null;
        try {
            data = text ? JSON.parse(text) : {};
        } catch {
            data = {
                success: false,
                error: res.ok ? 'Unexpected non-JSON response from server.' : `Server error (HTTP ${res.status}).`,
            };
        }

        return { ok: res.ok, status: res.status, data };
    }, []);

    const fetchDashboard = useCallback(async () => {
        try {
            setLoading(true);
            const { ok, data } = await apiFetch('/dashboard');
            if (ok && data) {
                setExtensions(data.extensions || []);
                setRecentLogs(data.recent_logs || []);
                setGithubConfigured(Boolean(data.github_configured));
                setGithubUser(data.github_user || null);
                setRateLimit(data.rate_limit || null);
                setMaskedPat(data.masked_pat || '');
                setWebhookUrl(data.webhook_url || '');
                setWebhookSecret(data.webhook_secret || '');
                if (data.default_branch) {
                    setDefaultBranchInput(data.default_branch);
                }
                if (typeof data.auto_backup === 'boolean') {
                    setAutoBackup(data.auto_backup);
                }
            }
        } catch (e: any) {
            console.error('[GithubManager] Dashboard fetch failed:', e);
        } finally {
            setLoading(false);
        }
    }, [apiFetch]);

    useEffect(() => {
        fetchDashboard();
    }, [fetchDashboard]);

    // Detect Repo & All Trees Before Install
    const runDetectRepo = useCallback(async (repo: string, branch: string, repoPath: string) => {
        if (!repo.trim()) {
            toast.error('Please enter a GitHub repository (e.g. owner/repo or a /tree/branch/path URL).');
            return;
        }

        try {
            setDetecting(true);
            setDetectedData(null);
            setSelectedTreePaths([]);

            const { ok, data } = await apiFetch('/detect-repo', {
                method: 'POST',
                body: JSON.stringify({
                    repo: repo.trim(),
                    branch: branch.trim() || undefined,
                    repo_path: repoPath.trim() || undefined,
                }),
            });

            if (ok && data.success) {
                setDetectedData(data);
                if (data.branch) {
                    setInstallBranchInput(data.branch);
                }
                if (typeof data.repo_path === 'string' && data.repo_path !== '') {
                    setInstallPathInput(data.repo_path);
                }

                const entries: DetectedExtensionEntry[] = data.detection?.extensions || [];
                const validNotInstalled = entries
                    .filter((e) => e.valid && !e.same_source)
                    .map((e) => e.repo_path);
                setSelectedTreePaths(validNotInstalled);

                if (entries.length > 1) {
                    toast.success(`Found ${entries.length} extensions across trees in ${data.repo?.full_name || repo}!`);
                } else if (data.detection?.found) {
                    toast.success('Extension repository detected and validated!');
                } else {
                    toast.warning(data.detection?.error || 'No valid extension.json detected.');
                }
            } else {
                toast.error(data.error || 'Failed to detect extension in repository.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error probing repository.');
        } finally {
            setDetecting(false);
        }
    }, [apiFetch]);

    // 1-Click Check Updates
    const handleCheckAllUpdates = async () => {
        try {
            setCheckingUpdates(true);
            const { ok, data } = await apiFetch('/check-updates', { method: 'POST' });
            if (ok && data.success) {
                toast.success(`Check complete! Found ${data.updates_found} update(s) across ${data.total_checked} tracked extension(s).`);
                fetchDashboard();
            } else {
                toast.error(data.error || 'Failed to check updates.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error checking for updates.');
        } finally {
            setCheckingUpdates(false);
        }
    };

    // 1-Click Update Single Extension
    const handleUpdateExtension = async (ext: ExtensionItem) => {
        if (!ext.repo_id) return;
        try {
            setUpdatingId(ext.id);
            const { ok, data } = await apiFetch(`/update-repo/${ext.repo_id}`, { method: 'POST' });
            if (ok && data.success) {
                toast.success(`Extension '${ext.name}' updated successfully!`);
                if (data.deployment?.output) {
                    setConsoleTitle(`Deployment Output: ${ext.name}`);
                    setConsoleOutput(data.deployment.output);
                    setConsoleModalOpen(true);
                }
                fetchDashboard();
            } else {
                toast.error(data.error || 'Update failed.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Network error while updating extension.');
        } finally {
            setUpdatingId(null);
        }
    };

    // Safe sequential batch update of all extensions with updates available
    const handleUpdateAllExtensions = async () => {
        const toUpdate = extensions.filter((e) => e.has_update && e.repo_id);
        if (toUpdate.length === 0) {
            toast.info('No extensions currently have updates pending.');
            return;
        }

        const confirmed = window.confirm(
            `Safe Batch Update: Are you sure you want to update all ${toUpdate.length} extensions sequentially?\n\nThis will back up existing files (if enabled), download the latest commits, execute database migrations, sync public assets, and flush panel caches cleanly one by one.`
        );
        if (!confirmed) return;

        setUpdatingAll(true);
        setBatchProgress({ current: 0, total: toUpdate.length, currentName: 'Initializing...' });

        let successCount = 0;
        let failCount = 0;
        const failedNames: string[] = [];
        const logs: string[] = [
            `[${new Date().toLocaleTimeString()}] Starting sequential batch update of ${toUpdate.length} extensions...`,
            '--------------------------------------------------------------------------------',
        ];

        for (let i = 0; i < toUpdate.length; i++) {
            const ext = toUpdate[i];
            setBatchProgress({ current: i + 1, total: toUpdate.length, currentName: ext.name });
            setUpdatingId(ext.id);

            try {
                const { ok, status, data } = await apiFetch(`/update-repo/${ext.repo_id}`, { method: 'POST' });
                if (ok && data.success) {
                    successCount++;
                    const sha = data.deployment?.commit ? data.deployment.commit.slice(0, 7) : 'latest';
                    const treeLabel = ext.repo_path ? ` [tree: ${ext.repo_path}]` : '';
                    logs.push(`✓ [${i + 1}/${toUpdate.length}] ${ext.name}${treeLabel} (commit: ${sha}) -> Successfully updated!`);
                } else {
                    failCount++;
                    failedNames.push(ext.name);
                    logs.push(`✗ [${i + 1}/${toUpdate.length}] ${ext.name} -> Failed: ${data.error || 'HTTP ' + status}`);
                }
            } catch (err: any) {
                failCount++;
                failedNames.push(ext.name);
                logs.push(`✗ [${i + 1}/${toUpdate.length}] ${ext.name} -> Error: ${err.message || 'Network error'}`);
            }
        }

        logs.push('--------------------------------------------------------------------------------');
        logs.push(`[${new Date().toLocaleTimeString()}] Batch update completed: ${successCount} succeeded, ${failCount} failed.`);

        setUpdatingId(null);
        setUpdatingAll(false);
        setBatchProgress({ current: 0, total: 0, currentName: '' });

        await fetchDashboard();

        if (failCount === 0) {
            toast.success(`All ${successCount} extensions were successfully updated!`);
        } else {
            toast.warning(`Batch completed: ${successCount} updated, ${failCount} failed (${failedNames.join(', ')}).`);
        }

        setConsoleTitle(`Batch Update Report (${successCount}/${toUpdate.length} Succeeded)`);
        setConsoleOutput(logs.join('\n'));
        setConsoleModalOpen(true);
    };

    // Toggle Auto Deploy
    const handleToggleAutoDeploy = async (ext: ExtensionItem) => {
        if (!ext.repo_id) return;
        try {
            const { ok, data } = await apiFetch(`/toggle-auto-deploy/${ext.repo_id}`, { method: 'POST' });
            if (ok && data.success) {
                toast.success(data.message);
                setExtensions((prev) => prev.map((item) => item.id === ext.id ? { ...item, auto_deploy: data.auto_deploy } : item));
            } else {
                toast.error(data.error || 'Failed to toggle auto-deploy.');
            }
        } catch {
            toast.error('Failed to toggle auto-deploy.');
        }
    };

    // Unlink Repo
    const handleUnlink = async (ext: ExtensionItem) => {
        if (!ext.repo_id) return;
        if (!window.confirm(`Are you sure you want to stop tracking '${ext.name}' on GitHub? Existing extension files will NOT be deleted.`)) return;

        try {
            const { ok, data } = await apiFetch(`/unlink-repo/${ext.repo_id}`, { method: 'DELETE' });
            if (ok && data.success) {
                toast.success(`Unlinked repository for '${ext.name}'.`);
                fetchDashboard();
            } else {
                toast.error(data.error || 'Failed to unlink repository.');
            }
        } catch {
            toast.error('Failed to unlink repository.');
        }
    };

    // Toggle Extension State (Enable / Disable)
    const handleToggleExtension = async (ext: ExtensionItem) => {
        const willEnable = ext.is_enabled === false;
        try {
            setTogglingId(ext.id);
            const { ok, data } = await apiFetch(`/toggle-extension/${encodeURIComponent(ext.id)}`, {
                method: 'POST',
                body: JSON.stringify({ enabled: willEnable }),
            });
            if (ok && data.success) {
                toast.success(data.message || `Extension '${ext.name}' ${willEnable ? 'enabled' : 'disabled'}.`);
                setExtensions((prev) => prev.map((e) => e.id === ext.id ? { ...e, is_enabled: willEnable } : e));
                if (data.output && Array.isArray(data.output)) {
                    setConsoleTitle(`${willEnable ? 'Enable' : 'Disable'} Output: ${ext.name}`);
                    setConsoleOutput(data.output.join('\n'));
                }
            } else {
                toast.error(data.error || 'Failed to toggle extension.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error toggling extension.');
        } finally {
            setTogglingId(null);
        }
    };

    // Install single extension (optionally targeting a specific tree path)
    const handleInstallRepo = async (overrideRepoPath?: string, stayOnTab = false) => {
        if (!installRepoInput.trim()) return;
        const targetPath = overrideRepoPath !== undefined ? overrideRepoPath : installPathInput.trim();

        try {
            setInstalling(true);
            setInstallingPath(targetPath);
            const { ok, data } = await apiFetch('/install-repo', {
                method: 'POST',
                body: JSON.stringify({
                    repo: installRepoInput.trim(),
                    branch: installBranchInput.trim() || undefined,
                    repo_path: targetPath || undefined,
                    auto_deploy: installAutoDeploy,
                }),
            });
            if (ok && data.success) {
                toast.success(data.message || 'Extension installed successfully!');
                if (data.deployment?.output) {
                    setConsoleTitle(`Installation Output: ${data.deployment.extension_name}`);
                    setConsoleOutput(data.deployment.output);
                    setConsoleModalOpen(true);
                }
                await fetchDashboard();
                if (stayOnTab) {
                    // Refresh detection state so newly installed tree is marked as Installed
                    await runDetectRepo(installRepoInput, installBranchInput, '');
                } else {
                    setInstallRepoInput('');
                    setInstallPathInput('');
                    setDetectedData(null);
                    setSelectedTreePaths([]);
                    setActiveTab('installed');
                }
            } else {
                toast.error(data.error || 'Installation failed.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error during installation.');
        } finally {
            setInstalling(false);
            setInstallingPath(null);
        }
    };

    // Batch install multiple selected trees from the same repo & branch
    const handleInstallSelectedTrees = async () => {
        if (!installRepoInput.trim() || selectedTreePaths.length === 0) return;

        try {
            setInstalling(true);
            const { ok, data } = await apiFetch('/install-batch', {
                method: 'POST',
                body: JSON.stringify({
                    repo: installRepoInput.trim(),
                    branch: installBranchInput.trim() || undefined,
                    auto_deploy: installAutoDeploy,
                    paths: selectedTreePaths,
                }),
            });

            const installedList: any[] = data.installed || [];
            const failedList: any[] = data.failed || [];
            const lines: string[] = [
                `Multi-tree install from ${installRepoInput.trim()} (branch: ${installBranchInput.trim() || 'default'})`,
                '--------------------------------------------------------------------------------',
                ...installedList.map((d) => `✓ ${d.extension_name} (${d.extension_id}) [tree: ${d.repo_path || '/'}] -> Installed!`),
                ...failedList.map((f) => `✗ [tree: ${f.repo_path || '/'}] -> Failed: ${f.error}`),
            ];

            setConsoleTitle(`Multi-Tree Install Report (${installedList.length} Installed, ${failedList.length} Failed)`);
            setConsoleOutput(lines.join('\n'));
            setConsoleModalOpen(true);

            if (ok && data.success) {
                toast.success(data.message || `Installed ${installedList.length} extension(s)!`);
            } else if (installedList.length > 0) {
                toast.warning(data.message || `Installed ${installedList.length}, failed ${failedList.length}.`);
            } else {
                toast.error(data.error || data.message || 'Multi-tree installation failed.');
            }

            await fetchDashboard();
            await runDetectRepo(installRepoInput, installBranchInput, '');
        } catch (e: any) {
            toast.error(e.message || 'Error during multi-tree installation.');
        } finally {
            setInstalling(false);
        }
    };

    // Discover & Scan GitHub
    const handleScanGithub = async () => {
        try {
            setScanning(true);
            const { ok, data } = await apiFetch('/scan-github');
            if (ok && data.success) {
                setScannedRepos(data.repositories || []);
                toast.success(`Found ${data.repositories?.length || 0} repositories in your GitHub account.`);
            } else {
                toast.error(data.error || 'Failed to scan GitHub account.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error scanning repositories.');
        } finally {
            setScanning(false);
        }
    };

    // Link Existing Extension Modal Submit
    const handleLinkExisting = async () => {
        if (!linkTargetExt || !linkRepoInput.trim()) return;

        try {
            setLinking(true);
            const { ok, data } = await apiFetch('/link-existing', {
                method: 'POST',
                body: JSON.stringify({
                    extension_id: linkTargetExt.id,
                    repo: linkRepoInput.trim(),
                    branch: linkBranchInput.trim() || undefined,
                    repo_path: linkPathInput.trim() || undefined,
                    auto_deploy: linkAutoDeploy,
                }),
            });
            if (ok && data.success) {
                toast.success(data.message);
                setLinkModalOpen(false);
                setLinkRepoInput('');
                setLinkBranchInput('');
                setLinkPathInput('');
                fetchDashboard();
            } else {
                toast.error(data.error || 'Failed to link repository.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error linking extension.');
        } finally {
            setLinking(false);
        }
    };

    // Clear Deployment Logs
    const handleClearLogs = async () => {
        if (!window.confirm('Clear all deployment audit logs? This action cannot be undone.')) return;
        try {
            setClearingLogs(true);
            const { ok, data } = await apiFetch('/logs', { method: 'DELETE' });
            if (ok && data.success) {
                setRecentLogs([]);
                toast.success(data.message || 'Logs cleared.');
            } else {
                toast.error(data.error || 'Failed to clear logs.');
            }
        } catch {
            toast.error('Error clearing logs.');
        } finally {
            setClearingLogs(false);
        }
    };

    // Regenerate Webhook Secret
    const handleRegenerateSecret = async () => {
        if (!window.confirm('Generate a new webhook secret? Existing GitHub webhooks will stop authenticating until you update their secret.')) return;
        try {
            setRegeneratingSecret(true);
            const { ok, data } = await apiFetch('/regenerate-webhook-secret', { method: 'POST' });
            if (ok && data.success) {
                setWebhookSecret(data.webhook_secret || '');
                setShowWebhookSecret(true);
                toast.success(data.message || 'New webhook secret generated.');
            } else {
                toast.error(data.error || 'Failed to regenerate secret.');
            }
        } catch {
            toast.error('Error regenerating webhook secret.');
        } finally {
            setRegeneratingSecret(false);
        }
    };

    // Save Settings
    const handleSaveSettings = async () => {
        try {
            setSavingSettings(true);
            const { ok, data } = await apiFetch('/settings', {
                method: 'POST',
                body: JSON.stringify({
                    github_pat: patInput.trim() || undefined,
                    default_branch: defaultBranchInput.trim() || undefined,
                    auto_backup: autoBackup,
                }),
            });
            if (ok && data.success) {
                toast.success(data.message || 'Settings saved successfully!');
                setPatInput('');
                fetchDashboard();
            } else {
                toast.error(data.error || 'Failed to save settings.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Network error while saving settings.');
        } finally {
            setSavingSettings(false);
        }
    };

    // Clear stored PAT
    const handleClearPat = async () => {
        if (!window.confirm('Remove the stored GitHub Personal Access Token? Private repositories will no longer be accessible.')) return;
        try {
            setClearingPat(true);
            const { ok, data } = await apiFetch('/settings', {
                method: 'POST',
                body: JSON.stringify({ clear_pat: true }),
            });
            if (ok && data.success) {
                setPatInput('');
                setMaskedPat('');
                setGithubUser(null);
                setGithubConfigured(false);
                toast.success('Stored GitHub token removed.');
                fetchDashboard();
            } else {
                toast.error(data.error || 'Failed to remove token.');
            }
        } catch {
            toast.error('Network error while removing token.');
        } finally {
            setClearingPat(false);
        }
    };

    // Test PAT connection
    const handleVerifyPat = async () => {
        try {
            setVerifyingPat(true);
            const { ok, data } = await apiFetch('/test-connection', {
                method: 'POST',
                body: JSON.stringify({
                    github_pat: patInput.trim() || undefined,
                }),
            });
            if (ok && data.success) {
                toast.success(`Connected to GitHub successfully as @${data.user?.login}!`);
                setGithubUser(data.user);
                setRateLimit(data.rate_limit || null);
                setGithubConfigured(true);
            } else {
                toast.error(data.error || 'Authentication failed. Check your token.');
            }
        } catch (e: any) {
            toast.error(e.message || 'Error verifying token.');
        } finally {
            setVerifyingPat(false);
        }
    };

    const copyToClipboard = async (text: string, type: 'webhook' | 'secret') => {
        if (!text) return;
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            if (type === 'webhook') {
                setCopiedWebhook(true);
                setTimeout(() => setCopiedWebhook(false), 2000);
            } else {
                setCopiedSecret(true);
                setTimeout(() => setCopiedSecret(false), 2000);
            }
            toast.success('Copied to clipboard!');
        } catch {
            toast.error('Unable to copy automatically. Please select and copy manually.');
        }
    };

    const toggleTreeSelection = (repoPath: string) => {
        setSelectedTreePaths((prev) =>
            prev.includes(repoPath) ? prev.filter((p) => p !== repoPath) : [...prev, repoPath]
        );
    };

    if (!isRootAdmin) {
        return (
            <div className="pgh-container">
                <div className="pgh-card" style={{ textAlign: 'center', padding: '40px' }}>
                    <div style={{ color: '#ef4444', marginBottom: 12 }}>
                        <svg width="48" height="48" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                    <h3 className="pgh-title">Access Restricted</h3>
                    <p className="pgh-subtitle">You must be a root administrator to manage panel extensions and GitHub continuous deployment.</p>
                </div>
            </div>
        );
    }

    const updatesCount = extensions.filter((e) => e.has_update).length;
    const detectedEntries: DetectedExtensionEntry[] = detectedData?.detection?.extensions || [];
    const detectedBranches: BranchEntry[] = detectedData?.branches || [];
    const selectableEntries = detectedEntries.filter((e) => e.valid);

    return (
        <div className="pgh-container">
            {/* Header */}
            <div className="pgh-header">
                <div className="pgh-title-group">
                    <div className="pgh-icon-badge">
                        <svg fill="currentColor" viewBox="0 0 24 24">
                            <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                        </svg>
                    </div>
                    <div>
                        <h1 className="pgh-title">GitHub Extension Hub</h1>
                        <p className="pgh-subtitle">Manage, install multiple extensions across trees &amp; branches, and auto-deploy directly from GitHub.</p>
                    </div>
                </div>

                <div className="pgh-header-actions">
                    {githubUser ? (
                        <div className="pgh-user-pill">
                            {githubUser.avatar_url && (
                                <img src={safeExternalUrl(githubUser.avatar_url)} alt={githubUser.login} className="pgh-user-avatar" />
                            )}
                            <span>@{githubUser.login}</span>
                            {rateLimit?.remaining !== null && rateLimit?.remaining !== undefined && (
                                <span className="pgh-rate-pill" title="GitHub API rate limit remaining">
                                    {rateLimit.remaining}/{rateLimit.limit ?? '?'}
                                </span>
                            )}
                            <span className="pgh-badge pgh-badge-green" style={{ fontSize: 10 }}>Connected</span>
                        </div>
                    ) : (
                        <button
                            className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                            onClick={() => setActiveTab('settings')}
                        >
                            <span className="pgh-badge pgh-badge-amber">PAT Required</span>
                            Configure Token
                        </button>
                    )}

                    {updatesCount > 0 && (
                        <button
                            className="pgh-btn pgh-btn-primary"
                            onClick={handleUpdateAllExtensions}
                            disabled={updatingAll || checkingUpdates}
                        >
                            {updatingAll ? (
                                <>
                                    <span className="pgh-spinner" style={{ width: 14, height: 14 }} />
                                    <span>Updating ({batchProgress.current}/{batchProgress.total})...</span>
                                </>
                            ) : (
                                <>
                                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                    </svg>
                                    <span>Update All ({updatesCount})</span>
                                </>
                            )}
                        </button>
                    )}

                    <button
                        className="pgh-btn pgh-btn-primary"
                        onClick={handleCheckAllUpdates}
                        disabled={checkingUpdates || updatingAll}
                    >
                        {checkingUpdates ? <span className="pgh-spinner" /> : (
                            <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                        )}
                        Check Updates
                    </button>
                </div>
            </div>

            {/* Counter Stats Grid */}
            <div className="pgh-stats-grid">
                <div className="pgh-stat-card">
                    <div>
                        <p className="pgh-stat-label">Total Installed</p>
                        <p className="pgh-stat-value">{extensions.length}</p>
                    </div>
                    <div className="pgh-stat-icon-wrap pgh-icon-blue">
                        <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                        </svg>
                    </div>
                </div>

                <div className="pgh-stat-card">
                    <div>
                        <p className="pgh-stat-label">Tracked on GitHub</p>
                        <p className="pgh-stat-value">{extensions.filter((e) => e.is_tracked).length}</p>
                    </div>
                    <div className="pgh-stat-icon-wrap pgh-icon-purple">
                        <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                        </svg>
                    </div>
                </div>

                <div className="pgh-stat-card">
                    <div>
                        <p className="pgh-stat-label">Updates Available</p>
                        <p className="pgh-stat-value" style={{ color: updatesCount > 0 ? '#f59e0b' : 'var(--pgh-text)' }}>
                            {updatesCount}
                        </p>
                    </div>
                    <div className="pgh-stat-icon-wrap pgh-icon-amber">
                        <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                        </svg>
                    </div>
                </div>

                <div className="pgh-stat-card">
                    <div>
                        <p className="pgh-stat-label">Auto-Deploy Active</p>
                        <p className="pgh-stat-value">{extensions.filter((e) => e.auto_deploy).length}</p>
                    </div>
                    <div className="pgh-stat-icon-wrap pgh-icon-green">
                        <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="pgh-tabs">
                <button
                    className={`pgh-tab-btn ${activeTab === 'installed' ? 'active' : ''}`}
                    onClick={() => setActiveTab('installed')}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                    Installed &amp; Tracked
                    <span className="pgh-tab-badge">{extensions.length}</span>
                    {updatesCount > 0 && <span className="pgh-tab-badge badge-amber">{updatesCount} Update</span>}
                </button>

                <button
                    className={`pgh-tab-btn ${activeTab === 'install' ? 'active' : ''}`}
                    onClick={() => setActiveTab('install')}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Install from GitHub
                </button>

                <button
                    className={`pgh-tab-btn ${activeTab === 'discover' ? 'active' : ''}`}
                    onClick={() => {
                        setActiveTab('discover');
                        if (scannedRepos.length === 0 && githubConfigured) handleScanGithub();
                    }}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    Auto-Discover Repos
                </button>

                <button
                    className={`pgh-tab-btn ${activeTab === 'webhooks' ? 'active' : ''}`}
                    onClick={() => setActiveTab('webhooks')}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    Webhooks &amp; Auto-Deploy
                </button>

                <button
                    className={`pgh-tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
                    onClick={() => setActiveTab('logs')}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    Deployment Logs
                </button>

                <button
                    className={`pgh-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
                    onClick={() => setActiveTab('settings')}
                >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Settings &amp; PAT
                </button>
            </div>

            {/* TAB 1: INSTALLED & TRACKED EXTENSIONS */}
            {activeTab === 'installed' && (
                <div>
                    {loading ? (
                        <div style={{ textAlign: 'center', padding: '60px' }}>
                            <span className="pgh-spinner" style={{ width: 32, height: 32 }} />
                            <p className="pgh-subtitle" style={{ marginTop: 12 }}>Loading installed extensions...</p>
                        </div>
                    ) : extensions.length === 0 ? (
                        <div className="pgh-card" style={{ textAlign: 'center', padding: '60px' }}>
                            <h3 className="pgh-card-title" style={{ justifyContent: 'center' }}>No Extensions Found</h3>
                            <p className="pgh-card-desc">No extensions are currently installed on this panel. Use the Install tab to add your first extension from GitHub.</p>
                            <button
                                className="pgh-btn pgh-btn-primary"
                                style={{ marginTop: 18 }}
                                onClick={() => setActiveTab('install')}
                            >
                                Install from GitHub
                            </button>
                        </div>
                    ) : (
                        <>
                            {updatesCount > 0 && (
                                <div className="pgh-batch-banner">
                                    <div className="pgh-batch-banner-left">
                                        <div className="pgh-batch-icon">
                                            <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                            </svg>
                                        </div>
                                        <div>
                                            <div className="pgh-batch-title-row">
                                                <h4 className="pgh-batch-title">
                                                    {updatesCount} Extension {updatesCount === 1 ? 'Update' : 'Updates'} Available
                                                </h4>
                                                <span className="pgh-batch-tag">Ready to Deploy</span>
                                            </div>
                                            <p className="pgh-batch-desc">
                                                {updatingAll
                                                    ? `Safely updating (${batchProgress.current}/${batchProgress.total}): ${batchProgress.currentName}...`
                                                    : `There are ${updatesCount} extensions with pending upstream commits. You can safely deploy all of them sequentially in one click.`}
                                            </p>
                                            {updatingAll && (
                                                <div className="pgh-batch-progress-bar">
                                                    <div
                                                        className="pgh-batch-progress-fill"
                                                        style={{ width: `${batchProgress.total > 0 ? (batchProgress.current / batchProgress.total) * 100 : 0}%` }}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <button
                                            className="pgh-btn-batch-update"
                                            onClick={handleUpdateAllExtensions}
                                            disabled={updatingAll || checkingUpdates}
                                        >
                                            {updatingAll ? (
                                                <>
                                                    <span className="pgh-spinner" style={{ width: 14, height: 14 }} />
                                                    <span>Updating ({batchProgress.current}/{batchProgress.total})...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                                    </svg>
                                                    <span>Update All ({updatesCount}) Safely</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div className="pgh-ext-grid">
                                {extensions.map((ext) => {
                                    const isUpdating = updatingId === ext.id;
                                    const treeUrl = buildGithubTreeUrl(ext.repo_name, ext.branch, ext.repo_path);
                                    return (
                                        <div
                                            key={ext.id}
                                            className={`pgh-ext-card ${ext.has_update ? 'has-update-glow' : ''}`}
                                        >
                                            <div>
                                                <div className="pgh-ext-top">
                                                    <div className="pgh-ext-icon">
                                                        <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                                        </svg>
                                                    </div>
                                                    <div className="pgh-ext-meta">
                                                        <div className="pgh-ext-name-row">
                                                            <h3 className="pgh-ext-name">{ext.name}</h3>
                                                            <span className="pgh-badge pgh-badge-muted">v{ext.version}</span>
                                                            <span className={`pgh-badge ${ext.is_enabled !== false ? 'pgh-badge-green' : 'pgh-badge-amber'}`}>
                                                                {ext.is_enabled !== false ? 'Active' : 'Disabled'}
                                                            </span>
                                                            {ext.is_tracked ? (
                                                                <span className="pgh-badge pgh-badge-blue">Tracked</span>
                                                            ) : (
                                                                <span className="pgh-badge pgh-badge-muted">Local Only</span>
                                                            )}
                                                        </div>
                                                        <p className="pgh-ext-desc">{ext.description || 'No description provided.'}</p>
                                                    </div>
                                                </div>

                                                {ext.is_tracked ? (
                                                    <div className="pgh-tracking-box">
                                                        <div className="pgh-tracking-row">
                                                            <span style={{ color: 'var(--pgh-text-dim)' }}>Repository:</span>
                                                            <a
                                                                href={treeUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="pgh-repo-link"
                                                            >
                                                                {ext.is_private && (
                                                                    <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                                                    </svg>
                                                                )}
                                                                {ext.repo_name}
                                                                <span className="pgh-badge pgh-badge-muted" style={{ fontSize: 10 }}>{ext.branch || 'main'}</span>
                                                                {ext.repo_path && (
                                                                    <span className="pgh-badge pgh-badge-purple" style={{ fontSize: 10 }}>
                                                                        tree: {ext.repo_path}
                                                                    </span>
                                                                )}
                                                            </a>
                                                        </div>

                                                        <div className="pgh-tracking-row">
                                                            <span style={{ color: 'var(--pgh-text-dim)' }}>Installed Commit:</span>
                                                            <span className="pgh-commit-snippet">
                                                                {ext.current_commit ? ext.current_commit.substring(0, 7) : 'Unknown'}
                                                            </span>
                                                        </div>

                                                        {ext.last_error && (
                                                            <div className="pgh-tracking-row" style={{ marginTop: 6 }}>
                                                                <span style={{ color: 'var(--pgh-danger)', fontSize: 11 }}>
                                                                    Last Error: {ext.last_error}
                                                                </span>
                                                            </div>
                                                        )}

                                                        {ext.has_update && (
                                                            <div className="pgh-update-callout">
                                                                <div>
                                                                    <p style={{ margin: 0, fontWeight: 700, color: '#f59e0b', fontSize: 12 }}>
                                                                        Update Available! ({ext.latest_commit?.substring(0, 7)})
                                                                    </p>
                                                                    <p style={{ margin: '2px 0 0 0', color: 'var(--pgh-text-muted)', fontSize: 11 }}>
                                                                        {ext.latest_commit_message ? ext.latest_commit_message.substring(0, 60) : 'New commits upstream.'}
                                                                    </p>
                                                                </div>
                                                                <button
                                                                    className="pgh-btn pgh-btn-primary pgh-btn-sm"
                                                                    onClick={() => handleUpdateExtension(ext)}
                                                                    disabled={isUpdating || updatingAll}
                                                                >
                                                                    {isUpdating ? <span className="pgh-spinner" /> : 'Update Now'}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="pgh-tracking-box" style={{ textAlign: 'center', padding: '12px' }}>
                                                        <p style={{ margin: '0 0 8px 0', color: 'var(--pgh-text-dim)', fontSize: 12 }}>
                                                            This extension is installed on the panel but not linked to a GitHub repository.
                                                        </p>
                                                        <button
                                                            className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                            onClick={() => {
                                                                setLinkTargetExt(ext);
                                                                setLinkBranchInput(defaultBranchInput || '');
                                                                setLinkPathInput('');
                                                                setLinkModalOpen(true);
                                                            }}
                                                            disabled={updatingAll}
                                                        >
                                                            Link to GitHub Repository
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="pgh-ext-actions">
                                                {ext.is_tracked ? (
                                                    <label className="pgh-switch-wrap">
                                                        <span className="pgh-switch">
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(ext.auto_deploy)}
                                                                onChange={() => handleToggleAutoDeploy(ext)}
                                                                disabled={updatingAll}
                                                            />
                                                            <span className="pgh-slider" />
                                                        </span>
                                                        <span>Auto-Deploy on Push</span>
                                                    </label>
                                                ) : (
                                                    <div style={{ fontSize: 11, color: 'var(--pgh-text-dim)' }}>
                                                        Panel Extension
                                                    </div>
                                                )}

                                                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <button
                                                        className={`pgh-btn pgh-btn-sm ${ext.is_enabled !== false ? 'pgh-btn-secondary' : 'pgh-btn-primary'}`}
                                                        onClick={() => handleToggleExtension(ext)}
                                                        disabled={togglingId === ext.id || updatingAll}
                                                        title={ext.is_enabled !== false ? 'Disable extension in panel' : 'Enable extension in panel'}
                                                    >
                                                        {togglingId === ext.id ? <span className="pgh-spinner" /> : (ext.is_enabled !== false ? 'Disable' : 'Enable')}
                                                    </button>

                                                    {ext.is_tracked && (
                                                        <>
                                                            <button
                                                                className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                                onClick={() => handleUpdateExtension(ext)}
                                                                disabled={isUpdating || updatingAll}
                                                                title="Pull and reinstall latest commit"
                                                            >
                                                                {isUpdating ? <span className="pgh-spinner" /> : 'Pull'}
                                                            </button>
                                                            <button
                                                                className="pgh-btn pgh-btn-danger pgh-btn-sm"
                                                                onClick={() => handleUnlink(ext)}
                                                                disabled={updatingAll}
                                                                title="Stop tracking this repo"
                                                            >
                                                                Unlink
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* TAB 2: INSTALL FROM GITHUB (WITH MULTI-TREE / MONOREPO & MULTI-BRANCH SUPPORT) */}
            {activeTab === 'install' && (
                <div style={{ maxWidth: 880, margin: '0 auto' }}>
                    <div className="pgh-card">
                        <div className="pgh-card-header">
                            <div>
                                <h3 className="pgh-card-title">Install Extension(s) from GitHub</h3>
                                <p className="pgh-card-desc">
                                    Install from a single repository, a specific subdirectory tree, a different branch, or pick multiple extensions from the same monorepo.
                                </p>
                            </div>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-label">GitHub Repository or Tree URL</label>
                            <input
                                type="text"
                                className="pgh-input"
                                placeholder="owner/repo or https://github.com/owner/repo/tree/branch/subdir"
                                value={installRepoInput}
                                onChange={(e) => setInstallRepoInput(e.target.value)}
                            />
                            <p className="pgh-input-hint">
                                Supports <code>owner/repo</code>, repo URLs, and direct <code>/tree/branch/path</code> URLs. Configure a PAT in Settings for private repositories.
                            </p>
                        </div>

                        <div className="pgh-form-grid">
                            <div className="pgh-form-group">
                                <label className="pgh-label">Branch / Tag (optional)</label>
                                <input
                                    type="text"
                                    className="pgh-input"
                                    list="pgh-branches-list"
                                    placeholder={`auto (default branch)`}
                                    value={installBranchInput}
                                    onChange={(e) => setInstallBranchInput(e.target.value)}
                                />
                                {detectedBranches.length > 0 && (
                                    <datalist id="pgh-branches-list">
                                        {detectedBranches.map((b) => (
                                            <option key={b.name} value={b.name} />
                                        ))}
                                    </datalist>
                                )}
                                <p className="pgh-input-hint">Leave blank to use the repository&apos;s default branch.</p>
                            </div>

                            <div className="pgh-form-group">
                                <label className="pgh-label">Tree / Subdirectory Path (optional)</label>
                                <input
                                    type="text"
                                    className="pgh-input"
                                    placeholder="e.g. packages/my-extension (blank = auto-detect)"
                                    value={installPathInput}
                                    onChange={(e) => setInstallPathInput(e.target.value)}
                                />
                                <p className="pgh-input-hint">Leave blank to scan all trees in this repo &amp; branch.</p>
                            </div>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-switch-wrap">
                                <span className="pgh-switch">
                                    <input
                                        type="checkbox"
                                        checked={installAutoDeploy}
                                        onChange={(e) => setInstallAutoDeploy(e.target.checked)}
                                    />
                                    <span className="pgh-slider" />
                                </span>
                                <span style={{ color: 'var(--pgh-text)', fontWeight: 600 }}>Enable Auto-Deploy on Push</span>
                            </label>
                        </div>

                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
                            <button
                                className="pgh-btn pgh-btn-secondary"
                                onClick={() => runDetectRepo(installRepoInput, installBranchInput, installPathInput)}
                                disabled={detecting || !installRepoInput.trim()}
                            >
                                {detecting ? <span className="pgh-spinner" /> : (
                                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                    </svg>
                                )}
                                Detect Trees &amp; Inspect
                            </button>

                            <button
                                className="pgh-btn pgh-btn-primary"
                                onClick={() => handleInstallRepo()}
                                disabled={installing || !installRepoInput.trim()}
                            >
                                {installing && installingPath === installPathInput.trim() ? <span className="pgh-spinner" /> : (
                                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                    </svg>
                                )}
                                Install Directly
                            </button>
                        </div>

                        {/* Live Detection Preview (Single OR Multi-Tree Picker) */}
                        {detectedData && (
                            <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--pgh-border)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                                    {detectedData.detection?.found ? (
                                        <span className="pgh-badge pgh-badge-green">
                                            {detectedEntries.length > 1
                                                ? `${detectedEntries.length} Extensions Found`
                                                : 'Manifest Verified'}
                                        </span>
                                    ) : (
                                        <span className="pgh-badge pgh-badge-danger">No Valid Manifest</span>
                                    )}
                                    <span className="pgh-badge pgh-badge-muted">
                                        branch: {detectedData.branch}
                                    </span>
                                    {detectedData.repo?.private ? (
                                        <span className="pgh-badge pgh-badge-amber">Private</span>
                                    ) : (
                                        <span className="pgh-badge pgh-badge-muted">Public</span>
                                    )}
                                    <span style={{ fontSize: 13, color: 'var(--pgh-text-muted)' }}>
                                        Commit: {detectedData.commit?.short_sha} by {detectedData.commit?.author}
                                    </span>
                                </div>

                                {detectedData.detection?.truncated && (
                                    <p style={{ fontSize: 12, color: 'var(--pgh-warning)', marginBottom: 12 }}>
                                        Repository tree is very large and was truncated by GitHub. Enter a specific Tree / Subdirectory Path above to inspect nested folders directly.
                                    </p>
                                )}

                                {detectedEntries.length > 1 ? (
                                    <>
                                        <div className="pgh-tree-toolbar">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                                <strong style={{ fontSize: 13, color: 'var(--pgh-text)' }}>
                                                    Select trees to install from {detectedData.repo?.full_name}@{detectedData.branch}:
                                                </strong>
                                                <button
                                                    className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                    onClick={() => setSelectedTreePaths(selectableEntries.map((e) => e.repo_path))}
                                                >
                                                    Select All
                                                </button>
                                                <button
                                                    className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                    onClick={() => setSelectedTreePaths([])}
                                                >
                                                    Clear
                                                </button>
                                            </div>
                                            <button
                                                className="pgh-btn pgh-btn-primary pgh-btn-sm"
                                                disabled={installing || selectedTreePaths.length === 0}
                                                onClick={handleInstallSelectedTrees}
                                            >
                                                {installing ? <span className="pgh-spinner" /> : `Install Selected (${selectedTreePaths.length})`}
                                            </button>
                                        </div>

                                        <div className="pgh-tree-list">
                                            {detectedEntries.map((entry) => {
                                                const isSelected = selectedTreePaths.includes(entry.repo_path);
                                                const isThisInstalling = installing && installingPath === entry.repo_path;
                                                return (
                                                    <div
                                                        key={entry.path}
                                                        className={`pgh-tree-item ${isSelected ? 'selected' : ''}`}
                                                    >
                                                        <div className="pgh-tree-item-left">
                                                            <input
                                                                type="checkbox"
                                                                className="pgh-tree-checkbox"
                                                                checked={isSelected}
                                                                disabled={!entry.valid || installing}
                                                                onChange={() => toggleTreeSelection(entry.repo_path)}
                                                            />
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                                                                    <strong style={{ color: 'var(--pgh-text)', fontSize: 14 }}>
                                                                        {entry.manifest.name || entry.manifest.id}
                                                                    </strong>
                                                                    <span className="pgh-badge pgh-badge-muted">
                                                                        v{entry.manifest.version || '1.0.0'}
                                                                    </span>
                                                                    <span className="pgh-badge pgh-badge-purple">
                                                                        tree: {entry.repo_path || '/'}
                                                                    </span>
                                                                    {entry.same_source ? (
                                                                        <span className="pgh-badge pgh-badge-green">Installed (This Tree)</span>
                                                                    ) : entry.is_installed ? (
                                                                        <span className="pgh-badge pgh-badge-amber">
                                                                            ID Installed ({entry.installed_branch || 'local'}{entry.installed_repo_path ? `:${entry.installed_repo_path}` : ''})
                                                                        </span>
                                                                    ) : null}
                                                                    {!entry.valid && (
                                                                        <span className="pgh-badge pgh-badge-danger">Invalid ID</span>
                                                                    )}
                                                                </div>
                                                                <p style={{ margin: 0, fontSize: 12, color: 'var(--pgh-text-muted)' }}>
                                                                    {entry.manifest.description || 'No description in manifest.'}
                                                                </p>
                                                                <div style={{ marginTop: 4, fontSize: 11, color: 'var(--pgh-text-dim)' }}>
                                                                    ID: <code>{entry.manifest.id}</code> &middot; Author: {entry.manifest.author || 'Unknown'} &middot; Path: <code>{entry.path}</code>
                                                                </div>
                                                                {entry.error && (
                                                                    <div style={{ marginTop: 4, fontSize: 11, color: 'var(--pgh-danger)' }}>
                                                                        {entry.error}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <button
                                                            className="pgh-btn pgh-btn-primary pgh-btn-sm"
                                                            disabled={!entry.valid || installing}
                                                            onClick={() => handleInstallRepo(entry.repo_path, true)}
                                                        >
                                                            {isThisInstalling ? <span className="pgh-spinner" /> : (entry.same_source ? 'Reinstall' : 'Install')}
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                ) : detectedEntries.length === 1 ? (
                                    (() => {
                                        const entry = detectedEntries[0];
                                        return (
                                            <div className="pgh-tracking-box" style={{ padding: 18 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                                                    <h4 style={{ margin: 0, color: 'var(--pgh-text)', fontSize: 16 }}>
                                                        {entry.manifest.name || 'Unnamed Extension'}
                                                    </h4>
                                                    <span className="pgh-badge pgh-badge-purple">
                                                        tree: {entry.repo_path || '/'}
                                                    </span>
                                                    {entry.same_source && (
                                                        <span className="pgh-badge pgh-badge-green">Already Installed</span>
                                                    )}
                                                </div>
                                                <p style={{ margin: '0 0 12px 0', color: 'var(--pgh-text-muted)', fontSize: 13 }}>
                                                    {entry.manifest.description || 'No description in manifest.'}
                                                </p>

                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, fontSize: 12 }}>
                                                    <div>
                                                        <span style={{ color: 'var(--pgh-text-dim)' }}>Extension ID:</span>
                                                        <p style={{ margin: '2px 0 0 0', fontWeight: 600, color: '#38bdf8' }}>
                                                            {entry.manifest.id}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <span style={{ color: 'var(--pgh-text-dim)' }}>Version:</span>
                                                        <p style={{ margin: '2px 0 0 0', fontWeight: 600, color: 'var(--pgh-text)' }}>
                                                            v{entry.manifest.version || '1.0.0'}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <span style={{ color: 'var(--pgh-text-dim)' }}>Author:</span>
                                                        <p style={{ margin: '2px 0 0 0', fontWeight: 600, color: 'var(--pgh-text)' }}>
                                                            {entry.manifest.author || 'Unknown'}
                                                        </p>
                                                    </div>
                                                    <div>
                                                        <span style={{ color: 'var(--pgh-text-dim)' }}>Manifest Path:</span>
                                                        <p style={{ margin: '2px 0 0 0', fontWeight: 600, color: 'var(--pgh-text)' }}>
                                                            <code>{entry.path}</code>
                                                        </p>
                                                    </div>
                                                </div>

                                                {entry.error && (
                                                    <p style={{ margin: '12px 0 0 0', color: 'var(--pgh-danger)', fontSize: 12 }}>
                                                        {entry.error}
                                                    </p>
                                                )}

                                                <div style={{ marginTop: 16, textAlign: 'right' }}>
                                                    <button
                                                        className="pgh-btn pgh-btn-primary"
                                                        onClick={() => handleInstallRepo(entry.repo_path, false)}
                                                        disabled={installing || !entry.valid}
                                                    >
                                                        {installing ? <span className="pgh-spinner" /> : (entry.same_source ? 'Reinstall Now' : 'Confirm & Install Now')}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })()
                                ) : (
                                    <div className="pgh-tracking-box" style={{ padding: 16, color: 'var(--pgh-danger)' }}>
                                        {detectedData.detection?.error || 'No valid extension.json found in this repository/branch.'}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 3: AUTO-DISCOVER REPOSITORIES */}
            {activeTab === 'discover' && (
                <div>
                    <div className="pgh-card">
                        <div className="pgh-card-header">
                            <div>
                                <h3 className="pgh-card-title">Discover Extensions Across Your GitHub Account</h3>
                                <p className="pgh-card-desc">Scan all repositories in your account. Even if one extension from a repo is installed, you can browse and install additional trees or branches.</p>
                            </div>
                            <button
                                className="pgh-btn pgh-btn-primary pgh-btn-sm"
                                onClick={handleScanGithub}
                                disabled={scanning}
                            >
                                {scanning ? <span className="pgh-spinner" /> : 'Re-Scan Account'}
                            </button>
                        </div>

                        {!githubConfigured ? (
                            <div style={{ textAlign: 'center', padding: '40px' }}>
                                <p className="pgh-subtitle" style={{ marginBottom: 16 }}>
                                    A GitHub Personal Access Token is required to scan your repositories.
                                </p>
                                <button
                                    className="pgh-btn pgh-btn-primary"
                                    onClick={() => setActiveTab('settings')}
                                >
                                    Configure GitHub Token
                                </button>
                            </div>
                        ) : scanning ? (
                            <div style={{ textAlign: 'center', padding: '60px' }}>
                                <span className="pgh-spinner" style={{ width: 32, height: 32 }} />
                                <p className="pgh-subtitle" style={{ marginTop: 12 }}>Scanning GitHub account for extension repositories...</p>
                            </div>
                        ) : scannedRepos.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '40px' }}>
                                <p className="pgh-subtitle">No repositories scanned yet. Click &quot;Re-Scan Account&quot; above.</p>
                            </div>
                        ) : (
                            <div className="pgh-table-wrap">
                                <table className="pgh-table">
                                    <thead>
                                        <tr>
                                            <th>Repository</th>
                                            <th>Visibility</th>
                                            <th>Branch</th>
                                            <th>Description</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {scannedRepos.map((r) => (
                                            <tr key={r.id}>
                                                <td>
                                                    <a
                                                        href={safeExternalUrl(r.html_url)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="pgh-repo-link"
                                                    >
                                                        {r.full_name}
                                                    </a>
                                                </td>
                                                <td>
                                                    {r.private ? (
                                                        <span className="pgh-badge pgh-badge-amber">Private</span>
                                                    ) : (
                                                        <span className="pgh-badge pgh-badge-muted">Public</span>
                                                    )}
                                                </td>
                                                <td>
                                                    <span className="pgh-badge pgh-badge-muted">{r.default_branch}</span>
                                                </td>
                                                <td style={{ maxWidth: 300, color: 'var(--pgh-text-muted)' }}>
                                                    {r.description || '—'}
                                                </td>
                                                <td>
                                                    {r.is_installed ? (
                                                        <span className="pgh-badge pgh-badge-green">
                                                            {r.installed_count && r.installed_count > 1
                                                                ? `${r.installed_count} Installed`
                                                                : 'Installed'}
                                                        </span>
                                                    ) : r.is_probable_extension ? (
                                                        <span className="pgh-badge pgh-badge-blue">Probable Extension</span>
                                                    ) : (
                                                        <span className="pgh-badge pgh-badge-muted">Available</span>
                                                    )}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'inline-flex', gap: 6 }}>
                                                        {r.is_installed && (
                                                            <button
                                                                className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                                onClick={() => setActiveTab('installed')}
                                                            >
                                                                Manage
                                                            </button>
                                                        )}
                                                        <button
                                                            className="pgh-btn pgh-btn-primary pgh-btn-sm"
                                                            onClick={() => {
                                                                setInstallRepoInput(r.full_name);
                                                                setInstallBranchInput(r.default_branch);
                                                                setInstallPathInput('');
                                                                setActiveTab('install');
                                                                runDetectRepo(r.full_name, r.default_branch, '');
                                                            }}
                                                        >
                                                            {r.is_installed ? 'Browse Trees' : 'Install / Inspect'}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 4: WEBHOOKS & AUTO-DEPLOY */}
            {activeTab === 'webhooks' && (
                <div style={{ maxWidth: 850, margin: '0 auto' }}>
                    <div className="pgh-card">
                        <div className="pgh-card-header">
                            <div>
                                <h3 className="pgh-card-title">Continuous Deployment Webhook</h3>
                                <p className="pgh-card-desc">
                                    Trigger automatic updates on push with fail-closed HMAC SHA-256 verification and smart monorepo tree filtering.
                                </p>
                            </div>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-label">Webhook Payload URL</label>
                            <div className="pgh-input-group">
                                <input
                                    type="text"
                                    className="pgh-input"
                                    readOnly
                                    value={webhookUrl}
                                />
                                <button
                                    className="pgh-btn pgh-btn-secondary"
                                    onClick={() => copyToClipboard(webhookUrl, 'webhook')}
                                >
                                    {copiedWebhook ? 'Copied!' : 'Copy URL'}
                                </button>
                            </div>
                            <p className="pgh-input-hint">Publicly accessible HTTPS endpoint that receives GitHub push webhooks.</p>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-label">Secret Token (HMAC SHA-256, Encrypted at Rest)</label>
                            <div className="pgh-input-group">
                                <input
                                    type={showWebhookSecret ? 'text' : 'password'}
                                    className="pgh-input"
                                    readOnly
                                    value={webhookSecret}
                                />
                                <button
                                    className="pgh-btn pgh-btn-secondary"
                                    type="button"
                                    onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                                >
                                    {showWebhookSecret ? 'Hide' : 'Show'}
                                </button>
                                <button
                                    className="pgh-btn pgh-btn-secondary"
                                    onClick={() => copyToClipboard(webhookSecret, 'secret')}
                                >
                                    {copiedSecret ? 'Copied!' : 'Copy Secret'}
                                </button>
                                <button
                                    className="pgh-btn pgh-btn-danger"
                                    onClick={handleRegenerateSecret}
                                    disabled={regeneratingSecret}
                                >
                                    {regeneratingSecret ? <span className="pgh-spinner" /> : 'Regenerate'}
                                </button>
                            </div>
                            <p className="pgh-input-hint">
                                Requests without a valid <code>X-Hub-Signature-256</code> header are strictly rejected (fail-closed).
                            </p>
                        </div>

                        <div style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--pgh-border)' }}>
                            <h4 style={{ margin: '0 0 12px 0', color: 'var(--pgh-text)', fontSize: 14 }}>
                                How to configure your GitHub Webhook:
                            </h4>
                            <ol style={{ paddingLeft: 20, color: 'var(--pgh-text-muted)', fontSize: 13, lineHeight: 1.8, margin: 0 }}>
                                <li>Open your extension repository (or monorepo) on <strong>GitHub</strong>.</li>
                                <li>Navigate to <strong>Settings</strong> &rarr; <strong>Webhooks</strong> &rarr; <strong>Add webhook</strong>.</li>
                                <li>Paste the <strong>Payload URL</strong> above into the Payload URL field.</li>
                                <li>Set <strong>Content type</strong> to <code>application/json</code>.</li>
                                <li>Paste the <strong>Secret Token</strong> into the Secret field.</li>
                                <li>Select <strong>Just the push event</strong>, check <strong>Active</strong>, and click <strong>Add webhook</strong>.</li>
                            </ol>
                            <p style={{ marginTop: 14, fontSize: 12, color: 'var(--pgh-text-dim)' }}>
                                <strong>Multi-tree smart filtering:</strong> You only need one webhook per monorepo. When you push commits, only tracked extensions whose subdirectory tree (or branch) was touched are redeployed.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 5: DEPLOYMENT LOGS */}
            {activeTab === 'logs' && (
                <div>
                    <div className="pgh-card">
                        <div className="pgh-card-header">
                            <div>
                                <h3 className="pgh-card-title">Deployment Audit Logs</h3>
                                <p className="pgh-card-desc">Review past extension installations, updates, webhook triggers, and console traces.</p>
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                    className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                    onClick={fetchDashboard}
                                >
                                    Refresh Logs
                                </button>
                                {recentLogs.length > 0 && (
                                    <button
                                        className="pgh-btn pgh-btn-danger pgh-btn-sm"
                                        onClick={handleClearLogs}
                                        disabled={clearingLogs}
                                    >
                                        {clearingLogs ? <span className="pgh-spinner" /> : 'Clear Logs'}
                                    </button>
                                )}
                            </div>
                        </div>

                        {recentLogs.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '40px' }}>
                                <p className="pgh-subtitle">No deployment logs recorded yet.</p>
                            </div>
                        ) : (
                            <div className="pgh-table-wrap">
                                <table className="pgh-table">
                                    <thead>
                                        <tr>
                                            <th>Timestamp</th>
                                            <th>Extension</th>
                                            <th>Source / Tree</th>
                                            <th>Commit</th>
                                            <th>Trigger</th>
                                            <th>Author</th>
                                            <th>Duration</th>
                                            <th>Status</th>
                                            <th style={{ textAlign: 'right' }}>Trace</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentLogs.map((log) => (
                                            <tr key={log.id}>
                                                <td style={{ color: 'var(--pgh-text-dim)', fontSize: 12 }}>
                                                    {new Date(log.created_at).toLocaleString()}
                                                </td>
                                                <td style={{ fontWeight: 600, color: '#38bdf8' }}>
                                                    {log.extension_id}
                                                </td>
                                                <td style={{ fontSize: 12, color: 'var(--pgh-text-muted)' }}>
                                                    {log.repo_name ? (
                                                        <span>
                                                            {log.branch || 'main'}
                                                            {log.repo_path ? `:${log.repo_path}` : ''}
                                                        </span>
                                                    ) : (
                                                        log.repo_path || '—'
                                                    )}
                                                </td>
                                                <td>
                                                    <span className="pgh-commit-snippet">
                                                        {log.commit_hash ? log.commit_hash.substring(0, 7) : '—'}
                                                    </span>
                                                    <span style={{ fontSize: 11, color: 'var(--pgh-text-muted)', marginLeft: 6 }}>
                                                        {log.commit_message ? log.commit_message.substring(0, 30) : ''}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="pgh-badge pgh-badge-muted">{log.trigger}</span>
                                                </td>
                                                <td style={{ color: 'var(--pgh-text-muted)' }}>
                                                    {log.author || 'Unknown'}
                                                </td>
                                                <td style={{ color: 'var(--pgh-text-dim)' }}>
                                                    {log.duration_ms ? `${log.duration_ms} ms` : '—'}
                                                </td>
                                                <td>
                                                    {log.status === 'success' ? (
                                                        <span className="pgh-badge pgh-badge-green">Success</span>
                                                    ) : (
                                                        <span className="pgh-badge pgh-badge-danger">Failed</span>
                                                    )}
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <button
                                                        className="pgh-btn pgh-btn-secondary pgh-btn-sm"
                                                        onClick={() => {
                                                            setConsoleTitle(`Deployment Log: ${log.extension_id} (${log.created_at})`);
                                                            setConsoleOutput(log.output || 'No output recorded.');
                                                            setConsoleModalOpen(true);
                                                        }}
                                                    >
                                                        Output
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 6: SETTINGS & PAT */}
            {activeTab === 'settings' && (
                <div style={{ maxWidth: 800, margin: '0 auto' }}>
                    <div className="pgh-card">
                        <div className="pgh-card-header">
                            <div>
                                <h3 className="pgh-card-title">GitHub Authentication &amp; Preferences</h3>
                                <p className="pgh-card-desc">Your PAT and webhook secret are encrypted at rest using Laravel&apos;s application encryption key.</p>
                            </div>
                        </div>

                        {githubUser && (
                            <div className="pgh-tracking-box" style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
                                {githubUser.avatar_url && (
                                    <img src={safeExternalUrl(githubUser.avatar_url)} alt={githubUser.login} style={{ width: 48, height: 48, borderRadius: '50%' }} />
                                )}
                                <div style={{ flex: 1 }}>
                                    <h4 style={{ margin: '0 0 2px 0', color: 'var(--pgh-text)', fontSize: 16 }}>{githubUser.name || githubUser.login}</h4>
                                    <p style={{ margin: 0, color: 'var(--pgh-text-muted)', fontSize: 13 }}>@{githubUser.login}</p>
                                </div>
                                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                    <span className="pgh-badge pgh-badge-muted">{githubUser.public_repos} Public Repos</span>
                                    <span className="pgh-badge pgh-badge-amber">{githubUser.total_private_repos} Private Repos</span>
                                </div>
                            </div>
                        )}

                        <div className="pgh-form-group">
                            <label className="pgh-label">GitHub Personal Access Token (PAT)</label>
                            <div className="pgh-input-group">
                                <input
                                    type={showPat ? 'text' : 'password'}
                                    className="pgh-input"
                                    placeholder={maskedPat || 'ghp_xxxxxxxxxxxxxxxxxxxx or github_pat_xxxx'}
                                    value={patInput}
                                    onChange={(e) => setPatInput(e.target.value)}
                                />
                                <button
                                    className="pgh-btn pgh-btn-secondary"
                                    type="button"
                                    onClick={() => setShowPat(!showPat)}
                                >
                                    {showPat ? 'Hide' : 'Show'}
                                </button>
                                <button
                                    className="pgh-btn pgh-btn-secondary"
                                    type="button"
                                    onClick={handleVerifyPat}
                                    disabled={verifyingPat}
                                >
                                    {verifyingPat ? <span className="pgh-spinner" /> : 'Verify Token'}
                                </button>
                                {githubConfigured && (
                                    <button
                                        className="pgh-btn pgh-btn-danger"
                                        type="button"
                                        onClick={handleClearPat}
                                        disabled={clearingPat}
                                    >
                                        {clearingPat ? <span className="pgh-spinner" /> : 'Remove'}
                                    </button>
                                )}
                            </div>
                            <p className="pgh-input-hint">
                                Supports classic tokens (<code>repo</code> scope) and fine-grained PATs (<code>Contents: Read</code> and <code>Metadata: Read</code>).
                            </p>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-label">Default Target Branch</label>
                            <input
                                type="text"
                                className="pgh-input"
                                placeholder="main"
                                value={defaultBranchInput}
                                onChange={(e) => setDefaultBranchInput(e.target.value)}
                            />
                            <p className="pgh-input-hint">Fallback branch pre-filled when linking existing extensions.</p>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-switch-wrap">
                                <span className="pgh-switch">
                                    <input
                                        type="checkbox"
                                        checked={autoBackup}
                                        onChange={(e) => setAutoBackup(e.target.checked)}
                                    />
                                    <span className="pgh-slider" />
                                </span>
                                <span style={{ color: 'var(--pgh-text)', fontWeight: 600 }}>
                                    Create backup snapshot before overwriting extensions
                                </span>
                            </label>
                            <p className="pgh-input-hint">Saves up to the last 3 snapshots per extension in <code>storage/app/backups/extensions</code>.</p>
                        </div>

                        <div style={{ marginTop: 24, textAlign: 'right' }}>
                            <button
                                className="pgh-btn pgh-btn-primary"
                                onClick={handleSaveSettings}
                                disabled={savingSettings}
                            >
                                {savingSettings ? <span className="pgh-spinner" /> : 'Save Settings'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: LINK EXISTING EXTENSION TO GITHUB */}
            {linkModalOpen && linkTargetExt && (
                <div className="pgh-modal-backdrop" onClick={() => setLinkModalOpen(false)}>
                    <div className="pgh-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="pgh-modal-header">
                            <h3 className="pgh-modal-title">Link &apos;{linkTargetExt.name}&apos; to GitHub</h3>
                            <button className="pgh-modal-close" onClick={() => setLinkModalOpen(false)}>✕</button>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-label">GitHub Repository or Tree URL</label>
                            <input
                                type="text"
                                className="pgh-input"
                                placeholder="owner/repo or https://github.com/owner/repo/tree/main/subdir"
                                value={linkRepoInput}
                                onChange={(e) => setLinkRepoInput(e.target.value)}
                            />
                        </div>

                        <div className="pgh-form-grid">
                            <div className="pgh-form-group">
                                <label className="pgh-label">Branch (optional)</label>
                                <input
                                    type="text"
                                    className="pgh-input"
                                    placeholder="auto (default branch)"
                                    value={linkBranchInput}
                                    onChange={(e) => setLinkBranchInput(e.target.value)}
                                />
                            </div>

                            <div className="pgh-form-group">
                                <label className="pgh-label">Tree / Subdirectory Path (optional)</label>
                                <input
                                    type="text"
                                    className="pgh-input"
                                    placeholder="e.g. packages/my-ext"
                                    value={linkPathInput}
                                    onChange={(e) => setLinkPathInput(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="pgh-form-group">
                            <label className="pgh-switch-wrap">
                                <span className="pgh-switch">
                                    <input
                                        type="checkbox"
                                        checked={linkAutoDeploy}
                                        onChange={(e) => setLinkAutoDeploy(e.target.checked)}
                                    />
                                    <span className="pgh-slider" />
                                </span>
                                <span style={{ color: 'var(--pgh-text)' }}>Enable Auto-Deploy on Push</span>
                            </label>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20 }}>
                            <button className="pgh-btn pgh-btn-secondary" onClick={() => setLinkModalOpen(false)}>
                                Cancel
                            </button>
                            <button
                                className="pgh-btn pgh-btn-primary"
                                onClick={handleLinkExisting}
                                disabled={linking || !linkRepoInput.trim()}
                            >
                                {linking ? <span className="pgh-spinner" /> : 'Link Repository'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: CONSOLE DEPLOYMENT OUTPUT */}
            {consoleModalOpen && (
                <div className="pgh-modal-backdrop" onClick={() => setConsoleModalOpen(false)}>
                    <div className="pgh-modal" style={{ maxWidth: 800 }} onClick={(e) => e.stopPropagation()}>
                        <div className="pgh-modal-header">
                            <h3 className="pgh-modal-title">{consoleTitle || 'Terminal Trace'}</h3>
                            <button className="pgh-modal-close" onClick={() => setConsoleModalOpen(false)}>✕</button>
                        </div>

                        <pre className="pgh-terminal">
                            {consoleOutput}
                        </pre>

                        <div style={{ textAlign: 'right', marginTop: 16 }}>
                            <button className="pgh-btn pgh-btn-secondary" onClick={() => setConsoleModalOpen(false)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
