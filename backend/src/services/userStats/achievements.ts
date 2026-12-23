import { AchievementTier } from "../../types/userStats.js";
import { Bet, Dataset, monthKey, SESSION_GAP_MS, sessionsPlayed, UserData } from "./model.js";

export type AchievementResult = {
    earned: boolean;
    /** The bet that earned it, when there is one. */
    at?: Bet;
    progress?: { current: number; target: number };
};

export type AchievementContext = {
    dataset: Dataset;
    /** Users who finished a completed calendar month with the highest net, and their last bet that month. */
    monthlyChampions: Map<number, Bet>;
    /** Users who finished a completed calendar month with the lowest net. */
    monthlyDonors: Map<number, Bet>;
    now: Date;
};

export type AchievementDef = {
    id: string;
    name: string;
    description: string;
    /** A joke shown under the description. */
    flavor: string;
    icon: string;
    tier: AchievementTier;
    secret?: boolean;
    evaluate: (user: UserData, ctx: AchievementContext) => AchievementResult;
};

/** Twitch user ids of the people who built this site: Ugi2 and Sakuta0529. */
const DEVELOPER_USER_IDS = new Set([61785838, 647856907]);

/** Predictions with fewer bettors than this don't count for "best in the prediction" style achievements. */
const CROWD = 5;

function firstWhere(bets: Bet[], predicate: (b: Bet, i: number) => boolean): AchievementResult {
    const at = bets.find(predicate);
    return at ? { earned: true, at } : { earned: false };
}

function countOf(bets: Bet[], target: number, predicate: (b: Bet) => boolean = () => true): AchievementResult {
    let count = 0;
    for (const b of bets) {
        if (predicate(b) && ++count === target) {
            return { earned: true, at: b, progress: { current: target, target } };
        }
    }
    return { earned: false, progress: { current: count, target } };
}

/**
 * Earned once the running total of `value` over the bets reaches `target`, even if it drops again later.
 * Progress shows the highest total reached so far.
 */
function runningTotal(bets: Bet[], target: number, value: (b: Bet) => number): AchievementResult {
    let total = 0;
    let peak = 0;
    for (const b of bets) {
        total += value(b);
        peak = Math.max(peak, total);
        if (total >= target) {
            return { earned: true, at: b, progress: { current: target, target } };
        }
    }
    return { earned: false, progress: { current: peak, target } };
}

function runOf(bets: Bet[], target: number, predicate: (b: Bet) => boolean): AchievementResult {
    let run = 0;
    let best = 0;
    for (const b of bets) {
        run = predicate(b) ? run + 1 : 0;
        best = Math.max(best, run);
        if (run === target) {
            return { earned: true, at: b, progress: { current: target, target } };
        }
    }
    return { earned: false, progress: { current: best, target } };
}

/**
 * Earned when some stream satisfies `predicate`; `at` is that stream's last bet. With `finishedOnly`, the
 * stream still in progress is skipped, so an achievement can't appear and then vanish again mid-stream.
 */
function sessionWhere(user: UserData, ctx: AchievementContext, predicate: (bets: Bet[]) => boolean, finishedOnly = true): AchievementResult {
    for (const [session, bets] of sessionsPlayed(user.bets)) {
        if (finishedOnly && !isSessionFinished(ctx, session)) continue;
        if (predicate(bets)) return { earned: true, at: bets.at(-1) };
    }
    return { earned: false };
}

/** A stream is over once a later one exists or nothing has been bet on for SESSION_GAP_MS. */
function isSessionFinished(ctx: AchievementContext, session: number): boolean {
    const { sessionLastStart } = ctx.dataset;
    return session < sessionLastStart.length - 1 || ctx.now.getTime() - sessionLastStart[session] > SESSION_GAP_MS;
}

/** Earned if, at any point after at least `minBets` bets, the win rate so far passed `check`. */
function winRateAfter(bets: Bet[], minBets: number, check: (rate: number) => boolean): AchievementResult {
    let wins = 0;
    for (let i = 0; i < bets.length; i++) {
        if (bets[i].won) wins++;
        if (i + 1 >= minBets && check(wins / (i + 1))) {
            return { earned: true, at: bets[i], progress: { current: minBets, target: minBets } };
        }
    }
    // The bar counts bets towards the minimum. Once that's reached it's the win rate that's missing,
    // and a full bar on a locked achievement would be misleading, so there is no bar.
    return { earned: false, progress: bets.length < minBets ? { current: bets.length, target: minBets } : undefined };
}

