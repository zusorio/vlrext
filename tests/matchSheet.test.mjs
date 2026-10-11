import assert from "node:assert/strict";
import { after, test } from "node:test";
import { loadMatchParser } from "./loadMatchParser.mjs";
import {
  companion,
  fullBo5,
  fullMatch,
  tsv,
  vetoGrid,
} from "./matchSheetFixtures.mjs";

const { parser, barracks, cleanup } = await loadMatchParser();
after(cleanup);
const parse = (grid) => parser.parseClipboardMatches(tsv(grid));
const veto = (grid) => barracks.parseBarracksMapVeto(tsv(grid));

test("Companion and quoted clipboard input use the same parser and source coordinates", () => {
  const grid = fullMatch();
  grid[4][5] = 'A "quoted" player\nwith\ta tab';
  assert.deepEqual(parser.parseCompanionMatches(companion(grid)), parse(grid));
  assert.deepEqual(parse(grid).matches[0].blocks.maps[0].map.source, {
    row: 3,
    column: 7,
  });
  assert.equal(
    parse(grid).matches[0].blocks.maps[0].teams[0].players[0].player.value,
    grid[4][5],
  );
});

test("the existing Barracks entry point delegates to the shared veto parser", () => {
  assert.equal(barracks.parseBarracksMapVeto, parser.parseClipboardMapVeto);
  const cropped = veto(
    fullMatch()
      .slice(2)
      .map((row) => row.slice(1, 4)),
  );
  const complete = veto(fullMatch());
  assert.equal(complete.ok, true);
  assert.deepEqual(complete, cropped);
});

for (const format of ["BO3", "BO5", "BO5 Advantage"])
  test(`${format} vetoes preserve map selections and ATK/DEF conversion`, () => {
    const result = veto(vetoGrid(format));
    assert.equal(result.ok, true);
    assert.equal(result.value.format, format);
    assert.equal(result.value.maps.length, format === "BO3" ? 3 : 5);
    assert.equal(result.value.maps[1].defense, "Beta");
    assert.equal(result.value.maps.at(-1).selectedBy, "DECIDER");
  });

test("Team A/B assignments govern the form even if matchup order is reversed", () => {
  const grid = vetoGrid();
  grid[0] = ["Beta", "VS", "Alpha"];
  const result = veto(grid);
  assert.equal(result.ok, true);
  assert.equal(result.value.team1, "Alpha");
});

test("Team B may occupy the middle assignment cell", () => {
  const grid = vetoGrid();
  grid[5] = ["Alpha", "Beta", ""];
  assert.equal(veto(grid).ok, true);
});

test("a mislabeled side immediately below Map 4 retains its label and warns about the correction", () => {
  const grid = vetoGrid("BO5", true);
  const match = parse(grid).matches[0];
  const corrected = match.blocks.vetoes[0].actions.find(
    (action) => action.kind === "side" && action.effectiveMapNumber === 4,
  );
  assert.equal(corrected.mapNumber, 2);
  assert.equal(veto(grid).ok, true);
  assert.match(veto(grid).warnings[0], /immediately follows/);
});

test("scores reconcile by each block's named teams, including reversed score-summary order", () => {
  const match = parse(fullMatch()).matches[0];
  assert.equal(match.diagnostics.length, 0);
  assert.deepEqual(
    match.maps[0].scores.map(({ team, score }) => [team, score.value]),
    [
      ["Alpha", 13],
      ["Beta", 8],
    ],
  );
  assert.equal(match.maps[0].scores[0].score.observations.length, 2);
  assert.deepEqual(
    match.seriesScores.map(({ team, score }) => [team, score.value]),
    [
      ["Beta", 0],
      ["Alpha", 2],
    ],
  );
});

