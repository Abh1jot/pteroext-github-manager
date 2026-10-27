<?php

namespace GithubManager;

use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;
use Illuminate\Support\Facades\Route;
use GithubManager\Http\Controllers\GithubWebhookController;
use GithubManager\Http\Controllers\AdminGithubManagerController;

class GithubManagerProvider extends ExtensionProvider
{
    /**
     * Boot the GitHub Extension Hub & Auto-Deploy extension.
     */
    public function boot(): void
    {
        $this->registerApiRoutes();
        $this->loadExtensionMigrations();
        $this->registerWebhookRoutes();
        $this->registerAdminFallbackRoutes();

        $this->registerPermissions('GitHub Extension Hub', [
            'manage' => 'Manage GitHub repositories, configure tokens, 1-click install extensions, and manage auto-deploy webhooks',
        ]);

        if (class_exists(ExtensionSettingsDefinition::class) && class_exists(ExtensionSettingDefinition::class)) {
            $this->registerSettings(new ExtensionSettingsDefinition($this->settings(), [
                ExtensionSettingDefinition::make('default_branch', 'default_branch', 'main')
                    ->label('Default Target Branch')
                    ->help('The default repository branch used when tracking or installing extensions (e.g. main or master).')
                    ->frontend(),
                ExtensionSettingDefinition::make('auto_backup', 'auto_backup', true)
                    ->label('Backup Existing Extension Before Update')
                    ->help('Create a backup snapshot in storage/backups prior to overwriting an extension.')
                    ->field('toggle')
                    ->frontend(),
            ]));
        }
    }

    /**
     * Register public unauthenticated webhook endpoints for GitHub continuous deployment.
     */
    protected function registerWebhookRoutes(): void
    {
        Route::withoutMiddleware([\App\Http\Middleware\VerifyCsrfToken::class, \Illuminate\Foundation\Http\Middleware\VerifyCsrfToken::class])
            ->prefix('api/public/extensions/github-manager')
            ->group(function () {
                Route::post('/webhook', [GithubWebhookController::class, 'handle']);
                Route::get('/webhook', [GithubWebhookController::class, 'handle']); // Allows browser ping verification
            });

        Route::withoutMiddleware([\App\Http\Middleware\VerifyCsrfToken::class, \Illuminate\Foundation\Http\Middleware\VerifyCsrfToken::class])
            ->prefix('api/webhooks/extensions')
            ->group(function () {
                Route::post('/github', [GithubWebhookController::class, 'handle']);
            });
    }

    /**
     * Explicit fallback registration for admin API routes across standard and custom prefixes.
     */
    protected function registerAdminFallbackRoutes(): void
    {
        $routes = function () {
            Route::get('/dashboard', [AdminGithubManagerController::class, 'getDashboard']);
            Route::post('/settings', [AdminGithubManagerController::class, 'saveSettings']);
            Route::post('/test-connection', [AdminGithubManagerController::class, 'testConnection']);
            Route::post('/detect-repo', [AdminGithubManagerController::class, 'detectRepo']);
            Route::post('/install-repo', [AdminGithubManagerController::class, 'installRepo']);
            Route::post('/update-repo/{id}', [AdminGithubManagerController::class, 'updateRepo']);
            Route::post('/update-all', [AdminGithubManagerController::class, 'updateAll']);
            Route::post('/check-updates', [AdminGithubManagerController::class, 'checkAllUpdates']);
            Route::post('/link-existing', [AdminGithubManagerController::class, 'linkExisting']);
            Route::delete('/unlink-repo/{id}', [AdminGithubManagerController::class, 'unlinkRepo']);
            Route::post('/toggle-auto-deploy/{id}', [AdminGithubManagerController::class, 'toggleAutoDeploy']);
            Route::get('/scan-github', [AdminGithubManagerController::class, 'scanGithub']);
            Route::post('/toggle-extension/{id}', [AdminGithubManagerController::class, 'toggleExtensionState']);
            Route::get('/logs', [AdminGithubManagerController::class, 'getLogs']);
            Route::delete('/logs', [AdminGithubManagerController::class, 'clearLogs']);
        };

        Route::middleware(['web'])->prefix('api/admin/extensions/github-extension-manager')->group($routes);
        Route::middleware(['web'])->prefix('api/admin/extensions/github-manager')->group($routes);
    }
}

