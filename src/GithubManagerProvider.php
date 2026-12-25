<?php

namespace GithubManager;

use GithubManager\Http\Controllers\GithubWebhookController;
use Illuminate\Support\Facades\Route;
use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Http\Middleware\EnsureExtensionIsAvailable;
use Pterodactyl\Http\Middleware\RequireTwoFactorAuthentication;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;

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
        $this->registerLegacyAdminAliasRoutes();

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
                    ->help('Create a backup snapshot in storage/app/backups/extensions prior to overwriting an extension.')
                    ->field('toggle')
                    ->frontend(),
            ]));
        }
    }

    /**
     * Register public rate-limited webhook endpoints for GitHub continuous deployment.
     * Signature verification is strictly enforced (fail-closed) inside GithubWebhookController.
     */
    protected function registerWebhookRoutes(): void
    {
        $csrfMiddleware = array_values(array_filter([
            'App\\Http\\Middleware\\VerifyCsrfToken',
            'Illuminate\\Foundation\\Http\\Middleware\\VerifyCsrfToken',
            'Illuminate\\Foundation\\Http\\Middleware\\ValidateCsrfToken',
            'Illuminate\\Foundation\\Http\\Middleware\\PreventRequestForgery',
        ], 'class_exists'));

        $middleware = ['throttle:60,1'];

        Route::middleware($middleware)
            ->withoutMiddleware($csrfMiddleware)
            ->prefix('api/public/extensions/github-manager')
            ->group(function () {
                Route::post('/webhook', [GithubWebhookController::class, 'handle']);
                Route::get('/webhook', [GithubWebhookController::class, 'status']);
            });

        Route::middleware($middleware)
            ->withoutMiddleware($csrfMiddleware)
            ->prefix('api/webhooks/extensions')
            ->group(function () {
                Route::post('/github', [GithubWebhookController::class, 'handle']);
                Route::get('/github', [GithubWebhookController::class, 'status']);
            });
    }

    /**
     * Register the legacy /api/admin/extensions/github-manager alias using the exact same
     * Pterodactyl admin API authentication, 2FA, root-admin, and throttle middleware stack.
     */
    protected function registerLegacyAdminAliasRoutes(): void
    {
        $adminRoutes = $this->extensionPath('routes', 'admin.php');
        if (!is_file($adminRoutes)) {
            return;
        }

        $middleware = array_values(array_filter([
            'api',
            class_exists(RequireTwoFactorAuthentication::class) ? RequireTwoFactorAuthentication::class : null,
            'admin-api',
            'throttle:api.admin',
            class_exists(EnsureExtensionIsAvailable::class) ? EnsureExtensionIsAvailable::class . ':' . $this->id() : null,
        ]));

        Route::middleware($middleware)
            ->prefix('api/admin/extensions/github-manager')
            ->name('extensions.' . $this->id() . '.legacy-admin.')
            ->group(fn () => require $adminRoutes);
    }
}
