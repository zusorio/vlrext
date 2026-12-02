import { nameKey } from "../matchSheet/grid";

export interface TeamNameMapping {
  source: string;
  replacement: string;
}

export const TEAM_NAME_MAPPINGS_KEY = "teamNameMappings";

export function mapTeamName(
  name: string,
  mappings: readonly TeamNameMapping[] = [],
) {
  const key = nameKey(name);
  return (
    mappings.find((mapping) => nameKey(mapping.source) === key)?.replacement ??
    name
  );
}
