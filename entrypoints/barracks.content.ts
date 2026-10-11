import BarracksMapImporter from "@/components/BarracksMapImporter.vue";
import { barracksAutofillTargets } from "@/utils/autofill/barracks";
import "@/assets/main.css";

export default defineContentScript({
  matches: ["https://controller.barracks.gg/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    type MountedUi = Awaited<ReturnType<typeof createShadowRootUi>>;
    const mounted = new Map<Element, Map<string, MountedUi>>();
    const mounting = new Map<Element, Set<string>>();
    let uiNumber = 0;

    const syncImporters = async () => {
      for (const [root, targets] of mounted)
        if (!document.contains(root)) {
          targets.forEach((ui) => ui.remove());
          mounted.delete(root);
        }

      for (const target of barracksAutofillTargets) {
        for (const root of target.findRoots(document)) {
          if (
            mounted.get(root)?.has(target.id) ||
            mounting.get(root)?.has(target.id)
          )
            continue;
          const pending = mounting.get(root) ?? new Set<string>();
          pending.add(target.id);
          mounting.set(root, pending);
          try {
            const nextUi = await createShadowRootUi(ctx, {
              name: `vlrext-${target.id}-${++uiNumber}`,
              position: "inline",
              anchor: root,
              append: "before",
              onMount(container) {
                const app = createApp(BarracksMapImporter, {
                  target,
                  targetRoot: root,
                });
                app.mount(container);
                return app;
              },
              onRemove(app) {
                app?.unmount();
              },
            });
            if (document.contains(root)) {
              nextUi.mount();
              const targets = mounted.get(root) ?? new Map<string, MountedUi>();
              targets.set(target.id, nextUi);
              mounted.set(root, targets);
            }
          } finally {
            const pendingTargets = mounting.get(root);
            pendingTargets?.delete(target.id);
            if (!pendingTargets?.size) mounting.delete(root);
          }
        }
      }
    };

    const observer = new MutationObserver(() => void syncImporters());
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    await syncImporters();

    ctx.onInvalidated(() => {
      observer.disconnect();
      mounted.forEach((targets) => targets.forEach((ui) => ui.remove()));
      mounted.clear();
    });
  },
});
