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
      "clipboardRead",
      ...(env.browser === "firefox"
        ? [
            "webRequest",
            "webRequestBlocking",
            ...(env.manifestVersion === 3
              ? ["webRequestFilterResponse"]
              : []),
            "https://*.barracks.gg/*",
          ]
        : []),
    ],
    ...(env.browser === "firefox" && env.manifestVersion === 3
      ? { host_permissions: ["https://*.barracks.gg/*"] }
      : {}),
  }),
  autoIcons: {
    baseIconPath: "assets/VLREXT.png",
  },
});
