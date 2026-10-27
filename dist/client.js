await Promise.all(["github-manager.css"].map(file => new Promise((resolve, reject) => {const href = new URL(file, import.meta.url).href;if (document.querySelector('link[href="' + href + '"]')) return resolve();const link = document.createElement('link');link.rel = 'stylesheet';link.href = href;link.onload = () => resolve();link.onerror = () => { link.remove(); reject(new Error('Unable to load extension stylesheet: ' + file)); };document.head.append(link);})));
import { toast as s, definePterodactylExtension as tt } from "@pterodactyl/sdk";
import { jsx as e, jsxs as n, Fragment as T } from "react/jsx-runtime";
import { useState as i, useEffect as nt } from "react";
function at() {
  const S = typeof window < "u" && (window.PterodactylUser?.root_admin === !0 || window.PterodactylUser?.root_admin === 1 || window.PterodactylUser?.admin === !0 || window.store?.getState?.()?.user?.data?.rootAdmin === !0), [h, p] = i("installed"), [Le, X] = i(!0), [k, j] = i([]), [J, q] = i([]), [o, M] = i(null), [je, U] = i(!1), [Ee, Y] = i(""), [Q, Z] = i(""), [W, ee] = i(""), [E, te] = i(!1), [$e, $] = i(null), [d, ne] = i(!1), [m, B] = i({ current: 0, total: 0, currentName: "" }), [x, I] = i(""), [D, ae] = i("main"), [ie, Pe] = i(!0), [se, re] = i(!1), [u, G] = i(null), [P, le] = i(!1), [F, oe] = i(!1), [z, Re] = i([]), [V, ce] = i(""), [K, Oe] = i(!1), [de, He] = i("main"), [he, pe] = i(!1), [ge, me] = i(!1), [Me, w] = i(!1), [Ue, A] = i(""), [We, _] = i(""), [Be, L] = i(!1), [R, Ie] = i(null), [O, ue] = i(""), [be, De] = i("main"), [fe, Ge] = i(!0), [ye, ve] = i(!1), [Fe, Ne] = i(!1), [ze, ke] = i(!1), l = () => {
    if (typeof document > "u") return "";
    const t = document.querySelector('meta[name="csrf-token"]');
    if (t) return t.getAttribute("content") || "";
    const a = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
    return a ? decodeURIComponent(a[1]) : "";
  }, y = async () => {
    try {
      X(!0);
      const t = await fetch("/api/admin/extensions/github-extension-manager/dashboard", {
        headers: {
          Accept: "application/json",
          "X-CSRF-TOKEN": l()
        }
      });
      if (t.ok) {
        const a = await t.json();
        j(a.extensions || []), q(a.recent_logs || []), U(a.github_configured || !1), M(a.github_user || null), Y(a.masked_pat || ""), Z(a.webhook_url || ""), ee(a.webhook_secret || "");
      } else if (t.status === 404) {
        const a = await fetch("/api/admin/extensions/github-manager/dashboard", {
          headers: { Accept: "application/json", "X-CSRF-TOKEN": l() }
        });
        if (a.ok) {
          const r = await a.json();
          j(r.extensions || []), q(r.recent_logs || []), U(r.github_configured || !1), M(r.github_user || null), Y(r.masked_pat || ""), Z(r.webhook_url || ""), ee(r.webhook_secret || "");
        }
      }
    } catch (t) {
      console.error("[GithubManager] Dashboard fetch failed:", t);
    } finally {
      X(!1);
    }
  };
  nt(() => {
    y();
  }, []);
  const Ve = async () => {
    try {
      te(!0);
      const a = await (await fetch("/api/admin/extensions/github-extension-manager/check-updates", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": l()
        }
      })).json();
      a.success ? (s.success(`Check complete! Found ${a.updates_found} update(s) across ${a.total_checked} tracked repositories.`), y()) : s.error(a.error || "Failed to check updates.");
    } catch (t) {
      s.error(t.message || "Error checking for updates.");
    } finally {
      te(!1);
    }
  }, xe = async (t) => {
    if (t.repo_id)
      try {
        $(t.id);
        const r = await (await fetch(`/api/admin/extensions/github-extension-manager/update-repo/${t.repo_id}`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          }
        })).json();
        r.success ? (s.success(`Extension '${t.name}' updated successfully!`), r.deployment?.output && (A(`Deployment Output: ${t.name}`), _(r.deployment.output), w(!0)), y()) : s.error(r.error || "Update failed.");
      } catch (a) {
        s.error(a.message || "Network error while updating extension.");
      } finally {
        $(null);
      }
  }, we = async () => {
    const t = k.filter((f) => f.has_update && f.repo_id);
    if (t.length === 0) {
      s.info("No extensions currently have updates pending.");
      return;
    }
    if (!window.confirm(
      `Safe Batch Update: Are you sure you want to update all ${t.length} extensions sequentially?

This will download the latest commits, execute database migrations, touch public assets, and flush panel caches cleanly one by one.`
    )) return;
    ne(!0), B({ current: 0, total: t.length, currentName: "Initializing..." });
    let r = 0, c = 0;
    const v = [], b = [
      `[${(/* @__PURE__ */ new Date()).toLocaleTimeString()}] Starting sequential batch update of ${t.length} extensions...`,
      "--------------------------------------------------------------------------------"
    ];
    for (let f = 0; f < t.length; f++) {
      const N = t[f];
      B({ current: f + 1, total: t.length, currentName: N.name }), $(N.id);
      try {
        let C = await fetch(`/api/admin/extensions/github-extension-manager/update-repo/${N.repo_id}`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          }
        });
        C.status === 404 && (C = await fetch(`/api/admin/extensions/github-manager/update-repo/${N.repo_id}`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          }
        }));
        const H = await C.json().catch(() => ({ success: !1, error: "Malformed response from server" }));
        if (C.ok && H.success) {
          r++;
          const et = H.deployment?.commit ? H.deployment.commit.slice(0, 7) : "latest";
          b.push(`✓ [${f + 1}/${t.length}] ${N.name} (commit: ${et}) -> Successfully updated!`);
        } else
          c++, v.push(N.name), b.push(`✗ [${f + 1}/${t.length}] ${N.name} -> Failed: ${H.error || "HTTP " + C.status}`);
      } catch (C) {
        c++, v.push(N.name), b.push(`✗ [${f + 1}/${t.length}] ${N.name} -> Error: ${C.message || "Network error"}`);
      }
    }
    b.push("--------------------------------------------------------------------------------"), b.push(`[${(/* @__PURE__ */ new Date()).toLocaleTimeString()}] Batch update completed: ${r} succeeded, ${c} failed.`), $(null), ne(!1), B({ current: 0, total: 0, currentName: "" }), await y(), c === 0 ? s.success(`🎉 All ${r} extensions were successfully updated!`) : s.warning(`Batch completed: ${r} updated, ${c} failed (${v.join(", ")}).`), A(`Batch Update Report (${r}/${t.length} Succeeded)`), _(b.join(`
`)), w(!0);
  }, Ke = async (t) => {
    if (t.repo_id)
      try {
        const r = await (await fetch(`/api/admin/extensions/github-extension-manager/toggle-auto-deploy/${t.repo_id}`, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          }
        })).json();
        r.success && (s.success(r.message), j((c) => c.map((v) => v.id === t.id ? { ...v, auto_deploy: r.auto_deploy } : v)));
      } catch {
        s.error("Failed to toggle auto-deploy.");
      }
  }, Xe = async (t) => {
    if (t.repo_id && confirm(`Are you sure you want to stop tracking '${t.name}' on GitHub? Existing extension files will NOT be deleted.`))
      try {
        (await (await fetch(`/api/admin/extensions/github-extension-manager/unlink-repo/${t.repo_id}`, {
          method: "DELETE",
          headers: {
            Accept: "application/json",
            "X-CSRF-TOKEN": l()
          }
        })).json()).success && (s.success(`Unlinked repository for '${t.name}'.`), y());
      } catch {
        s.error("Failed to unlink repository.");
      }
  }, [Ce, Te] = i(null), Je = async (t) => {
    const a = t.is_enabled === !1;
    try {
      Te(t.id);
      const c = await (await fetch(`/api/admin/extensions/github-extension-manager/toggle-extension/${t.id}`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": l()
        },
        body: JSON.stringify({ enabled: a })
      })).json();
      c.success ? (s.success(c.message || `Extension '${t.name}' ${a ? "enabled" : "disabled"}.`), j((v) => v.map((b) => b.id === t.id ? { ...b, is_enabled: a } : b)), c.output && Array.isArray(c.output) && (A(`${a ? "Enable" : "Disable"} Output: ${t.name}`), _(c.output.join(`
`)))) : s.error(c.error || "Failed to toggle extension.");
    } catch (r) {
      s.error(r.message || "Error toggling extension.");
    } finally {
      Te(null);
    }
  }, qe = async () => {
    if (!x.trim()) {
      s.error("Please enter a GitHub repository (e.g. owner/repo).");
      return;
    }
    try {
      re(!0), G(null);
      const a = await (await fetch("/api/admin/extensions/github-extension-manager/detect-repo", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": l()
        },
        body: JSON.stringify({
          repo: x.trim(),
          branch: D.trim() || "main"
        })
      })).json();
      a.success ? (G(a), s.success("Extension repository detected and validated!")) : s.error(a.error || "Failed to detect extension in repository.");
    } catch (t) {
      s.error(t.message || "Error probing repository.");
    } finally {
      re(!1);
    }
  }, Se = async () => {
    if (x.trim())
      try {
        le(!0);
        const a = await (await fetch("/api/admin/extensions/github-extension-manager/install-repo", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          },
          body: JSON.stringify({
            repo: x.trim(),
            branch: D.trim() || "main",
            auto_deploy: ie
          })
        })).json();
        a.success ? (s.success(a.message || "Extension installed successfully!"), a.deployment?.output && (A(`Installation Output: ${a.deployment.extension_name}`), _(a.deployment.output), w(!0)), I(""), G(null), y(), p("installed")) : s.error(a.error || "Installation failed.");
      } catch (t) {
        s.error(t.message || "Error during installation.");
      } finally {
        le(!1);
      }
  }, Ae = async () => {
    try {
      oe(!0);
      const a = await (await fetch("/api/admin/extensions/github-extension-manager/scan-github", {
        headers: {
          Accept: "application/json",
          "X-CSRF-TOKEN": l()
        }
      })).json();
      a.success ? (Re(a.repositories || []), s.success(`Found ${a.repositories?.length || 0} repositories in your GitHub account.`)) : s.error(a.error || "Failed to scan GitHub account.");
    } catch (t) {
      s.error(t.message || "Error scanning repositories.");
    } finally {
      oe(!1);
    }
  }, Ye = async () => {
    if (!(!R || !O.trim()))
      try {
        ve(!0);
        const a = await (await fetch("/api/admin/extensions/github-extension-manager/link-existing", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": l()
          },
          body: JSON.stringify({
            extension_id: R.id,
            repo: O.trim(),
            branch: be.trim() || "main",
            auto_deploy: fe
          })
        })).json();
        a.success ? (s.success(a.message), L(!1), ue(""), y()) : s.error(a.error || "Failed to link repository.");
      } catch (t) {
        s.error(t.message || "Error linking extension.");
      } finally {
        ve(!1);
      }
  }, Qe = async () => {
    try {
      me(!0);
      const a = await (await fetch("/api/admin/extensions/github-extension-manager/settings", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": l()
        },
        body: JSON.stringify({
          github_pat: V.trim() || void 0,
          webhook_secret: W.trim() || void 0,
          default_branch: de.trim() || void 0
        })
      })).json();
      a.success ? (s.success("Settings saved successfully!"), ce(""), y()) : s.error(a.error || "Failed to save settings.");
    } catch (t) {
      s.error(t.message || "Network error while saving settings.");
    } finally {
      me(!1);
    }
  }, Ze = async () => {
    try {
      pe(!0);
      const a = await (await fetch("/api/admin/extensions/github-extension-manager/test-connection", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": l()
        },
        body: JSON.stringify({
          github_pat: V.trim() || void 0
        })
      })).json();
      a.success ? (s.success(`Connected to GitHub successfully as @${a.user?.login}!`), M(a.user), U(!0)) : s.error(a.error || "Authentication failed. Check your token.");
    } catch (t) {
      s.error(t.message || "Error verifying token.");
    } finally {
      pe(!1);
    }
  }, _e = (t, a) => {
    navigator.clipboard.writeText(t), a === "webhook" ? (Ne(!0), setTimeout(() => Ne(!1), 2e3)) : (ke(!0), setTimeout(() => ke(!1), 2e3)), s.success("Copied to clipboard!");
  };
  if (!S)
    return /* @__PURE__ */ e("div", { className: "pgh-container", children: /* @__PURE__ */ n("div", { className: "pgh-card", style: { textAlign: "center", padding: "40px" }, children: [
      /* @__PURE__ */ e("div", { style: { color: "#ef4444", marginBottom: 12 }, children: /* @__PURE__ */ e("svg", { width: "48", height: "48", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" }) }) }),
      /* @__PURE__ */ e("h3", { className: "pgh-title", children: "Access Restricted" }),
      /* @__PURE__ */ e("p", { className: "pgh-subtitle", children: "You must be a root administrator to manage panel extensions and GitHub continuous deployment." })
    ] }) });
  const g = k.filter((t) => t.has_update).length;
  return /* @__PURE__ */ n("div", { className: "pgh-container", children: [
    /* @__PURE__ */ n("div", { className: "pgh-header", children: [
      /* @__PURE__ */ n("div", { className: "pgh-title-group", children: [
        /* @__PURE__ */ e("div", { className: "pgh-icon-badge", children: /* @__PURE__ */ e("svg", { fill: "currentColor", viewBox: "0 0 24 24", children: /* @__PURE__ */ e("path", { fillRule: "evenodd", clipRule: "evenodd", d: "M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" }) }) }),
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("h1", { className: "pgh-title", children: "GitHub Extension Hub" }),
          /* @__PURE__ */ e("p", { className: "pgh-subtitle", children: "Manage, install, auto-detect, and continuously auto-deploy panel extensions directly from GitHub." })
        ] })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-header-actions", children: [
        o ? /* @__PURE__ */ n("div", { className: "pgh-user-pill", children: [
          o.avatar_url && /* @__PURE__ */ e("img", { src: o.avatar_url, alt: o.login, className: "pgh-user-avatar" }),
          /* @__PURE__ */ n("span", { children: [
            "@",
            o.login
          ] }),
          /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-green", style: { fontSize: 10 }, children: "Connected" })
        ] }) : /* @__PURE__ */ n(
          "button",
          {
            className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
            onClick: () => p("settings"),
            children: [
              /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-amber", children: "PAT Required" }),
              "Configure Token"
            ]
          }
        ),
        g > 0 && /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn",
            onClick: we,
            disabled: d || E,
            style: {
              background: "var(--pgh-primary, #3b82f6)",
              color: "var(--pgh-primary-foreground, #ffffff)",
              border: "none",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              boxShadow: "0 2px 10px color-mix(in srgb, var(--pgh-primary, #3b82f6) 30%, transparent)"
            },
            children: d ? /* @__PURE__ */ n(T, { children: [
              /* @__PURE__ */ e("span", { className: "pgh-spinner", style: { width: 14, height: 14 } }),
              /* @__PURE__ */ n("span", { children: [
                "Updating (",
                m.current,
                "/",
                m.total,
                ")..."
              ] })
            ] }) : /* @__PURE__ */ n(T, { children: [
              /* @__PURE__ */ e("svg", { width: "15", height: "15", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" }) }),
              /* @__PURE__ */ n("span", { children: [
                "Update All (",
                g,
                ")"
              ] })
            ] })
          }
        ),
        /* @__PURE__ */ n(
          "button",
          {
            className: "pgh-btn pgh-btn-primary",
            onClick: Ve,
            disabled: E || d,
            children: [
              E ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : /* @__PURE__ */ e("svg", { width: "15", height: "15", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" }) }),
              "Check Updates"
            ]
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ n("div", { className: "pgh-stats-grid", children: [
      /* @__PURE__ */ n("div", { className: "pgh-stat-card", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("p", { className: "pgh-stat-label", children: "Total Installed" }),
          /* @__PURE__ */ e("p", { className: "pgh-stat-value", children: k.length })
        ] }),
        /* @__PURE__ */ e("div", { className: "pgh-stat-icon-wrap pgh-icon-blue", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" }) }) })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-stat-card", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("p", { className: "pgh-stat-label", children: "Tracked on GitHub" }),
          /* @__PURE__ */ e("p", { className: "pgh-stat-value", children: k.filter((t) => t.is_tracked).length })
        ] }),
        /* @__PURE__ */ e("div", { className: "pgh-stat-icon-wrap pgh-icon-purple", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" }) }) })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-stat-card", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("p", { className: "pgh-stat-label", children: "Updates Available" }),
          /* @__PURE__ */ e("p", { className: "pgh-stat-value", style: { color: g > 0 ? "#f59e0b" : "#ffffff" }, children: g })
        ] }),
        /* @__PURE__ */ e("div", { className: "pgh-stat-icon-wrap pgh-icon-amber", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" }) }) })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-stat-card", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("p", { className: "pgh-stat-label", children: "Auto-Deploy Active" }),
          /* @__PURE__ */ e("p", { className: "pgh-stat-value", children: k.filter((t) => t.auto_deploy).length })
        ] }),
        /* @__PURE__ */ e("div", { className: "pgh-stat-icon-wrap pgh-icon-green", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" }) }) })
      ] })
    ] }),
    /* @__PURE__ */ n("div", { className: "pgh-tabs", children: [
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "installed" ? "active" : ""}`,
          onClick: () => p("installed"),
          children: [
            /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" }) }),
            "Installed & Tracked",
            /* @__PURE__ */ e("span", { className: "pgh-tab-badge", children: k.length }),
            g > 0 && /* @__PURE__ */ n("span", { className: "pgh-tab-badge badge-amber", children: [
              g,
              " Update"
            ] })
          ]
        }
      ),
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "install" ? "active" : ""}`,
          onClick: () => p("install"),
          children: [
            /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M12 4v16m8-8H4" }) }),
            "Install from GitHub"
          ]
        }
      ),
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "discover" ? "active" : ""}`,
          onClick: () => {
            p("discover"), z.length === 0 && Ae();
          },
          children: [
            /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" }) }),
            "Auto-Discover Repos"
          ]
        }
      ),
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "webhooks" ? "active" : ""}`,
          onClick: () => p("webhooks"),
          children: [
            /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M13 10V3L4 14h7v7l9-11h-7z" }) }),
            "Webhooks & Auto-Deploy"
          ]
        }
      ),
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "logs" ? "active" : ""}`,
          onClick: () => p("logs"),
          children: [
            /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" }) }),
            "Deployment Logs"
          ]
        }
      ),
      /* @__PURE__ */ n(
        "button",
        {
          className: `pgh-tab-btn ${h === "settings" ? "active" : ""}`,
          onClick: () => p("settings"),
          children: [
            /* @__PURE__ */ n("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: [
              /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" }),
              /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M15 12a3 3 0 11-6 0 3 3 0 016 0z" })
            ] }),
            "Settings & PAT"
          ]
        }
      )
    ] }),
    h === "installed" && /* @__PURE__ */ e("div", { children: Le ? /* @__PURE__ */ n("div", { style: { textAlign: "center", padding: "60px" }, children: [
      /* @__PURE__ */ e("span", { className: "pgh-spinner", style: { width: 32, height: 32 } }),
      /* @__PURE__ */ e("p", { className: "pgh-subtitle", style: { marginTop: 12 }, children: "Loading installed extensions..." })
    ] }) : k.length === 0 ? /* @__PURE__ */ n("div", { className: "pgh-card", style: { textAlign: "center", padding: "60px" }, children: [
      /* @__PURE__ */ e("h3", { className: "pgh-card-title", style: { justifyContent: "center" }, children: "No Extensions Found" }),
      /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "No extensions are currently installed on this panel. Use the Install tab to add your first extension from GitHub." }),
      /* @__PURE__ */ e(
        "button",
        {
          className: "pgh-btn pgh-btn-primary",
          style: { marginTop: 18 },
          onClick: () => p("install"),
          children: "Install from GitHub"
        }
      )
    ] }) : /* @__PURE__ */ n(T, { children: [
      g > 0 && /* @__PURE__ */ n("div", { className: "pgh-batch-banner", children: [
        /* @__PURE__ */ n("div", { className: "pgh-batch-banner-left", children: [
          /* @__PURE__ */ e("div", { className: "pgh-batch-icon", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" }) }) }),
          /* @__PURE__ */ n("div", { children: [
            /* @__PURE__ */ n("div", { className: "pgh-batch-title-row", children: [
              /* @__PURE__ */ n("h4", { className: "pgh-batch-title", children: [
                g,
                " Extension ",
                g === 1 ? "Update" : "Updates",
                " Available"
              ] }),
              /* @__PURE__ */ e("span", { className: "pgh-batch-tag", children: "Ready to Deploy" })
            ] }),
            /* @__PURE__ */ e("p", { className: "pgh-batch-desc", children: d ? `Safely updating (${m.current}/${m.total}): ${m.currentName}...` : `There are ${g} extensions with pending upstream commits. You can safely deploy all of them sequentially in one click.` }),
            d && /* @__PURE__ */ e("div", { className: "pgh-batch-progress-bar", children: /* @__PURE__ */ e(
              "div",
              {
                className: "pgh-batch-progress-fill",
                style: { width: `${m.total > 0 ? m.current / m.total * 100 : 0}%` }
              }
            ) })
          ] })
        ] }),
        /* @__PURE__ */ e("div", { children: /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn-batch-update",
            onClick: we,
            disabled: d || E,
            children: d ? /* @__PURE__ */ n(T, { children: [
              /* @__PURE__ */ e("span", { className: "pgh-spinner", style: { width: 14, height: 14 } }),
              /* @__PURE__ */ n("span", { children: [
                "Updating (",
                m.current,
                "/",
                m.total,
                ")..."
              ] })
            ] }) : /* @__PURE__ */ n(T, { children: [
              /* @__PURE__ */ e("svg", { width: "16", height: "16", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" }) }),
              /* @__PURE__ */ n("span", { children: [
                "Update All (",
                g,
                ") Safely"
              ] })
            ] })
          }
        ) })
      ] }),
      /* @__PURE__ */ e("div", { className: "pgh-ext-grid", children: k.map((t) => {
        const a = $e === t.id;
        return /* @__PURE__ */ n(
          "div",
          {
            className: `pgh-ext-card ${t.has_update ? "has-update-glow" : ""}`,
            children: [
              /* @__PURE__ */ n("div", { children: [
                /* @__PURE__ */ n("div", { className: "pgh-ext-top", children: [
                  /* @__PURE__ */ e("div", { className: "pgh-ext-icon", children: /* @__PURE__ */ e("svg", { width: "22", height: "22", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" }) }) }),
                  /* @__PURE__ */ n("div", { className: "pgh-ext-meta", children: [
                    /* @__PURE__ */ n("div", { className: "pgh-ext-name-row", children: [
                      /* @__PURE__ */ e("h3", { className: "pgh-ext-name", children: t.name }),
                      /* @__PURE__ */ n("span", { className: "pgh-badge pgh-badge-muted", children: [
                        "v",
                        t.version
                      ] }),
                      /* @__PURE__ */ e("span", { className: `pgh-badge ${t.is_enabled !== !1 ? "pgh-badge-green" : "pgh-badge-amber"}`, children: t.is_enabled !== !1 ? "Active" : "Disabled" }),
                      t.is_tracked ? /* @__PURE__ */ n("span", { className: "pgh-badge pgh-badge-blue", children: [
                        /* @__PURE__ */ e("svg", { width: "10", height: "10", fill: "currentColor", viewBox: "0 0 24 24", children: /* @__PURE__ */ e("path", { fillRule: "evenodd", clipRule: "evenodd", d: "M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" }) }),
                        "Tracked"
                      ] }) : /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", children: "Local Only" })
                    ] }),
                    /* @__PURE__ */ e("p", { className: "pgh-ext-desc", children: t.description || "No description provided." })
                  ] })
                ] }),
                t.is_tracked ? /* @__PURE__ */ n("div", { className: "pgh-tracking-box", children: [
                  /* @__PURE__ */ n("div", { className: "pgh-tracking-row", children: [
                    /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Repository:" }),
                    /* @__PURE__ */ n(
                      "a",
                      {
                        href: `https://github.com/${t.repo_name}`,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        className: "pgh-repo-link",
                        children: [
                          t.is_private && /* @__PURE__ */ e("svg", { width: "12", height: "12", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" }) }),
                          t.repo_name,
                          /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", style: { fontSize: 10 }, children: t.branch || "main" })
                        ]
                      }
                    )
                  ] }),
                  /* @__PURE__ */ n("div", { className: "pgh-tracking-row", children: [
                    /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Installed Commit:" }),
                    /* @__PURE__ */ e("span", { className: "pgh-commit-snippet", children: t.current_commit ? t.current_commit.substring(0, 7) : "Unknown" })
                  ] }),
                  t.has_update && /* @__PURE__ */ n("div", { className: "pgh-update-callout", children: [
                    /* @__PURE__ */ n("div", { children: [
                      /* @__PURE__ */ n("p", { style: { margin: 0, fontWeight: 700, color: "#f59e0b", fontSize: 12 }, children: [
                        "Update Available! (",
                        t.latest_commit?.substring(0, 7),
                        ")"
                      ] }),
                      /* @__PURE__ */ e("p", { style: { margin: "2px 0 0 0", color: "var(--pgh-text-muted)", fontSize: 11 }, children: t.latest_commit_message ? t.latest_commit_message.substring(0, 60) : "New commits upstream." })
                    ] }),
                    /* @__PURE__ */ e(
                      "button",
                      {
                        className: "pgh-btn pgh-btn-primary pgh-btn-sm",
                        onClick: () => xe(t),
                        disabled: a || d,
                        children: a ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Update Now"
                      }
                    )
                  ] })
                ] }) : /* @__PURE__ */ n("div", { className: "pgh-tracking-box", style: { textAlign: "center", padding: "12px" }, children: [
                  /* @__PURE__ */ e("p", { style: { margin: "0 0 8px 0", color: "var(--pgh-text-dim)", fontSize: 12 }, children: "This extension is installed on the panel but not linked to a GitHub repository." }),
                  /* @__PURE__ */ n(
                    "button",
                    {
                      className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
                      onClick: () => {
                        Ie(t), L(!0);
                      },
                      disabled: d,
                      children: [
                        /* @__PURE__ */ e("svg", { width: "12", height: "12", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" }) }),
                        "Link to GitHub Repository"
                      ]
                    }
                  )
                ] })
              ] }),
              /* @__PURE__ */ n("div", { className: "pgh-ext-actions", children: [
                t.is_tracked ? /* @__PURE__ */ n("div", { className: "pgh-switch-wrap", children: [
                  /* @__PURE__ */ n("label", { className: "pgh-switch", children: [
                    /* @__PURE__ */ e(
                      "input",
                      {
                        type: "checkbox",
                        checked: !!t.auto_deploy,
                        onChange: () => Ke(t),
                        disabled: d
                      }
                    ),
                    /* @__PURE__ */ e("span", { className: "pgh-slider" })
                  ] }),
                  /* @__PURE__ */ e("span", { children: "Auto-Deploy on Push" })
                ] }) : /* @__PURE__ */ e("div", { style: { fontSize: 11, color: "var(--pgh-text-dim)" }, children: "Panel Extension" }),
                /* @__PURE__ */ n("div", { style: { display: "flex", gap: 6, alignItems: "center" }, children: [
                  /* @__PURE__ */ e(
                    "button",
                    {
                      className: `pgh-btn pgh-btn-sm ${t.is_enabled !== !1 ? "pgh-btn-secondary" : "pgh-btn-primary"}`,
                      onClick: () => Je(t),
                      disabled: Ce === t.id || d,
                      title: t.is_enabled !== !1 ? "Disable extension in panel" : "Enable extension in panel",
                      children: Ce === t.id ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : t.is_enabled !== !1 ? "Disable" : "Enable"
                    }
                  ),
                  t.is_tracked && /* @__PURE__ */ n(T, { children: [
                    /* @__PURE__ */ e(
                      "button",
                      {
                        className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
                        onClick: () => xe(t),
                        disabled: a || d,
                        title: "Pull and reinstall latest commit",
                        children: a ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Pull"
                      }
                    ),
                    /* @__PURE__ */ e(
                      "button",
                      {
                        className: "pgh-btn pgh-btn-danger pgh-btn-sm",
                        onClick: () => Xe(t),
                        disabled: d,
                        title: "Stop tracking this repo",
                        children: "Unlink"
                      }
                    )
                  ] })
                ] })
              ] })
            ]
          },
          t.id
        );
      }) })
    ] }) }),
    h === "install" && /* @__PURE__ */ e("div", { style: { maxWidth: 800, margin: "0 auto" }, children: /* @__PURE__ */ n("div", { className: "pgh-card", children: [
      /* @__PURE__ */ e("div", { className: "pgh-card-header", children: /* @__PURE__ */ n("div", { children: [
        /* @__PURE__ */ e("h3", { className: "pgh-card-title", children: "Install New Extension from GitHub" }),
        /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "Enter any public or authorized private repository to automatically detect, validate, and install the extension." })
      ] }) }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "GitHub Repository" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            className: "pgh-input",
            placeholder: "e.g. Abh1jot/pteroext-mod-manager or https://github.com/owner/repo",
            value: x,
            onChange: (t) => I(t.target.value)
          }
        ),
        /* @__PURE__ */ e("p", { className: "pgh-input-hint", children: "For private repositories, ensure you have configured your Personal Access Token in the Settings tab." })
      ] }),
      /* @__PURE__ */ n("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }, children: [
        /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
          /* @__PURE__ */ e("label", { className: "pgh-label", children: "Target Branch / Tag" }),
          /* @__PURE__ */ e(
            "input",
            {
              type: "text",
              className: "pgh-input",
              placeholder: "main",
              value: D,
              onChange: (t) => ae(t.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ e("div", { className: "pgh-form-group", style: { display: "flex", alignItems: "center", paddingTop: 24 }, children: /* @__PURE__ */ n("label", { className: "pgh-switch-wrap", children: [
          /* @__PURE__ */ n("label", { className: "pgh-switch", children: [
            /* @__PURE__ */ e(
              "input",
              {
                type: "checkbox",
                checked: ie,
                onChange: (t) => Pe(t.target.checked)
              }
            ),
            /* @__PURE__ */ e("span", { className: "pgh-slider" })
          ] }),
          /* @__PURE__ */ e("span", { style: { color: "#ffffff", fontWeight: 600 }, children: "Enable Auto-Deploy on Push" })
        ] }) })
      ] }),
      /* @__PURE__ */ n("div", { style: { display: "flex", gap: 12, marginTop: 12 }, children: [
        /* @__PURE__ */ n(
          "button",
          {
            className: "pgh-btn pgh-btn-secondary",
            onClick: qe,
            disabled: se || !x.trim(),
            children: [
              se ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : /* @__PURE__ */ e("svg", { width: "15", height: "15", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" }) }),
              "Detect & Inspect Extension"
            ]
          }
        ),
        /* @__PURE__ */ n(
          "button",
          {
            className: "pgh-btn pgh-btn-primary",
            onClick: Se,
            disabled: P || !x.trim(),
            children: [
              P ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : /* @__PURE__ */ e("svg", { width: "15", height: "15", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", children: /* @__PURE__ */ e("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 2, d: "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" }) }),
              "Install Extension Directly"
            ]
          }
        )
      ] }),
      u && /* @__PURE__ */ n("div", { style: { marginTop: 24, paddingTop: 20, borderTop: "1px solid var(--pgh-border)" }, children: [
        /* @__PURE__ */ n("div", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }, children: [
          /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-green", children: "Manifest Verified" }),
          /* @__PURE__ */ n("span", { style: { fontSize: 13, color: "var(--pgh-text-muted)" }, children: [
            "Commit: ",
            u.commit?.short_sha,
            " by ",
            u.commit?.author
          ] })
        ] }),
        /* @__PURE__ */ n("div", { className: "pgh-tracking-box", style: { padding: 18 }, children: [
          /* @__PURE__ */ e("h4", { style: { margin: "0 0 6px 0", color: "#ffffff", fontSize: 16 }, children: u.detection?.manifest?.name || "Unnamed Extension" }),
          /* @__PURE__ */ e("p", { style: { margin: "0 0 12px 0", color: "var(--pgh-text-muted)", fontSize: 13 }, children: u.detection?.manifest?.description || "No description in manifest." }),
          /* @__PURE__ */ n("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, fontSize: 12 }, children: [
            /* @__PURE__ */ n("div", { children: [
              /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Extension ID:" }),
              /* @__PURE__ */ e("p", { style: { margin: "2px 0 0 0", fontWeight: 600, color: "#38bdf8" }, children: u.detection?.manifest?.id })
            ] }),
            /* @__PURE__ */ n("div", { children: [
              /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Version:" }),
              /* @__PURE__ */ n("p", { style: { margin: "2px 0 0 0", fontWeight: 600, color: "#ffffff" }, children: [
                "v",
                u.detection?.manifest?.version
              ] })
            ] }),
            /* @__PURE__ */ n("div", { children: [
              /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Author:" }),
              /* @__PURE__ */ e("p", { style: { margin: "2px 0 0 0", fontWeight: 600, color: "#ffffff" }, children: u.detection?.manifest?.author || "Unknown" })
            ] }),
            /* @__PURE__ */ n("div", { children: [
              /* @__PURE__ */ e("span", { style: { color: "var(--pgh-text-dim)" }, children: "Visibility:" }),
              /* @__PURE__ */ e("p", { style: { margin: "2px 0 0 0", fontWeight: 600, color: u.repo?.private ? "#f59e0b" : "#10b981" }, children: u.repo?.private ? "Private Repository" : "Public Repository" })
            ] })
          ] }),
          /* @__PURE__ */ e("div", { style: { marginTop: 16, textAlign: "right" }, children: /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-primary",
              onClick: Se,
              disabled: P,
              children: P ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Confirm & Install Now"
            }
          ) })
        ] })
      ] })
    ] }) }),
    h === "discover" && /* @__PURE__ */ e("div", { children: /* @__PURE__ */ n("div", { className: "pgh-card", children: [
      /* @__PURE__ */ n("div", { className: "pgh-card-header", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("h3", { className: "pgh-card-title", children: "Discover Extensions Across Your GitHub Account" }),
          /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "Scan all repositories in your authenticated GitHub account to detect extensions and install them with one click." })
        ] }),
        /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn pgh-btn-primary pgh-btn-sm",
            onClick: Ae,
            disabled: F,
            children: F ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Re-Scan Account"
          }
        )
      ] }),
      je ? F ? /* @__PURE__ */ n("div", { style: { textAlign: "center", padding: "60px" }, children: [
        /* @__PURE__ */ e("span", { className: "pgh-spinner", style: { width: 32, height: 32 } }),
        /* @__PURE__ */ e("p", { className: "pgh-subtitle", style: { marginTop: 12 }, children: "Scanning GitHub account for extension repositories..." })
      ] }) : z.length === 0 ? /* @__PURE__ */ e("div", { style: { textAlign: "center", padding: "40px" }, children: /* @__PURE__ */ e("p", { className: "pgh-subtitle", children: 'No repositories scanned yet. Click "Scan Account" above.' }) }) : /* @__PURE__ */ e("div", { className: "pgh-table-wrap", children: /* @__PURE__ */ n("table", { className: "pgh-table", children: [
        /* @__PURE__ */ e("thead", { children: /* @__PURE__ */ n("tr", { children: [
          /* @__PURE__ */ e("th", { children: "Repository" }),
          /* @__PURE__ */ e("th", { children: "Visibility" }),
          /* @__PURE__ */ e("th", { children: "Branch" }),
          /* @__PURE__ */ e("th", { children: "Description" }),
          /* @__PURE__ */ e("th", { children: "Status" }),
          /* @__PURE__ */ e("th", { style: { textAlign: "right" }, children: "Action" })
        ] }) }),
        /* @__PURE__ */ e("tbody", { children: z.map((t) => /* @__PURE__ */ n("tr", { children: [
          /* @__PURE__ */ e("td", { children: /* @__PURE__ */ e(
            "a",
            {
              href: t.html_url,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "pgh-repo-link",
              children: t.full_name
            }
          ) }),
          /* @__PURE__ */ e("td", { children: t.private ? /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-amber", children: "Private" }) : /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", children: "Public" }) }),
          /* @__PURE__ */ e("td", { children: /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", children: t.default_branch }) }),
          /* @__PURE__ */ e("td", { style: { maxWidth: 300, color: "var(--pgh-text-muted)" }, children: t.description || "—" }),
          /* @__PURE__ */ e("td", { children: t.is_installed ? /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-green", children: "Installed" }) : t.is_probable_extension ? /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-blue", children: "Probable Extension" }) : /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", children: "Available" }) }),
          /* @__PURE__ */ e("td", { style: { textAlign: "right" }, children: t.is_installed ? /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
              onClick: () => p("installed"),
              children: "Manage"
            }
          ) : /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-primary pgh-btn-sm",
              onClick: () => {
                I(t.full_name), ae(t.default_branch), p("install");
              },
              children: "Install"
            }
          ) })
        ] }, t.id)) })
      ] }) }) : /* @__PURE__ */ n("div", { style: { textAlign: "center", padding: "40px" }, children: [
        /* @__PURE__ */ e("p", { className: "pgh-subtitle", style: { marginBottom: 16 }, children: "A GitHub Personal Access Token is required to scan your repositories." }),
        /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn pgh-btn-primary",
            onClick: () => p("settings"),
            children: "Configure GitHub Token"
          }
        )
      ] })
    ] }) }),
    h === "webhooks" && /* @__PURE__ */ e("div", { style: { maxWidth: 850, margin: "0 auto" }, children: /* @__PURE__ */ n("div", { className: "pgh-card", children: [
      /* @__PURE__ */ e("div", { className: "pgh-card-header", children: /* @__PURE__ */ n("div", { children: [
        /* @__PURE__ */ e("h3", { className: "pgh-card-title", children: "Continuous Deployment Webhook" }),
        /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "Trigger automatic updates whenever you push a new commit to your GitHub repository." })
      ] }) }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "Webhook Payload URL" }),
        /* @__PURE__ */ n("div", { className: "pgh-input-group", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: "text",
              className: "pgh-input",
              readOnly: !0,
              value: Q
            }
          ),
          /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary",
              onClick: () => _e(Q, "webhook"),
              children: Fe ? "Copied!" : "Copy URL"
            }
          )
        ] }),
        /* @__PURE__ */ e("p", { className: "pgh-input-hint", children: "Publicly accessible endpoint that receives GitHub push webhooks." })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "Secret Token (HMAC SHA-256)" }),
        /* @__PURE__ */ n("div", { className: "pgh-input-group", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: "text",
              className: "pgh-input",
              readOnly: !0,
              value: W
            }
          ),
          /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary",
              onClick: () => _e(W, "secret"),
              children: ze ? "Copied!" : "Copy Secret"
            }
          )
        ] }),
        /* @__PURE__ */ e("p", { className: "pgh-input-hint", children: "Paste this secret into your GitHub webhook configuration for cryptographic payload verification." })
      ] }),
      /* @__PURE__ */ n("div", { style: { marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--pgh-border)" }, children: [
        /* @__PURE__ */ e("h4", { style: { margin: "0 0 12px 0", color: "#ffffff", fontSize: 14 }, children: "How to configure your GitHub Webhook in 60 seconds:" }),
        /* @__PURE__ */ n("ol", { style: { paddingLeft: 20, color: "var(--pgh-text-muted)", fontSize: 13, lineHeight: 1.8, margin: 0 }, children: [
          /* @__PURE__ */ n("li", { children: [
            "Open your extension repository on ",
            /* @__PURE__ */ e("strong", { children: "GitHub" }),
            "."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            "Navigate to ",
            /* @__PURE__ */ e("strong", { children: "Settings" }),
            " → ",
            /* @__PURE__ */ e("strong", { children: "Webhooks" }),
            " → ",
            /* @__PURE__ */ e("strong", { children: "Add webhook" }),
            "."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            "Paste the ",
            /* @__PURE__ */ e("strong", { children: "Payload URL" }),
            " above into the Payload URL field."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            "Set ",
            /* @__PURE__ */ e("strong", { children: "Content type" }),
            " to ",
            /* @__PURE__ */ e("code", { children: "application/json" }),
            "."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            "Paste the ",
            /* @__PURE__ */ e("strong", { children: "Secret Token" }),
            " into the Secret field."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            'Under "Which events would you like to trigger this webhook?", select ',
            /* @__PURE__ */ e("strong", { children: "Just the push event" }),
            "."
          ] }),
          /* @__PURE__ */ n("li", { children: [
            "Ensure ",
            /* @__PURE__ */ e("strong", { children: "Active" }),
            " is checked, then click ",
            /* @__PURE__ */ e("strong", { children: "Add webhook" }),
            "."
          ] })
        ] })
      ] })
    ] }) }),
    h === "logs" && /* @__PURE__ */ e("div", { children: /* @__PURE__ */ n("div", { className: "pgh-card", children: [
      /* @__PURE__ */ n("div", { className: "pgh-card-header", children: [
        /* @__PURE__ */ n("div", { children: [
          /* @__PURE__ */ e("h3", { className: "pgh-card-title", children: "Deployment Audit Logs" }),
          /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "Review past extension installations, updates, webhook triggers, and console traces." })
        ] }),
        /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
            onClick: y,
            children: "Refresh Logs"
          }
        )
      ] }),
      J.length === 0 ? /* @__PURE__ */ e("div", { style: { textAlign: "center", padding: "40px" }, children: /* @__PURE__ */ e("p", { className: "pgh-subtitle", children: "No deployment logs recorded yet." }) }) : /* @__PURE__ */ e("div", { className: "pgh-table-wrap", children: /* @__PURE__ */ n("table", { className: "pgh-table", children: [
        /* @__PURE__ */ e("thead", { children: /* @__PURE__ */ n("tr", { children: [
          /* @__PURE__ */ e("th", { children: "Timestamp" }),
          /* @__PURE__ */ e("th", { children: "Extension" }),
          /* @__PURE__ */ e("th", { children: "Commit" }),
          /* @__PURE__ */ e("th", { children: "Trigger" }),
          /* @__PURE__ */ e("th", { children: "Author" }),
          /* @__PURE__ */ e("th", { children: "Duration" }),
          /* @__PURE__ */ e("th", { children: "Status" }),
          /* @__PURE__ */ e("th", { style: { textAlign: "right" }, children: "Trace" })
        ] }) }),
        /* @__PURE__ */ e("tbody", { children: J.map((t) => /* @__PURE__ */ n("tr", { children: [
          /* @__PURE__ */ e("td", { style: { color: "var(--pgh-text-dim)", fontSize: 12 }, children: new Date(t.created_at).toLocaleString() }),
          /* @__PURE__ */ e("td", { style: { fontWeight: 600, color: "#38bdf8" }, children: t.extension_id }),
          /* @__PURE__ */ n("td", { children: [
            /* @__PURE__ */ e("span", { className: "pgh-commit-snippet", children: t.commit_hash ? t.commit_hash.substring(0, 7) : "—" }),
            /* @__PURE__ */ e("span", { style: { fontSize: 11, color: "var(--pgh-text-muted)", marginLeft: 6 }, children: t.commit_message ? t.commit_message.substring(0, 35) : "" })
          ] }),
          /* @__PURE__ */ e("td", { children: /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-muted", children: t.trigger }) }),
          /* @__PURE__ */ e("td", { style: { color: "var(--pgh-text-muted)" }, children: t.author || "Unknown" }),
          /* @__PURE__ */ e("td", { style: { color: "var(--pgh-text-dim)" }, children: t.duration_ms ? `${t.duration_ms} ms` : "—" }),
          /* @__PURE__ */ e("td", { children: t.status === "success" ? /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-green", children: "Success" }) : /* @__PURE__ */ e("span", { className: "pgh-badge pgh-badge-danger", children: "Failed" }) }),
          /* @__PURE__ */ e("td", { style: { textAlign: "right" }, children: /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary pgh-btn-sm",
              onClick: () => {
                A(`Deployment Log: ${t.extension_id} (${t.created_at})`), _(t.output || "No output recorded."), w(!0);
              },
              children: "Output"
            }
          ) })
        ] }, t.id)) })
      ] }) })
    ] }) }),
    h === "settings" && /* @__PURE__ */ e("div", { style: { maxWidth: 800, margin: "0 auto" }, children: /* @__PURE__ */ n("div", { className: "pgh-card", children: [
      /* @__PURE__ */ e("div", { className: "pgh-card-header", children: /* @__PURE__ */ n("div", { children: [
        /* @__PURE__ */ e("h3", { className: "pgh-card-title", children: "GitHub Authentication & Preferences" }),
        /* @__PURE__ */ e("p", { className: "pgh-card-desc", children: "Configure your Personal Access Token to authorize access to private repositories, inspect extension files, and download releases." })
      ] }) }),
      o && /* @__PURE__ */ n("div", { className: "pgh-tracking-box", style: { display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }, children: [
        o.avatar_url && /* @__PURE__ */ e("img", { src: o.avatar_url, alt: o.login, style: { width: 48, height: 48, borderRadius: "50%" } }),
        /* @__PURE__ */ n("div", { style: { flex: 1 }, children: [
          /* @__PURE__ */ e("h4", { style: { margin: "0 0 2px 0", color: "#ffffff", fontSize: 16 }, children: o.name || o.login }),
          /* @__PURE__ */ n("p", { style: { margin: 0, color: "var(--pgh-text-muted)", fontSize: 13 }, children: [
            "@",
            o.login
          ] })
        ] }),
        /* @__PURE__ */ n("div", { style: { display: "flex", gap: 12 }, children: [
          /* @__PURE__ */ n("span", { className: "pgh-badge pgh-badge-muted", children: [
            o.public_repos,
            " Public Repos"
          ] }),
          /* @__PURE__ */ n("span", { className: "pgh-badge pgh-badge-amber", children: [
            o.total_private_repos,
            " Private Repos"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "GitHub Personal Access Token (PAT)" }),
        /* @__PURE__ */ n("div", { className: "pgh-input-group", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: K ? "text" : "password",
              className: "pgh-input",
              placeholder: Ee || "ghp_xxxxxxxxxxxxxxxxxxxx or github_pat_xxxx",
              value: V,
              onChange: (t) => ce(t.target.value)
            }
          ),
          /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary",
              type: "button",
              onClick: () => Oe(!K),
              children: K ? "Hide" : "Show"
            }
          ),
          /* @__PURE__ */ e(
            "button",
            {
              className: "pgh-btn pgh-btn-secondary",
              type: "button",
              onClick: Ze,
              disabled: he,
              children: he ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Verify Token"
            }
          )
        ] }),
        /* @__PURE__ */ n("p", { className: "pgh-input-hint", children: [
          "Supports both classic tokens (with ",
          /* @__PURE__ */ e("code", { children: "repo" }),
          " scope) and fine-grained personal access tokens (with ",
          /* @__PURE__ */ e("code", { children: "Contents: Read" }),
          " and ",
          /* @__PURE__ */ e("code", { children: "Metadata: Read" }),
          ")."
        ] })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "Default Target Branch" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            className: "pgh-input",
            placeholder: "main",
            value: de,
            onChange: (t) => He(t.target.value)
          }
        ),
        /* @__PURE__ */ e("p", { className: "pgh-input-hint", children: "The default branch selected when tracking or installing new repositories." })
      ] }),
      /* @__PURE__ */ e("div", { style: { marginTop: 24, textAlign: "right" }, children: /* @__PURE__ */ e(
        "button",
        {
          className: "pgh-btn pgh-btn-primary",
          onClick: Qe,
          disabled: ge,
          children: ge ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Save Settings"
        }
      ) })
    ] }) }),
    Be && R && /* @__PURE__ */ e("div", { className: "pgh-modal-backdrop", onClick: () => L(!1), children: /* @__PURE__ */ n("div", { className: "pgh-modal", onClick: (t) => t.stopPropagation(), children: [
      /* @__PURE__ */ n("div", { className: "pgh-modal-header", children: [
        /* @__PURE__ */ n("h3", { className: "pgh-modal-title", children: [
          "Link '",
          R.name,
          "' to GitHub"
        ] }),
        /* @__PURE__ */ e("button", { className: "pgh-modal-close", onClick: () => L(!1), children: "✕" })
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "GitHub Repository (owner/repo)" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            className: "pgh-input",
            placeholder: "e.g. Abh1jot/pteroext-mod-manager",
            value: O,
            onChange: (t) => ue(t.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ n("div", { className: "pgh-form-group", children: [
        /* @__PURE__ */ e("label", { className: "pgh-label", children: "Branch" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            className: "pgh-input",
            placeholder: "main",
            value: be,
            onChange: (t) => De(t.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ e("div", { className: "pgh-form-group", children: /* @__PURE__ */ n("label", { className: "pgh-switch-wrap", children: [
        /* @__PURE__ */ n("label", { className: "pgh-switch", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: "checkbox",
              checked: fe,
              onChange: (t) => Ge(t.target.checked)
            }
          ),
          /* @__PURE__ */ e("span", { className: "pgh-slider" })
        ] }),
        /* @__PURE__ */ e("span", { style: { color: "#ffffff" }, children: "Enable Auto-Deploy on Push" })
      ] }) }),
      /* @__PURE__ */ n("div", { style: { display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 20 }, children: [
        /* @__PURE__ */ e("button", { className: "pgh-btn pgh-btn-secondary", onClick: () => L(!1), children: "Cancel" }),
        /* @__PURE__ */ e(
          "button",
          {
            className: "pgh-btn pgh-btn-primary",
            onClick: Ye,
            disabled: ye || !O.trim(),
            children: ye ? /* @__PURE__ */ e("span", { className: "pgh-spinner" }) : "Link Repository"
          }
        )
      ] })
    ] }) }),
    Me && /* @__PURE__ */ e("div", { className: "pgh-modal-backdrop", onClick: () => w(!1), children: /* @__PURE__ */ n("div", { className: "pgh-modal", style: { maxWidth: 800 }, onClick: (t) => t.stopPropagation(), children: [
      /* @__PURE__ */ n("div", { className: "pgh-modal-header", children: [
        /* @__PURE__ */ e("h3", { className: "pgh-modal-title", children: Ue || "Terminal Trace" }),
        /* @__PURE__ */ e("button", { className: "pgh-modal-close", onClick: () => w(!1), children: "✕" })
      ] }),
      /* @__PURE__ */ e("pre", { className: "pgh-terminal", children: We }),
      /* @__PURE__ */ e("div", { style: { textAlign: "right", marginTop: 16 }, children: /* @__PURE__ */ e("button", { className: "pgh-btn pgh-btn-secondary", onClick: () => w(!1), children: "Close" }) })
    ] }) })
  ] });
}
const lt = tt({
  setup({ screens: S } = {}) {
    S && typeof S.register == "function" && S.register("admin-github-manager", () => Promise.resolve({ default: at }));
  }
});
export {
  lt as default
};
