import { normalize, nameKey as optionKey } from "./matchSheet/grid";
import type { MapVeto } from "./matchSheet/types";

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
  const option = exact[0];
  if (!option) throw new Error(`Barracks has no option matching “${value}”.`);
  const optionContent =
    option.querySelector<HTMLElement>(".mat-option-text") ?? option;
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

function requiredBan(
  label: string,
  bans: string[],
  index: number,
): [string, string] {
  const value = bans[index];
  if (!value) throw new Error(`The copied veto is missing ${label}.`);
  return [`${label}:`, value];
}

export async function fillBarracksMapVeto(veto: MapVeto) {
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
            requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
            requiredBan("Team 1 Ban 2", veto.team1Bans, 1),
            requiredBan("Team 2 Ban 1", veto.team2Bans, 0),
            requiredBan("Team 2 Ban 2", veto.team2Bans, 1),
          ]
        : veto.format === "BO5"
          ? [
              requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
              requiredBan("Team 2 Ban 1", veto.team2Bans, 0),
            ]
          : [
              requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
              requiredBan("Team 1 Ban 2", veto.team1Bans, 1),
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
    for (const [index, map] of veto.maps.entries()) {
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