test("individual map details include rosters, server, coach, timeouts, and tech-pause information", () => {
  const map = parse(fullMatch()).matches[0].blocks.maps[0];
  assert.equal(map.server.value, "Central Test");
  assert.equal(map.teams[0].players.length, 5);
  assert.equal(map.teams[0].players[0].agent.value, "Omen");
  assert.equal(map.teams[1].coach.value, "Test Coach");
  assert.equal(map.teams[0].timeouts[0].number, 1);
  assert.equal(map.teams[0].timeouts[0].round.value, "Round 7");
  assert.equal(map.teams[0].techPause.value, "Round 4");
  assert.equal(map.teams[0].pauseReason.value, "Peripherals");
  assert.equal(map.teams[0].impactedPlayer.value, "Alpha Player 1");
});

test("placeholder players, agents, winner text, and missing scores stay unknown", () => {
  const match = parse(fullMatch()).matches[0];
  const map = match.blocks.maps[2];
  assert.equal(map.teams[0].players[0].player.value, null);
  assert.equal(map.teams[0].players[0].player.raw, "Player 1");
  assert.equal(map.teams[0].players[0].agent.value, null);
  assert.equal(map.winnerText.value, null);
  assert.equal(match.maps[2].scores[0].score.status, "missing");
});

test("zero scores are valid while blank scores remain missing", () => {
  const grid = fullMatch();
  grid[10][6] = "0";
  grid[18][7] = "0";
  const match = parse(grid).matches[0];
  assert.equal(
    match.maps[0].scores.find((score) => score.team === "Alpha").score.value,
    0,
  );
  assert.equal(match.maps[2].scores[0].score.value, null);
});

test("contradictory score copies retain both observations without choosing one", () => {
  const grid = fullMatch();
  grid[18][7] = "12";
  const match = parse(grid).matches[0];
  const score = match.maps[0].scores.find(
    (score) => score.team === "Alpha",
  ).score;
  assert.equal(score.status, "conflict");
  assert.equal(score.value, null);
  assert.deepEqual(
    score.observations.map((observation) => observation.value),
    [13, 12],
  );
  // Score errors do not prevent applying an otherwise consistent veto.
  assert.equal(veto(grid).ok, true);
});

test("a score block with missing team headers does not assume matchup order", () => {
  const grid = fullMatch();
  grid[17][6] = "";
  grid[17][7] = "";
  const match = parse(grid).matches[0];
  assert.equal(match.seriesScores.length, 0);
  assert.equal(match.maps[0].scores[0].score.observations.length, 1);
  assert.ok(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "unmapped-score-teams",
    ),
  );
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
  assert.equal(match.blocks.scores[0].maps.length, 5);
  assert.equal(match.maps[0].scores[0].team, "Beta");
  assert.equal(match.seriesScores[1].score.value, 3);
  assert.equal(veto(grid).ok, true);
});

test("incomplete vetoes still preserve populated map and score blocks", () => {
  const grid = fullMatch();
  grid[10][2] = "";
  const match = parse(grid).matches[0];
  assert.equal(
    match.blocks.vetoes[0].actions.find((action) => action.kind === "pick")
      .choice.value,
    null,
  );
  assert.equal(match.maps[0].map.value, "Lotus");
  assert.equal(match.maps[0].scores[0].score.value, 13);
  assert.equal(veto(grid).ok, false);
});

test("a conflicting map name or starting side uses the trusted veto and retains the disagreement", () => {
  for (const [row, column, value] of [
    [2, 6, "Wrong Map"],
    [3, 6, "DEF"],
  ]) {
    const grid = fullMatch();
    grid[row][column] = value;
    assert.equal(veto(grid).ok, true);
    const match = parse(grid).matches[0];
    const field =
      column === 6 && row === 2 ? match.maps[0].map : match.maps[0].defense;
    assert.equal(field.status, "resolved");
    assert.equal(field.value, row === 2 ? "Lotus" : "Beta");
    assert.equal(field.resolution.rule, "prefer-veto");
    assert.ok(
      field.observations.some((observation) => observation.block === "map"),
    );
    assert.ok(
      parse(grid).matches[0].diagnostics.some(
        (diagnostic) => diagnostic.code === "veto-preferred",
      ),
    );
  }
});