const digitsOnly = (n: number, digit: string) => n >= 10 && new RegExp(`^${digit}+$`).test(String(n));

export const ACHIEVEMENTS: AchievementDef[] = [
    // --- Participation ---------------------------------------------------------
    { id: "regular", name: "Regular", description: "Place 10 roulette bets.", flavor: "It's not a problem if you can stop. You can stop, right?", icon: "🎟️", tier: "bronze",
        evaluate: u => countOf(u.bets, 10) },
    { id: "veteran", name: "Seasoned Degenerate", description: "Place 50 roulette bets.", flavor: "The wheel knows your name now.", icon: "🎖️", tier: "silver",
        evaluate: u => countOf(u.bets, 50) },
    { id: "centurion", name: "Centurion", description: "Place 100 roulette bets.", flavor: "Somewhere, a financial advisor just shivered.", icon: "💯", tier: "gold",
        evaluate: u => countOf(u.bets, 100) },
    { id: "lifer", name: "Lifer", description: "Place 250 roulette bets.", flavor: "This is your life now.", icon: "🪦", tier: "legendary",
        evaluate: u => countOf(u.bets, 250) },
    { id: "streams_5", name: "Familiar Face", description: "Bet during 5 different streams.", flavor: "Tokki has started to recognise you.", icon: "👋", tier: "bronze",
        evaluate: u => countOf(u.bets, 5, firstBetOfSession(u)) },
    { id: "streams_25", name: "Part of the Furniture", description: "Bet during 25 different streams.", flavor: "Has been here so long they're listed as a fixture.", icon: "🛋️", tier: "silver",
        evaluate: u => countOf(u.bets, 25, firstBetOfSession(u)) },
    { id: "streams_50", name: "Casino Resident", description: "Bet during 50 different streams.", flavor: "Has a reserved seat and a tab nobody intends to pay.", icon: "🏨", tier: "gold",
        evaluate: u => countOf(u.bets, 50, firstBetOfSession(u)) },
    { id: "grinder", name: "Grinder", description: "Bet on every roulette of a stream that had at least 3 of them.", flavor: "Touch grass. Then come back for the next spin.", icon: "⚙️", tier: "silver",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => {
            const size = ctx.dataset.sessionSizes[bets[0].prediction.session];
            return size >= 3 && bets.length === size;
        }) },
    { id: "og", name: "Patient Zero", description: "Bet during the very first recorded stream.", flavor: "Was here when it all started. Is partly to blame.", icon: "📜", tier: "gold", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.prediction.session === 0) },
    { id: "developer", name: "Built the Wheel", description: "Made this website.", flavor: "Is fully to blame.", icon: "🛠️", tier: "legendary", secret: true,
        evaluate: u => (DEVELOPER_USER_IDS.has(u.userId) ? { earned: true, at: u.bets[0] } : { earned: false }) },
    { id: "return", name: "Back From the Dead", description: "Come back to bet after 30 days away.", flavor: "Said they quit. Did not quit.", icon: "🧟", tier: "bronze",
        evaluate: u => firstWhere(u.bets, (b, i) =>
            i > 0 && b.prediction.startTime.getTime() - u.bets[i - 1].prediction.startTime.getTime() >= 30 * 86_400_000) },

    // --- Single bet wins -------------------------------------------------------
    { id: "win_10k", name: "Nice Payday", description: "Win 10,000 points on a single bet.", flavor: "Don't spend it all on one bet.", icon: "💵", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.net >= 10_000) },
    { id: "win_50k", name: "Jackpot", description: "Win 50,000 points on a single bet.", flavor: "Screenshot it. It won't happen again.", icon: "💰", tier: "silver",
        evaluate: u => firstWhere(u.bets, b => b.net >= 50_000) },
    { id: "win_100k", name: "Six Figures", description: "Win 100,000 points on a single bet.", flavor: "Put it on your CV.", icon: "🤑", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.net >= 100_000) },
    { id: "win_500k", name: "Broke the Bank", description: "Win 500,000 points on a single bet.", flavor: "TokkiCorp would like a word.", icon: "🏦", tier: "legendary",
        evaluate: u => firstWhere(u.bets, b => b.net >= 500_000) },

    // --- Single bet losses -----------------------------------------------------
    { id: "loss_10k", name: "Ouch", description: "Lose 10,000 points on a single bet.", flavor: "Points aren't real. (They were real to you.)", icon: "🩹", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.net <= -10_000) },
    { id: "loss_50k", name: "That's Gonna Leave a Mark", description: "Lose 50,000 points on a single bet.", flavor: "Have you tried betting less? Just a thought.", icon: "🤕", tier: "silver",
        evaluate: u => firstWhere(u.bets, b => b.net <= -50_000) },
    { id: "loss_100k", name: "Financial Ruin", description: "Lose 100,000 points on a single bet.", flavor: "Truly a visionary.", icon: "📉", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.net <= -100_000) },
    { id: "loss_500k", name: "Rock Bottom", description: "Lose 500,000 points on a single bet.", flavor: "TokkiCorp is naming a wing after you.", icon: "🕳️", tier: "legendary", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.net <= -500_000) },

    // --- Totals ----------------------------------------------------------------
    { id: "wagered_100k", name: "High Roller", description: "Wager 100,000 points in total.", flavor: "Big spender energy. Small earner results.", icon: "🎰", tier: "bronze",
        evaluate: u => runningTotal(u.bets, 100_000, b => b.bet) },
    { id: "wagered_1m", name: "Whale", description: "Wager 1,000,000 points in total.", flavor: "The casino sends a limo now.", icon: "🐋", tier: "silver",
        evaluate: u => runningTotal(u.bets, 1_000_000, b => b.bet) },
    { id: "wagered_10m", name: "Leviathan", description: "Wager 5,000,000 points in total.", flavor: "Seek help. Or a bigger wheel.", icon: "🦑", tier: "gold",
        evaluate: u => runningTotal(u.bets, 5_000_000, b => b.bet) },
    { id: "won_total_100k", name: "Collector", description: "Win 100,000 points in total across all your winning bets.", flavor: "The losses add up too, but let's not talk about those.", icon: "🧺", tier: "bronze",
        evaluate: u => runningTotal(u.bets, 100_000, b => (b.won ? b.net : 0)) },
    { id: "won_total_1m", name: "Money Printer", description: "Win 1,000,000 points in total across all your winning bets.", flavor: "Brrrrr.", icon: "🖨️", tier: "gold",
        evaluate: u => runningTotal(u.bets, 1_000_000, b => (b.won ? b.net : 0)) },
    { id: "net_100k", name: "In the Black", description: "Be up 100,000 points overall at any point.", flavor: "Cash out now. You won't, but you should.", icon: "📈", tier: "silver",
        evaluate: u => runningTotal(u.bets, 100_000, b => b.net) },
    { id: "net_1m", name: "The House Fears You", description: "Be up 1,000,000 points overall at any point.", flavor: "The wheel spins slower when you're watching.", icon: "👑", tier: "legendary",
        evaluate: u => runningTotal(u.bets, 1_000_000, b => b.net) },
    { id: "net_minus_100k", name: "In the Red", description: "Be down 100,000 points overall at any point.", flavor: "But think of the memories.", icon: "🟥", tier: "silver",
        evaluate: u => runningTotal(u.bets, 100_000, b => -b.net) },
    { id: "net_minus_1m", name: "Donor of the Year", description: "Be down 1,000,000 points overall at any point.", flavor: "TokkiCorp thanks you for your continued sponsorship.", icon: "🎁", tier: "gold", secret: true,
        evaluate: u => runningTotal(u.bets, 1_000_000, b => -b.net) },

    // --- Streaks ---------------------------------------------------------------
    { id: "streak_3", name: "Hot Hand", description: "Win 3 bets in a row.", flavor: "Definitely skill.", icon: "🔥", tier: "bronze",
        evaluate: u => runOf(u.bets, 3, b => b.won) },
    { id: "streak_5", name: "On Fire", description: "Win 5 bets in a row.", flavor: "They have a system now. God help us.", icon: "☄️", tier: "silver",
        evaluate: u => runOf(u.bets, 5, b => b.won) },
    { id: "streak_8", name: "Unstoppable", description: "Win 7 bets in a row.", flavor: "Mods, check this one for cheats.", icon: "🚀", tier: "gold",
        evaluate: u => runOf(u.bets, 7, b => b.won) },
    { id: "streak_12", name: "Precognition", description: "Win 9 bets in a row.", flavor: "Just tell us the lottery numbers.", icon: "🔮", tier: "legendary",
        evaluate: u => runOf(u.bets, 9, b => b.won) },
    { id: "lstreak_5", name: "Cold Streak", description: "Lose 5 bets in a row.", flavor: "The wheel is just warming up on you.", icon: "🥶", tier: "bronze",
        evaluate: u => runOf(u.bets, 5, b => !b.won) },
    { id: "lstreak_10", name: "Cursed", description: "Lose 10 bets in a row.", flavor: "Have you tried betting on the other one?", icon: "🐈‍⬛", tier: "silver",
        evaluate: u => runOf(u.bets, 10, b => !b.won) },
    { id: "lstreak_20", name: "Hexed Beyond Repair", description: "Lose 20 bets in a row.", flavor: "Statistically impressive, honestly.", icon: "⚰️", tier: "gold", secret: true,
        evaluate: u => runOf(u.bets, 20, b => !b.won) },
    { id: "comeback", name: "Comeback Kid", description: "Win a bet right after losing 5 or more in a row.", flavor: "Clearly the system works.", icon: "🦅", tier: "silver",
        evaluate: u => firstWhere(u.bets, (b, i) => b.won && i >= 5 && u.bets.slice(i - 5, i).every(p => !p.won)) },

    // --- Odds ------------------------------------------------------------------
    { id: "contrarian", name: "Contrarian", description: "Be the only one betting on your option.", flavor: "Bold. Wrong, probably, but bold.", icon: "🙃", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.soleOnOption) },
    { id: "lone_wolf", name: "Lone Wolf", description: "Win as the only one who bet on the winning option.", flavor: "You will never stop bringing this up.", icon: "🐺", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.soleOnOption && b.won) },
    { id: "lone_wolf_3", name: "Pack of One", description: "Win as the sole predictor of the winning option 3 times.", flavor: "At this point everyone should just copy you.", icon: "🌕", tier: "legendary",
        evaluate: u => countOf(u.bets, 3, b => b.soleOnOption && b.won) },
    { id: "last_standing", name: "Last One Standing", description: `Be the only winner in a roulette with at least ${CROWD} bettors.`, flavor: "Smugness is permitted.", icon: "🧍", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.won && b.prediction.winnersCount === 1 && b.prediction.totalBettors >= CROWD) },
    { id: "underdog", name: "Underdog", description: "Win on an option that had under 20% of the points behind it.", flavor: "Nobody believed in it. It believed in you.", icon: "🐶", tier: "silver",
        evaluate: u => firstWhere(u.bets, b => b.won && b.poolShare < 0.2) },
    { id: "underdog_5", name: "Champion of the Underdogs", description: "Win 5 bets on options with under 20% of the points.", flavor: "The favourites have filed a formal complaint.", icon: "🦮", tier: "gold",
        evaluate: u => countOf(u.bets, 5, b => b.won && b.poolShare < 0.2) },
    { id: "longshot", name: "Longshot", description: "Win a bet that paid out at least 5x.", flavor: "Pure calculated genius.", icon: "🎯", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.won && b.multiplier >= 5) },
    { id: "miracle", name: "Miracle", description: "Win a bet that paid out at least 10x.", flavor: "Light a candle.", icon: "🌠", tier: "legendary",
        evaluate: u => firstWhere(u.bets, b => b.won && b.multiplier >= 10) },
    { id: "safe_bet", name: "Followed the Herd", description: "Win by backing the option with the most points on it.", flavor: "Groundbreaking stuff.", icon: "🛡️", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.won && b.pickedFavorite) },
    { id: "pennies", name: "Pennies From Heaven", description: "Win a bet that paid less than 5% profit.", flavor: "Was it worth it? (No.)", icon: "🪙", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.won && b.bet >= 100 && b.net < b.bet * 0.05) },
    { id: "blindsided", name: "Too Big to Fail", description: "Lose a bet on an option that had over 80% of the points behind it.", flavor: "Everyone was wrong together.", icon: "🫥", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => !b.won && b.poolShare > 0.8 && b.prediction.optionPools.size >= 2) },

    // --- Being the biggest -----------------------------------------------------
    { id: "biggest_fish", name: "Biggest Fish", description: `Place the biggest bet in a roulette with at least ${CROWD} bettors.`, flavor: "Not necessarily the smartest one in the room.", icon: "🐟", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.prediction.totalBettors >= CROWD && b.bet === b.prediction.maxBet) },
    { id: "pool_shark", name: "Pool Shark", description: `Put up half of an entire roulette's points by yourself (at least ${CROWD} bettors).`, flavor: "The other bettors were just decoration.", icon: "🦈", tier: "silver",
        evaluate: u => firstWhere(u.bets, b => b.prediction.totalBettors >= CROWD && b.bet * 2 >= b.prediction.totalPool) },
    { id: "top_earner", name: "Top Earner", description: `Make the biggest profit in a roulette with at least ${CROWD} bettors.`, flavor: "Try to act humble.", icon: "🥇", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.won && b.prediction.totalBettors >= CROWD && b.net === b.prediction.maxProfit) },
    { id: "top_earner_10", name: "Serial Winner", description: `Make the biggest profit in 10 roulettes with at least ${CROWD} bettors.`, flavor: "Starting to look suspicious.", icon: "🏆", tier: "gold",
        evaluate: u => countOf(u.bets, 10, b => b.won && b.prediction.totalBettors >= CROWD && b.net === b.prediction.maxProfit) },
    { id: "monthly_champion", name: "Champion of the Month", description: "Finish a calendar month with the highest net profit.", flavor: "Your mom would be so proud. Maybe.", icon: "🏅", tier: "gold",
        evaluate: (u, ctx) => (ctx.monthlyChampions.has(u.userId) ? { earned: true, at: ctx.monthlyChampions.get(u.userId) } : { earned: false }) },
    { id: "monthly_donor", name: "Sponsor of the Month", description: "Finish a calendar month with the biggest net loss.", flavor: "TokkiCorp couldn't have done it without you.", icon: "🎗️", tier: "silver", secret: true,
        evaluate: (u, ctx) => (ctx.monthlyDonors.has(u.userId) ? { earned: true, at: ctx.monthlyDonors.get(u.userId) } : { earned: false }) },

    // --- The roulette itself -----------------------------------------------------
    { id: "closing_bell", name: "Closing Bell", description: "Win a STOCK MARKET CLOSE prediction.", flavor: "Rang the bell, collected the cash.", icon: "🔔", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.won && b.prediction.isFinal) },
    { id: "wall_street", name: "Wolf of Wall Street", description: "Win 5 STOCK MARKET CLOSE predictions.", flavor: "Sell me this pen.", icon: "📊", tier: "silver",
        evaluate: u => countOf(u.bets, 5, b => b.won && b.prediction.isFinal) },
    { id: "closing_regular", name: "Closing Time Regular", description: "Bet on 20 STOCK MARKET CLOSE predictions.", flavor: "Shows up every time. Learns nothing every time.", icon: "🕰️", tier: "silver",
        evaluate: u => countOf(u.bets, 20, b => b.prediction.isFinal) },
    { id: "by_the_book", name: "By the Book", description: "Bet at least the 1,000 point minimum on every STOCK MARKET CLOSE you've played.", flavor: "Read the rules. Followed the rules. Won't shut up about the rules.", icon: "📏", tier: "silver",
        evaluate: u => {
            const finals = u.bets.filter(b => b.prediction.isFinal);
            return finals.length > 0 && finals.every(b => b.bet >= 1000) ? { earned: true, at: finals[0] } : { earned: false };
        } },
    { id: "green_machine", name: "Green Machine", description: "Win on GREEN.", flavor: "Nobody believes you.", icon: "🟢", tier: "gold",
        evaluate: u => firstWhere(u.bets, b => b.won && b.optionKey === "green") },
    { id: "evergreen", name: "Evergreen", description: "Win on GREEN 3 times.", flavor: "Please stop, the wheel is getting suspicious.", icon: "🌲", tier: "legendary",
        evaluate: u => countOf(u.bets, 3, b => b.won && b.optionKey === "green") },
    { id: "green_hopeful", name: "Eternal Optimist", description: "Bet on GREEN 10 times.", flavor: "Hope is a powerful drug.", icon: "🍀", tier: "silver",
        evaluate: u => countOf(u.bets, 10, b => b.optionKey === "green") },
    { id: "both_colours", name: "Colour Blind", description: "Win on both RED and BLACK.", flavor: "Loyal to nothing.", icon: "🎨", tier: "bronze",
        evaluate: u => wonOnAll(u.bets, ["red", "black"]) },
    { id: "full_board", name: "Full Board", description: "Win on the 1st 12, the 2nd 12 and the 3rd 12.", flavor: "Gotta catch 'em all.", icon: "🧩", tier: "silver",
        evaluate: u => wonOnAll(u.bets, ["1st 12", "2nd 12", "3rd 12"]) },

    // --- Streams -------------------------------------------------------------------
    { id: "flawless", name: "Flawless Stream", description: "Win every bet of a stream (at least 3 bets).", flavor: "Sleep well. It won't happen again.", icon: "✨", tier: "gold",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => bets.length >= 3 && bets.every(b => b.won)) },
    { id: "bad_day", name: "Bad Day at the Office", description: "Lose every bet of a stream (at least 3 bets).", flavor: "Tomorrow's another stream. And another loss.", icon: "☔", tier: "silver",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => bets.length >= 3 && bets.every(b => !b.won)) },
    { id: "payday_stream", name: "Payday Stream", description: "Finish a stream up 50,000 points or more.", flavor: "Rent's paid. In channel points.", icon: "🤝", tier: "silver",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => bets.reduce((s, b) => s + b.net, 0) >= 50_000) },
    { id: "rough_stream", name: "Rough Stream", description: "Finish a stream down 50,000 points or more.", flavor: "Maybe sit the next one out.", icon: "🌧️", tier: "silver",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => bets.reduce((s, b) => s + b.net, 0) <= -50_000) },
    { id: "redemption", name: "Redemption Arc", description: "Finish a stream in profit after being down 10,000 points in it.", flavor: "Main character energy.", icon: "🔁", tier: "gold",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => {
            let running = 0;
            let low = 0;
            for (const b of bets) {
                running += b.net;
                low = Math.min(low, running);
            }
            return low <= -10_000 && running > 0;
        }) },
    { id: "rollercoaster", name: "Rollercoaster", description: "Win and lose at least 10,000 points each in the same stream.", flavor: "Please keep your arms inside the vehicle.", icon: "🎢", tier: "bronze",
        evaluate: (u, ctx) => sessionWhere(u, ctx, bets => bets.some(b => b.net >= 10_000) && bets.some(b => b.net <= -10_000), false) },
    { id: "tilted", name: "Tilted", description: "Double your bet right after a loss, and lose again.", flavor: "Textbook.", icon: "😤", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, (b, i) => {
            const prev = u.bets[i - 1];
            return !!prev && prev.prediction.session === b.prediction.session
                && !prev.won && !b.won && b.bet >= prev.bet * 2;
        }) },
    { id: "double_or_nothing", name: "Double or Nothing", description: "Double your bet right after a loss, and win it back.", flavor: "It worked this time. That's the dangerous part.", icon: "♻️", tier: "bronze",
        evaluate: u => firstWhere(u.bets, (b, i) => {
            const prev = u.bets[i - 1];
            return !!prev && prev.prediction.session === b.prediction.session
                && !prev.won && b.won && b.bet >= prev.bet * 2 && b.net >= prev.bet;
        }) },

    // --- Skill (or luck) ---------------------------------------------------------
    { id: "sharpshooter", name: "Sharpshooter", description: "Have a win rate of 50% or more after at least 20 bets.", flavor: "Please, teach us your ways.", icon: "🏹", tier: "silver",
        evaluate: u => winRateAfter(u.bets, 20, r => r >= 0.5) },
    { id: "oracle", name: "Oracle", description: "Have a win rate of 60% or more after at least 30 bets.", flavor: "Either psychic or worth a mod investigation.", icon: "🧿", tier: "gold",
        evaluate: u => winRateAfter(u.bets, 30, r => r >= 0.6) },
    { id: "unlucky", name: "Born Unlucky", description: "Have a win rate of 20% or less after at least 20 bets.", flavor: "Your consistency is honestly admirable.", icon: "🪞", tier: "bronze", secret: true,
        evaluate: u => winRateAfter(u.bets, 20, r => r <= 0.2) },

    // --- Silly amounts -------------------------------------------------------------
    { id: "penny_pincher", name: "Penny Pincher", description: "Win a bet of 10 points or less.", flavor: "Living dangerously.", icon: "🤏", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.won && b.bet <= 10) },
    { id: "minimum_effort", name: "Minimum Effort", description: "Bet exactly the 1,000 point minimum on a STOCK MARKET CLOSE.", flavor: "Commitment issues?", icon: "😴", tier: "bronze",
        evaluate: u => firstWhere(u.bets, b => b.prediction.isFinal && b.bet === 1000) },
    { id: "nice", name: "Nice", description: "Bet 69, 420, 6,969, 42,069 or 69,420 points.", flavor: "Nice.", icon: "😏", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, b => [69, 420, 6969, 42069, 69420].includes(b.bet)) },
    { id: "lucky_sevens", name: "Lucky Sevens", description: "Bet an amount made only of 7s (77, 777, 7,777…).", flavor: "Didn't make it any luckier, did it?", icon: "7️⃣", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, b => digitsOnly(b.bet, "7")) },
    { id: "devil", name: "Number of the Beast", description: "Bet exactly 666 or 6,666 points.", flavor: "The wheel was not impressed.", icon: "😈", tier: "bronze", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.bet === 666 || b.bet === 6666) },
    { id: "round_number", name: "Big Round Number", description: "Bet exactly 100,000 points.", flavor: "Clean. Reckless, but clean.", icon: "⭕", tier: "silver", secret: true,
        evaluate: u => firstWhere(u.bets, b => b.bet === 100_000) },
];

