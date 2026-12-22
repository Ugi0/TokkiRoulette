import { GamblingStyle } from "../../types/userStats.js";
import { Bet, Dataset, sessionsPlayed, streaks, UserData } from "./model.js";

const MAX_STYLES = 6;
const DAY_MS = 86_400_000;

export type StyleContext = {
    dataset: Dataset;
    /** Win rate over every bet by everyone (0-1). */
    globalWinRate: number;
    /** Average point bet of every player with at least 5 point bets, sorted ascending. */
    averageBets: number[];
    now: Date;
};

type Metrics = ReturnType<typeof metricsFor>;

type StyleMatch = { score: number; description: string; label?: string };

type StyleDef = Omit<GamblingStyle, "description"> & {
    /** Always shown first. For facts about the player rather than habits, which would otherwise sink for being common. */
    pinned?: boolean;
    /**
     * Null when the style doesn't fit; otherwise how strongly it fits (roughly 0-1), the description and optionally
     * a more specific label. Styles are ranked rarest first; the score breaks ties and orders pinned styles.
     */
    evaluate: (m: Metrics, ctx: StyleContext) => StyleMatch | null;
};

export type MatchedStyle = { style: StyleDef; result: StyleMatch };

const times = (v: number) => `${v.toFixed(1)}x`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const pts = (v: number) => Math.round(v).toLocaleString("en-US");
const clamp = (v: number) => Math.max(0.05, Math.min(1, v));
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
const median = (values: number[]) => {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * How big the follow-up bets were compared to the bets before them, weighted by size, so one jump from
 * 10 to 10,000 points doesn't dominate the way an average of ratios would.
 */
function sizeChange(pairs: [Bet, Bet][]): number {
    return ratio(pairs.reduce((s, [, next]) => s + next.bet, 0), pairs.reduce((s, [prev]) => s + prev.bet, 0));
}

/** Pairs of consecutive bets in the same stream. */
function followUps(bets: Bet[]): [Bet, Bet][] {
    const pairs: [Bet, Bet][] = [];
    for (let i = 1; i < bets.length; i++) {
        if (bets[i - 1].prediction.session === bets[i].prediction.session) pairs.push([bets[i - 1], bets[i]]);
    }
    return pairs;
}

function metricsFor(user: UserData, ctx: StyleContext) {
    const bets = user.bets;
    const n = bets.length;
    const wins = bets.filter(b => b.won);
    // Region-locked viewers can only bet 0 points. Bet-size habits are judged on real point bets only.
    const pointBets = bets.filter(b => b.bet > 0);
    const pn = pointBets.length;
    const amounts = pointBets.map(b => b.bet);
    const wagered = amounts.reduce((s, a) => s + a, 0);
    const avgBet = ratio(wagered, pn);
    const variance = pn ? amounts.reduce((s, a) => s + (a - avgBet) ** 2, 0) / pn : 0;
    const net = bets.reduce((s, b) => s + b.net, 0);
    const contested = bets.filter(b => b.prediction.optionPools.size >= 2);

    const finals = bets.filter(b => b.prediction.isFinal);
    const pointFinals = pointBets.filter(b => b.prediction.isFinal);
    const pointNonFinals = pointBets.filter(b => !b.prediction.isFinal);
    const pointWins = wins.filter(b => b.bet > 0);
    const colourBets = finals.filter(b => b.optionKey === "red" || b.optionKey === "black");
    const redBets = colourBets.filter(b => b.optionKey === "red").length;
    const dozenBets = bets.filter(b => /^(1st|2nd|3rd) 12$/.test(b.optionKey));
    const dozenCounts = new Map<string, number>();
    for (const b of dozenBets) dozenCounts.set(b.optionTitle, (dozenCounts.get(b.optionTitle) ?? 0) + 1);
    const [favDozen, favDozenCount] = [...dozenCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];

    const pairs = followUps(bets).filter(([prev, next]) => prev.bet > 0 && next.bet > 0);
    const afterLoss = pairs.filter(([prev]) => !prev.won);
    const afterWin = pairs.filter(([prev]) => prev.won);
    const chases = afterLoss.filter(([prev, next]) => next.bet > prev.bet * 1.2);
    const presses = afterWin.filter(([prev, next]) => next.bet > prev.bet * 1.2);
    const pockets = afterWin.filter(([prev, next]) => next.bet < prev.bet * 0.8);

    const sessions = sessionsPlayed(bets);
    const sessionPredictions = [...sessions.keys()].reduce((s, id) => s + ctx.dataset.sessionSizes[id], 0);

    const half = Math.floor(n / 2);
    const winRateOf = (list: Bet[]) => ratio(list.filter(b => b.won).length, list.length);

    const totalWon = wins.reduce((s, b) => s + b.net, 0);
    const biggestWin = wins.reduce((max, b) => Math.max(max, b.net), 0);

    const averageBets = ctx.averageBets;
    const below = averageBets.filter(a => a < avgBet).length;

    return {
        n,
        pn,
        zeroBets: n - pn,
        winRate: winRateOf(bets),
        wins: wins.length,
        avgBet,
        medianBet: median(amounts),
        maxBet: Math.max(0, ...amounts),
        minBet: pn ? Math.min(...amounts) : 0,
        cv: avgBet > 0 ? Math.sqrt(variance) / avgBet : 0,
        net,
        roi: ratio(net, wagered),
        contested: contested.length,
        underdogShare: ratio(contested.filter(b => b.pickedUnderdog).length, contested.length),
        favoriteShare: ratio(contested.filter(b => b.pickedFavorite).length, contested.length),
        soleCount: bets.filter(b => b.soleOnOption).length,
        finals: finals.length,
        finalShare: ratio(finals.length, n),
        pointFinals: pointFinals.length,
        pointNonFinals: pointNonFinals.length,
        finalStakeRatio: ratio(ratio(pointFinals.reduce((s, b) => s + b.bet, 0), pointFinals.length), ratio(pointNonFinals.reduce((s, b) => s + b.bet, 0), pointNonFinals.length)),
        greenShare: ratio(finals.filter(b => b.optionKey === "green").length, finals.length),
        colourBets: colourBets.length,
        redShare: ratio(redBets, colourBets.length),
        dozenBets: dozenBets.length,
        favDozen,
        favDozenShare: ratio(favDozenCount, dozenBets.length),
        chaseSamples: afterLoss.length,
        chaseRate: ratio(chases.length, afterLoss.length),
        chaseSize: sizeChange(chases),
        winSamples: afterWin.length,
        pressRate: ratio(presses.length, afterWin.length),
        pressSize: sizeChange(presses),
        pocketRate: ratio(pockets.length, afterWin.length),
        pocketSize: sizeChange(pockets),
        sessions: sessions.size,
        participation: ratio(n, sessionPredictions),
        streaks: streaks(bets),
        trend: n >= 20 ? winRateOf(bets.slice(half)) - winRateOf(bets.slice(0, half)) : 0,
        daysSinceLast: n ? (ctx.now.getTime() - bets[n - 1].prediction.startTime.getTime()) / DAY_MS : 0,
        pointWins: pointWins.length,
        winMultiplier: ratio(pointWins.reduce((s, b) => s + b.multiplier, 0), pointWins.length),
        biggestWinShare: ratio(biggestWin, totalWon),
        avgBetPercentile: averageBets.length >= 10 && pn >= 5 ? below / averageBets.length : null,
    };
}

const STYLES: StyleDef[] = [
    { id: "region_locked", label: "Region Locked", icon: "🔒", tone: "neutral", pinned: true,
        evaluate: m => {
            if (m.pn === 0 && m.n > 0) {
                return { score: 3, description: "Can't bet channel points because of a region lock, so every prediction is purely for bragging rights." };
            }
            if (m.zeroBets >= 3 && m.zeroBets / m.n >= 0.5) {
                return { score: 3, description: `${m.zeroBets} of their ${m.n} bets were 0 points. A region lock keeps them from wagering channel points, so those ones are just for bragging rights.` };
            }
            return null;
        } },
    { id: "newcomer", label: "Fresh Meat", icon: "🐣", tone: "neutral", pinned: true,
        evaluate: m => (m.n < 5 ? { score: 2, description: `Only ${m.n} bet${m.n === 1 ? "" : "s"} so far. Too early to tell what kind of gambler this is.` } : null) },
    { id: "undefeated", label: "Undefeated", icon: "🏆", tone: "positive",
        evaluate: m => (m.n >= 3 && m.wins === m.n
            ? { score: clamp(m.n / 10), description: `Has won all ${m.n} of their bets. The wheel has never once said no.` } : null) },
    { id: "winless", label: "Winless", icon: "🫠", tone: "negative",
        evaluate: m => (m.n >= 3 && m.wins === 0
            ? { score: clamp(m.n / 10), description: `0 wins in ${m.n} bets. The wheel has never once said yes.` } : null) },
    { id: "lucky", label: "Lucky Charm", icon: "🍀", tone: "positive",
        evaluate: (m, c) => (m.n >= 10 && m.winRate >= c.globalWinRate + 0.12
            ? { score: clamp((m.winRate - c.globalWinRate) / 0.25), description: `Wins ${pct(m.winRate)} of bets, well above the ${pct(c.globalWinRate)} average.` } : null) },
    { id: "jinx", label: "Walking Jinx", icon: "🐈‍⬛", tone: "negative",
        evaluate: (m, c) => (m.n >= 10 && m.winRate <= c.globalWinRate - 0.12
            ? { score: clamp((c.globalWinRate - m.winRate) / 0.25), description: `Wins only ${pct(m.winRate)} of bets (the average is ${pct(c.globalWinRate)}). Maybe bet against them?` } : null) },
    { id: "average", label: "Perfectly Average", icon: "⚖️", tone: "neutral",
        evaluate: (m, c) => (m.n >= 15 && Math.abs(m.winRate - c.globalWinRate) < 0.04
            ? { score: 0.25, description: `A ${pct(m.winRate)} win rate, right on the ${pct(c.globalWinRate)} average. The wheel treats them like everyone else.` } : null) },
    { id: "sharp", label: "Sharp", icon: "🧠", tone: "positive",
        evaluate: m => (m.pn >= 10 && m.roi >= 0.15
            ? { score: clamp(m.roi), description: `Gets ${pct(m.roi)} of everything they wager back as profit.` } : null) },
    { id: "donor", label: "Generous Donor", icon: "🎁", tone: "negative",
        evaluate: m => (m.pn >= 10 && m.roi <= -0.5
            ? { score: clamp(-m.roi), description: `Has lost ${pct(-m.roi)} of everything they've wagered. TokkiCorp thanks them for their service.` } : null) },
    { id: "underdog", label: "Underdog Lover", icon: "🐶", tone: "neutral",
        evaluate: m => (m.contested >= 5 && m.underdogShare >= 0.35
            ? { score: clamp(m.underdogShare + 0.1), description: `${pct(m.underdogShare)} of their bets go on the option almost nobody else backs.` } : null) },
    { id: "bandwagon", label: "Bandwagon Rider", icon: "🚋", tone: "neutral",
        evaluate: m => (m.contested >= 5 && m.favoriteShare >= 0.65
            ? { score: clamp(m.favoriteShare - 0.1), description: `Backs the crowd favourite ${pct(m.favoriteShare)} of the time. Safety in numbers.` } : null) },
    { id: "contrarian", label: "Contrarian", icon: "🙃", tone: "neutral",
        evaluate: m => (m.soleCount >= 3 && m.soleCount / m.n >= 0.1
            ? { score: clamp(m.soleCount / m.n + 0.3), description: `Has been the only person on their option ${m.soleCount} times. Marches to their own drum.` } : null) },
    { id: "big_game", label: "Big Game Hunter", icon: "🎯", tone: "positive",
        evaluate: m => (m.pointWins >= 3 && m.winMultiplier >= 3.5
            ? { score: clamp(m.winMultiplier / 8), description: `Their wins pay out ${m.winMultiplier.toFixed(1)}x on average. Goes for the big multipliers.` } : null) },
    { id: "whale", label: "Whale", icon: "🐋", tone: "neutral",
        evaluate: m => (m.avgBetPercentile !== null && m.avgBetPercentile >= 0.9
            ? { score: clamp(m.avgBetPercentile), description: `Averages ${pts(m.avgBet)} points per bet, bigger than ${pct(m.avgBetPercentile)} of players.` } : null) },
    { id: "minnow", label: "Cautious Minnow", icon: "🐟", tone: "neutral",
        evaluate: m => (m.avgBetPercentile !== null && m.avgBetPercentile <= 0.2
            ? { score: clamp(0.9 - m.avgBetPercentile), description: `Averages just ${pts(m.avgBet)} points per bet. Here for the fun, not the points.` } : null) },
    { id: "steady", label: "Steady Hand", icon: "🧘", tone: "positive",
        evaluate: m => (m.pn >= 8 && m.cv < 0.35
            ? { score: clamp(0.8 - m.cv), description: `Bets about ${pts(m.medianBet)} points nearly every time, win or lose.` } : null) },
    { id: "wildcard", label: "Wildcard", icon: "🃏", tone: "neutral",
        evaluate: m => (m.pn >= 8 && m.cv > 1.2
            ? { score: clamp(m.cv / 3), description: `Bet sizes are all over the place, anywhere from ${pts(m.minBet)} to ${pts(m.maxBet)} points.` } : null) },
    { id: "all_or_nothing", label: "All or Nothing", icon: "💣", tone: "neutral",
        evaluate: m => (m.pn >= 5 && m.medianBet > 0 && m.maxBet >= m.medianBet * 10
            ? { score: 0.45, description: `Their biggest bet (${pts(m.maxBet)}) is over 10x their usual one. Every so often, they send it.` } : null) },
    { id: "chaser", label: "Loss Chaser", icon: "😤", tone: "negative",
        evaluate: m => (m.chaseSamples >= 4 && m.chaseRate >= 0.5
            ? { score: clamp(m.chaseRate), description: `Raises the stakes after ${pct(m.chaseRate)} of their losses, betting ${times(m.chaseSize)} what they just lost on average, trying to win it all back.` } : null) },
    { id: "let_it_ride", label: "Let It Ride", icon: "🏇", tone: "neutral",
        evaluate: m => (m.winSamples >= 4 && m.pressRate >= 0.5
            ? { score: clamp(m.pressRate - 0.1), description: `Bets bigger after ${pct(m.pressRate)} of their wins, going ${times(m.pressSize)} the winning bet on average to ride the hot streak.` } : null) },
    { id: "pocketer", label: "Pockets the Winnings", icon: "👛", tone: "positive",
        evaluate: m => (m.winSamples >= 4 && m.pocketRate >= 0.6
            ? { score: clamp(m.pocketRate - 0.1), description: `Bets smaller after ${pct(m.pocketRate)} of their wins, cutting the next bet by ${pct(1 - m.pocketSize)} on average to bank the profit.` } : null) },
    { id: "closer", label: "Saves It for the Closing Bell", icon: "🔔", tone: "neutral",
        evaluate: m => (m.pointFinals >= 2 && m.pointNonFinals >= 2 && m.finalStakeRatio >= 2
            ? { score: clamp(m.finalStakeRatio / 6), description: `Bets ${m.finalStakeRatio.toFixed(1)}x more on STOCK MARKET CLOSE than on the other roulettes.` } : null) },
    { id: "finale_only", label: "Only Here for the Finale", icon: "🎬", tone: "neutral",
        evaluate: m => (m.n >= 5 && m.finalShare >= 0.6
            ? { score: clamp(m.finalShare - 0.1), description: `${pct(m.finalShare)} of their bets are on STOCK MARKET CLOSE.` } : null) },
    { id: "green_believer", label: "Green Believer", icon: "🟢", tone: "neutral",
        evaluate: m => (m.finals >= 3 && m.greenShare >= 0.3
            ? { score: clamp(m.greenShare + 0.2), description: `Goes for GREEN in ${pct(m.greenShare)} of STOCK MARKET CLOSE bets. Hope springs eternal.` } : null) },
    { id: "team_colour", label: "Team Colour", icon: "🎨", tone: "neutral",
        evaluate: m => {
            if (m.colourBets < 5 || Math.max(m.redShare, 1 - m.redShare) < 0.8) return null;
            const red = m.redShare >= 0.5;
            return { score: 0.5, label: `Team ${red ? "Red" : "Black"}`, description: `Picks ${red ? "RED" : "BLACK"} ${pct(red ? m.redShare : 1 - m.redShare)} of the time between red and black. Team ${red ? "Red" : "Black"} for life.` };
        } },
    { id: "dozen_loyal", label: "Creature of Habit", icon: "🔢", tone: "neutral",
        evaluate: m => (m.dozenBets >= 6 && m.favDozenShare >= 0.6
            ? { score: clamp(m.favDozenShare - 0.1), description: `Bets on the ${m.favDozen} in ${pct(m.favDozenShare)} of the dozens roulettes.` } : null) },
    { id: "grinder", label: "Grinder", icon: "⚙️", tone: "neutral",
        evaluate: m => (m.sessions >= 3 && m.participation >= 0.9
            ? { score: clamp(m.participation - 0.2), description: `Bets on ${pct(m.participation)} of the roulettes in the streams they watch. Never skips a spin.` } : null) },
    { id: "picky", label: "Picky", icon: "🧐", tone: "neutral",
        evaluate: m => (m.sessions >= 3 && m.participation <= 0.4
            ? { score: clamp(0.8 - m.participation), description: `Only bets on ${pct(m.participation)} of the roulettes in the streams they're around for.` } : null) },
    { id: "veteran", label: "Old Regular", icon: "🪑", tone: "positive",
        evaluate: m => (m.sessions >= 25
            ? { score: clamp(m.sessions / 100), description: `Has bet during ${m.sessions} different streams.` } : null) },
    { id: "streaky", label: "Streaky", icon: "🌊", tone: "neutral",
        evaluate: m => (m.streaks.longestWin >= 5 && m.streaks.longestLoss >= 5
            ? { score: 0.4, description: `Has had a ${m.streaks.longestWin} win streak and a ${m.streaks.longestLoss} loss streak. Feast or famine.` } : null) },
    { id: "heater", label: "On a Heater", icon: "🔥", tone: "positive",
        evaluate: m => (m.streaks.current?.type === "win" && m.streaks.current.count >= 3 && m.wins < m.n
            ? { score: clamp(m.streaks.current.count / 5), description: `Has won their last ${m.streaks.current.count} bets in a row.` } : null) },
    { id: "ice_cold", label: "Ice Cold", icon: "🥶", tone: "negative",
        evaluate: m => (m.streaks.current?.type === "loss" && m.streaks.current.count >= 4 && m.wins > 0
            ? { score: clamp(m.streaks.current.count / 8), description: `Has lost their last ${m.streaks.current.count} bets in a row.` } : null) },
    { id: "improving", label: "Learning the Wheel", icon: "📈", tone: "positive",
        evaluate: m => (m.trend >= 0.15
            ? { score: clamp(m.trend * 2), description: `Their win rate went up by ${pct(m.trend)} compared to their early bets.` } : null) },
    { id: "declining", label: "Lost the Touch", icon: "📉", tone: "negative",
        evaluate: m => (m.trend <= -0.15
            ? { score: clamp(-m.trend * 2), description: `Their win rate dropped by ${pct(-m.trend)} compared to their early bets.` } : null) },
    { id: "one_hit", label: "One-Hit Wonder", icon: "🎤", tone: "neutral",
        evaluate: m => (m.pointWins >= 5 && m.biggestWinShare >= 0.6
            ? { score: clamp(m.biggestWinShare - 0.2), description: `One win makes up ${pct(m.biggestWinShare)} of everything they've ever won.` } : null) },
    { id: "retired", label: "Retired?", icon: "🏖️", tone: "neutral",
        evaluate: m => (m.n >= 5 && m.daysSinceLast >= 60
            ? { score: 0.35, description: `Hasn't placed a bet in ${Math.floor(m.daysSinceLast)} days.` } : null) },
];

const FALLBACK: GamblingStyle = {
    id: "enigma", label: "Hard to Read", icon: "🎭", tone: "neutral",
    description: "No clear habits. Wins some, loses some, keeps everyone guessing.",
};

export function matchStyles(user: UserData, ctx: StyleContext): MatchedStyle[] {
    const metrics = metricsFor(user, ctx);
    return STYLES
        .map(style => ({ style, result: style.evaluate(metrics, ctx) }))
        .filter((x): x is MatchedStyle => x.result !== null);
}

/** How many players each style matched, by style id. */
export function countStyleHolders(matchesPerUser: MatchedStyle[][]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const matches of matchesPerUser) {
        for (const { style } of matches) counts.set(style.id, (counts.get(style.id) ?? 0) + 1);
    }
    return counts;
}

