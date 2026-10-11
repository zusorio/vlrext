// Fictional teams and players, using the observed layouts rather than live data.
export const tsv = (grid) =>
  grid
    .map((row) =>
      row
        .map((value = "") =>
          /[\t\n"]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value,
        )
        .join("\t"),
    )
    .join("\n");

export function companion(grid) {
  return grid.map((row) =>
    Object.fromEntries(
      row
        .map((value, index) => {
          let number = index + 1,
            column = "";
          while (number) {
            number -= 1;
            column = String.fromCharCode(65 + (number % 26)) + column;
            number = Math.floor(number / 26);
          }
          return [column, value];
        })
        .filter(([, value]) => value !== ""),
    ),
  );
}

export function vetoGrid(format = "BO3", sideTypo = false) {
  const rows = [
    ["Alpha", "VS", "Beta"],
    ["Map Vetoes", "", ""],
    ["High Seed:", "Alpha", ""],
    ["Low Seed:", "Beta", ""],
    ["Team A", "", "Team B"],
    ["Alpha", "", "Beta"],
    ["Veto", "Map/Side", "Team Selection"],
    ["Team A Ban 1 Map", "Fracture", "Alpha"],
  ];
  if (format !== "BO5 Advantage")
    rows.push(["Team B Ban 1 Map", "Split", "Beta"]);
  if (format === "BO5 Advantage")
    rows.push(["Team A Ban 2 Map", "Split", "Alpha"]);
  rows.push(
    ["Team A Pick Map 1", "Lotus", "Alpha"],
    ["Team B Pick Side Map 1", "DEF", "Beta"],
    ["Team B Pick Map 2", "Pearl", "Beta"],
    ["Team A Pick Side Map 2", "ATK", "Alpha"],
  );
  if (format === "BO3")
    rows.push(
      ["Team A ban one Map", "Breeze", "Alpha"],
      ["Team B ban one Map", "Haven", "Beta"],
    );
  else
    rows.push(
      ["Team A Pick Map 3", "Haven", "Alpha"],
      ["Team B Pick Side Map 3", "ATK", "Beta"],
      ["Team B Pick Map 4", "Abyss", "Beta"],
      [`Team A Pick Side Map ${sideTypo ? 2 : 4}`, "DEF", "Alpha"],
    );
  const count = format === "BO3" ? 3 : 5;
  rows.push(
    ["Decider", "Ascent", ""],
    [`Team A Pick Side Map ${count}`, "DEF", "Alpha"],
  );
  return rows;
}

export function fullMatch({ number = 1, reverseSummary = true } = {}) {
  const grid = Array.from({ length: 23 }, () => Array(19).fill(""));
  const put = (row, column, ...values) =>
    grid[row].splice(column, values.length, ...values);
  put(0, 1, `Match ${number}:`, "Alpha", "", "VS", "Beta");
  put(0, 7, "Swiss Record", "0-0");
  put(0, 15, "Date: 07/13/2026", "", "Time: 2:00 PM PT");
  const veto = vetoGrid();
  // Put the three-column veto into B:D, excluding its standalone matchup row.
  veto.slice(1).forEach((row, index) => put(index + 2, 1, ...row));
  const maps = ["Lotus", "Pearl", "Ascent"];
  [5, 10, 15].forEach((column, index) => {
    put(2, column, `Map ${index + 1}:`, maps[index], "Server:", "Central Test");
    put(
      3,
      column,
      "Alpha",
      index === 2 ? "DEF" : "ATK Side",
      "Beta",
      index === 2 ? "ATK" : "DEF Side",
    );
    for (let slot = 0; slot < 5; slot += 1)
      put(
        4 + slot,
        column,
        index === 2 ? `Player ${slot + 1}` : `Alpha Player ${slot + 1}`,
        index === 2 ? "Agents" : "Omen",
        index === 2 ? `Player ${slot + 1}` : `Beta Player ${slot + 1}`,
        index === 2 ? "Agents" : "Viper",
      );
    put(9, column, "Coach", "", "Coach", "Test Coach");
    put(
      10,
      column,
      "Score:",
      index === 2 ? "" : "13",
      index === 2 ? "" : index === 0 ? "8" : "2",
      "TEAM X WIN",
    );
    put(11, column, "Timeout 1", "Round 7", "Timeout 1", "");
    put(12, column, "Timeout 2", "", "Timeout 2", "");
    put(13, column, "Tech Pause", "Round 4", "Tech Pause", "");
    put(14, column, "Reason:", "Peripherals", "Reason:", "");
    put(15, column, "Impacted:", "Alpha Player 1", "Impacted:", "");
  });
  put(17, 6, ...(reverseSummary ? ["Beta", "Alpha"] : ["Alpha", "Beta"]));
  put(18, 5, "Map 1 Score", ...(reverseSummary ? ["8", "13"] : ["13", "8"]));
  put(19, 5, "Map 2 Score", ...(reverseSummary ? ["2", "13"] : ["13", "2"]));
  put(20, 5, "Map 3 Score", "", "");
  put(21, 5, "Final Score", reverseSummary ? "0-2" : "2-0", "Alpha WIN");
  return grid;
}

export function fullBo5() {
  const grid = Array.from({ length: 40 }, () => Array(19).fill(""));
  const put = (row, column, ...values) =>
    grid[row].splice(column, values.length, ...values);
  vetoGrid("BO5").forEach((row, index) => put(index, 1, ...row));
  ["Lotus", "Pearl", "Haven", "Abyss", "Ascent"].forEach((map, index) => {
    const row = index < 3 ? 2 : 22;
    const column = 5 + (index < 3 ? index : index - 3) * 5;
    put(
      row,
      column,
      `Map ${index === 2 ? 2 : index + 1}:`,
      map,
      "Server:",
      `Server ${index + 1}`,
    );
    put(row + 1, column, "Alpha", "DEF", "Beta", "ATK");
    put(
      row + 2,
      column,
      `Player for map ${index + 1}`,
      "Omen",
      "Test Beta",
      "Viper",
    );
    put(row + 8, column, "Score:", "13", String(index + 1), "");
  });
  put(30, 2, "Alpha", "Beta");
  for (let index = 0; index < 5; index += 1)
    put(31 + index, 1, `Map ${index + 1} Score`, "13", String(index + 1));
  put(36, 1, "Final Score", "3-0", "Alpha WIN");
  return grid;
}
