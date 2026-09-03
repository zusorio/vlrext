export type BarracksMatchFormat = "BO3" | "BO5" | "BO5 Advantage";

export interface BarracksMapEntry {
  map: string;
  selectedBy: string;
  defense: string;
}

export interface BarracksMapVeto {
  format: BarracksMatchFormat;
  team1: string;
  team2: string;
  team1Bans: string[];
  team2Bans: string[];
  maps: BarracksMapEntry[];
}

export type MapVetoParseResult =
  | { ok: true; value: BarracksMapVeto; warnings: string[] }
  | { ok: false; errors: string[] };

const normalize = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

const optionKey = (value: string) =>
  normalize(value).replace(/[^\p{L}\p{N}]+/gu, "");

const cell = (row: string[] | undefined, column: number) =>
  row?.[column]?.trim() ?? "";

const sameTeam = (left: string, right: string) =>
  optionKey(left) === optionKey(right);

const otherTeam = (team: string, team1: string, team2: string) => {
  if (sameTeam(team, team1)) return team2;
  if (sameTeam(team, team2)) return team1;
  return null;
};

function defenseTeam(
  side: string,
  sidePicker: string,
  team1: string,
  team2: string,
) {
  const normalizedSide = normalize(side);
  if (![team1, team2].some((team) => sameTeam(team, sidePicker))) return null;
  if (normalizedSide === "def") return sidePicker;
  if (normalizedSide === "atk") return otherTeam(sidePicker, team1, team2);
  return null;
}

function detectFormat(
  mapCount: number,
  team1Bans: string[],
  team2Bans: string[],
): BarracksMatchFormat | null {
  if (mapCount === 3 && team1Bans.length === 2 && team2Bans.length === 2) {
    return "BO3";
  }
  if (mapCount === 5 && team1Bans.length === 1 && team2Bans.length === 1) {
    return "BO5";
  }
  if (mapCount === 5 && team1Bans.length === 2 && team2Bans.length === 0) {
    return "BO5 Advantage";
  }
  return null;
}

