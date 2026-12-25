<?php

use Illuminate\Support\Facades\Route;
use GithubManager\Http\Controllers\AdminGithubManagerController;

Route::get('/dashboard', [AdminGithubManagerController::class, 'getDashboard']);
Route::post('/settings', [AdminGithubManagerController::class, 'saveSettings']);
Route::post('/regenerate-webhook-secret', [AdminGithubManagerController::class, 'regenerateWebhookSecret']);
Route::post('/test-connection', [AdminGithubManagerController::class, 'testConnection']);
Route::post('/detect-repo', [AdminGithubManagerController::class, 'detectRepo']);
Route::post('/install-repo', [AdminGithubManagerController::class, 'installRepo']);
Route::post('/install-batch', [AdminGithubManagerController::class, 'installBatch']);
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
