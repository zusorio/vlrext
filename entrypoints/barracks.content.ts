import BarracksMapImporter from "@/components/BarracksMapImporter.vue";
import "@/assets/main.css";

export default defineContentScript({
  matches: ["https://controller.barracks.gg/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    let ui: Awaited<ReturnType<typeof createShadowRootUi>> | undefined;
    let mounting = false;

    const syncImporter = async () => {
      const editor = document.querySelector("app-val-map-select-multi-v2");
      if (!editor && ui) {
        ui.remove();
        ui = undefined;
        return;
      }
      if (!editor || ui || mounting) return;

      mounting = true;
      const nextUi = await createShadowRootUi(ctx, {
        name: "vlrext-barracks-map-importer",
        position: "inline",
        anchor: editor,
        append: "before",
        onMount(container) {
          const app = createApp(BarracksMapImporter);
          app.mount(container);
          return app;
        },
        onRemove(app) {
          app?.unmount();
        },
      });

      if (document.contains(editor)) {
        nextUi.mount();
        ui = nextUi;
      }
      mounting = false;
    };

    const observer = new MutationObserver(() => void syncImporter());
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    await syncImporter();

    ctx.onInvalidated(() => {
      observer.disconnect();
      ui?.remove();
    });
  },
});