test("duplicate individual map labels are corrected by unique veto names while raw labels remain intact", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  const match = parse(grid).matches[0];
  assert.equal(match.blocks.maps.length, 3);
  assert.equal(match.blocks.maps.filter((map) => map.number === 2).length, 2);
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [1, 2, 3],
  );
  assert.equal(match.mapPanels[2].assignment, "veto-map-name");
  assert.equal(match.maps[1].map.value, "Pearl");
  assert.equal(match.maps[2].map.value, "Ascent");
  assert.ok(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "map-number-corrected",
    ),
  );
  assert.equal(veto(grid).ok, true);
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
  assert.equal(sheet.matches.length, 3);
  assert.deepEqual(
    sheet.matches.map((match) => match.matchNumber),
    [1, null, 1],
  );
  assert.equal(sheet.matches[1].teamA.value, "Gamma");
  assert.equal(sheet.matches[0].teamA.value, "Alpha");
  assert.equal(new Set(sheet.matches.map((match) => match.id)).size, 3);
  assert.ok(
    sheet.diagnostics.some(
      (diagnostic) => diagnostic.code === "duplicate-match-heading",
    ),
  );
  assert.equal(veto([stage, ...fullMatch(), ...unnamed]).ok, false);
});

test("invalid numbers and unknown teams remain explicit errors", () => {
  const grid = fullMatch();
  grid[10][6] = "-1";
  grid[18][7] = "not a score";
  grid[3][5] = "Another Team";
  const match = parse(grid).matches[0];
  assert.ok(
    match.diagnostics.some((diagnostic) => diagnostic.code === "invalid-score"),
  );
  assert.ok(
    match.diagnostics.some(
      (diagnostic) => diagnostic.code === "map-team-mismatch",
    ),
  );
  assert.equal(veto(grid).ok, true);
});

test("all-TBD assignments are incomplete rather than known teams", () => {
  const grid = vetoGrid();
  grid[5] = ["TBD", "", "TBD"];
  const match = parse(grid).matches[0];
  assert.equal(match.teamA.status, "missing");
  assert.equal(match.teamB.status, "missing");
  assert.equal(veto(grid).ok, false);
});

