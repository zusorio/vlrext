import { computed, onMounted, onUnmounted, ref } from "vue";
import { browser, type Browser } from "wxt/browser";
import { availableMatches } from "@/utils/companion/matches";
import {
  CONFIG_KEY,
  STATE_KEY,
  emptyConfig,
  emptyState,
  type CompanionCommand,
  type CompanionConfig,
  type CompanionReply,
  type CompanionState,
} from "@/utils/companion/types";

export function useCompanion() {
  const config = ref<CompanionConfig>(emptyConfig());
  const state = ref<CompanionState>(emptyState());
  const loading = ref(true);
  const busy = ref(false);
  const error = ref("");
  const now = ref(Date.now());
  const matches = computed(() =>
    availableMatches(config.value, state.value, now.value),
  );
  const relevant = computed(() =>
    matches.value.filter(
      (match) =>
        config.value.selectedMatches.includes(match.key) && !match.ambiguous,
    ),
  );
  let interval: ReturnType<typeof setInterval> | undefined;
  let changes = 0;
  const listener = (
    items: Record<string, Browser.storage.StorageChange>,
    area: string,
  ) => {
    if (area !== "local") return;
    changes++;
    if (items[CONFIG_KEY])
      config.value = items[CONFIG_KEY].newValue ?? emptyConfig();
    if (items[STATE_KEY])
      state.value = items[STATE_KEY].newValue ?? emptyState();
  };
  onMounted(async () => {
    browser.storage.onChanged.addListener(listener);
    interval = setInterval(() => {
      now.value = Date.now();
    }, 15_000);
    const version = changes;
    try {
      const saved = await browser.storage.local.get([CONFIG_KEY, STATE_KEY]);
      // A newer storage event must not be overwritten by an older initial read.
      if (changes === version) {
        config.value = saved[CONFIG_KEY] ?? emptyConfig();
        state.value = saved[STATE_KEY] ?? emptyState();
      }
    } catch (cause) {
      error.value = String(cause);
    } finally {
      loading.value = false;
    }
  });
  onUnmounted(() => {
    browser.storage.onChanged.removeListener(listener);
    if (interval) clearInterval(interval);
  });
  async function command(command: CompanionCommand) {
    busy.value = true;
    error.value = "";
    try {
      const reply = (await browser.runtime.sendMessage({
        channel: "vlrext:companion",
        command,
      })) as CompanionReply;
      if (!reply?.ok)
        throw new Error(
          reply?.error ?? "The Companion background service did not respond.",
        );
      return true;
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause);
      return false;
    } finally {
      busy.value = false;
    }
  }
  return { config, state, loading, busy, error, matches, relevant, command };
}
