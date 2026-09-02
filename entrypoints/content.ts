import App from "@/components/CopyController.vue";
import "@/assets/main.css";
import { createPinia } from "pinia";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate";

export interface RoundStats {
  rating20: number;
  averageCombatScore: number;
  kills: number;
  deaths: number;
  assists: number;
  killsDeathsDifferential: number;
  killAssistTradeSurvivePercentage: number;
  averageDamagePerRound: number;
  headshotPercentage: number;
  firstKills: number;
  firstDeaths: number;
  firstKillDifferential: number;
}

export interface PlayerStats {
  playerName: string;
  agent: string;
  bothRoundStats: RoundStats;
  attackingRoundStats: RoundStats;
  defendingRoundStats: RoundStats;
}

export interface MapScore {
  team1: number;
  team2: number;
}

export interface Game {
  gameId: string;
  mapName: string;
  available: boolean;
  score: MapScore | null;
  stats: PlayerStats[] | null;
}

const SIDES = [".mod-both", ".mod-t", ".mod-ct"] as const;

function parseStat(
  element: Element | null,
  parser: (value: string) => number,
): number {
  return parser(element?.textContent?.trim().replaceAll("%", "") ?? "");
}

function extractOverviewPlayerStats(row: Element): PlayerStats | null {
  const getStat = (column: string, side: string) =>
    row.querySelector(
      `.ovw-cell[data-col="${column}"] ${side}, ` +
        `.ovw-kda-stat[data-col="${column}"] ${side}`,
    );

  const playerName =
    row.querySelector(".ovw-player-name")?.textContent?.trim() ?? "";

  if (!playerName) {
    return null;
  }

  const [bothRoundStats, attackingRoundStats, defendingRoundStats] = SIDES.map(
    (side) =>
      ({
        rating20: parseStat(getStat("rating2", side), parseFloat),
        averageCombatScore: parseStat(getStat("acs", side), parseInt),
        kills: parseStat(getStat("kills", side), parseInt),
        deaths: parseStat(getStat("deaths", side), parseInt),
        assists: parseStat(getStat("assists", side), parseInt),
        killsDeathsDifferential: parseStat(getStat("kd-diff", side), parseInt),
        killAssistTradeSurvivePercentage: parseStat(
          getStat("kast", side),
          parseInt,
        ),
        averageDamagePerRound: parseStat(getStat("adr", side), parseInt),
        headshotPercentage: parseStat(getStat("hsp", side), parseInt),
        firstKills: parseStat(getStat("fb", side), parseInt),
        firstDeaths: parseStat(getStat("fd", side), parseInt),
        firstKillDifferential: parseStat(getStat("fk-diff", side), parseInt),
      }) satisfies RoundStats,
  );

  return {
    playerName,
    agent: Array.from(row.querySelectorAll(".ovw-agents img"))
      .map((image) => image.getAttribute("title"))
      .filter((agent): agent is string => agent !== null)
      .filter((agent, index, agents) => agents.indexOf(agent) === index)
      .join(", "),
    bothRoundStats,
    attackingRoundStats,
    defendingRoundStats,
  };
}

