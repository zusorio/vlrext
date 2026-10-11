import { availableMatches } from "@/utils/companion/matches";
import { companionConfig, companionState } from "@/utils/companion/storage";
import {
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
  let unwatch: Array<() => void> = [];

  onMounted(async () => {
    unwatch = [
      companionConfig.watch((value) => {
        changes++;
        config.value = value;
      }),
      companionState.watch((value) => {
        changes++;
        state.value = value;
      }),
    ];
    interval = setInterval(() => {
      now.value = Date.now();
    }, 15_000);
    const version = changes;
    try {
      const [savedConfig, savedState] = await Promise.all([
        companionConfig.getValue(),
        companionState.getValue(),
      ]);
      // A newer storage event must not be overwritten by an older initial read.
      if (changes === version) {
        config.value = savedConfig;
        state.value = savedState;
      }
    } catch (cause) {
      error.value = String(cause);
    } finally {
      loading.value = false;
    }
  });

  onUnmounted(() => {
    unwatch.forEach((stop) => stop());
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