test("sparse Companion columns beyond Z and numeric/boolean/empty cells retain positions", () => {
  const rows = parser.gridFromCompanion([{}, { AA: 0, AB: false, AC: null }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, 29);
  assert.equal(rows[1][26], "0");
  assert.equal(rows[1][27], "false");
  assert.equal(rows[1][28], "");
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
    assert.throws(() => parser.parseCompanionMatches(payload));
  assert.equal(barracks.parseBarracksMapVeto('"unterminated').ok, false);
  assert.equal(barracks.parseBarracksMapVeto("").ok, false);
  assert.equal(barracks.parseBarracksMapVeto("unrecognized data").ok, false);
});

test("a pasted score sub-block retains its preceding team header", () => {
  const sheet = parse([
    ["", "Beta", "Alpha"],
    ["Map 1 Score", "8", "13"],
    ["Final Score", "0-2", "Alpha WIN"],
  ]);
  assert.equal(sheet.matches.length, 1);
  assert.equal(sheet.matches[0].startRow, 1);
  assert.deepEqual(
    sheet.matches[0].maps[0].scores.map(({ team, score }) => [
      team,
      score.value,
    ]),
    [
      ["Beta", 8],
      ["Alpha", 13],
    ],
  );
  assert.equal(sheet.matches[0].blocks.vetoes.length, 0);
});

test("an individual-map-only paste preserves its data without inventing matchup or veto teams", () => {
  const grid = fullMatch()
    .slice(2, 16)
    .map((row) => row.slice(5, 9));
  grid[2][0] = "VS";
  const match = parse(grid).matches[0];
  assert.equal(match.blocks.maps.length, 1);
  assert.equal(match.blocks.identity.matchup, null);
  assert.equal(match.teamA.value, null);
  assert.equal(match.maps[0].scores[0].score.value, 13);
  assert.equal(match.blocks.maps[0].teams[0].players[0].player.value, "VS");
});

test("a VS player token inside a full sheet is not a match boundary", () => {
  const grid = fullMatch();
  grid[4][5] = "VS";
  assert.equal(parse(grid).matches.length, 1);
});

test("missing ban actor names fall back to the explicit Team A/B action labels", () => {
  const grid = vetoGrid();
  grid.forEach((row) => {
    if (/ban/i.test(row[0])) row[2] = "";
  });
  assert.equal(veto(grid).ok, true);
});

test("a veto actor that disagrees with its role is reported rather than silently assigned", () => {
  const grid = vetoGrid();
  grid[9][2] = "Beta";
  assert.equal(veto(grid).ok, false);
  assert.ok(
    parse(grid).matches[0].diagnostics.some(
      (diagnostic) => diagnostic.code === "veto-team-mismatch",
    ),
  );
});

test("repeated maps warn, duplicate picks fail, and duplicate teams fail", () => {
  const repeated = vetoGrid();
  repeated[7][1] = "Lotus";
  assert.match(veto(repeated).warnings[0], /repeats Lotus/);
  const picks = vetoGrid();
  picks.splice(10, 0, [...picks[9]]);
  assert.equal(veto(picks).ok, false);
  const teams = vetoGrid();
  teams[5][2] = "Alpha";
  assert.equal(veto(teams).ok, false);
});

test("the final veto map must be a decider rather than another team pick", () => {
  const grid = vetoGrid();
  grid.at(-2).splice(0, 3, "Team A Pick Map 3", "Ascent", "Alpha");
  assert.equal(veto(grid).ok, false);
});

test("seed selection is retained and checked against the Team A/B assignment", () => {
  const grid = vetoGrid();
  grid.splice(4, 0, ["Alpha", "Team Selection:", "A"]);
  const match = parse(grid).matches[0];
  assert.equal(match.blocks.identity.seedSelection.team.value, "Alpha");
  assert.equal(match.blocks.identity.seedSelection.role.value, "A");
  assert.equal(veto(grid).ok, true);
  grid[4][2] = "B";
  assert.equal(veto(grid).ok, false);
});

test("timeout numbers are preserved even when a label is omitted", () => {
  const grid = fullMatch();
  grid[11][5] = "";
  grid[12][6] = "Round 19";
  const timeouts = parse(grid).matches[0].blocks.maps[0].teams[0].timeouts;
  assert.equal(timeouts.length, 1);
  assert.equal(timeouts[0].number, 2);
  assert.equal(timeouts[0].round.value, "Round 19");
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
  assert.equal(match.maps[1].server.value, "Central Test");
  assert.equal(match.maps[2].server.value, "Map Three Server");
  assert.deepEqual(
    match.maps[2].scores.map(({ score }) => score.value),
    [7, 13],
  );
  assert.equal(
    match.mapPanels[2].block.teams[0].players[0].player.value,
    "Map Three Player",
  );
  assert.equal(match.mapPanels[2].block, match.blocks.maps[2]);
  assert.equal(match.blocks.maps[2].number, 2);
  assert.equal(match.blocks.maps[2].source.column, 16);
  const original = structuredClone(match.blocks);
  assert.equal(parser.toMapVeto(match).ok, true);
  assert.deepEqual(match.blocks, original);
  assert.deepEqual(parser.parseCompanionMatches(companion(grid)), parse(grid));
});

test("blank third Map 2 panels recover only within the complete standard template", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  grid[2][16] = "TBD";
  // Recovery does not require a complete veto or invent a missing map name.
  grid[16][2] = "TBD";
  const match = parse(grid).matches[0];
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [1, 2, 3],
  );
  assert.equal(match.mapPanels[2].assignment, "panel-order");
  assert.equal(match.maps[2].map.status, "missing");
  assert.equal(veto(grid).ok, false);
});

