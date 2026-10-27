<?php

namespace GithubManager;

use Pterodactyl\Extensions\ExtensionProvider;
use Pterodactyl\Services\Extensions\ExtensionSettingDefinition;
use Pterodactyl\Services\Extensions\ExtensionSettingsDefinition;
use Illuminate\Support\Facades\Route;
use GithubManager\Http\Controllers\GithubWebhookController;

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
}
