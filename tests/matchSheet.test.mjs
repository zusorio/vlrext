import * as parser from "../utils/matchSheet/index";
import {
  companion,
  fullBo5,
  fullMatch,
  tsv,
  vetoGrid,
} from "./matchSheetFixtures.mjs";

const parse = (grid) => parser.parseClipboardMatches(tsv(grid));
const veto = (grid) => parser.parseClipboardMapVeto(tsv(grid));

test("Companion and quoted clipboard input use the same parser and source coordinates", () => {
  const grid = fullMatch();
  grid[4][5] = 'A "quoted" player\nwith\ta tab';
  expect(parser.parseCompanionMatches(companion(grid))).toEqual(parse(grid));
  expect(parse(grid).matches[0].blocks.maps[0].map.source).toEqual({
    row: 3,
    column: 7,
  });
  expect(
    parse(grid).matches[0].blocks.maps[0].teams[0].players[0].player.value,
  ).toBe(grid[4][5]);
});

test("the clipboard veto parser accepts both cropped and full match data", () => {
  const cropped = veto(
    fullMatch()
      .slice(2)
      .map((row) => row.slice(1, 4)),
  );
  const complete = veto(fullMatch());
  expect(complete.ok).toBe(true);
  const withoutResults = (result) => ({
    ...result,
    value: {
      ...result.value,
      maps: result.value.maps.map(
        ({ score: _score, winner: _winner, ...map }) => map,
      ),
    },
  });
  expect(withoutResults(complete)).toEqual(withoutResults(cropped));
  expect(cropped.value.maps.map((map) => map.score)).toEqual([
    null,
    null,
    null,
  ]);
  expect(cropped.value.maps.map((map) => map.winner)).toEqual([
    null,
    null,
    null,
  ]);
});

for (const format of ["BO3", "BO5", "BO5 Advantage"])
  test(`${format} vetoes preserve map selections and ATK/DEF conversion`, () => {
    const result = veto(vetoGrid(format));
    expect(result.ok).toBe(true);
    expect(result.value.format).toBe(format);
    expect(result.value.maps.length).toBe(format === "BO3" ? 3 : 5);
    expect(result.value.maps[1].defense).toBe("Beta");
    expect(result.value.maps.at(-1).selectedBy).toBe("DECIDER");
  });

test("Team A/B assignments govern the form even if matchup order is reversed", () => {
  const grid = vetoGrid();
  grid[0] = ["Beta", "VS", "Alpha"];
  const result = veto(grid);
  expect(result.ok).toBe(true);
  expect(result.value.team1).toBe("Alpha");
});

test("Team B may occupy the middle assignment cell", () => {
  const grid = vetoGrid();
  grid[5] = ["Alpha", "Beta", ""];
  expect(veto(grid).ok).toBe(true);
});

test("a mislabeled side immediately below Map 4 retains its label and warns about the correction", () => {
  const grid = vetoGrid("BO5", true);
  const match = parse(grid).matches[0];
  const corrected = match.blocks.vetoes[0].actions.find(
    (action) => action.kind === "side" && action.effectiveMapNumber === 4,
  );
  expect(corrected.mapNumber).toBe(2);
  expect(veto(grid).ok).toBe(true);
  expect(veto(grid).warnings[0]).toMatch(/immediately follows/);
});

test("scores reconcile by each block's named teams, including reversed score-summary order", () => {
  const match = parse(fullMatch()).matches[0];
  expect(match.diagnostics.length).toBe(0);
  expect(
    match.maps[0].scores.map(({ team, score }) => [team, score.value]),
  ).toEqual([
    ["Alpha", 13],
    ["Beta", 8],
  ]);
  expect(match.maps[0].scores[0].score.observations.length).toBe(2);
  expect(
    match.seriesScores.map(({ team, score }) => [team, score.value]),
  ).toEqual([
    ["Beta", 0],
    ["Alpha", 2],
  ]);
});

test("individual map details include rosters, server, coach, timeouts, and tech-pause information", () => {
  const map = parse(fullMatch()).matches[0].blocks.maps[0];
  expect(map.server.value).toBe("Central Test");
  expect(map.teams[0].players.length).toBe(5);
  expect(map.teams[0].players[0].agent.value).toBe("Omen");
  expect(map.teams[1].coach.value).toBe("Test Coach");
  expect(map.teams[0].timeouts[0].number).toBe(1);
  expect(map.teams[0].timeouts[0].round.value).toBe("Round 7");
  expect(map.teams[0].techPause.value).toBe("Round 4");
  expect(map.teams[0].pauseReason.value).toBe("Peripherals");
  expect(map.teams[0].impactedPlayer.value).toBe("Alpha Player 1");
});