export function parseBarracksMapVeto(text: string): MapVetoParseResult {
  if (!text.trim()) return { ok: false, errors: ["Paste a copied match box."] };

  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.split("\t").map((value) => value.trim()));
  const errors: string[] = [];
  const warnings: string[] = [];

  const matchupIndex = rows.findIndex(
    (row) => normalize(cell(row, 1)) === "vs" && cell(row, 0) && cell(row, 2),
  );
  const mapVetoHeaderIndex = rows.findIndex(
    (row) => optionKey(cell(row, 0)) === "mapvetoes",
  );
  const boxHeaderIndex = matchupIndex >= 0 ? matchupIndex : mapVetoHeaderIndex;
  if (boxHeaderIndex < 0) {
    return {
      ok: false,
      errors: [
        "Could not find the matchup or Map Vetoes header. Copy the complete three-column map-veto box.",
      ],
    };
  }

  const teamHeaderIndex = rows.findIndex(
    (row, index) =>
      index > boxHeaderIndex &&
      normalize(cell(row, 0)) === "team a" &&
      normalize(cell(row, 2)) === "team b",
  );
  if (teamHeaderIndex < 0) {
    return {
      ok: false,
      errors: ["Could not find the Team A / Team B assignment."],
    };
  }

  const seedTeam = (label: "highseed" | "lowseed") =>
    cell(
      rows.find(
        (row, index) =>
          index > boxHeaderIndex &&
          index < teamHeaderIndex &&
          optionKey(cell(row, 0)) === label,
      ),
      1,
    );
  const displayedTeam1 =
    matchupIndex >= 0 ? cell(rows[matchupIndex], 0) : seedTeam("highseed");
  const displayedTeam2 =
    matchupIndex >= 0 ? cell(rows[matchupIndex], 2) : seedTeam("lowseed");
  if (!displayedTeam1 || !displayedTeam2) {
    errors.push("The High Seed / Low Seed names are incomplete.");
  }

  // Barracks Team 1/2 deliberately follows the sheet's Team A/B assignment,
  // not the left/right order in the matchup header.
  const team1 = cell(rows[teamHeaderIndex + 1], 0);
  // Some sheet versions place Team B's name in the middle cell even though
  // the Team B heading itself is in the third cell.
  const team2 =
    cell(rows[teamHeaderIndex + 1], 2) || cell(rows[teamHeaderIndex + 1], 1);
  if (!team1 || !team2) {
    errors.push("The Team A / Team B names are incomplete.");
  }

  const matchupKeys = new Set([
    optionKey(displayedTeam1),
    optionKey(displayedTeam2),
  ]);
  const teamSource = matchupIndex >= 0 ? "matchup" : "seed assignments";
  if (
    displayedTeam1 &&
    displayedTeam2 &&
    team1 &&
    !matchupKeys.has(optionKey(team1))
  ) {
    errors.push(
      `Team A (${team1}) does not match either team in the ${teamSource}.`,
    );
  }
  if (
    displayedTeam1 &&
    displayedTeam2 &&
    team2 &&
    !matchupKeys.has(optionKey(team2))
  ) {
    errors.push(
      `Team B (${team2}) does not match either team in the ${teamSource}.`,
    );
  }

  const vetoIndex = rows.findIndex(
    (row, index) =>
      index > teamHeaderIndex && normalize(cell(row, 0)) === "veto",
  );
  if (vetoIndex < 0) errors.push("Could not find the veto table.");

  const actions = rows.slice(Math.max(0, vetoIndex + 1));
  const findAction = (test: (label: string) => boolean) =>
    actions.find((row) => test(normalize(cell(row, 0))));
  const banRows = actions.filter((row) =>
    normalize(cell(row, 0)).includes("ban"),
  );

  const bansByTeam = new Map<string, string[]>();
  for (const row of banRows) {
    const label = normalize(cell(row, 0));
    const fallbackTeam = label.startsWith("team a")
      ? team1
      : label.startsWith("team b")
        ? team2
        : "";
    const selectedBy = cell(row, 2) || fallbackTeam;
    const map = cell(row, 1);
    if (!map || !selectedBy) continue;
    const key = optionKey(selectedBy);
    bansByTeam.set(key, [...(bansByTeam.get(key) ?? []), map]);
  }

  const team1Bans = bansByTeam.get(optionKey(team1)) ?? [];
  const team2Bans = bansByTeam.get(optionKey(team2)) ?? [];
  const hasFiveMaps = Boolean(
    findAction(
      (label) =>
        (label.includes("pick map 4") && !label.includes("pick side")) ||
        label.includes("pick side map 5"),
    ),
  );
  const mapCount = hasFiveMaps ? 5 : 3;
  const format = detectFormat(mapCount, team1Bans, team2Bans);
  if (!format) {
    errors.push(
      mapCount === 3
        ? `BO3 requires two bans per team; found ${team1Bans.length} for ${team1} and ${team2Bans.length} for ${team2}.`
        : `Could not match these bans to BO5 or BO5 Advantage; found ${team1Bans.length} for ${team1} and ${team2Bans.length} for ${team2}.`,
    );
  }

  const maps: BarracksMapEntry[] = [];
  for (let number = 1; number <= mapCount; number += 1) {
    const isDecider = number === mapCount;
    const mapRow = isDecider
      ? findAction((label) => label === "decider")
      : findAction(
          (label) =>
            label.includes(`pick map ${number}`) &&
            !label.includes("pick side"),
        );
    const mapRowIndex = mapRow ? actions.indexOf(mapRow) : -1;
    const followingRow =
      mapRowIndex >= 0 ? actions[mapRowIndex + 1] : undefined;
    // Prefer the row directly below the map. One supplied BO5 block has a
    // duplicated "Map 2" side label beside Map 4, while its row position and
    // team/value are otherwise correct.
    const sideRow = normalize(cell(followingRow, 0)).includes("pick side")
      ? followingRow
      : findAction((label) => label.includes(`pick side map ${number}`));
    const map = cell(mapRow, 1);
    const selectedBy = isDecider ? "DECIDER" : cell(mapRow, 2);
    const sidePicker = cell(sideRow, 2);
    const defense = defenseTeam(cell(sideRow, 1), sidePicker, team1, team2);

    if (!map) errors.push(`Map ${number} is missing.`);
    if (!selectedBy) {
      errors.push(`The selecting team for map ${number} is missing.`);
    } else if (
      selectedBy !== "DECIDER" &&
      ![team1, team2].some((team) => sameTeam(team, selectedBy))
    ) {
      errors.push(
        `The selecting team for map ${number} is not Team A or Team B.`,
      );
    }
    if (!sidePicker || !defense) {
      errors.push(
        `The ATK/DEF selection for map ${number} is missing or invalid.`,
      );
    }
    if (map && selectedBy && defense) maps.push({ map, selectedBy, defense });
  }

  const allMaps = [
    ...team1Bans,
    ...team2Bans,
    ...maps.map((entry) => entry.map),
  ];
  const duplicateMaps = allMaps.filter(
    (map, index) =>
      allMaps.findIndex(
        (candidate) => optionKey(candidate) === optionKey(map),
      ) !== index,
  );
  if (duplicateMaps.length) {
    warnings.push(
      `The source repeats ${Array.from(new Set(duplicateMaps)).join(", ")}. Check the sheet before saving.`,
    );
  }

  if (errors.length || !format || maps.length !== mapCount) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    warnings,
    value: { format, team1, team2, team1Bans, team2Bans, maps },
  };
}

