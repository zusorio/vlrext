import { barracksMapVetoTarget } from "./mapVeto";
import { barracksLiveScoreboardTarget } from "./liveScoreboard";
import { barracksScheduleCountdownTarget } from "./scheduleCountdown";

/** Add a destination adapter here to make it available on Barracks pages. */
export const barracksAutofillTargets = [
  barracksMapVetoTarget,
  barracksScheduleCountdownTarget,
  barracksLiveScoreboardTarget,
];