test("placeholder players, agents, winner text, and missing scores stay unknown", () => {
  const match = parse(fullMatch()).matches[0];
  const map = match.blocks.maps[2];
  expect(map.teams[0].players[0].player.value).toBe(null);
  expect(map.teams[0].players[0].player.raw).toBe("Player 1");
  expect(map.teams[0].players[0].agent.value).toBe(null);
  expect(map.winnerText.value).toBe(null);
  expect(match.maps[2].scores[0].score.status).toBe("missing");
});

test("zero scores are valid while blank scores remain missing", () => {
  const grid = fullMatch();
  grid[10][6] = "0";
  grid[18][7] = "0";
  const match = parse(grid).matches[0];
  expect(
    match.maps[0].scores.find((score) => score.team === "Alpha").score.value,
  ).toBe(0);
  expect(match.maps[2].scores[0].score.value).toBe(null);
});

test("contradictory score copies retain both observations without choosing one", () => {
  const grid = fullMatch();
  grid[18][7] = "12";
  const match = parse(grid).matches[0];
  const score = match.maps[0].scores.find(
    (score) => score.team === "Alpha",
  ).score;
  expect(score.status).toBe("conflict");
  expect(score.value).toBe(null);
  expect(score.observations.map((observation) => observation.value)).toEqual([
    13, 12,
  ]);
  // Score errors do not prevent applying an otherwise consistent veto.
  expect(veto(grid).ok).toBe(true);
});

test("a score block with missing team headers does not assume matchup order", () => {
  const grid = fullMatch();
  grid[17][6] = "";
  grid[17][7] = "";
  const match = parse(grid).matches[0];
  expect(match.seriesScores.length).toBe(0);
  expect(match.maps[0].scores[0].score.observations.length).toBe(1);
  expect(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "unmapped-score-teams",
    ),
  ).toBeTruthy();
});

test("BO5 score summaries can move into the veto columns", () => {
  const grid = vetoGrid("BO5");
  grid.push(["", "Beta", "Alpha"]);
  for (let number = 1; number <= 5; number += 1)
    grid.push([
      `Map ${number} Score`,
      number < 4 ? "8" : "",
      number < 4 ? "13" : "",
    ]);
  grid.push(["Final Score", "0-3", "Alpha WIN"]);
  const match = parse(grid).matches[0];
  expect(match.blocks.scores[0].maps.length).toBe(5);
  expect(match.maps[0].scores[0].team).toBe("Beta");
  expect(match.seriesScores[1].score.value).toBe(3);
  expect(veto(grid).ok).toBe(true);
});

test("incomplete vetoes still preserve populated map and score blocks", () => {
  const grid = fullMatch();
  grid[10][2] = "";
  const match = parse(grid).matches[0];
  expect(
    match.blocks.vetoes[0].actions.find((action) => action.kind === "pick")
      .choice.value,
  ).toBe(null);
  expect(match.maps[0].map.value).toBe("Lotus");
  expect(match.maps[0].scores[0].score.value).toBe(13);
  expect(veto(grid).ok).toBe(false);
});

test("a conflicting map name or starting side uses the trusted veto and retains the disagreement", () => {
  for (const [row, column, value] of [
    [2, 6, "Wrong Map"],
    [3, 6, "DEF"],
  ]) {
    const grid = fullMatch();
    grid[row][column] = value;
    expect(veto(grid).ok).toBe(true);
    const match = parse(grid).matches[0];
    const field =
      column === 6 && row === 2 ? match.maps[0].map : match.maps[0].defense;
    expect(field.status).toBe("resolved");
    expect(field.value).toBe(row === 2 ? "Lotus" : "Beta");
    expect(field.resolution.rule).toBe("prefer-veto");
    expect(
      field.observations.some((observation) => observation.block === "map"),
    ).toBeTruthy();
    expect(
      parse(grid).matches[0].diagnostics.some(
        (diagnostic) => diagnostic.code === "veto-preferred",
      ),
    ).toBeTruthy();
  }
});