/** Pinned styles first, then the rarest among all players, so each profile shows what sets the player apart. */
export function rankStyles(matches: MatchedStyle[], holders: Map<string, number>): GamblingStyle[] {
    const ranked = [...matches]
        .sort((a, b) =>
            Number(!!b.style.pinned) - Number(!!a.style.pinned)
            || (a.style.pinned ? 0 : (holders.get(a.style.id) ?? 0) - (holders.get(b.style.id) ?? 0))
            || b.result.score - a.result.score)
        .slice(0, MAX_STYLES)
        .map(({ style, result }) => ({
            id: style.id,
            label: result.label ?? style.label,
            icon: style.icon,
            tone: style.tone,
            description: result.description,
        }));

    return ranked.length > 0 ? ranked : [FALLBACK];
}

export function buildStyleContext(dataset: Dataset, now: Date): StyleContext {
    let wins = 0;
    let total = 0;
    const averageBets: number[] = [];
    for (const user of dataset.users.values()) {
        wins += user.bets.filter(b => b.won).length;
        total += user.bets.length;
        const pointBets = user.bets.filter(b => b.bet > 0);
        if (pointBets.length >= 5) {
            averageBets.push(pointBets.reduce((s, b) => s + b.bet, 0) / pointBets.length);
        }
    }
    averageBets.sort((a, b) => a - b);
    return { dataset, globalWinRate: ratio(wins, total), averageBets, now };
}
