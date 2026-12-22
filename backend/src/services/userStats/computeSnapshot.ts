import { Achievement, RawUserStatsData, UserProfileStats, UserSearchResult } from "../../types/userStats.js";
import { ACHIEVEMENTS, AchievementContext, AchievementResult, monthlyExtremes } from "./achievements.js";
import { betEntry, buildDataset, buildSummary, netOf } from "./model.js";
import { buildStyleContext, countStyleHolders, matchStyles, rankStyles } from "./styles.js";

const RECENT_COUNT = 20;
const SEARCH_LIMIT = 10;

export type UserStatsSnapshot = {
    computedAt: Date;
    /** Profiles without the profile picture lookup, by user id. */
    users: Map<number, UserProfileStats>;
};

/** Computes everyone's statistics at once, since achievement rarity and rankings need all players anyway. */
export function computeSnapshot(raw: RawUserStatsData, now: Date = new Date()): UserStatsSnapshot {
    const dataset = buildDataset(raw);
    const { champions, donors } = monthlyExtremes(dataset, now);
    const achievementCtx: AchievementContext = { dataset, monthlyChampions: champions, monthlyDonors: donors, now };
    const styleCtx = buildStyleContext(dataset, now);

    const players = [...dataset.users.values()];
    const ranked = players.map(u => ({ id: u.userId, net: netOf(u) })).sort((a, b) => b.net - a.net);
    const rankById = new Map<number, number>();
    ranked.forEach((entry, i) => {
        // Players with the same net share a rank.
        const rank = i > 0 && ranked[i - 1].net === entry.net ? rankById.get(ranked[i - 1].id)! : i + 1;
        rankById.set(entry.id, rank);
    });

    const styleMatches = new Map(players.map(u => [u.userId, matchStyles(u, styleCtx)]));
    const styleHolders = countStyleHolders([...styleMatches.values()]);

    const results = new Map<number, AchievementResult[]>();
    const earnedCounts = ACHIEVEMENTS.map(() => 0);
    for (const user of players) {
        const userResults = ACHIEVEMENTS.map(def => def.evaluate(user, achievementCtx));
        userResults.forEach((r, i) => {
            if (r.earned) earnedCounts[i]++;
        });
        results.set(user.userId, userResults);
    }

    const computedAt = now.toISOString();
    const users = new Map<number, UserProfileStats>();
    for (const user of players) {
        const achievements: Achievement[] = ACHIEVEMENTS.map((def, i) => {
            const r = results.get(user.userId)![i];
            return {
                id: def.id,
                name: def.name,
                description: def.description,
                flavor: def.flavor,
                icon: def.icon,
                tier: def.tier,
                secret: def.secret ?? false,
                earned: r.earned,
                earned_at: r.earned && r.at ? r.at.prediction.startTime.toISOString() : null,
                progress: r.progress ?? null,
                rarity: Math.round((earnedCounts[i] / players.length) * 1000) / 10,
            };
        });

        users.set(user.userId, {
            user_id: user.userId,
            user_name: user.userName,
            profile_image_url: user.profileImageUrl,
            summary: buildSummary(user, rankById.get(user.userId)!, players.length),
            styles: rankStyles(styleMatches.get(user.userId)!, styleHolders),
            achievements,
            recent_predictions: user.bets.slice(-RECENT_COUNT).reverse().map(betEntry),
            computed_at: computedAt,
        });
    }

    return { computedAt: now, users };
}

export function searchSnapshot(snapshot: UserStatsSnapshot, query: string): UserSearchResult[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const matchRank = (name: string) => {
        const n = name.toLowerCase();
        if (n === q) return 0;
        if (n.startsWith(q)) return 1;
        if (n.includes(q)) return 2;
        return -1;
    };

    return [...snapshot.users.values()]
        .map(u => ({ u, rank: matchRank(u.user_name) }))
        .filter(x => x.rank >= 0)
        .sort((a, b) =>
            a.rank - b.rank
            || b.u.summary.total_predictions - a.u.summary.total_predictions
            || a.u.user_name.localeCompare(b.u.user_name))
        .slice(0, SEARCH_LIMIT)
        .map(({ u }) => ({
            user_id: u.user_id,
            user_name: u.user_name,
            profile_image_url: u.profile_image_url,
            predictions_count: u.summary.total_predictions,
        }));
}