test("duplicate individual map labels are corrected by unique veto names while raw labels remain intact", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  const match = parse(grid).matches[0];
  expect(match.blocks.maps.length).toBe(3);
  expect(match.blocks.maps.filter((map) => map.number === 2).length).toBe(2);
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([1, 2, 3]);
  expect(match.mapPanels[2].assignment).toBe("veto-map-name");
  expect(match.maps[1].map.value).toBe("Pearl");
  expect(match.maps[2].map.value).toBe("Ascent");
  expect(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "map-number-corrected",
    ),
  ).toBeTruthy();
  expect(veto(grid).ok).toBe(true);
});

test("separate numbered, unnumbered, and repeated-heading matches never share observations", () => {
  const stage = ["", "Swiss Round 1 Matchups"];
  const unnamed = fullMatch().slice(2);
  unnamed.forEach((row) =>
    row.forEach((value, column) => {
      if (value === "Alpha") row[column] = "Gamma";
    }),
  );
  const sheet = parse([
    stage,
    ...fullMatch(),
    ...unnamed,
    stage,
    ...fullMatch(),
  ]);
  expect(sheet.matches.length).toBe(3);
  expect(sheet.matches.map((match) => match.matchNumber)).toEqual([1, null, 1]);
  expect(sheet.matches[1].teamA.value).toBe("Gamma");
  expect(sheet.matches[0].teamA.value).toBe("Alpha");
  expect(new Set(sheet.matches.map((match) => match.id)).size).toBe(3);
  expect(
    sheet.diagnostics.some(
      (diagnostic) => diagnostic.code === "duplicate-match-heading",
    ),
  ).toBeTruthy();
  expect(veto([stage, ...fullMatch(), ...unnamed]).ok).toBe(false);
});

test("invalid numbers and unknown teams remain explicit errors", () => {
  const grid = fullMatch();
  grid[10][6] = "-1";
  grid[18][7] = "not a score";
  grid[3][5] = "Another Team";
  const match = parse(grid).matches[0];
  expect(
    match.diagnostics.some((diagnostic) => diagnostic.code === "invalid-score"),
  ).toBeTruthy();
  expect(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "map-team-mismatch",
    ),
  ).toBeTruthy();
  expect(veto(grid).ok).toBe(true);
});

test("all-TBD assignments are incomplete rather than known teams", () => {
  const grid = vetoGrid();
  grid[5] = ["TBD", "", "TBD"];
  const match = parse(grid).matches[0];
  expect(match.teamA.status).toBe("missing");
  expect(match.teamB.status).toBe("missing");
  expect(veto(grid).ok).toBe(false);
});

test("sparse Companion columns beyond Z and numeric/boolean/empty cells retain positions", () => {
  const rows = parser.gridFromCompanion([{}, { AA: 0, AB: false, AC: null }]);
  expect(rows.length).toBe(2);
  expect(rows[0].length).toBe(29);
  expect(rows[1][26]).toBe("0");
  expect(rows[1][27]).toBe("false");
  expect(rows[1][28]).toBe("");
});

test("malformed input is rejected without accidentally selecting another match", () => {
  for (const payload of [
    {},
    [null],
    [[]],
    [{ bad: "value" }],
    [{ A: {} }],
    [{ ZZZZZ: "value" }],
  ])
    expect(() => parser.parseCompanionMatches(payload)).toThrow();
  expect(parser.parseClipboardMapVeto('"unterminated').ok).toBe(false);
  expect(parser.parseClipboardMapVeto("").ok).toBe(false);
  expect(parser.parseClipboardMapVeto("unrecognized data").ok).toBe(false);
});

test("a pasted score sub-block retains its preceding team header", () => {
  const sheet = parse([
    ["", "Beta", "Alpha"],
    ["Map 1 Score", "8", "13"],
    ["Final Score", "0-2", "Alpha WIN"],
  ]);
  expect(sheet.matches.length).toBe(1);
  expect(sheet.matches[0].startRow).toBe(1);
  expect(
    sheet.matches[0].maps[0].scores.map(({ team, score }) => [
      team,
      score.value,
    ]),
  ).toEqual([
    ["Beta", 8],
    ["Alpha", 13],
  ]);
  expect(sheet.matches[0].blocks.vetoes.length).toBe(0);
});

test("an individual-map-only paste preserves its data without inventing matchup or veto teams", () => {
  const grid = fullMatch()
    .slice(2, 16)
    .map((row) => row.slice(5, 9));
  grid[2][0] = "VS";
  const match = parse(grid).matches[0];
  expect(match.blocks.maps.length).toBe(1);
  expect(match.blocks.identity.matchup).toBe(null);
  expect(match.teamA.value).toBe(null);
  expect(match.maps[0].scores[0].score.value).toBe(13);
  expect(match.blocks.maps[0].teams[0].players[0].player.value).toBe("VS");
});

