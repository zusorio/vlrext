type ListItem = Record<string, unknown>;

const sortRules = [
  {
    route: /\/v4\/val\/resources\/getagentslist\/?$/i,
    sortKey: "name",
  },
  {
    route: /\/v4\/val\/resources\/getvalorantmapslist\/?$/i,
    sortKey: "name",
  },
  {
    route: /\/v4\/val\/creation\/valorantteams(?:\/|$)/i,
    sortKey: "name",
  },
  {
    route: /\/v4\/val\/creation\/teams(?:\/|$)/i,
    sortKey: "name",
  },
  {
    route: /\/v4\/val\/creation\/players(?:\/|$)/i,
    sortKey: "nickname",
  },
  {
    route: /\/v4\/val\/settings\/teams(?:\/|$)/i,
    sortKey: "name",
  },
  {
    route: /\/v4\/val\/gameday\/getteamsbysplit(?:\/|$)/i,
    sortKey: "name",
  },
] as const;

const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

const isListItem = (value: unknown): value is ListItem =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function getSortRule(url: string) {
  let path: string;
  try {
    path = new URL(url, "https://controller.barracks.gg/").pathname;
  } catch {
    return undefined;
  }

  return sortRules.find(({ route }) => route.test(path));
}

function itemName(item: unknown, sortKey: string) {
  if (!isListItem(item)) return "";

  const value = item[sortKey];
  return typeof value === "string" ? value.trim() : "";
}

export function isBarracksAlphabetizedList(url: string) {
  return getSortRule(url) !== undefined;
}

export function alphabetizeBarracksResponse(url: string, value: unknown) {
  const sortRule = getSortRule(url);
  if (!sortRule || !Array.isArray(value)) return value;

  return value
    .map((item, index) => ({
      item,
      index,
      name: itemName(item, sortRule.sortKey),
    }))
    .sort((left, right) => {
      if (!left.name && !right.name) return left.index - right.index;
      if (!left.name) return 1;
      if (!right.name) return -1;
      return collator.compare(left.name, right.name) || left.index - right.index;
    })
    .map(({ item }) => item);
}
