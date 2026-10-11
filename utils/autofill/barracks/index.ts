import { barracksMapVetoTarget } from "./mapVeto";
import { barracksScheduleCountdownTarget } from "./scheduleCountdown";

/** Add a destination adapter here to make it available on Barracks pages. */
export const barracksAutofillTargets = [
  barracksMapVetoTarget,
  barracksScheduleCountdownTarget,
];
