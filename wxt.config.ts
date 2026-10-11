import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/module-vue", "@wxt-dev/auto-icons"],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: (env) => ({
    permissions: [
      "storage",
      "alarms",
      "clipboardRead",
      ...(env.browser === "firefox"
        ? [
            "webRequest",
            "webRequestBlocking",
            ...(env.manifestVersion === 3 ? ["webRequestFilterResponse"] : []),
            "https://*.barracks.gg/*",
          ]
        : []),
    ],
    ...(env.manifestVersion === 3
      ? {
          optional_host_permissions: ["http://*/*", "https://*/*"],
          action: { default_title: "VLREXT settings" },
        }
      : {
          optional_permissions: ["http://*/*", "https://*/*"],
          browser_action: { default_title: "VLREXT settings" },
        }),
    ...(env.browser === "firefox" && env.manifestVersion === 3
      ? { host_permissions: ["https://*.barracks.gg/*"] }
      : {}),
  }),
  autoIcons: {
    baseIconPath: "assets/VLREXT.png",
  },
});