function panelOptions(select: HTMLElement) {
  const selectId = select.id;
  if (!selectId) return [];
  const panel = document.getElementById(`${selectId}-panel`);
  return panel
    ? Array.from(panel.querySelectorAll<HTMLElement>("[role='option']"))
    : [];
}

function waitForOptions(
  select: HTMLElement,
  timeoutMs: number,
): Promise<HTMLElement[] | null> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const options = panelOptions(select);
      if (options.length) return resolve(options);
      if (Date.now() - started >= timeoutMs) return resolve(null);
      window.setTimeout(check, 25);
    };
    check();
  });
}

const selectGroups = (root: Element, label: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(".text-definition")).filter(
    (group) =>
      normalize(group.querySelector("p")?.textContent ?? "") ===
      normalize(label),
  );

const labeledSelect = (root: Element, label: string, occurrence = 0) =>
  selectGroups(root, label)[occurrence]?.querySelector<HTMLElement>(
    "mat-select",
  ) ?? null;

async function closeOptions() {
  document
    .querySelectorAll<HTMLElement>(".cdk-overlay-backdrop-showing")
    .forEach((backdrop) => backdrop.click());
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      bubbles: true,
    }),
  );
  await new Promise((resolve) => window.setTimeout(resolve, 50));
}

async function openOptions(select: HTMLElement) {
  await closeOptions();
  const trigger =
    select.querySelector<HTMLElement>(".mat-select-trigger") ?? select;
  trigger.click();
  let options = await waitForOptions(select, 600);

  if (!options) {
    select.focus();
    select.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      }),
    );
    options = await waitForOptions(select, 1600);
  }

  if (!options) {
    throw new Error(
      "Barracks did not open the selector. Refresh the page and try again.",
    );
  }
  return options;
}

async function availableOptions(select: HTMLElement) {
  const options = await openOptions(select);
  const values = options.map((option) => option.textContent?.trim() ?? "");
  await closeOptions();
  return values;
}

async function chooseOption(select: HTMLElement, value: string) {
  const current = select.textContent?.trim() ?? "";
  if (optionKey(current) === optionKey(value)) return;

  const options = await openOptions(select);
  const exact = options.filter(
    (option) => optionKey(option.textContent ?? "") === optionKey(value),
  );
  if (exact.length !== 1) {
    await closeOptions();
    throw new Error(
      exact.length
        ? `Barracks has more than one option matching “${value}”.`
        : `Barracks has no option matching “${value}”.`,
    );
  }
  const optionContent =
    exact[0].querySelector<HTMLElement>(".mat-option-text") ?? exact[0];
  optionContent.click();
  await new Promise((resolve) => window.setTimeout(resolve, 100));
}

function requireSelect(
  root: Element,
  label: string,
  occurrence = 0,
): HTMLElement {
  const select = labeledSelect(root, label, occurrence);
  if (!select) throw new Error(`Barracks field “${label}” is unavailable.`);
  return select;
}

