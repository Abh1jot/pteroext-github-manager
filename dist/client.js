await Promise.all(["github-manager.css"].map(file => new Promise((resolve, reject) => {const href = new URL(file, import.meta.url).href;if (document.querySelector('link[href="' + href + '"]')) return resolve();const link = document.createElement('link');link.rel = 'stylesheet';link.href = href;link.onload = () => resolve();link.onerror = () => { link.remove(); reject(new Error('Unable to load extension stylesheet: ' + file)); };document.head.append(link);})));
import { definePterodactylExtension as e, toast as t } from "@pterodactyl/sdk";
import { useCallback as n, useEffect as r, useState as i } from "react";
import { Fragment as a, jsx as o, jsxs as s } from "react/jsx-runtime";
// src/client/screens/AdminGithubManagerScreen.tsx
var ee = "/api/admin/extensions/github-extension-manager", c = "/api/admin/extensions/github-manager";
function l(e) {
	if (!e) return "#";
	try {
		let t = new URL(e, window.location.origin);
		if (t.protocol === "https:" || t.protocol === "http:") return t.href;
	} catch {}
	return "#";
}
function te(e, t, n) {
	if (!e) return "#";
	let r = `https://github.com/${e}`;
	if (!t && !n) return l(r);
	let i = (t || "main").split("/").map(encodeURIComponent).join("/");
	return l(n ? `${r}/tree/${i}/${n.split("/").filter(Boolean).map(encodeURIComponent).join("/")}` : `${r}/tree/${i}`);
}
function u() {
	let e = typeof window < "u" && (window.PterodactylUser?.root_admin === !0 || window.PterodactylUser?.root_admin === 1 || window.PterodactylUser?.admin === !0 || window.store?.getState?.()?.user?.data?.rootAdmin === !0), [u, d] = i("installed"), [ne, re] = i(!0), [f, p] = i([]), [m, ie] = i([]), [h, g] = i(null), [_, ae] = i(null), [v, oe] = i(!1), [se, ce] = i(""), [le, ue] = i(""), [de, et] = i(""), [tt, nt] = i(!1), [rt, it] = i(!1), [y, at] = i(!1), [ot, b] = i(null), [x, st] = i(!1), [ct, lt] = i(null), [ut, dt] = i(!1), [S, C] = i({
		current: 0,
		total: 0,
		currentName: ""
	}), [w, T] = i(""), [E, D] = i(""), [O, k] = i(""), [A, en] = i(!0), [tn, nn] = i(!1), [j, M] = i(null), [N, P] = i([]), [F, I] = i(!1), [rn, an] = i(null), [L, on] = i(!1), [R, sn] = i([]), [z, B] = i(""), [V, cn] = i(!1), [H, ln] = i("main"), [un, dn] = i(!0), [er, tr] = i(!1), [nr, rr] = i(!1), [ir, ar] = i(!1), [or, U] = i(!1), [sr, W] = i(""), [cr, G] = i(""), [lr, K] = i(!1), [q, ur] = i(null), [J, dr] = i(""), [ei, ti] = i(""), [ni, ri] = i(""), [ii, ai] = i(!0), [oi, si] = i(!1), [ci, li] = i(!1), [ui, di] = i(!1), ea = () => {
		let e = {};
		if (typeof document > "u") return e;
		let t = document.querySelector("meta[name=\"csrf-token\"]")?.getAttribute("content");
		t && (e["X-CSRF-TOKEN"] = t);
		let n = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
		if (n) try {
			e["X-XSRF-TOKEN"] = decodeURIComponent(n[1]);
		} catch {
			e["X-XSRF-TOKEN"] = n[1];
		}
		return e;
	}, Y = n(async (e, t = {}) => {
		let n = () => ({
			Accept: "application/json",
			...t.body ? { "Content-Type": "application/json" } : {},
			...ea(),
			...t.headers || {}
		}), r = await fetch(`${ee}${e}`, {
			credentials: "same-origin",
			...t,
			headers: n()
		});
		r.status === 404 && (r = await fetch(`${c}${e}`, {
			credentials: "same-origin",
			...t,
			headers: n()
		}));
		let i = await r.text(), a = null;
		try {
			a = i ? JSON.parse(i) : {};
		} catch {
			a = {
				success: !1,
				error: r.ok ? "Unexpected non-JSON response from server." : `Server error (HTTP ${r.status}).`
			};
		}
		return {
			ok: r.ok,
			status: r.status,
			data: a
		};
	}, []), X = n(async () => {
		try {
			re(!0);
			let { ok: e, data: t } = await Y("/dashboard");
			e && t && (p(t.extensions || []), ie(t.recent_logs || []), oe(!!t.github_configured), g(t.github_user || null), ae(t.rate_limit || null), ce(t.masked_pat || ""), ue(t.webhook_url || ""), et(t.webhook_secret || ""), t.default_branch && ln(t.default_branch), typeof t.auto_backup == "boolean" && dn(t.auto_backup));
		} catch (e) {
			console.error("[GithubManager] Dashboard fetch failed:", e);
		} finally {
			re(!1);
		}
	}, [Y]);
	r(() => {
		X();
	}, [X]);
	let Z = n(async (e, n, r) => {
		if (!e.trim()) t.error("Please enter a GitHub repository (e.g. owner/repo or a /tree/branch/path URL).");
		else try {
			nn(!0), M(null), P([]);
			let { ok: i, data: a } = await Y("/detect-repo", {
				method: "POST",
				body: JSON.stringify({
					repo: e.trim(),
					branch: n.trim() || void 0,
					repo_path: r.trim() || void 0
				})
			});
			if (i && a.success) {
				M(a), a.branch && D(a.branch), typeof a.repo_path == "string" && a.repo_path !== "" && k(a.repo_path);
				let n = a.detection?.extensions || [], r = n.filter((e) => e.valid && !e.same_source).map((e) => e.repo_path);
				P(r), n.length > 1 ? t.success(`Found ${n.length} extensions across trees in ${a.repo?.full_name || e}!`) : a.detection?.found ? t.success("Extension repository detected and validated!") : t.warning(a.detection?.error || "No valid extension.json detected.");
			} else t.error(a.error || "Failed to detect extension in repository.");
		} catch (e) {
			t.error(e.message || "Error probing repository.");
		} finally {
			nn(!1);
		}
	}, [Y]), ta = async () => {
		try {
			at(!0);
			let { ok: e, data: n } = await Y("/check-updates", { method: "POST" });
			e && n.success ? (t.success(`Check complete! Found ${n.updates_found} update(s) across ${n.total_checked} tracked extension(s).`), X()) : t.error(n.error || "Failed to check updates.");
		} catch (e) {
			t.error(e.message || "Error checking for updates.");
		} finally {
			at(!1);
		}
	}, na = async (e) => {
		if (e.repo_id) try {
			b(e.id);
			let { ok: n, data: r } = await Y(`/update-repo/${e.repo_id}`, { method: "POST" });
			n && r.success ? (t.success(`Extension '${e.name}' updated successfully!`), r.deployment?.output && (W(`Deployment Output: ${e.name}`), G(r.deployment.output), U(!0)), X()) : t.error(r.error || "Update failed.");
		} catch (e) {
			t.error(e.message || "Network error while updating extension.");
		} finally {
			b(null);
		}
	}, ra = async () => {
		let e = f.filter((e) => e.has_update && e.repo_id);
		if (e.length === 0) {
			t.info("No extensions currently have updates pending.");
			return;
		}
		if (!window.confirm(`Safe Batch Update: Are you sure you want to update all ${e.length} extensions sequentially?

This will back up existing files (if enabled), download the latest commits, execute database migrations, sync public assets, and flush panel caches cleanly one by one.`)) return;
		st(!0), C({
			current: 0,
			total: e.length,
			currentName: "Initializing..."
		});
		let n = 0, r = 0, i = [], a = [`[${(/* @__PURE__ */ new Date()).toLocaleTimeString()}] Starting sequential batch update of ${e.length} extensions...`, "--------------------------------------------------------------------------------"];
		for (let t = 0; t < e.length; t++) {
			let o = e[t];
			C({
				current: t + 1,
				total: e.length,
				currentName: o.name
			}), b(o.id);
			try {
				let { ok: s, status: ee, data: c } = await Y(`/update-repo/${o.repo_id}`, { method: "POST" });
				if (s && c.success) {
					n++;
					let r = c.deployment?.commit ? c.deployment.commit.slice(0, 7) : "latest", i = o.repo_path ? ` [tree: ${o.repo_path}]` : "";
					a.push(`✓ [${t + 1}/${e.length}] ${o.name}${i} (commit: ${r}) -> Successfully updated!`);
				} else r++, i.push(o.name), a.push(`✗ [${t + 1}/${e.length}] ${o.name} -> Failed: ${c.error || "HTTP " + ee}`);
			} catch (n) {
				r++, i.push(o.name), a.push(`✗ [${t + 1}/${e.length}] ${o.name} -> Error: ${n.message || "Network error"}`);
			}
		}
		a.push("--------------------------------------------------------------------------------"), a.push(`[${(/* @__PURE__ */ new Date()).toLocaleTimeString()}] Batch update completed: ${n} succeeded, ${r} failed.`), b(null), st(!1), C({
			current: 0,
			total: 0,
			currentName: ""
		}), await X(), r === 0 ? t.success(`All ${n} extensions were successfully updated!`) : t.warning(`Batch completed: ${n} updated, ${r} failed (${i.join(", ")}).`), W(`Batch Update Report (${n}/${e.length} Succeeded)`), G(a.join("\n")), U(!0);
	}, ia = async (e) => {
		if (e.repo_id) try {
			let { ok: n, data: r } = await Y(`/toggle-auto-deploy/${e.repo_id}`, { method: "POST" });
			n && r.success ? (t.success(r.message), p((t) => t.map((t) => t.id === e.id ? {
				...t,
				auto_deploy: r.auto_deploy
			} : t))) : t.error(r.error || "Failed to toggle auto-deploy.");
		} catch {
			t.error("Failed to toggle auto-deploy.");
		}
	}, aa = async (e) => {
		if (e.repo_id && window.confirm(`Are you sure you want to stop tracking '${e.name}' on GitHub? Existing extension files will NOT be deleted.`)) try {
			let { ok: n, data: r } = await Y(`/unlink-repo/${e.repo_id}`, { method: "DELETE" });
			n && r.success ? (t.success(`Unlinked repository for '${e.name}'.`), X()) : t.error(r.error || "Failed to unlink repository.");
		} catch {
			t.error("Failed to unlink repository.");
		}
	}, oa = async (e) => {
		let n = e.is_enabled === !1;
		try {
			lt(e.id);
			let { ok: r, data: i } = await Y(`/toggle-extension/${encodeURIComponent(e.id)}`, {
				method: "POST",
				body: JSON.stringify({ enabled: n })
			});
			r && i.success ? (t.success(i.message || `Extension '${e.name}' ${n ? "enabled" : "disabled"}.`), p((t) => t.map((t) => t.id === e.id ? {
				...t,
				is_enabled: n
			} : t)), i.output && Array.isArray(i.output) && (W(`${n ? "Enable" : "Disable"} Output: ${e.name}`), G(i.output.join("\n")))) : t.error(i.error || "Failed to toggle extension.");
		} catch (e) {
			t.error(e.message || "Error toggling extension.");
		} finally {
			lt(null);
		}
	}, sa = async (e, n = !1) => {
		if (!w.trim()) return;
		let r = e === void 0 ? O.trim() : e;
		try {
			I(!0), an(r);
			let { ok: e, data: i } = await Y("/install-repo", {
				method: "POST",
				body: JSON.stringify({
					repo: w.trim(),
					branch: E.trim() || void 0,
					repo_path: r || void 0,
					auto_deploy: A
				})
			});
			e && i.success ? (t.success(i.message || "Extension installed successfully!"), i.deployment?.output && (W(`Installation Output: ${i.deployment.extension_name}`), G(i.deployment.output), U(!0)), await X(), n ? await Z(w, E, "") : (T(""), k(""), M(null), P([]), d("installed"))) : t.error(i.error || "Installation failed.");
		} catch (e) {
			t.error(e.message || "Error during installation.");
		} finally {
			I(!1), an(null);
		}
	}, ca = async () => {
		if (w.trim() && N.length !== 0) try {
			I(!0);
			let { ok: e, data: n } = await Y("/install-batch", {
				method: "POST",
				body: JSON.stringify({
					repo: w.trim(),
					branch: E.trim() || void 0,
					auto_deploy: A,
					paths: N
				})
			}), r = n.installed || [], i = n.failed || [], a = [
				`Multi-tree install from ${w.trim()} (branch: ${E.trim() || "default"})`,
				"--------------------------------------------------------------------------------",
				...r.map((e) => `✓ ${e.extension_name} (${e.extension_id}) [tree: ${e.repo_path || "/"}] -> Installed!`),
				...i.map((e) => `✗ [tree: ${e.repo_path || "/"}] -> Failed: ${e.error}`)
			];
			W(`Multi-Tree Install Report (${r.length} Installed, ${i.length} Failed)`), G(a.join("\n")), U(!0), e && n.success ? t.success(n.message || `Installed ${r.length} extension(s)!`) : r.length > 0 ? t.warning(n.message || `Installed ${r.length}, failed ${i.length}.`) : t.error(n.error || n.message || "Multi-tree installation failed."), await X(), await Z(w, E, "");
		} catch (e) {
			t.error(e.message || "Error during multi-tree installation.");
		} finally {
			I(!1);
		}
	}, la = async () => {
		try {
			on(!0);
			let { ok: e, data: n } = await Y("/scan-github");
			e && n.success ? (sn(n.repositories || []), t.success(`Found ${n.repositories?.length || 0} repositories in your GitHub account.`)) : t.error(n.error || "Failed to scan GitHub account.");
		} catch (e) {
			t.error(e.message || "Error scanning repositories.");
		} finally {
			on(!1);
		}
	}, ua = async () => {
		if (q && J.trim()) try {
			si(!0);
			let { ok: e, data: n } = await Y("/link-existing", {
				method: "POST",
				body: JSON.stringify({
					extension_id: q.id,
					repo: J.trim(),
					branch: ei.trim() || void 0,
					repo_path: ni.trim() || void 0,
					auto_deploy: ii
				})
			});
			e && n.success ? (t.success(n.message), K(!1), dr(""), ti(""), ri(""), X()) : t.error(n.error || "Failed to link repository.");
		} catch (e) {
			t.error(e.message || "Error linking extension.");
		} finally {
			si(!1);
		}
	}, da = async () => {
		if (window.confirm("Clear all deployment audit logs? This action cannot be undone.")) try {
			dt(!0);
			let { ok: e, data: n } = await Y("/logs", { method: "DELETE" });
			e && n.success ? (ie([]), t.success(n.message || "Logs cleared.")) : t.error(n.error || "Failed to clear logs.");
		} catch {
			t.error("Error clearing logs.");
		} finally {
			dt(!1);
		}
	}, eo = async () => {
		if (window.confirm("Generate a new webhook secret? Existing GitHub webhooks will stop authenticating until you update their secret.")) try {
			it(!0);
			let { ok: e, data: n } = await Y("/regenerate-webhook-secret", { method: "POST" });
			e && n.success ? (et(n.webhook_secret || ""), nt(!0), t.success(n.message || "New webhook secret generated.")) : t.error(n.error || "Failed to regenerate secret.");
		} catch {
			t.error("Error regenerating webhook secret.");
		} finally {
			it(!1);
		}
	}, to = async () => {
		try {
			rr(!0);
			let { ok: e, data: n } = await Y("/settings", {
				method: "POST",
				body: JSON.stringify({
					github_pat: z.trim() || void 0,
					default_branch: H.trim() || void 0,
					auto_backup: un
				})
			});
			e && n.success ? (t.success(n.message || "Settings saved successfully!"), B(""), X()) : t.error(n.error || "Failed to save settings.");
		} catch (e) {
			t.error(e.message || "Network error while saving settings.");
		} finally {
			rr(!1);
		}
	}, no = async () => {
		if (window.confirm("Remove the stored GitHub Personal Access Token? Private repositories will no longer be accessible.")) try {
			ar(!0);
			let { ok: e, data: n } = await Y("/settings", {
				method: "POST",
				body: JSON.stringify({ clear_pat: !0 })
			});
			e && n.success ? (B(""), ce(""), g(null), oe(!1), t.success("Stored GitHub token removed."), X()) : t.error(n.error || "Failed to remove token.");
		} catch {
			t.error("Network error while removing token.");
		} finally {
			ar(!1);
		}
	}, ro = async () => {
		try {
			tr(!0);
			let { ok: e, data: n } = await Y("/test-connection", {
				method: "POST",
				body: JSON.stringify({ github_pat: z.trim() || void 0 })
			});
			e && n.success ? (t.success(`Connected to GitHub successfully as @${n.user?.login}!`), g(n.user), ae(n.rate_limit || null), oe(!0)) : t.error(n.error || "Authentication failed. Check your token.");
		} catch (e) {
			t.error(e.message || "Error verifying token.");
		} finally {
			tr(!1);
		}
	}, io = async (e, n) => {
		if (e) try {
			if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(e);
			else {
				let t = document.createElement("textarea");
				t.value = e, t.style.position = "fixed", t.style.opacity = "0", document.body.appendChild(t), t.select(), document.execCommand("copy"), document.body.removeChild(t);
			}
			n === "webhook" ? (li(!0), setTimeout(() => li(!1), 2e3)) : (di(!0), setTimeout(() => di(!1), 2e3)), t.success("Copied to clipboard!");
		} catch {
			t.error("Unable to copy automatically. Please select and copy manually.");
		}
	}, ao = (e) => {
		P((t) => t.includes(e) ? t.filter((t) => t !== e) : [...t, e]);
	};
	if (!e) return /* @__PURE__ */ o("div", {
		className: "pgh-container",
		children: /* @__PURE__ */ s("div", {
			className: "pgh-card",
			style: {
				textAlign: "center",
				padding: "40px"
			},
			children: [
				/* @__PURE__ */ o("div", {
					style: {
						color: "#ef4444",
						marginBottom: 12
					},
					children: /* @__PURE__ */ o("svg", {
						width: "48",
						height: "48",
						fill: "none",
						viewBox: "0 0 24 24",
						stroke: "currentColor",
						children: /* @__PURE__ */ o("path", {
							strokeLinecap: "round",
							strokeLinejoin: "round",
							strokeWidth: 2,
							d: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
						})
					})
				}),
				/* @__PURE__ */ o("h3", {
					className: "pgh-title",
					children: "Access Restricted"
				}),
				/* @__PURE__ */ o("p", {
					className: "pgh-subtitle",
					children: "You must be a root administrator to manage panel extensions and GitHub continuous deployment."
				})
			]
		})
	});
	let Q = f.filter((e) => e.has_update).length, $ = j?.detection?.extensions || [], oo = j?.branches || [], so = $.filter((e) => e.valid);
	return /* @__PURE__ */ s("div", {
		className: "pgh-container",
		children: [
			/* @__PURE__ */ s("div", {
				className: "pgh-header",
				children: [/* @__PURE__ */ s("div", {
					className: "pgh-title-group",
					children: [/* @__PURE__ */ o("div", {
						className: "pgh-icon-badge",
						children: /* @__PURE__ */ o("svg", {
							fill: "currentColor",
							viewBox: "0 0 24 24",
							children: /* @__PURE__ */ o("path", {
								fillRule: "evenodd",
								clipRule: "evenodd",
								d: "M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
							})
						})
					}), /* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h1", {
						className: "pgh-title",
						children: "GitHub Extension Hub"
					}), /* @__PURE__ */ o("p", {
						className: "pgh-subtitle",
						children: "Manage, install multiple extensions across trees & branches, and auto-deploy directly from GitHub."
					})] })]
				}), /* @__PURE__ */ s("div", {
					className: "pgh-header-actions",
					children: [
						h ? /* @__PURE__ */ s("div", {
							className: "pgh-user-pill",
							children: [
								h.avatar_url && /* @__PURE__ */ o("img", {
									src: l(h.avatar_url),
									alt: h.login,
									className: "pgh-user-avatar"
								}),
								/* @__PURE__ */ s("span", { children: ["@", h.login] }),
								_?.remaining !== null && _?.remaining !== void 0 && /* @__PURE__ */ s("span", {
									className: "pgh-rate-pill",
									title: "GitHub API rate limit remaining",
									children: [
										_.remaining,
										"/",
										_.limit ?? "?"
									]
								}),
								/* @__PURE__ */ o("span", {
									className: "pgh-badge pgh-badge-green",
									style: { fontSize: 10 },
									children: "Connected"
								})
							]
						}) : /* @__PURE__ */ s("button", {
							className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
							onClick: () => d("settings"),
							children: [/* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-amber",
								children: "PAT Required"
							}), "Configure Token"]
						}),
						Q > 0 && /* @__PURE__ */ o("button", {
							className: "pgh-btn pgh-btn-primary",
							onClick: ra,
							disabled: x || y,
							children: x ? /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ o("span", {
								className: "pgh-spinner",
								style: {
									width: 14,
									height: 14
								}
							}), /* @__PURE__ */ s("span", { children: [
								"Updating (",
								S.current,
								"/",
								S.total,
								")..."
							] })] }) : /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ o("svg", {
								width: "15",
								height: "15",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
								})
							}), /* @__PURE__ */ s("span", { children: [
								"Update All (",
								Q,
								")"
							] })] })
						}),
						/* @__PURE__ */ s("button", {
							className: "pgh-btn pgh-btn-primary",
							onClick: ta,
							disabled: y || x,
							children: [y ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : /* @__PURE__ */ o("svg", {
								width: "15",
								height: "15",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
								})
							}), "Check Updates"]
						})
					]
				})]
			}),
			/* @__PURE__ */ s("div", {
				className: "pgh-stats-grid",
				children: [
					/* @__PURE__ */ s("div", {
						className: "pgh-stat-card",
						children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("p", {
							className: "pgh-stat-label",
							children: "Total Installed"
						}), /* @__PURE__ */ o("p", {
							className: "pgh-stat-value",
							children: f.length
						})] }), /* @__PURE__ */ o("div", {
							className: "pgh-stat-icon-wrap pgh-icon-blue",
							children: /* @__PURE__ */ o("svg", {
								width: "22",
								height: "22",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
								})
							})
						})]
					}),
					/* @__PURE__ */ s("div", {
						className: "pgh-stat-card",
						children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("p", {
							className: "pgh-stat-label",
							children: "Tracked on GitHub"
						}), /* @__PURE__ */ o("p", {
							className: "pgh-stat-value",
							children: f.filter((e) => e.is_tracked).length
						})] }), /* @__PURE__ */ o("div", {
							className: "pgh-stat-icon-wrap pgh-icon-purple",
							children: /* @__PURE__ */ o("svg", {
								width: "22",
								height: "22",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"
								})
							})
						})]
					}),
					/* @__PURE__ */ s("div", {
						className: "pgh-stat-card",
						children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("p", {
							className: "pgh-stat-label",
							children: "Updates Available"
						}), /* @__PURE__ */ o("p", {
							className: "pgh-stat-value",
							style: { color: Q > 0 ? "#f59e0b" : "var(--pgh-text)" },
							children: Q
						})] }), /* @__PURE__ */ o("div", {
							className: "pgh-stat-icon-wrap pgh-icon-amber",
							children: /* @__PURE__ */ o("svg", {
								width: "22",
								height: "22",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10"
								})
							})
						})]
					}),
					/* @__PURE__ */ s("div", {
						className: "pgh-stat-card",
						children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("p", {
							className: "pgh-stat-label",
							children: "Auto-Deploy Active"
						}), /* @__PURE__ */ o("p", {
							className: "pgh-stat-value",
							children: f.filter((e) => e.auto_deploy).length
						})] }), /* @__PURE__ */ o("div", {
							className: "pgh-stat-icon-wrap pgh-icon-green",
							children: /* @__PURE__ */ o("svg", {
								width: "22",
								height: "22",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
								})
							})
						})]
					})
				]
			}),
			/* @__PURE__ */ s("div", {
				className: "pgh-tabs",
				children: [
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "installed" ? "active" : ""}`,
						onClick: () => d("installed"),
						children: [
							/* @__PURE__ */ o("svg", {
								width: "16",
								height: "16",
								fill: "none",
								viewBox: "0 0 24 24",
								stroke: "currentColor",
								children: /* @__PURE__ */ o("path", {
									strokeLinecap: "round",
									strokeLinejoin: "round",
									strokeWidth: 2,
									d: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
								})
							}),
							"Installed & Tracked",
							/* @__PURE__ */ o("span", {
								className: "pgh-tab-badge",
								children: f.length
							}),
							Q > 0 && /* @__PURE__ */ s("span", {
								className: "pgh-tab-badge badge-amber",
								children: [Q, " Update"]
							})
						]
					}),
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "install" ? "active" : ""}`,
						onClick: () => d("install"),
						children: [/* @__PURE__ */ o("svg", {
							width: "16",
							height: "16",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M12 4v16m8-8H4"
							})
						}), "Install from GitHub"]
					}),
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "discover" ? "active" : ""}`,
						onClick: () => {
							d("discover"), R.length === 0 && v && la();
						},
						children: [/* @__PURE__ */ o("svg", {
							width: "16",
							height: "16",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
							})
						}), "Auto-Discover Repos"]
					}),
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "webhooks" ? "active" : ""}`,
						onClick: () => d("webhooks"),
						children: [/* @__PURE__ */ o("svg", {
							width: "16",
							height: "16",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M13 10V3L4 14h7v7l9-11h-7z"
							})
						}), "Webhooks & Auto-Deploy"]
					}),
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "logs" ? "active" : ""}`,
						onClick: () => d("logs"),
						children: [/* @__PURE__ */ o("svg", {
							width: "16",
							height: "16",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
							})
						}), "Deployment Logs"]
					}),
					/* @__PURE__ */ s("button", {
						className: `pgh-tab-btn ${u === "settings" ? "active" : ""}`,
						onClick: () => d("settings"),
						children: [/* @__PURE__ */ s("svg", {
							width: "16",
							height: "16",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: [/* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
							}), /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M15 12a3 3 0 11-6 0 3 3 0 016 0z"
							})]
						}), "Settings & PAT"]
					})
				]
			}),
			u === "installed" && /* @__PURE__ */ o("div", { children: ne ? /* @__PURE__ */ s("div", {
				style: {
					textAlign: "center",
					padding: "60px"
				},
				children: [/* @__PURE__ */ o("span", {
					className: "pgh-spinner",
					style: {
						width: 32,
						height: 32
					}
				}), /* @__PURE__ */ o("p", {
					className: "pgh-subtitle",
					style: { marginTop: 12 },
					children: "Loading installed extensions..."
				})]
			}) : f.length === 0 ? /* @__PURE__ */ s("div", {
				className: "pgh-card",
				style: {
					textAlign: "center",
					padding: "60px"
				},
				children: [
					/* @__PURE__ */ o("h3", {
						className: "pgh-card-title",
						style: { justifyContent: "center" },
						children: "No Extensions Found"
					}),
					/* @__PURE__ */ o("p", {
						className: "pgh-card-desc",
						children: "No extensions are currently installed on this panel. Use the Install tab to add your first extension from GitHub."
					}),
					/* @__PURE__ */ o("button", {
						className: "pgh-btn pgh-btn-primary",
						style: { marginTop: 18 },
						onClick: () => d("install"),
						children: "Install from GitHub"
					})
				]
			}) : /* @__PURE__ */ s(a, { children: [Q > 0 && /* @__PURE__ */ s("div", {
				className: "pgh-batch-banner",
				children: [/* @__PURE__ */ s("div", {
					className: "pgh-batch-banner-left",
					children: [/* @__PURE__ */ o("div", {
						className: "pgh-batch-icon",
						children: /* @__PURE__ */ o("svg", {
							width: "22",
							height: "22",
							fill: "none",
							viewBox: "0 0 24 24",
							stroke: "currentColor",
							children: /* @__PURE__ */ o("path", {
								strokeLinecap: "round",
								strokeLinejoin: "round",
								strokeWidth: 2,
								d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
							})
						})
					}), /* @__PURE__ */ s("div", { children: [
						/* @__PURE__ */ s("div", {
							className: "pgh-batch-title-row",
							children: [/* @__PURE__ */ s("h4", {
								className: "pgh-batch-title",
								children: [
									Q,
									" Extension ",
									Q === 1 ? "Update" : "Updates",
									" Available"
								]
							}), /* @__PURE__ */ o("span", {
								className: "pgh-batch-tag",
								children: "Ready to Deploy"
							})]
						}),
						/* @__PURE__ */ o("p", {
							className: "pgh-batch-desc",
							children: x ? `Safely updating (${S.current}/${S.total}): ${S.currentName}...` : `There are ${Q} extensions with pending upstream commits. You can safely deploy all of them sequentially in one click.`
						}),
						x && /* @__PURE__ */ o("div", {
							className: "pgh-batch-progress-bar",
							children: /* @__PURE__ */ o("div", {
								className: "pgh-batch-progress-fill",
								style: { width: `${S.total > 0 ? S.current / S.total * 100 : 0}%` }
							})
						})
					] })]
				}), /* @__PURE__ */ o("div", { children: /* @__PURE__ */ o("button", {
					className: "pgh-btn-batch-update",
					onClick: ra,
					disabled: x || y,
					children: x ? /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ o("span", {
						className: "pgh-spinner",
						style: {
							width: 14,
							height: 14
						}
					}), /* @__PURE__ */ s("span", { children: [
						"Updating (",
						S.current,
						"/",
						S.total,
						")..."
					] })] }) : /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ o("svg", {
						width: "16",
						height: "16",
						fill: "none",
						viewBox: "0 0 24 24",
						stroke: "currentColor",
						children: /* @__PURE__ */ o("path", {
							strokeLinecap: "round",
							strokeLinejoin: "round",
							strokeWidth: 2,
							d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
						})
					}), /* @__PURE__ */ s("span", { children: [
						"Update All (",
						Q,
						") Safely"
					] })] })
				}) })]
			}), /* @__PURE__ */ o("div", {
				className: "pgh-ext-grid",
				children: f.map((e) => {
					let t = ot === e.id, n = te(e.repo_name, e.branch, e.repo_path);
					return /* @__PURE__ */ s("div", {
						className: `pgh-ext-card ${e.has_update ? "has-update-glow" : ""}`,
						children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ s("div", {
							className: "pgh-ext-top",
							children: [/* @__PURE__ */ o("div", {
								className: "pgh-ext-icon",
								children: /* @__PURE__ */ o("svg", {
									width: "22",
									height: "22",
									fill: "none",
									viewBox: "0 0 24 24",
									stroke: "currentColor",
									children: /* @__PURE__ */ o("path", {
										strokeLinecap: "round",
										strokeLinejoin: "round",
										strokeWidth: 2,
										d: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
									})
								})
							}), /* @__PURE__ */ s("div", {
								className: "pgh-ext-meta",
								children: [/* @__PURE__ */ s("div", {
									className: "pgh-ext-name-row",
									children: [
										/* @__PURE__ */ o("h3", {
											className: "pgh-ext-name",
											children: e.name
										}),
										/* @__PURE__ */ s("span", {
											className: "pgh-badge pgh-badge-muted",
											children: ["v", e.version]
										}),
										/* @__PURE__ */ o("span", {
											className: `pgh-badge ${e.is_enabled === !1 ? "pgh-badge-amber" : "pgh-badge-green"}`,
											children: e.is_enabled === !1 ? "Disabled" : "Active"
										}),
										e.is_tracked ? /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-blue",
											children: "Tracked"
										}) : /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-muted",
											children: "Local Only"
										})
									]
								}), /* @__PURE__ */ o("p", {
									className: "pgh-ext-desc",
									children: e.description || "No description provided."
								})]
							})]
						}), e.is_tracked ? /* @__PURE__ */ s("div", {
							className: "pgh-tracking-box",
							children: [
								/* @__PURE__ */ s("div", {
									className: "pgh-tracking-row",
									children: [/* @__PURE__ */ o("span", {
										style: { color: "var(--pgh-text-dim)" },
										children: "Repository:"
									}), /* @__PURE__ */ s("a", {
										href: n,
										target: "_blank",
										rel: "noopener noreferrer",
										className: "pgh-repo-link",
										children: [
											e.is_private && /* @__PURE__ */ o("svg", {
												width: "12",
												height: "12",
												fill: "none",
												viewBox: "0 0 24 24",
												stroke: "currentColor",
												children: /* @__PURE__ */ o("path", {
													strokeLinecap: "round",
													strokeLinejoin: "round",
													strokeWidth: 2,
													d: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
												})
											}),
											e.repo_name,
											/* @__PURE__ */ o("span", {
												className: "pgh-badge pgh-badge-muted",
												style: { fontSize: 10 },
												children: e.branch || "main"
											}),
											e.repo_path && /* @__PURE__ */ s("span", {
												className: "pgh-badge pgh-badge-purple",
												style: { fontSize: 10 },
												children: ["tree: ", e.repo_path]
											})
										]
									})]
								}),
								/* @__PURE__ */ s("div", {
									className: "pgh-tracking-row",
									children: [/* @__PURE__ */ o("span", {
										style: { color: "var(--pgh-text-dim)" },
										children: "Installed Commit:"
									}), /* @__PURE__ */ o("span", {
										className: "pgh-commit-snippet",
										children: e.current_commit ? e.current_commit.substring(0, 7) : "Unknown"
									})]
								}),
								e.last_error && /* @__PURE__ */ o("div", {
									className: "pgh-tracking-row",
									style: { marginTop: 6 },
									children: /* @__PURE__ */ s("span", {
										style: {
											color: "var(--pgh-danger)",
											fontSize: 11
										},
										children: ["Last Error: ", e.last_error]
									})
								}),
								e.has_update && /* @__PURE__ */ s("div", {
									className: "pgh-update-callout",
									children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ s("p", {
										style: {
											margin: 0,
											fontWeight: 700,
											color: "#f59e0b",
											fontSize: 12
										},
										children: [
											"Update Available! (",
											e.latest_commit?.substring(0, 7),
											")"
										]
									}), /* @__PURE__ */ o("p", {
										style: {
											margin: "2px 0 0 0",
											color: "var(--pgh-text-muted)",
											fontSize: 11
										},
										children: e.latest_commit_message ? e.latest_commit_message.substring(0, 60) : "New commits upstream."
									})] }), /* @__PURE__ */ o("button", {
										className: "pgh-btn pgh-btn-primary pgh-btn-sm",
										onClick: () => na(e),
										disabled: t || x,
										children: t ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Update Now"
									})]
								})
							]
						}) : /* @__PURE__ */ s("div", {
							className: "pgh-tracking-box",
							style: {
								textAlign: "center",
								padding: "12px"
							},
							children: [/* @__PURE__ */ o("p", {
								style: {
									margin: "0 0 8px 0",
									color: "var(--pgh-text-dim)",
									fontSize: 12
								},
								children: "This extension is installed on the panel but not linked to a GitHub repository."
							}), /* @__PURE__ */ o("button", {
								className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
								onClick: () => {
									ur(e), ti(H || ""), ri(""), K(!0);
								},
								disabled: x,
								children: "Link to GitHub Repository"
							})]
						})] }), /* @__PURE__ */ s("div", {
							className: "pgh-ext-actions",
							children: [e.is_tracked ? /* @__PURE__ */ s("label", {
								className: "pgh-switch-wrap",
								children: [/* @__PURE__ */ s("span", {
									className: "pgh-switch",
									children: [/* @__PURE__ */ o("input", {
										type: "checkbox",
										checked: !!e.auto_deploy,
										onChange: () => ia(e),
										disabled: x
									}), /* @__PURE__ */ o("span", { className: "pgh-slider" })]
								}), /* @__PURE__ */ o("span", { children: "Auto-Deploy on Push" })]
							}) : /* @__PURE__ */ o("div", {
								style: {
									fontSize: 11,
									color: "var(--pgh-text-dim)"
								},
								children: "Panel Extension"
							}), /* @__PURE__ */ s("div", {
								style: {
									display: "flex",
									gap: 6,
									alignItems: "center",
									flexWrap: "wrap"
								},
								children: [/* @__PURE__ */ o("button", {
									className: `pgh-btn pgh-btn-sm ${e.is_enabled === !1 ? "pgh-btn-primary" : "pgh-btn-secondary"}`,
									onClick: () => oa(e),
									disabled: ct === e.id || x,
									title: e.is_enabled === !1 ? "Enable extension in panel" : "Disable extension in panel",
									children: ct === e.id ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : e.is_enabled === !1 ? "Enable" : "Disable"
								}), e.is_tracked && /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ o("button", {
									className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
									onClick: () => na(e),
									disabled: t || x,
									title: "Pull and reinstall latest commit",
									children: t ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Pull"
								}), /* @__PURE__ */ o("button", {
									className: "pgh-btn pgh-btn-danger pgh-btn-sm",
									onClick: () => aa(e),
									disabled: x,
									title: "Stop tracking this repo",
									children: "Unlink"
								})] })]
							})]
						})]
					}, e.id);
				})
			})] }) }),
			u === "install" && /* @__PURE__ */ o("div", {
				style: {
					maxWidth: 880,
					margin: "0 auto"
				},
				children: /* @__PURE__ */ s("div", {
					className: "pgh-card",
					children: [
						/* @__PURE__ */ o("div", {
							className: "pgh-card-header",
							children: /* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h3", {
								className: "pgh-card-title",
								children: "Install Extension(s) from GitHub"
							}), /* @__PURE__ */ o("p", {
								className: "pgh-card-desc",
								children: "Install from a single repository, a specific subdirectory tree, a different branch, or pick multiple extensions from the same monorepo."
							})] })
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [
								/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "GitHub Repository or Tree URL"
								}),
								/* @__PURE__ */ o("input", {
									type: "text",
									className: "pgh-input",
									placeholder: "owner/repo or https://github.com/owner/repo/tree/branch/subdir",
									value: w,
									onChange: (e) => T(e.target.value)
								}),
								/* @__PURE__ */ s("p", {
									className: "pgh-input-hint",
									children: [
										"Supports ",
										/* @__PURE__ */ o("code", { children: "owner/repo" }),
										", repo URLs, and direct ",
										/* @__PURE__ */ o("code", { children: "/tree/branch/path" }),
										" URLs. Configure a PAT in Settings for private repositories."
									]
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-grid",
							children: [/* @__PURE__ */ s("div", {
								className: "pgh-form-group",
								children: [
									/* @__PURE__ */ o("label", {
										className: "pgh-label",
										children: "Branch / Tag (optional)"
									}),
									/* @__PURE__ */ o("input", {
										type: "text",
										className: "pgh-input",
										list: "pgh-branches-list",
										placeholder: "auto (default branch)",
										value: E,
										onChange: (e) => D(e.target.value)
									}),
									oo.length > 0 && /* @__PURE__ */ o("datalist", {
										id: "pgh-branches-list",
										children: oo.map((e) => /* @__PURE__ */ o("option", { value: e.name }, e.name))
									}),
									/* @__PURE__ */ o("p", {
										className: "pgh-input-hint",
										children: "Leave blank to use the repository's default branch."
									})
								]
							}), /* @__PURE__ */ s("div", {
								className: "pgh-form-group",
								children: [
									/* @__PURE__ */ o("label", {
										className: "pgh-label",
										children: "Tree / Subdirectory Path (optional)"
									}),
									/* @__PURE__ */ o("input", {
										type: "text",
										className: "pgh-input",
										placeholder: "e.g. packages/my-extension (blank = auto-detect)",
										value: O,
										onChange: (e) => k(e.target.value)
									}),
									/* @__PURE__ */ o("p", {
										className: "pgh-input-hint",
										children: "Leave blank to scan all trees in this repo & branch."
									})
								]
							})]
						}),
						/* @__PURE__ */ o("div", {
							className: "pgh-form-group",
							children: /* @__PURE__ */ s("label", {
								className: "pgh-switch-wrap",
								children: [/* @__PURE__ */ s("span", {
									className: "pgh-switch",
									children: [/* @__PURE__ */ o("input", {
										type: "checkbox",
										checked: A,
										onChange: (e) => en(e.target.checked)
									}), /* @__PURE__ */ o("span", { className: "pgh-slider" })]
								}), /* @__PURE__ */ o("span", {
									style: {
										color: "var(--pgh-text)",
										fontWeight: 600
									},
									children: "Enable Auto-Deploy on Push"
								})]
							})
						}),
						/* @__PURE__ */ s("div", {
							style: {
								display: "flex",
								gap: 12,
								flexWrap: "wrap",
								marginTop: 12
							},
							children: [/* @__PURE__ */ s("button", {
								className: "pgh-btn pgh-btn-secondary",
								onClick: () => Z(w, E, O),
								disabled: tn || !w.trim(),
								children: [tn ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : /* @__PURE__ */ o("svg", {
									width: "15",
									height: "15",
									fill: "none",
									viewBox: "0 0 24 24",
									stroke: "currentColor",
									children: /* @__PURE__ */ o("path", {
										strokeLinecap: "round",
										strokeLinejoin: "round",
										strokeWidth: 2,
										d: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
									})
								}), "Detect Trees & Inspect"]
							}), /* @__PURE__ */ s("button", {
								className: "pgh-btn pgh-btn-primary",
								onClick: () => sa(),
								disabled: F || !w.trim(),
								children: [F && rn === O.trim() ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : /* @__PURE__ */ o("svg", {
									width: "15",
									height: "15",
									fill: "none",
									viewBox: "0 0 24 24",
									stroke: "currentColor",
									children: /* @__PURE__ */ o("path", {
										strokeLinecap: "round",
										strokeLinejoin: "round",
										strokeWidth: 2,
										d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
									})
								}), "Install Directly"]
							})]
						}),
						j && /* @__PURE__ */ s("div", {
							style: {
								marginTop: 24,
								paddingTop: 20,
								borderTop: "1px solid var(--pgh-border)"
							},
							children: [
								/* @__PURE__ */ s("div", {
									style: {
										display: "flex",
										alignItems: "center",
										gap: 8,
										flexWrap: "wrap",
										marginBottom: 12
									},
									children: [
										j.detection?.found ? /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-green",
											children: $.length > 1 ? `${$.length} Extensions Found` : "Manifest Verified"
										}) : /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-danger",
											children: "No Valid Manifest"
										}),
										/* @__PURE__ */ s("span", {
											className: "pgh-badge pgh-badge-muted",
											children: ["branch: ", j.branch]
										}),
										j.repo?.private ? /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-amber",
											children: "Private"
										}) : /* @__PURE__ */ o("span", {
											className: "pgh-badge pgh-badge-muted",
											children: "Public"
										}),
										/* @__PURE__ */ s("span", {
											style: {
												fontSize: 13,
												color: "var(--pgh-text-muted)"
											},
											children: [
												"Commit: ",
												j.commit?.short_sha,
												" by ",
												j.commit?.author
											]
										})
									]
								}),
								j.detection?.truncated && /* @__PURE__ */ o("p", {
									style: {
										fontSize: 12,
										color: "var(--pgh-warning)",
										marginBottom: 12
									},
									children: "Repository tree is very large and was truncated by GitHub. Enter a specific Tree / Subdirectory Path above to inspect nested folders directly."
								}),
								$.length > 1 ? /* @__PURE__ */ s(a, { children: [/* @__PURE__ */ s("div", {
									className: "pgh-tree-toolbar",
									children: [/* @__PURE__ */ s("div", {
										style: {
											display: "flex",
											alignItems: "center",
											gap: 10,
											flexWrap: "wrap"
										},
										children: [
											/* @__PURE__ */ s("strong", {
												style: {
													fontSize: 13,
													color: "var(--pgh-text)"
												},
												children: [
													"Select trees to install from ",
													j.repo?.full_name,
													"@",
													j.branch,
													":"
												]
											}),
											/* @__PURE__ */ o("button", {
												className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
												onClick: () => P(so.map((e) => e.repo_path)),
												children: "Select All"
											}),
											/* @__PURE__ */ o("button", {
												className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
												onClick: () => P([]),
												children: "Clear"
											})
										]
									}), /* @__PURE__ */ o("button", {
										className: "pgh-btn pgh-btn-primary pgh-btn-sm",
										disabled: F || N.length === 0,
										onClick: ca,
										children: F ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : `Install Selected (${N.length})`
									})]
								}), /* @__PURE__ */ o("div", {
									className: "pgh-tree-list",
									children: $.map((e) => {
										let t = N.includes(e.repo_path), n = F && rn === e.repo_path;
										return /* @__PURE__ */ s("div", {
											className: `pgh-tree-item ${t ? "selected" : ""}`,
											children: [/* @__PURE__ */ s("div", {
												className: "pgh-tree-item-left",
												children: [/* @__PURE__ */ o("input", {
													type: "checkbox",
													className: "pgh-tree-checkbox",
													checked: t,
													disabled: !e.valid || F,
													onChange: () => ao(e.repo_path)
												}), /* @__PURE__ */ s("div", {
													style: { minWidth: 0 },
													children: [
														/* @__PURE__ */ s("div", {
															style: {
																display: "flex",
																alignItems: "center",
																gap: 8,
																flexWrap: "wrap",
																marginBottom: 4
															},
															children: [
																/* @__PURE__ */ o("strong", {
																	style: {
																		color: "var(--pgh-text)",
																		fontSize: 14
																	},
																	children: e.manifest.name || e.manifest.id
																}),
																/* @__PURE__ */ s("span", {
																	className: "pgh-badge pgh-badge-muted",
																	children: ["v", e.manifest.version || "1.0.0"]
																}),
																/* @__PURE__ */ s("span", {
																	className: "pgh-badge pgh-badge-purple",
																	children: ["tree: ", e.repo_path || "/"]
																}),
																e.same_source ? /* @__PURE__ */ o("span", {
																	className: "pgh-badge pgh-badge-green",
																	children: "Installed (This Tree)"
																}) : e.is_installed ? /* @__PURE__ */ s("span", {
																	className: "pgh-badge pgh-badge-amber",
																	children: [
																		"ID Installed (",
																		e.installed_branch || "local",
																		e.installed_repo_path ? `:${e.installed_repo_path}` : "",
																		")"
																	]
																}) : null,
																!e.valid && /* @__PURE__ */ o("span", {
																	className: "pgh-badge pgh-badge-danger",
																	children: "Invalid ID"
																})
															]
														}),
														/* @__PURE__ */ o("p", {
															style: {
																margin: 0,
																fontSize: 12,
																color: "var(--pgh-text-muted)"
															},
															children: e.manifest.description || "No description in manifest."
														}),
														/* @__PURE__ */ s("div", {
															style: {
																marginTop: 4,
																fontSize: 11,
																color: "var(--pgh-text-dim)"
															},
															children: [
																"ID: ",
																/* @__PURE__ */ o("code", { children: e.manifest.id }),
																" · Author: ",
																e.manifest.author || "Unknown",
																" · Path: ",
																/* @__PURE__ */ o("code", { children: e.path })
															]
														}),
														e.error && /* @__PURE__ */ o("div", {
															style: {
																marginTop: 4,
																fontSize: 11,
																color: "var(--pgh-danger)"
															},
															children: e.error
														})
													]
												})]
											}), /* @__PURE__ */ o("button", {
												className: "pgh-btn pgh-btn-primary pgh-btn-sm",
												disabled: !e.valid || F,
												onClick: () => sa(e.repo_path, !0),
												children: n ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : e.same_source ? "Reinstall" : "Install"
											})]
										}, e.path);
									})
								})] }) : $.length === 1 ? (() => {
									let e = $[0];
									return /* @__PURE__ */ s("div", {
										className: "pgh-tracking-box",
										style: { padding: 18 },
										children: [
											/* @__PURE__ */ s("div", {
												style: {
													display: "flex",
													alignItems: "center",
													gap: 8,
													flexWrap: "wrap",
													marginBottom: 6
												},
												children: [
													/* @__PURE__ */ o("h4", {
														style: {
															margin: 0,
															color: "var(--pgh-text)",
															fontSize: 16
														},
														children: e.manifest.name || "Unnamed Extension"
													}),
													/* @__PURE__ */ s("span", {
														className: "pgh-badge pgh-badge-purple",
														children: ["tree: ", e.repo_path || "/"]
													}),
													e.same_source && /* @__PURE__ */ o("span", {
														className: "pgh-badge pgh-badge-green",
														children: "Already Installed"
													})
												]
											}),
											/* @__PURE__ */ o("p", {
												style: {
													margin: "0 0 12px 0",
													color: "var(--pgh-text-muted)",
													fontSize: 13
												},
												children: e.manifest.description || "No description in manifest."
											}),
											/* @__PURE__ */ s("div", {
												style: {
													display: "grid",
													gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
													gap: 12,
													fontSize: 12
												},
												children: [
													/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("span", {
														style: { color: "var(--pgh-text-dim)" },
														children: "Extension ID:"
													}), /* @__PURE__ */ o("p", {
														style: {
															margin: "2px 0 0 0",
															fontWeight: 600,
															color: "#38bdf8"
														},
														children: e.manifest.id
													})] }),
													/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("span", {
														style: { color: "var(--pgh-text-dim)" },
														children: "Version:"
													}), /* @__PURE__ */ s("p", {
														style: {
															margin: "2px 0 0 0",
															fontWeight: 600,
															color: "var(--pgh-text)"
														},
														children: ["v", e.manifest.version || "1.0.0"]
													})] }),
													/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("span", {
														style: { color: "var(--pgh-text-dim)" },
														children: "Author:"
													}), /* @__PURE__ */ o("p", {
														style: {
															margin: "2px 0 0 0",
															fontWeight: 600,
															color: "var(--pgh-text)"
														},
														children: e.manifest.author || "Unknown"
													})] }),
													/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("span", {
														style: { color: "var(--pgh-text-dim)" },
														children: "Manifest Path:"
													}), /* @__PURE__ */ o("p", {
														style: {
															margin: "2px 0 0 0",
															fontWeight: 600,
															color: "var(--pgh-text)"
														},
														children: /* @__PURE__ */ o("code", { children: e.path })
													})] })
												]
											}),
											e.error && /* @__PURE__ */ o("p", {
												style: {
													margin: "12px 0 0 0",
													color: "var(--pgh-danger)",
													fontSize: 12
												},
												children: e.error
											}),
											/* @__PURE__ */ o("div", {
												style: {
													marginTop: 16,
													textAlign: "right"
												},
												children: /* @__PURE__ */ o("button", {
													className: "pgh-btn pgh-btn-primary",
													onClick: () => sa(e.repo_path, !1),
													disabled: F || !e.valid,
													children: F ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : e.same_source ? "Reinstall Now" : "Confirm & Install Now"
												})
											})
										]
									});
								})() : /* @__PURE__ */ o("div", {
									className: "pgh-tracking-box",
									style: {
										padding: 16,
										color: "var(--pgh-danger)"
									},
									children: j.detection?.error || "No valid extension.json found in this repository/branch."
								})
							]
						})
					]
				})
			}),
			u === "discover" && /* @__PURE__ */ o("div", { children: /* @__PURE__ */ s("div", {
				className: "pgh-card",
				children: [/* @__PURE__ */ s("div", {
					className: "pgh-card-header",
					children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h3", {
						className: "pgh-card-title",
						children: "Discover Extensions Across Your GitHub Account"
					}), /* @__PURE__ */ o("p", {
						className: "pgh-card-desc",
						children: "Scan all repositories in your account. Even if one extension from a repo is installed, you can browse and install additional trees or branches."
					})] }), /* @__PURE__ */ o("button", {
						className: "pgh-btn pgh-btn-primary pgh-btn-sm",
						onClick: la,
						disabled: L,
						children: L ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Re-Scan Account"
					})]
				}), v ? L ? /* @__PURE__ */ s("div", {
					style: {
						textAlign: "center",
						padding: "60px"
					},
					children: [/* @__PURE__ */ o("span", {
						className: "pgh-spinner",
						style: {
							width: 32,
							height: 32
						}
					}), /* @__PURE__ */ o("p", {
						className: "pgh-subtitle",
						style: { marginTop: 12 },
						children: "Scanning GitHub account for extension repositories..."
					})]
				}) : R.length === 0 ? /* @__PURE__ */ o("div", {
					style: {
						textAlign: "center",
						padding: "40px"
					},
					children: /* @__PURE__ */ o("p", {
						className: "pgh-subtitle",
						children: "No repositories scanned yet. Click \"Re-Scan Account\" above."
					})
				}) : /* @__PURE__ */ o("div", {
					className: "pgh-table-wrap",
					children: /* @__PURE__ */ s("table", {
						className: "pgh-table",
						children: [/* @__PURE__ */ o("thead", { children: /* @__PURE__ */ s("tr", { children: [
							/* @__PURE__ */ o("th", { children: "Repository" }),
							/* @__PURE__ */ o("th", { children: "Visibility" }),
							/* @__PURE__ */ o("th", { children: "Branch" }),
							/* @__PURE__ */ o("th", { children: "Description" }),
							/* @__PURE__ */ o("th", { children: "Status" }),
							/* @__PURE__ */ o("th", {
								style: { textAlign: "right" },
								children: "Action"
							})
						] }) }), /* @__PURE__ */ o("tbody", { children: R.map((e) => /* @__PURE__ */ s("tr", { children: [
							/* @__PURE__ */ o("td", { children: /* @__PURE__ */ o("a", {
								href: l(e.html_url),
								target: "_blank",
								rel: "noopener noreferrer",
								className: "pgh-repo-link",
								children: e.full_name
							}) }),
							/* @__PURE__ */ o("td", { children: e.private ? /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-amber",
								children: "Private"
							}) : /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-muted",
								children: "Public"
							}) }),
							/* @__PURE__ */ o("td", { children: /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-muted",
								children: e.default_branch
							}) }),
							/* @__PURE__ */ o("td", {
								style: {
									maxWidth: 300,
									color: "var(--pgh-text-muted)"
								},
								children: e.description || "—"
							}),
							/* @__PURE__ */ o("td", { children: e.is_installed ? /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-green",
								children: e.installed_count && e.installed_count > 1 ? `${e.installed_count} Installed` : "Installed"
							}) : e.is_probable_extension ? /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-blue",
								children: "Probable Extension"
							}) : /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-muted",
								children: "Available"
							}) }),
							/* @__PURE__ */ o("td", {
								style: { textAlign: "right" },
								children: /* @__PURE__ */ s("div", {
									style: {
										display: "inline-flex",
										gap: 6
									},
									children: [e.is_installed && /* @__PURE__ */ o("button", {
										className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
										onClick: () => d("installed"),
										children: "Manage"
									}), /* @__PURE__ */ o("button", {
										className: "pgh-btn pgh-btn-primary pgh-btn-sm",
										onClick: () => {
											T(e.full_name), D(e.default_branch), k(""), d("install"), Z(e.full_name, e.default_branch, "");
										},
										children: e.is_installed ? "Browse Trees" : "Install / Inspect"
									})]
								})
							})
						] }, e.id)) })]
					})
				}) : /* @__PURE__ */ s("div", {
					style: {
						textAlign: "center",
						padding: "40px"
					},
					children: [/* @__PURE__ */ o("p", {
						className: "pgh-subtitle",
						style: { marginBottom: 16 },
						children: "A GitHub Personal Access Token is required to scan your repositories."
					}), /* @__PURE__ */ o("button", {
						className: "pgh-btn pgh-btn-primary",
						onClick: () => d("settings"),
						children: "Configure GitHub Token"
					})]
				})]
			}) }),
			u === "webhooks" && /* @__PURE__ */ o("div", {
				style: {
					maxWidth: 850,
					margin: "0 auto"
				},
				children: /* @__PURE__ */ s("div", {
					className: "pgh-card",
					children: [
						/* @__PURE__ */ o("div", {
							className: "pgh-card-header",
							children: /* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h3", {
								className: "pgh-card-title",
								children: "Continuous Deployment Webhook"
							}), /* @__PURE__ */ o("p", {
								className: "pgh-card-desc",
								children: "Trigger automatic updates on push with fail-closed HMAC SHA-256 verification and smart monorepo tree filtering."
							})] })
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [
								/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "Webhook Payload URL"
								}),
								/* @__PURE__ */ s("div", {
									className: "pgh-input-group",
									children: [/* @__PURE__ */ o("input", {
										type: "text",
										className: "pgh-input",
										readOnly: !0,
										value: le
									}), /* @__PURE__ */ o("button", {
										className: "pgh-btn pgh-btn-secondary",
										onClick: () => io(le, "webhook"),
										children: ci ? "Copied!" : "Copy URL"
									})]
								}),
								/* @__PURE__ */ o("p", {
									className: "pgh-input-hint",
									children: "Publicly accessible HTTPS endpoint that receives GitHub push webhooks."
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [
								/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "Secret Token (HMAC SHA-256, Encrypted at Rest)"
								}),
								/* @__PURE__ */ s("div", {
									className: "pgh-input-group",
									children: [
										/* @__PURE__ */ o("input", {
											type: tt ? "text" : "password",
											className: "pgh-input",
											readOnly: !0,
											value: de
										}),
										/* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-secondary",
											type: "button",
											onClick: () => nt(!tt),
											children: tt ? "Hide" : "Show"
										}),
										/* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-secondary",
											onClick: () => io(de, "secret"),
											children: ui ? "Copied!" : "Copy Secret"
										}),
										/* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-danger",
											onClick: eo,
											disabled: rt,
											children: rt ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Regenerate"
										})
									]
								}),
								/* @__PURE__ */ s("p", {
									className: "pgh-input-hint",
									children: [
										"Requests without a valid ",
										/* @__PURE__ */ o("code", { children: "X-Hub-Signature-256" }),
										" header are strictly rejected (fail-closed)."
									]
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							style: {
								marginTop: 24,
								paddingTop: 18,
								borderTop: "1px solid var(--pgh-border)"
							},
							children: [
								/* @__PURE__ */ o("h4", {
									style: {
										margin: "0 0 12px 0",
										color: "var(--pgh-text)",
										fontSize: 14
									},
									children: "How to configure your GitHub Webhook:"
								}),
								/* @__PURE__ */ s("ol", {
									style: {
										paddingLeft: 20,
										color: "var(--pgh-text-muted)",
										fontSize: 13,
										lineHeight: 1.8,
										margin: 0
									},
									children: [
										/* @__PURE__ */ s("li", { children: [
											"Open your extension repository (or monorepo) on ",
											/* @__PURE__ */ o("strong", { children: "GitHub" }),
											"."
										] }),
										/* @__PURE__ */ s("li", { children: [
											"Navigate to ",
											/* @__PURE__ */ o("strong", { children: "Settings" }),
											" → ",
											/* @__PURE__ */ o("strong", { children: "Webhooks" }),
											" → ",
											/* @__PURE__ */ o("strong", { children: "Add webhook" }),
											"."
										] }),
										/* @__PURE__ */ s("li", { children: [
											"Paste the ",
											/* @__PURE__ */ o("strong", { children: "Payload URL" }),
											" above into the Payload URL field."
										] }),
										/* @__PURE__ */ s("li", { children: [
											"Set ",
											/* @__PURE__ */ o("strong", { children: "Content type" }),
											" to ",
											/* @__PURE__ */ o("code", { children: "application/json" }),
											"."
										] }),
										/* @__PURE__ */ s("li", { children: [
											"Paste the ",
											/* @__PURE__ */ o("strong", { children: "Secret Token" }),
											" into the Secret field."
										] }),
										/* @__PURE__ */ s("li", { children: [
											"Select ",
											/* @__PURE__ */ o("strong", { children: "Just the push event" }),
											", check ",
											/* @__PURE__ */ o("strong", { children: "Active" }),
											", and click ",
											/* @__PURE__ */ o("strong", { children: "Add webhook" }),
											"."
										] })
									]
								}),
								/* @__PURE__ */ s("p", {
									style: {
										marginTop: 14,
										fontSize: 12,
										color: "var(--pgh-text-dim)"
									},
									children: [/* @__PURE__ */ o("strong", { children: "Multi-tree smart filtering:" }), " You only need one webhook per monorepo. When you push commits, only tracked extensions whose subdirectory tree (or branch) was touched are redeployed."]
								})
							]
						})
					]
				})
			}),
			u === "logs" && /* @__PURE__ */ o("div", { children: /* @__PURE__ */ s("div", {
				className: "pgh-card",
				children: [/* @__PURE__ */ s("div", {
					className: "pgh-card-header",
					children: [/* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h3", {
						className: "pgh-card-title",
						children: "Deployment Audit Logs"
					}), /* @__PURE__ */ o("p", {
						className: "pgh-card-desc",
						children: "Review past extension installations, updates, webhook triggers, and console traces."
					})] }), /* @__PURE__ */ s("div", {
						style: {
							display: "flex",
							gap: 8
						},
						children: [/* @__PURE__ */ o("button", {
							className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
							onClick: X,
							children: "Refresh Logs"
						}), m.length > 0 && /* @__PURE__ */ o("button", {
							className: "pgh-btn pgh-btn-danger pgh-btn-sm",
							onClick: da,
							disabled: ut,
							children: ut ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Clear Logs"
						})]
					})]
				}), m.length === 0 ? /* @__PURE__ */ o("div", {
					style: {
						textAlign: "center",
						padding: "40px"
					},
					children: /* @__PURE__ */ o("p", {
						className: "pgh-subtitle",
						children: "No deployment logs recorded yet."
					})
				}) : /* @__PURE__ */ o("div", {
					className: "pgh-table-wrap",
					children: /* @__PURE__ */ s("table", {
						className: "pgh-table",
						children: [/* @__PURE__ */ o("thead", { children: /* @__PURE__ */ s("tr", { children: [
							/* @__PURE__ */ o("th", { children: "Timestamp" }),
							/* @__PURE__ */ o("th", { children: "Extension" }),
							/* @__PURE__ */ o("th", { children: "Source / Tree" }),
							/* @__PURE__ */ o("th", { children: "Commit" }),
							/* @__PURE__ */ o("th", { children: "Trigger" }),
							/* @__PURE__ */ o("th", { children: "Author" }),
							/* @__PURE__ */ o("th", { children: "Duration" }),
							/* @__PURE__ */ o("th", { children: "Status" }),
							/* @__PURE__ */ o("th", {
								style: { textAlign: "right" },
								children: "Trace"
							})
						] }) }), /* @__PURE__ */ o("tbody", { children: m.map((e) => /* @__PURE__ */ s("tr", { children: [
							/* @__PURE__ */ o("td", {
								style: {
									color: "var(--pgh-text-dim)",
									fontSize: 12
								},
								children: new Date(e.created_at).toLocaleString()
							}),
							/* @__PURE__ */ o("td", {
								style: {
									fontWeight: 600,
									color: "#38bdf8"
								},
								children: e.extension_id
							}),
							/* @__PURE__ */ o("td", {
								style: {
									fontSize: 12,
									color: "var(--pgh-text-muted)"
								},
								children: e.repo_name ? /* @__PURE__ */ s("span", { children: [e.branch || "main", e.repo_path ? `:${e.repo_path}` : ""] }) : e.repo_path || "—"
							}),
							/* @__PURE__ */ s("td", { children: [/* @__PURE__ */ o("span", {
								className: "pgh-commit-snippet",
								children: e.commit_hash ? e.commit_hash.substring(0, 7) : "—"
							}), /* @__PURE__ */ o("span", {
								style: {
									fontSize: 11,
									color: "var(--pgh-text-muted)",
									marginLeft: 6
								},
								children: e.commit_message ? e.commit_message.substring(0, 30) : ""
							})] }),
							/* @__PURE__ */ o("td", { children: /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-muted",
								children: e.trigger
							}) }),
							/* @__PURE__ */ o("td", {
								style: { color: "var(--pgh-text-muted)" },
								children: e.author || "Unknown"
							}),
							/* @__PURE__ */ o("td", {
								style: { color: "var(--pgh-text-dim)" },
								children: e.duration_ms ? `${e.duration_ms} ms` : "—"
							}),
							/* @__PURE__ */ o("td", { children: e.status === "success" ? /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-green",
								children: "Success"
							}) : /* @__PURE__ */ o("span", {
								className: "pgh-badge pgh-badge-danger",
								children: "Failed"
							}) }),
							/* @__PURE__ */ o("td", {
								style: { textAlign: "right" },
								children: /* @__PURE__ */ o("button", {
									className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
									onClick: () => {
										W(`Deployment Log: ${e.extension_id} (${e.created_at})`), G(e.output || "No output recorded."), U(!0);
									},
									children: "Output"
								})
							})
						] }, e.id)) })]
					})
				})]
			}) }),
			u === "settings" && /* @__PURE__ */ o("div", {
				style: {
					maxWidth: 800,
					margin: "0 auto"
				},
				children: /* @__PURE__ */ s("div", {
					className: "pgh-card",
					children: [
						/* @__PURE__ */ o("div", {
							className: "pgh-card-header",
							children: /* @__PURE__ */ s("div", { children: [/* @__PURE__ */ o("h3", {
								className: "pgh-card-title",
								children: "GitHub Authentication & Preferences"
							}), /* @__PURE__ */ o("p", {
								className: "pgh-card-desc",
								children: "Your PAT and webhook secret are encrypted at rest using Laravel's application encryption key."
							})] })
						}),
						h && /* @__PURE__ */ s("div", {
							className: "pgh-tracking-box",
							style: {
								display: "flex",
								alignItems: "center",
								gap: 16,
								marginBottom: 20,
								flexWrap: "wrap"
							},
							children: [
								h.avatar_url && /* @__PURE__ */ o("img", {
									src: l(h.avatar_url),
									alt: h.login,
									style: {
										width: 48,
										height: 48,
										borderRadius: "50%"
									}
								}),
								/* @__PURE__ */ s("div", {
									style: { flex: 1 },
									children: [/* @__PURE__ */ o("h4", {
										style: {
											margin: "0 0 2px 0",
											color: "var(--pgh-text)",
											fontSize: 16
										},
										children: h.name || h.login
									}), /* @__PURE__ */ s("p", {
										style: {
											margin: 0,
											color: "var(--pgh-text-muted)",
											fontSize: 13
										},
										children: ["@", h.login]
									})]
								}),
								/* @__PURE__ */ s("div", {
									style: {
										display: "flex",
										gap: 10,
										flexWrap: "wrap"
									},
									children: [/* @__PURE__ */ s("span", {
										className: "pgh-badge pgh-badge-muted",
										children: [h.public_repos, " Public Repos"]
									}), /* @__PURE__ */ s("span", {
										className: "pgh-badge pgh-badge-amber",
										children: [h.total_private_repos, " Private Repos"]
									})]
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [
								/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "GitHub Personal Access Token (PAT)"
								}),
								/* @__PURE__ */ s("div", {
									className: "pgh-input-group",
									children: [
										/* @__PURE__ */ o("input", {
											type: V ? "text" : "password",
											className: "pgh-input",
											placeholder: se || "ghp_xxxxxxxxxxxxxxxxxxxx or github_pat_xxxx",
											value: z,
											onChange: (e) => B(e.target.value)
										}),
										/* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-secondary",
											type: "button",
											onClick: () => cn(!V),
											children: V ? "Hide" : "Show"
										}),
										/* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-secondary",
											type: "button",
											onClick: ro,
											disabled: er,
											children: er ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Verify Token"
										}),
										v && /* @__PURE__ */ o("button", {
											className: "pgh-btn pgh-btn-danger",
											type: "button",
											onClick: no,
											disabled: ir,
											children: ir ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Remove"
										})
									]
								}),
								/* @__PURE__ */ s("p", {
									className: "pgh-input-hint",
									children: [
										"Supports classic tokens (",
										/* @__PURE__ */ o("code", { children: "repo" }),
										" scope) and fine-grained PATs (",
										/* @__PURE__ */ o("code", { children: "Contents: Read" }),
										" and ",
										/* @__PURE__ */ o("code", { children: "Metadata: Read" }),
										")."
									]
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [
								/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "Default Target Branch"
								}),
								/* @__PURE__ */ o("input", {
									type: "text",
									className: "pgh-input",
									placeholder: "main",
									value: H,
									onChange: (e) => ln(e.target.value)
								}),
								/* @__PURE__ */ o("p", {
									className: "pgh-input-hint",
									children: "Fallback branch pre-filled when linking existing extensions."
								})
							]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [/* @__PURE__ */ s("label", {
								className: "pgh-switch-wrap",
								children: [/* @__PURE__ */ s("span", {
									className: "pgh-switch",
									children: [/* @__PURE__ */ o("input", {
										type: "checkbox",
										checked: un,
										onChange: (e) => dn(e.target.checked)
									}), /* @__PURE__ */ o("span", { className: "pgh-slider" })]
								}), /* @__PURE__ */ o("span", {
									style: {
										color: "var(--pgh-text)",
										fontWeight: 600
									},
									children: "Create backup snapshot before overwriting extensions"
								})]
							}), /* @__PURE__ */ s("p", {
								className: "pgh-input-hint",
								children: [
									"Saves up to the last 3 snapshots per extension in ",
									/* @__PURE__ */ o("code", { children: "storage/app/backups/extensions" }),
									"."
								]
							})]
						}),
						/* @__PURE__ */ o("div", {
							style: {
								marginTop: 24,
								textAlign: "right"
							},
							children: /* @__PURE__ */ o("button", {
								className: "pgh-btn pgh-btn-primary",
								onClick: to,
								disabled: nr,
								children: nr ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Save Settings"
							})
						})
					]
				})
			}),
			lr && q && /* @__PURE__ */ o("div", {
				className: "pgh-modal-backdrop",
				onClick: () => K(!1),
				children: /* @__PURE__ */ s("div", {
					className: "pgh-modal",
					onClick: (e) => e.stopPropagation(),
					children: [
						/* @__PURE__ */ s("div", {
							className: "pgh-modal-header",
							children: [/* @__PURE__ */ s("h3", {
								className: "pgh-modal-title",
								children: [
									"Link '",
									q.name,
									"' to GitHub"
								]
							}), /* @__PURE__ */ o("button", {
								className: "pgh-modal-close",
								onClick: () => K(!1),
								children: "✕"
							})]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-group",
							children: [/* @__PURE__ */ o("label", {
								className: "pgh-label",
								children: "GitHub Repository or Tree URL"
							}), /* @__PURE__ */ o("input", {
								type: "text",
								className: "pgh-input",
								placeholder: "owner/repo or https://github.com/owner/repo/tree/main/subdir",
								value: J,
								onChange: (e) => dr(e.target.value)
							})]
						}),
						/* @__PURE__ */ s("div", {
							className: "pgh-form-grid",
							children: [/* @__PURE__ */ s("div", {
								className: "pgh-form-group",
								children: [/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "Branch (optional)"
								}), /* @__PURE__ */ o("input", {
									type: "text",
									className: "pgh-input",
									placeholder: "auto (default branch)",
									value: ei,
									onChange: (e) => ti(e.target.value)
								})]
							}), /* @__PURE__ */ s("div", {
								className: "pgh-form-group",
								children: [/* @__PURE__ */ o("label", {
									className: "pgh-label",
									children: "Tree / Subdirectory Path (optional)"
								}), /* @__PURE__ */ o("input", {
									type: "text",
									className: "pgh-input",
									placeholder: "e.g. packages/my-ext",
									value: ni,
									onChange: (e) => ri(e.target.value)
								})]
							})]
						}),
						/* @__PURE__ */ o("div", {
							className: "pgh-form-group",
							children: /* @__PURE__ */ s("label", {
								className: "pgh-switch-wrap",
								children: [/* @__PURE__ */ s("span", {
									className: "pgh-switch",
									children: [/* @__PURE__ */ o("input", {
										type: "checkbox",
										checked: ii,
										onChange: (e) => ai(e.target.checked)
									}), /* @__PURE__ */ o("span", { className: "pgh-slider" })]
								}), /* @__PURE__ */ o("span", {
									style: { color: "var(--pgh-text)" },
									children: "Enable Auto-Deploy on Push"
								})]
							})
						}),
						/* @__PURE__ */ s("div", {
							style: {
								display: "flex",
								justifyContent: "flex-end",
								gap: 12,
								marginTop: 20
							},
							children: [/* @__PURE__ */ o("button", {
								className: "pgh-btn pgh-btn-secondary",
								onClick: () => K(!1),
								children: "Cancel"
							}), /* @__PURE__ */ o("button", {
								className: "pgh-btn pgh-btn-primary",
								onClick: ua,
								disabled: oi || !J.trim(),
								children: oi ? /* @__PURE__ */ o("span", { className: "pgh-spinner" }) : "Link Repository"
							})]
						})
					]
				})
			}),
			or && /* @__PURE__ */ o("div", {
				className: "pgh-modal-backdrop",
				onClick: () => U(!1),
				children: /* @__PURE__ */ s("div", {
					className: "pgh-modal",
					style: { maxWidth: 800 },
					onClick: (e) => e.stopPropagation(),
					children: [
						/* @__PURE__ */ s("div", {
							className: "pgh-modal-header",
							children: [/* @__PURE__ */ o("h3", {
								className: "pgh-modal-title",
								children: sr || "Terminal Trace"
							}), /* @__PURE__ */ o("button", {
								className: "pgh-modal-close",
								onClick: () => U(!1),
								children: "✕"
							})]
						}),
						/* @__PURE__ */ o("pre", {
							className: "pgh-terminal",
							children: cr
						}),
						/* @__PURE__ */ o("div", {
							style: {
								textAlign: "right",
								marginTop: 16
							},
							children: /* @__PURE__ */ o("button", {
								className: "pgh-btn pgh-btn-secondary",
								onClick: () => U(!1),
								children: "Close"
							})
						})
					]
				})
			})
		]
	});
}
// src/client/index.tsx
var d = e({ setup({ screens: e } = {}) {
	e && typeof e.register == "function" && e.register("admin-github-manager", () => Promise.resolve({ default: u }));
} });
export { d as default };