function firstBetOfSession(user: UserData) {
    const seen = new Set<number>();
    return (b: Bet) => {
        if (seen.has(b.prediction.session)) return false;
        seen.add(b.prediction.session);
        return true;
    };
}

function wonOnAll(bets: Bet[], optionKeys: string[]): AchievementResult {
    const remaining = new Set(optionKeys);
    for (const b of bets) {
        if (b.won && remaining.delete(b.optionKey) && remaining.size === 0) {
            return { earned: true, at: b, progress: { current: optionKeys.length, target: optionKeys.length } };
        }
    }
    return { earned: false, progress: { current: optionKeys.length - remaining.size, target: optionKeys.length } };
}

/** Top and bottom net earner of every completed calendar month. */
export function monthlyExtremes(dataset: Dataset, now: Date = new Date()) {
    const currentMonth = monthKey(now);
    const byMonth = new Map<string, Map<number, { net: number; last: Bet }>>();
    const months = new Map(dataset.predictions.map(p => [p.id, monthKey(p.startTime)]));

    for (const user of dataset.users.values()) {
        for (const b of user.bets) {
            const month = months.get(b.prediction.id)!;
            if (month >= currentMonth) continue;
            if (!byMonth.has(month)) byMonth.set(month, new Map());
            const entry = byMonth.get(month)!.get(user.userId) ?? { net: 0, last: b };
            entry.net += b.net;
            entry.last = b;
            byMonth.get(month)!.set(user.userId, entry);
        }
    }

    const champions = new Map<number, Bet>();
    const donors = new Map<number, Bet>();
    for (const month of [...byMonth.keys()].sort()) {
        const users = byMonth.get(month)!;
        const ranked = [...users.entries()].sort((a, b) => b[1].net - a[1].net);
        const [topId, top] = ranked[0];
        const [bottomId, bottom] = ranked[ranked.length - 1];
        if (top.net > 0 && !champions.has(topId)) champions.set(topId, top.last);
        if (bottom.net < 0 && !donors.has(bottomId)) donors.set(bottomId, bottom.last);
    }

    return { champions, donors };
}