test("a VS player token inside a full sheet is not a match boundary", () => {
  const grid = fullMatch();
  grid[4][5] = "VS";
  expect(parse(grid).matches.length).toBe(1);
});

test("missing ban actor names fall back to the explicit Team A/B action labels", () => {
  const grid = vetoGrid();
  grid.forEach((row) => {
    if (/ban/i.test(row[0])) row[2] = "";
  });
  expect(veto(grid).ok).toBe(true);
});

test("a veto actor that disagrees with its role is reported rather than silently assigned", () => {
  const grid = vetoGrid();
  grid[9][2] = "Beta";
  expect(veto(grid).ok).toBe(false);
  expect(
    parse(grid).matches[0].diagnostics.some(
      (diagnostic) => diagnostic.code === "veto-team-mismatch",
    ),
  ).toBeTruthy();
});

test("repeated maps warn, duplicate picks fail, and duplicate teams fail", () => {
  const repeated = vetoGrid();
  repeated[7][1] = "Lotus";
  expect(veto(repeated).warnings[0]).toMatch(/repeats Lotus/);
  const picks = vetoGrid();
  picks.splice(10, 0, [...picks[9]]);
  expect(veto(picks).ok).toBe(false);
  const teams = vetoGrid();
  teams[5][2] = "Alpha";
  expect(veto(teams).ok).toBe(false);
});

test("the final veto map must be a decider rather than another team pick", () => {
  const grid = vetoGrid();
  grid.at(-2).splice(0, 3, "Team A Pick Map 3", "Ascent", "Alpha");
  expect(veto(grid).ok).toBe(false);
});

test("seed selection is retained and checked against the Team A/B assignment", () => {
  const grid = vetoGrid();
  grid.splice(4, 0, ["Alpha", "Team Selection:", "A"]);
  const match = parse(grid).matches[0];
  expect(match.blocks.identity.seedSelection.team.value).toBe("Alpha");
  expect(match.blocks.identity.seedSelection.role.value).toBe("A");
  expect(veto(grid).ok).toBe(true);
  grid[4][2] = "B";
  expect(veto(grid).ok).toBe(false);
});

test("timeout numbers are preserved even when a label is omitted", () => {
  const grid = fullMatch();
  grid[11][5] = "";
  grid[12][6] = "Round 19";
  const timeouts = parse(grid).matches[0].blocks.maps[0].teams[0].timeouts;
  expect(timeouts.length).toBe(1);
  expect(timeouts[0].number).toBe(2);
  expect(timeouts[0].round.value).toBe("Round 19");
});

test("corrected panel numbers move scores, servers, and rosters together without mutating source blocks", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  grid[2][18] = "Map Three Server";
  grid[4][15] = "Map Three Player";
  grid[10][16] = "7";
  grid[10][17] = "13";
  grid[20][6] = "13";
  grid[20][7] = "7";
  const match = parse(grid).matches[0];
  expect(match.maps[1].server.value).toBe("Central Test");
  expect(match.maps[2].server.value).toBe("Map Three Server");
  expect(match.maps[2].scores.map(({ score }) => score.value)).toEqual([7, 13]);
  expect(match.mapPanels[2].block.teams[0].players[0].player.value).toBe(
    "Map Three Player",
  );
  expect(match.mapPanels[2].block).toBe(match.blocks.maps[2]);
  expect(match.blocks.maps[2].number).toBe(2);
  expect(match.blocks.maps[2].source.column).toBe(16);
  const original = structuredClone(match.blocks);
  expect(parser.toMapVeto(match).ok).toBe(true);
  expect(match.blocks).toEqual(original);
  expect(parser.parseCompanionMatches(companion(grid))).toEqual(parse(grid));
});

test("blank third Map 2 panels recover only within the complete standard template", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  grid[2][16] = "TBD";
  // Recovery does not require a complete veto or invent a missing map name.
  grid[16][2] = "TBD";
  const match = parse(grid).matches[0];
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([1, 2, 3]);
  expect(match.mapPanels[2].assignment).toBe("panel-order");
  expect(match.maps[2].map.status).toBe("missing");
  expect(veto(grid).ok).toBe(false);
});

