import { loadUserStatsData } from "../user_stats_queries.js";
import { computeSnapshot, UserStatsSnapshot } from "./computeSnapshot.js";

export { searchSnapshot } from "./computeSnapshot.js";

export const USER_STATS_TTL_MS = 30_000;

let cached: { at: number; snapshot: Promise<UserStatsSnapshot> } | null = null;

/** The statistics of every player, recomputed at most every USER_STATS_TTL_MS. Concurrent callers share one load. */
export function getSnapshot(): Promise<UserStatsSnapshot> {
    const now = Date.now();
    if (cached && now - cached.at < USER_STATS_TTL_MS) {
        return cached.snapshot;
    }

    const snapshot = loadUserStatsData().then(raw => computeSnapshot(raw));
    const entry = { at: now, snapshot };
    cached = entry;
    // Don't keep a failed load around for the whole TTL.
    snapshot.catch(() => {
        if (cached === entry) cached = null;
    });
    return snapshot;
}