function extractLegacyPlayerStats(row: Element): PlayerStats | null {
  // Order: player name, agent, R2.0, ACS, K, D, A, +/-, KAST, ADR, HS%, FK, FD, F+/-
  const cells = row.querySelectorAll("td");
  if (cells.length < 14) {
    console.warn("Not enough cells in row to extract player stats");
    return null;
  }
  const [
    playerNameCell,
    agentCell,
    rating20Cell,
    acsCell,
    killsCell,
    deathsCell,
    assistsCell,
    kddCell,
    kastCell,
    adrCell,
    hsCell,
    firstKillsCell,
    firstDeathsCell,
    firstKillDifferentialCell,
  ] = cells;

  // Each round cell has a span, with three spans inside
  // Each span has .mod-both .mod-t or .mod-ct class depending on round

  const [bothRoundStats, attackingRoundStats, defendingRoundStats] = SIDES.map(
    (className) =>
      ({
        rating20: parseFloat(
          rating20Cell.querySelector(className)?.textContent!,
        ),
        averageCombatScore: parseInt(
          acsCell.querySelector(className)?.textContent!,
        ),
        kills: parseInt(killsCell.querySelector(className)?.textContent!),
        deaths: parseInt(deathsCell.querySelector(className)?.textContent!),
        assists: parseInt(assistsCell.querySelector(className)?.textContent!),
        killsDeathsDifferential: parseInt(
          kddCell.querySelector(className)?.textContent!,
        ),
        killAssistTradeSurvivePercentage: parseInt(
          kastCell.querySelector(className)?.textContent!.replaceAll("%", "")!,
        ),
        averageDamagePerRound: parseInt(
          adrCell.querySelector(className)?.textContent!,
        ),
        headshotPercentage: parseInt(
          hsCell.querySelector(className)?.textContent!.replaceAll("%", "")!,
        ),
        firstKills: parseInt(
          firstKillsCell.querySelector(className)?.textContent!,
        ),
        firstDeaths: parseInt(
          firstDeathsCell.querySelector(className)?.textContent!,
        ),
        firstKillDifferential: parseInt(
          firstKillDifferentialCell.querySelector(className)?.textContent!,
        ),
      }) satisfies RoundStats,
  );

  return {
    playerName:
      playerNameCell
        .querySelector(".text-of")
        ?.textContent!.replaceAll("\t", "")
        .trim() ?? "",
    agent: agentCell.querySelector("img")?.getAttribute("title") ?? "",
    bothRoundStats,
    attackingRoundStats,
    defendingRoundStats,
  } satisfies PlayerStats;
}

function extractPlayerStats(row: Element): PlayerStats | null {
  return row.matches(".ovw-row")
    ? extractOverviewPlayerStats(row)
    : extractLegacyPlayerStats(row);
}

function extractStats(gameId: string): PlayerStats[] {
  const gameElement = document.querySelector(
    `.vm-stats-game[data-game-id="${gameId}"]`,
  );

  if (!gameElement) {
    console.warn(`Game element not found for ID: ${gameId}`);
    return [];
  }

  const playerRows = gameElement.querySelectorAll(
    ".ovw-row:not(.mod-head), tbody > tr",
  );

  return Array.from(playerRows)
    .map(extractPlayerStats)
    .filter((stats): stats is PlayerStats => stats !== null);
}

function extractScore(gameId: string): MapScore | null {
  const gameElement = document.querySelector(
    `.vm-stats-game[data-game-id="${gameId}"]`,
  );

  if (!gameElement) {
    console.warn(`Game element not found for ID: ${gameId}`);
    return null;
  }

  const header = gameElement.querySelector(".vm-stats-game-header")!;
  const scores = header.querySelectorAll(".score");

  const [team1Score, team2Score] = Array.from(scores).map(
    (score) => score.textContent?.trim() ?? "0",
  );
  return {
    team1: parseInt(team1Score),
    team2: parseInt(team2Score),
  };
}

export default defineContentScript({
  matches: ["*://*.vlr.gg/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    const gamesNav = document.querySelector(".vm-stats-gamesnav");
    if (!gamesNav) {
      return;
    }

    const darkMode =
      document
        .querySelector(".js-dark-switch")
        ?.classList.contains("mod-active") ?? false;

    const gameButtons = gamesNav.querySelectorAll(".vm-stats-gamesnav-item");

    const games = Array.from(gameButtons).map((button) => {
      const mapName = (button as HTMLElement).innerText
        .replace(/^\d+\s+/, "")
        .trim();
      const gameId = button.getAttribute("data-game-id")!;
      const available = button.getAttribute("data-disabled") === "0";

      return {
        gameId,
        mapName: mapName,
        available,
        score:
          available && mapName !== "All Maps" ? extractScore(gameId) : null,
        stats: available ? extractStats(gameId) : null,
      };
    });

    console.log(games);

    const ui = await createShadowRootUi(ctx, {
      name: "example-ui",
      position: "inline",
      append: "after",
      anchor: gamesNav,
      onMount(container) {
        const app = createApp(App, { games, darkMode });
        const pinia = createPinia();
        pinia.use(piniaPluginPersistedstate);

        app.use(pinia);
        app.mount(container);
        return app;
      },
      onRemove: (app) => {
        // Unmount the app when the UI is removed
        app!.unmount();
      },
    });

    // Call mount to add the UI to the DOM
    ui.mount();
  },
});
