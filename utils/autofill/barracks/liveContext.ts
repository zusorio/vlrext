import { computed, ref, watch, type Ref } from "vue";
import type { CompanionMatch } from "../../companion/types";

/** The live page has one source match shared by all forms. */
export const liveMatchKey = ref("");

export function useLiveMatchContext(
  relevant: Ref<CompanionMatch[]>,
  selectedMatches: Ref<string[]> = ref([]),
) {
  const selected = computed(
    () =>
      relevant.value.find((item) => item.key === liveMatchKey.value) ?? null,
  );
  watch(
    [relevant, selectedMatches],
    ([items, selectedKeys]) => {
      const freshItems = items.filter((item) => !item.stale);
      const available = new Set(freshItems.map((item) => item.key));
      if (!available.has(liveMatchKey.value)) {
        const selected = freshItems.find((item) =>
          selectedKeys.includes(item.key),
        );
        liveMatchKey.value =
          selected?.key ??
          (freshItems.length === 1 ? (freshItems[0]?.key ?? "") : "");
      }
    },
    { immediate: true },
  );

  function selectMatch(key: string) {
    if (key === liveMatchKey.value) return;
    liveMatchKey.value = key;
  }

  return { selected, selectMatch };
}