export async function fillBarracksMapVeto(veto: BarracksMapVeto) {
  const root = document.querySelector("app-val-map-select-multi-v2");
  if (!root) {
    throw new Error("Open the Barracks “Map Select Multiple” editor first.");
  }

  const overlaySuppressor = document.createElement("style");
  overlaySuppressor.textContent =
    ".cdk-overlay-container .cdk-overlay-pane { opacity: 0 !important; pointer-events: none !important; }";
  (document.head ?? document.documentElement).appendChild(overlaySuppressor);

  try {
    // Preflight every value against the current league before changing the form.
    const bestOf = requireSelect(root, "Type of match:");
    const formatOptions = await availableOptions(bestOf);
    const teamOptions = await availableOptions(requireSelect(root, "Team 1:"));
    const mapOptions = await availableOptions(
      requireSelect(root, "Team 1 Ban 1:"),
    );
    const deciderOptions = await availableOptions(
      requireSelect(root, "Selected By:"),
    );
    const requiredTeams = [
      veto.team1,
      veto.team2,
      ...veto.maps.flatMap((entry) => [entry.selectedBy, entry.defense]),
    ].filter((value) => optionKey(value) !== optionKey("DECIDER"));
    const requiredMaps = [
      ...veto.team1Bans,
      ...veto.team2Bans,
      ...veto.maps.map((entry) => entry.map),
    ];
    const missingFormat = !formatOptions.some(
      (option) => optionKey(option) === optionKey(veto.format),
    );
    const missingTeams = Array.from(new Set(requiredTeams)).filter(
      (value) =>
        !teamOptions.some((option) => optionKey(option) === optionKey(value)),
    );
    const missingMaps = Array.from(new Set(requiredMaps)).filter(
      (value) =>
        !mapOptions.some((option) => optionKey(option) === optionKey(value)),
    );
    const missingDecider = !deciderOptions.some(
      (option) => optionKey(option) === optionKey("DECIDER"),
    );
    if (
      missingFormat ||
      missingTeams.length ||
      missingMaps.length ||
      missingDecider
    ) {
      const messages = [];
      if (missingFormat) messages.push(`format: ${veto.format}`);
      if (missingTeams.length)
        messages.push(`teams: ${missingTeams.join(", ")}`);
      if (missingMaps.length) messages.push(`maps: ${missingMaps.join(", ")}`);
      if (missingDecider) messages.push("the DECIDER option");
      throw new Error(
        `Not available in this Barracks league — ${messages.join("; ")}.`,
      );
    }

    await chooseOption(bestOf, veto.format);

    const banTargets: Array<[string, string]> =
      veto.format === "BO3"
        ? [
            ["Team 1 Ban 1:", veto.team1Bans[0]],
            ["Team 1 Ban 2:", veto.team1Bans[1]],
            ["Team 2 Ban 1:", veto.team2Bans[0]],
            ["Team 2 Ban 2:", veto.team2Bans[1]],
          ]
        : veto.format === "BO5"
          ? [
              ["Team 1 Ban 1:", veto.team1Bans[0]],
              ["Team 2 Ban 1:", veto.team2Bans[0]],
            ]
          : [
              ["Team 1 Ban 1:", veto.team1Bans[0]],
              ["Team 1 Ban 2:", veto.team1Bans[1]],
            ];

    const expectedLabels = [
      "Team 1:",
      "Team 2:",
      ...banTargets.map(([label]) => label),
      ...veto.maps.map((_, index) => `Map ${index + 1}:`),
    ];
    if (expectedLabels.some((label) => !labeledSelect(root, label))) {
      throw new Error(
        "Barracks changed its map editor markup; no values were filled.",
      );
    }
    if (
      selectGroups(root, "Selected By:").length < veto.maps.length ||
      selectGroups(root, "Defense:").length < veto.maps.length
    ) {
      throw new Error(
        "Barracks changed its map editor markup; no values were filled.",
      );
    }

    await chooseOption(requireSelect(root, "Team 1:"), veto.team1);
    await chooseOption(requireSelect(root, "Team 2:"), veto.team2);
    for (const [label, value] of banTargets) {
      await chooseOption(requireSelect(root, label), value);
    }
    for (let index = 0; index < veto.maps.length; index += 1) {
      const map = veto.maps[index];
      await chooseOption(requireSelect(root, `Map ${index + 1}:`), map.map);
      await chooseOption(
        requireSelect(root, "Selected By:", index),
        map.selectedBy,
      );
      await chooseOption(requireSelect(root, "Defense:", index), map.defense);
    }
  } finally {
    await closeOptions();
    overlaySuppressor.remove();
  }
}
