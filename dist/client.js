await Promise.all(["github-manager.css"].map(file => new Promise((resolve, reject) => {const href = new URL(file, import.meta.url).href;if (document.querySelector('link[href="' + href + '"]')) return resolve();const link = document.createElement('link');link.rel = 'stylesheet';link.href = href;link.onload = () => resolve();link.onerror = () => { link.remove(); reject(new Error('Unable to load extension stylesheet: ' + file)); };document.head.append(link);})));
import { definePterodactylExtension as i } from "@pterodactyl/sdk";
const o = i({
  setup({ screens: t } = {}) {
    t && typeof t.register == "function" && t.register("admin-github-manager", () => import("./chunk.AdminGithubManagerScreen.cU0gxllG.js"));
  }
});
export {
  o as default
};