test("the BO5 two-row layout recovers Map 3 without mixing its data with Map 2", () => {
  const grid = fullBo5();
  const match = parse(grid).matches[0];
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([1, 2, 3, 4, 5]);
  expect(match.maps[2].map.value).toBe("Haven");
  expect(match.maps[2].server.value).toBe("Server 3");
  expect(match.maps[2].scores[1].score.value).toBe(3);
  expect(match.maps[1].scores[1].score.value).toBe(2);
  expect(veto(grid).ok).toBe(true);
  grid[2][16] = "";
  expect(parse(grid).matches[0].mapPanels[2].assignment).toBe("panel-order");
});

test("partial layouts and map-only pastes never guess how to renumber duplicate panels", () => {
  for (const withVeto of [true, false]) {
    const grid = fullMatch();
    grid[2][15] = "Map 2:";
    grid[2][16] = "";
    const partial = grid.map((row) => row.slice(10, 19));
    const input = withVeto
      ? grid.map((row) => [
          ...row.slice(0, 5),
          ...Array(5).fill(""),
          ...row.slice(10),
        ])
      : partial;
    const match = parse(input).matches[0];
    expect(match.mapPanels.map((panel) => panel.number)).toEqual([null, null]);
    expect(match.blocks.maps.length).toBe(2);
    expect(
      match.diagnostics.some(
        (diagnostic) => diagnostic.code === "duplicate-map-number",
      ),
    ).toBeTruthy();
  }
});

test("two panels claiming the same veto map remain unassigned rather than merging rosters or scores", () => {
  const grid = fullMatch();
  grid[2][16] = "Pearl";
  const match = parse(grid).matches[0];
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([1, null, null]);
  expect(match.maps[1].server.status).toBe("missing");
  expect(match.maps[1].scores[0].score.observations.length).toBe(1);
  expect(veto(grid).ok).toBe(true);
});

test("repeated veto map names cannot uniquely correct a duplicate individual label", () => {
  const grid = fullMatch();
  grid[16][2] = "Pearl";
  grid[2][15] = "Map 2:";
  grid[2][16] = "Pearl";
  const match = parse(grid).matches[0];
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([1, null, null]);
  expect(veto(grid).ok).toBe(true);
  expect(
    veto(grid).warnings.some((warning) => /repeats Pearl/.test(warning)),
  ).toBeTruthy();
});

test("panel labels can be corrected by unique names even when panels are in another order", () => {
  const grid = fullMatch();
  grid[2][6] = "Ascent";
  grid[2][16] = "Lotus";
  const match = parse(grid).matches[0];
  expect(match.mapPanels.map((panel) => panel.number)).toEqual([3, 2, 1]);
  expect(match.maps[2].scores[0].score.value).toBe(13);
  expect(match.mapPanels[0].block.number).toBe(1);
});

test("score disagreement remains unresolved after correcting the panel number", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  grid[10][16] = "7";
  grid[20][7] = "8";
  const score = parse(grid).matches[0].maps[2].scores[0].score;
  expect(score.status).toBe("conflict");
  expect(score.value).toBe(null);
  expect(score.resolution).toBe(undefined);
  expect(score.observations.map((observation) => observation.value)).toEqual([
    7, 8,
  ]);
  expect(veto(grid).ok).toBe(true);
});

test("missing veto sides retain useful panel sides instead of replacing them with unknown", () => {
  const grid = fullMatch();
  grid[11][2] = "";
  const match = parse(grid).matches[0];
  expect(match.maps[0].defense.value).toBe("Beta");
  expect(match.maps[0].defense.resolution).toBe(undefined);
  expect(veto(grid).ok).toBe(false);
});

test("disagreement inside the veto itself cannot be resolved by source priority", () => {
  const grid = fullMatch();
  const extra = Array(19).fill("");
  extra.splice(1, 3, "Team A Pick Map 1", "Wrong Map", "Alpha");
  grid.splice(12, 0, extra);
  const match = parse(grid).matches[0];
  expect(match.maps[0].map.status).toBe("conflict");
  expect(match.maps[0].map.resolution).toBe(undefined);
  expect(veto(grid).ok).toBe(false);
});

test("stale matchup names and invalid secondary sides warn without overriding a complete veto", () => {
  const grid = fullMatch();
  grid[0][2] = "Stale Team";
  grid[3][6] = "Unknown side";
  const result = veto(grid);
  expect(result.ok).toBe(true);
  expect(result.value.team1).toBe("Alpha");
  expect(result.value.maps[0].defense).toBe("Beta");
  expect(
    result.warnings.some((warning) => /team names do not agree/.test(warning)),
  ).toBeTruthy();
  expect(
    result.warnings.some((warning) => /not an ATK\/DEF/.test(warning)),
  ).toBeTruthy();
});
