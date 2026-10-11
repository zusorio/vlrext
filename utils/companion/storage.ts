import {
  CONFIG_KEY,
  STATE_KEY,
  emptyConfig,
  emptyState,
  type CompanionConfig,
  type CompanionState,
} from "./types";

export const companionConfig = storage.defineItem<CompanionConfig>(
  `local:${CONFIG_KEY}`,
  { fallback: emptyConfig() },
);

export const companionState = storage.defineItem<CompanionState>(
  `local:${STATE_KEY}`,
  { fallback: emptyState() },
);
