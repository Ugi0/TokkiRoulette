import { isFinalPrediction } from "../../utils/finalPrediction.js";
import { LEADERBOARD_TIMEZONE } from "../../utils/statisticsHelpers.js";
import { PredictionRef, RawUserStatsData, UserBetEntry, UserSummary } from "../../types/userStats.js";

/** Predictions further apart than this belong to different streams. */
export const SESSION_GAP_MS = 6 * 60 * 60 * 1000;

export type PredictionInfo = {
    id: string;
    title: string;
    startTime: Date;
    isFinal: boolean;
    optionCount: number;
    totalPool: number;
    totalBettors: number;
    winnersCount: number;
    optionPools: Map<string, number>;
    optionBettors: Map<string, number>;
    maxBet: number;
    maxProfit: number;
    /** Index of the stream this prediction was part of. */
    session: number;
    /** Position of this prediction in the full history (0 = first ever). */
    order: number;
};

export type Bet = {
    prediction: PredictionInfo;
    userId: number;
    optionId: string;
    optionTitle: string;
    /** Lowercased option title without punctuation: "green", "1st 12". */
    optionKey: string;
    bet: number;
    won: boolean;
    profit: number | null;
    net: number;
    resultTime: Date;
    /** Share of the whole pool that was on the chosen option (0-1). */
    poolShare: number;
    /** Payout multiplier: exact for wins (from the winnings), estimated from the pools for losses. */
    multiplier: number;
    soleOnOption: boolean;
    pickedFavorite: boolean;
    pickedUnderdog: boolean;
};

export type UserData = {
    userId: number;
    userName: string;
    profileImageUrl: string | null;
    /** Oldest first. */
    bets: Bet[];
};

export type Dataset = {
    users: Map<number, UserData>;
    predictions: PredictionInfo[];
    sessionSizes: number[];
    /** Start time (ms) of the last roulette in each stream. */
    sessionLastStart: number[];
};

