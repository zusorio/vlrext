import {
  CONFIG_KEY,
  STATE_KEY,
  emptyConfig,
  emptyState,
  type CompanionConfig,
  type CompanionState,
} from "./types";
import {
  TEAM_NAME_MAPPINGS_KEY,
  type TeamNameMapping,
} from "../autofill/teamNameMappings";

export const companionConfig = storage.defineItem<CompanionConfig>(
  `local:${CONFIG_KEY}`,
  { fallback: emptyConfig() },
);

export const companionState = storage.defineItem<CompanionState>(
  `local:${STATE_KEY}`,
  { fallback: emptyState() },
);

export const teamNameMappings = storage.defineItem<TeamNameMapping[]>(
  `local:${TEAM_NAME_MAPPINGS_KEY}`,
  { fallback: [] },
);
