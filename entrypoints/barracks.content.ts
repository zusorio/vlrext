import BarracksMapImporter from "@/components/BarracksMapImporter.vue";
import BarracksLiveContext from "@/components/BarracksLiveContext.vue";
import BarracksLiveImporter from "@/components/BarracksLiveImporter.vue";
import { barracksAutofillTargets } from "@/utils/autofill/barracks";
import "@/assets/main.css";

export default defineContentScript({
  matches: ["https://controller.barracks.gg/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    type MountedUi = Awaited<ReturnType<typeof createShadowRootUi>>;
    const mounted = new Map<Element, Map<string, MountedUi>>();
    const mounting = new Map<Element, Set<string>>();
    const liveContexts = new Map<Element, MountedUi>();
    const mountingLiveContexts = new Set<Element>();
    let uiNumber = 0;

    const syncImporters = async () => {
      for (const [root, targets] of mounted) {
        if (!document.contains(root)) {
          targets.forEach((ui) => ui.remove());
          mounted.delete(root);
          continue;
        }
        for (const [targetId, ui] of targets)
          if (!document.contains(ui.shadowHost)) {
            ui.remove();
            targets.delete(targetId);
          }
        if (!targets.size) mounted.delete(root);
      }

      for (const [root, ui] of liveContexts)
        if (!document.contains(root)) {
          ui.remove();
          liveContexts.delete(root);
        }

      for (const root of document.querySelectorAll("app-stream")) {
        if (liveContexts.has(root) || mountingLiveContexts.has(root)) continue;
        const anchor = root.querySelector<HTMLElement>(".stream-head");
        if (!anchor) continue;
        mountingLiveContexts.add(root);
        try {
          const nextUi = await createShadowRootUi(ctx, {
            name: `vlrext-live-context-${++uiNumber}`,
            position: "inline",
            anchor,
            append: "after",
            onMount(container) {
              const app = createApp(BarracksLiveContext);
              app.mount(container);
              return app;
            },
            onRemove(app) {
              app?.unmount();
            },
          });
          if (document.contains(root)) {
            nextUi.mount();
            liveContexts.set(root, nextUi);
          }
        } finally {
          mountingLiveContexts.delete(root);
        }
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
              anchor: target.uiAnchor?.(root) ?? root,
              append: "before",
              onMount(container) {
                const app = createApp(
                  target.source === "live"
                    ? BarracksLiveImporter
                    : BarracksMapImporter,
                  { target, targetRoot: root },
                );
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
      liveContexts.forEach((ui) => ui.remove());
      liveContexts.clear();
      mounted.forEach((targets) => targets.forEach((ui) => ui.remove()));
      mounted.clear();
    });
  },
});