export function normalizeOption(title: string): string {
    return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function predictionRef(p: PredictionInfo): PredictionRef {
    return {
        prediction_id: p.id,
        prediction_title: p.title,
        prediction_start_time: p.startTime.toISOString(),
    };
}

export function betEntry(b: Bet): UserBetEntry {
    return {
        ...predictionRef(b.prediction),
        option_title: b.optionTitle,
        bet_amount: b.bet,
        won_amount: b.profit,
        net_change: b.net,
        won: b.won,
    };
}

// Creating an Intl.DateTimeFormat is slow, so one is shared.
const monthFormat = new Intl.DateTimeFormat("en-CA", { timeZone: LEADERBOARD_TIMEZONE, year: "numeric", month: "2-digit" });

/** Calendar month key ("2026-07") in the leaderboard timezone. */
export function monthKey(date: Date): string {
    const parts = monthFormat.formatToParts(date);
    const year = parts.find(p => p.type === "year")?.value;
    const month = parts.find(p => p.type === "month")?.value;
    return `${year}-${month}`;
}

export function buildDataset(raw: RawUserStatsData): Dataset {
    const optionTitles = new Map<string, Map<string, string>>();
    for (const o of raw.options) {
        if (!optionTitles.has(o.prediction_id)) optionTitles.set(o.prediction_id, new Map());
        optionTitles.get(o.prediction_id)!.set(o.option_id, o.title);
    }

    const betsByPrediction = new Map<string, typeof raw.bets>();
    for (const b of raw.bets) {
        if (!betsByPrediction.has(b.prediction_id)) betsByPrediction.set(b.prediction_id, []);
        betsByPrediction.get(b.prediction_id)!.push(b);
    }

    // Only predictions that have saved bets matter here.
    const rawPredictions = raw.predictions
        .filter(p => betsByPrediction.has(p.prediction_id))
        .map(p => ({ ...p, start: new Date(p.start_time) }))
        .sort((a, b) => a.start.getTime() - b.start.getTime() || a.prediction_id.localeCompare(b.prediction_id));

    const predictions: PredictionInfo[] = [];
    const predictionById = new Map<string, PredictionInfo>();
    const sessionSizes: number[] = [];
    const sessionLastStart: number[] = [];
    let session = -1;
    let lastStart = -Infinity;

    for (const p of rawPredictions) {
        if (p.start.getTime() - lastStart > SESSION_GAP_MS) {
            session++;
            sessionSizes.push(0);
        }
        lastStart = p.start.getTime();
        sessionSizes[session]++;
        sessionLastStart[session] = lastStart;

        const bets = betsByPrediction.get(p.prediction_id)!;
        const titles = optionTitles.get(p.prediction_id) ?? new Map<string, string>();
        const optionPools = new Map<string, number>();
        const optionBettors = new Map<string, number>();
        for (const b of bets) {
            optionPools.set(b.option_id, (optionPools.get(b.option_id) ?? 0) + b.bet_amount);
            optionBettors.set(b.option_id, (optionBettors.get(b.option_id) ?? 0) + 1);
        }

        const info: PredictionInfo = {
            id: p.prediction_id,
            title: p.title,
            startTime: p.start,
            isFinal: isFinalPrediction(p.title, [...titles.values()]),
            optionCount: Math.max(titles.size, optionPools.size),
            totalPool: bets.reduce((sum, b) => sum + b.bet_amount, 0),
            totalBettors: bets.length,
            winnersCount: bets.filter(b => b.won_amount !== null).length,
            optionPools,
            optionBettors,
            maxBet: Math.max(...bets.map(b => b.bet_amount)),
            maxProfit: Math.max(...bets.map(b => b.won_amount ?? -Infinity)),
            session,
            order: predictions.length,
        };
        predictions.push(info);
        predictionById.set(info.id, info);
    }

    const users = new Map<number, UserData>();
    for (const b of raw.bets) {
        const prediction = predictionById.get(b.prediction_id);
        if (!prediction) continue;

        let user = users.get(b.user_id);
        if (!user) {
            user = {
                userId: b.user_id,
                userName: b.user_name ?? String(b.user_id),
                profileImageUrl: b.profile_image_url,
                bets: [],
            };
            users.set(b.user_id, user);
        }

        const optionTitle = optionTitles.get(b.prediction_id)?.get(b.option_id) ?? "?";
        const optionPool = prediction.optionPools.get(b.option_id) ?? b.bet_amount;
        const poolShare = prediction.totalPool > 0 ? optionPool / prediction.totalPool : 1;
        const won = b.won_amount !== null;
        const biggestPool = Math.max(...prediction.optionPools.values());
        const contested = prediction.optionPools.size >= 2;

        user.bets.push({
            prediction,
            userId: b.user_id,
            optionId: b.option_id,
            optionTitle,
            optionKey: normalizeOption(optionTitle),
            bet: b.bet_amount,
            won,
            profit: b.won_amount,
            net: b.won_amount ?? -b.bet_amount,
            resultTime: new Date(b.result_time),
            poolShare,
            // A 0-point bet pays nothing whatever the odds were.
            multiplier: b.bet_amount <= 0
                ? 1
                : won
                    ? (b.bet_amount + (b.won_amount ?? 0)) / b.bet_amount
                    : prediction.totalPool / optionPool,
            soleOnOption: (prediction.optionBettors.get(b.option_id) ?? 0) === 1 && prediction.totalBettors > 1,
            pickedFavorite: contested && optionPool === biggestPool,
            pickedUnderdog: contested && poolShare < 0.6 / Math.max(prediction.optionCount, 2),
        });
    }

    for (const user of users.values()) {
        user.bets.sort((a, b) => a.prediction.order - b.prediction.order);
    }

    return { users, predictions, sessionSizes, sessionLastStart };
}

export function streaks(bets: Bet[]) {
    let longestWin = 0;
    let longestLoss = 0;
    let run = 0;
    let runType: boolean | null = null;

    for (const b of bets) {
        if (b.won === runType) {
            run++;
        } else {
            runType = b.won;
            run = 1;
        }
        if (runType) longestWin = Math.max(longestWin, run);
        else longestLoss = Math.max(longestLoss, run);
    }

    return {
        longestWin,
        longestLoss,
        current: runType === null ? null : { type: runType ? "win" as const : "loss" as const, count: run },
    };
}

export function sessionsPlayed(bets: Bet[]): Map<number, Bet[]> {
    const sessions = new Map<number, Bet[]>();
    for (const b of bets) {
        const s = b.prediction.session;
        if (!sessions.has(s)) sessions.set(s, []);
        sessions.get(s)!.push(b);
    }
    return sessions;
}

export function netOf(user: UserData): number {
    return user.bets.reduce((sum, b) => sum + b.net, 0);
}

export function buildSummary(user: UserData, rankByNet: number, playersCount: number): UserSummary {
    const bets = user.bets;
    const wins = bets.filter(b => b.won);
    const losses = bets.filter(b => !b.won);
    const totalWagered = bets.reduce((sum, b) => sum + b.bet, 0);
    const s = streaks(bets);

    const biggestWin = wins.reduce<Bet | null>((best, b) => (!best || b.net > best.net ? b : best), null);
    const biggestLoss = losses.reduce<Bet | null>((worst, b) => (!worst || b.net < worst.net ? b : worst), null);

    return {
        total_predictions: bets.length,
        wins: wins.length,
        losses: losses.length,
        win_rate: bets.length ? (wins.length / bets.length) * 100 : 0,
        total_wagered: totalWagered,
        total_won: wins.reduce((sum, b) => sum + b.net, 0),
        total_lost: losses.reduce((sum, b) => sum + b.bet, 0),
        net: netOf(user),
        average_bet: bets.length ? Math.round(totalWagered / bets.length) : 0,
        biggest_win: biggestWin ? betEntry(biggestWin) : null,
        biggest_loss: biggestLoss ? betEntry(biggestLoss) : null,
        longest_win_streak: s.longestWin,
        longest_loss_streak: s.longestLoss,
        current_streak: s.current,
        first_bet_time: bets[0]?.prediction.startTime.toISOString() ?? null,
        last_bet_time: bets.at(-1)?.prediction.startTime.toISOString() ?? null,
        sessions_count: sessionsPlayed(bets).size,
        rank_by_net: rankByNet,
        players_count: playersCount,
    };
}
