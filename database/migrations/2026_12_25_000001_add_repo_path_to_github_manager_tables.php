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
        if (Schema::hasTable('ext_github_repos') && !Schema::hasColumn('ext_github_repos', 'repo_path')) {
            Schema::table('ext_github_repos', function (Blueprint $table) {
                $table->string('repo_path', 255)->default('')->after('branch');
            });
        }

        if (Schema::hasTable('ext_github_deploy_logs')) {
            Schema::table('ext_github_deploy_logs', function (Blueprint $table) {
                if (!Schema::hasColumn('ext_github_deploy_logs', 'repo_name')) {
                    $table->string('repo_name', 255)->nullable()->after('extension_id');
                }
                if (!Schema::hasColumn('ext_github_deploy_logs', 'branch')) {
                    $table->string('branch', 128)->nullable()->after('repo_name');
                }
                if (!Schema::hasColumn('ext_github_deploy_logs', 'repo_path')) {
                    $table->string('repo_path', 255)->default('')->after('branch');
                }
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('ext_github_repos') && Schema::hasColumn('ext_github_repos', 'repo_path')) {
            Schema::table('ext_github_repos', function (Blueprint $table) {
                $table->dropColumn('repo_path');
            });
        }

        if (Schema::hasTable('ext_github_deploy_logs')) {
            Schema::table('ext_github_deploy_logs', function (Blueprint $table) {
                foreach (['repo_path', 'branch', 'repo_name'] as $column) {
                    if (Schema::hasColumn('ext_github_deploy_logs', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