test("the BO5 two-row layout recovers Map 3 without mixing its data with Map 2", () => {
  const grid = fullBo5();
  const match = parse(grid).matches[0];
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [1, 2, 3, 4, 5],
  );
  assert.equal(match.maps[2].map.value, "Haven");
  assert.equal(match.maps[2].server.value, "Server 3");
  assert.equal(match.maps[2].scores[1].score.value, 3);
  assert.equal(match.maps[1].scores[1].score.value, 2);
  assert.equal(veto(grid).ok, true);
  grid[2][16] = "";
  assert.equal(parse(grid).matches[0].mapPanels[2].assignment, "panel-order");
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
    assert.deepEqual(
      match.mapPanels.map((panel) => panel.number),
      [null, null],
    );
    assert.equal(match.blocks.maps.length, 2);
    assert.ok(
      match.diagnostics.some(
        (diagnostic) => diagnostic.code === "duplicate-map-number",
      ),
    );
  }
});

test("two panels claiming the same veto map remain unassigned rather than merging rosters or scores", () => {
  const grid = fullMatch();
  grid[2][16] = "Pearl";
  const match = parse(grid).matches[0];
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [1, null, null],
  );
  assert.equal(match.maps[1].server.status, "missing");
  assert.equal(match.maps[1].scores[0].score.observations.length, 1);
  assert.equal(veto(grid).ok, true);
});

test("repeated veto map names cannot uniquely correct a duplicate individual label", () => {
  const grid = fullMatch();
  grid[16][2] = "Pearl";
  grid[2][15] = "Map 2:";
  grid[2][16] = "Pearl";
  const match = parse(grid).matches[0];
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [1, null, null],
  );
  assert.equal(veto(grid).ok, true);
  assert.ok(
    veto(grid).warnings.some((warning) => /repeats Pearl/.test(warning)),
  );
});

test("panel labels can be corrected by unique names even when panels are in another order", () => {
  const grid = fullMatch();
  grid[2][6] = "Ascent";
  grid[2][16] = "Lotus";
  const match = parse(grid).matches[0];
  assert.deepEqual(
    match.mapPanels.map((panel) => panel.number),
    [3, 2, 1],
  );
  assert.equal(match.maps[2].scores[0].score.value, 13);
  assert.equal(match.mapPanels[0].block.number, 1);
});

test("score disagreement remains unresolved after correcting the panel number", () => {
  const grid = fullMatch();
  grid[2][15] = "Map 2:";
  grid[10][16] = "7";
  grid[20][7] = "8";
  const score = parse(grid).matches[0].maps[2].scores[0].score;
  assert.equal(score.status, "conflict");
  assert.equal(score.value, null);
  assert.equal(score.resolution, undefined);
  assert.deepEqual(
    score.observations.map((observation) => observation.value),
    [7, 8],
  );
  assert.equal(veto(grid).ok, true);
});

test("missing veto sides retain useful panel sides instead of replacing them with unknown", () => {
  const grid = fullMatch();
  grid[11][2] = "";
  const match = parse(grid).matches[0];
  assert.equal(match.maps[0].defense.value, "Beta");
  assert.equal(match.maps[0].defense.resolution, undefined);
  assert.equal(veto(grid).ok, false);
});

test("disagreement inside the veto itself cannot be resolved by source priority", () => {
  const grid = fullMatch();
  const extra = Array(19).fill("");
  extra.splice(1, 3, "Team A Pick Map 1", "Wrong Map", "Alpha");
  grid.splice(12, 0, extra);
  const match = parse(grid).matches[0];
  assert.equal(match.maps[0].map.status, "conflict");
  assert.equal(match.maps[0].map.resolution, undefined);
  assert.equal(veto(grid).ok, false);
});

test("stale matchup names and invalid secondary sides warn without overriding a complete veto", () => {
  const grid = fullMatch();
  grid[0][2] = "Stale Team";
  grid[3][6] = "Unknown side";
  const result = veto(grid);
  assert.equal(result.ok, true);
  assert.equal(result.value.team1, "Alpha");
  assert.equal(result.value.maps[0].defense, "Beta");
  assert.ok(
    result.warnings.some((warning) => /team names do not agree/.test(warning)),
  );
  assert.ok(result.warnings.some((warning) => /not an ATK\/DEF/.test(warning)));
});
