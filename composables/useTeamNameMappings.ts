import { teamNameMappings } from "@/utils/companion/storage";
import type { TeamNameMapping } from "@/utils/autofill/teamNameMappings";

export function useTeamNameMappings() {
  const mappings = ref<TeamNameMapping[] | null>(null);
  const error = ref("");
  let stopWatching: (() => void) | undefined;

  onMounted(async () => {
    stopWatching = teamNameMappings.watch((value) => {
      mappings.value = value;
      error.value = "";
    });
    try {
      const saved = await teamNameMappings.getValue();
      mappings.value ??= saved;
    } catch (cause) {
      if (mappings.value === null)
        error.value = cause instanceof Error ? cause.message : String(cause);
    }
  });

  onUnmounted(() => stopWatching?.());
  return { mappings, error };
}
