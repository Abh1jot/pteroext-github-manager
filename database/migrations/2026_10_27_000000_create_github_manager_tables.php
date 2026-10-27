<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (!Schema::hasTable('ext_github_repos')) {
            Schema::create('ext_github_repos', function (Blueprint $table) {
                $table->bigIncrements('id');
                $table->string('extension_id', 64)->unique();
                $table->string('extension_name', 128)->nullable();
                $table->string('repo_name', 255); // e.g. "Abh1jot/pteroext-mod-manager"
                $table->string('branch', 128)->default('main');
                $table->string('installed_path', 255)->nullable();
                $table->string('current_commit', 64)->nullable();
                $table->text('current_commit_message')->nullable();
                $table->string('latest_commit', 64)->nullable();
                $table->text('latest_commit_message')->nullable();
                $table->string('latest_commit_author', 128)->nullable();
                $table->boolean('is_private')->default(false);
                $table->boolean('auto_deploy')->default(true);
                $table->string('status', 32)->default('idle'); // idle, synced, update_available, deploying, error
                $table->timestamp('last_sync_at')->nullable();
                $table->timestamp('last_deploy_at')->nullable();
                $table->text('last_error')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('ext_github_deploy_logs')) {
            Schema::create('ext_github_deploy_logs', function (Blueprint $table) {
                $table->bigIncrements('id');
                $table->unsignedBigInteger('repo_id')->nullable();
                $table->string('extension_id', 64)->index();
                $table->string('commit_hash', 64)->nullable();
                $table->text('commit_message')->nullable();
                $table->string('author', 128)->nullable();
                $table->string('trigger', 32)->default('webhook'); // webhook, manual_install, manual_update, scan
                $table->string('status', 32)->default('success'); // success, failed, in_progress
                $table->mediumText('output')->nullable();
                $table->integer('duration_ms')->nullable();
                $table->timestamp('created_at')->useCurrent();
            });
        }

        if (!Schema::hasTable('ext_github_settings')) {
            Schema::create('ext_github_settings', function (Blueprint $table) {
                $table->string('key', 64)->primary();
                $table->text('value')->nullable();
                $table->timestamps();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('ext_github_settings');
        Schema::dropIfExists('ext_github_deploy_logs');
        Schema::dropIfExists('ext_github_repos');
    }
};
