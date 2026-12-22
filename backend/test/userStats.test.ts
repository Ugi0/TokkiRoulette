import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSnapshot, searchSnapshot } from "../src/services/userStats/computeSnapshot.js";
import { RawUserStatsData } from "../src/types/userStats.js";
import { rankStyles } from "../src/services/userStats/styles.js";

type Bet = { user: number; option: string; bet: number; won: number | null };

/** Builds raw data from roulettes of the dozens kind (1st/2nd/3rd 12) or the final kind (RED/BLACK/GREEN?). */
function data(roulettes: { final?: boolean; hoursApart?: number; bets: Bet[] }[], names: Record<number, string> = {}): RawUserStatsData {
    const raw: RawUserStatsData = { bets: [], predictions: [], options: [] };
    let time = Date.parse("2026-05-01T00:00:00Z");
    roulettes.forEach((r, i) => {
        const id = `p${i}`;
        time += (r.hoursApart ?? 1) * 3_600_000;
        raw.predictions.push({ prediction_id: id, title: r.final ? "STOCK MARKET CLOSE" : "MARKET PREDICTIONS", start_time: new Date(time) });
        const titles = r.final ? ["RED", "BLACK", "GREEN?"] : ["1st 12", "2nd 12", "3rd 12"];
        titles.forEach(t => raw.options.push({ prediction_id: id, option_id: `${id}-${t}`, title: t }));
        for (const b of r.bets) {
            raw.bets.push({
                prediction_id: id, user_id: b.user, user_name: names[b.user] ?? `user${b.user}`, profile_image_url: null,
                option_id: `${id}-${b.option}`, bet_amount: b.bet, won_amount: b.won, result_time: new Date(time + 60_000),
            });
        }
    });
    return raw;
}

const earned = (snapshotUser: { achievements: { id: string; earned: boolean }[] } | undefined, id: string) =>
    snapshotUser?.achievements.find(a => a.id === id)?.earned;

test("summary totals, streaks and ranks", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 100, won: 200 }, { user: 2, option: "2nd 12", bet: 100, won: null }] },
        { bets: [{ user: 1, option: "1st 12", bet: 300, won: null }, { user: 2, option: "2nd 12", bet: 50, won: 100 }] },
        { bets: [{ user: 1, option: "3rd 12", bet: 200, won: null }, { user: 2, option: "2nd 12", bet: 50, won: 100 }] },
    ]));
    const s = snap.users.get(1)!.summary;
    assert.equal(s.total_predictions, 3);
    assert.equal(s.wins, 1);
    assert.equal(s.total_wagered, 600);
    assert.equal(s.total_won, 200);
    assert.equal(s.total_lost, 500);
    assert.equal(s.net, -300);
    assert.deepEqual(s.current_streak, { type: "loss", count: 2 });
    assert.equal(s.longest_loss_streak, 2);
    assert.equal(s.biggest_loss?.bet_amount, 300);
    assert.equal(s.rank_by_net, 2);
    assert.equal(snap.users.get(2)!.summary.rank_by_net, 1);
    assert.equal(snap.users.get(1)!.recent_predictions[0].prediction_id, "p2");
});

test("single bet thresholds", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 50_000, won: 100_000 }, { user: 2, option: "2nd 12", bet: 100_000, won: null }] },
    ]));
    assert.equal(earned(snap.users.get(1), "win_100k"), true);
    assert.equal(earned(snap.users.get(1), "win_500k"), false);
    assert.equal(earned(snap.users.get(2), "loss_100k"), true);
    assert.equal(earned(snap.users.get(2), "round_number"), true);
});

test("sole predictor and underdog achievements", () => {
    const snap = computeSnapshot(data([
        { bets: [
            { user: 1, option: "3rd 12", bet: 100, won: 1000 },
            { user: 2, option: "1st 12", bet: 500, won: null },
            { user: 3, option: "1st 12", bet: 500, won: null },
            { user: 4, option: "2nd 12", bet: 100, won: null },
        ] },
    ]));
    const u1 = snap.users.get(1);
    assert.equal(earned(u1, "lone_wolf"), true);
    assert.equal(earned(u1, "underdog"), true);
    assert.equal(earned(u1, "miracle"), true); // 1100 back on 100
    assert.equal(earned(snap.users.get(4), "contrarian"), true);
    assert.equal(earned(snap.users.get(4), "lone_wolf"), false);
    assert.equal(earned(snap.users.get(2), "lone_wolf"), false);
    // 1 of 4 players
    assert.equal(u1?.achievements.find(a => a.id === "lone_wolf")?.rarity, 25);
});

test("progress is reported for unearned count achievements", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 10, won: 5 }] },
        { bets: [{ user: 1, option: "1st 12", bet: 10, won: 5 }] },
    ]));
    const regular = snap.users.get(1)!.achievements.find(a => a.id === "regular")!;
    assert.equal(regular.earned, false);
    assert.deepEqual(regular.progress, { current: 2, target: 10 });
});

test("final prediction and stream achievements", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 100, won: 50 }, { user: 2, option: "2nd 12", bet: 100, won: null }] },
        { bets: [{ user: 1, option: "2nd 12", bet: 100, won: 50 }, { user: 2, option: "3rd 12", bet: 100, won: null }] },
        { final: true, bets: [{ user: 1, option: "GREEN?", bet: 1000, won: 35000 }, { user: 2, option: "RED", bet: 1000, won: null }] },
        // Next stream
        { hoursApart: 24, bets: [{ user: 1, option: "1st 12", bet: 100, won: null }, { user: 2, option: "2nd 12", bet: 100, won: 50 }] },
    ]));
    const u1 = snap.users.get(1)!;
    assert.equal(earned(u1, "green_machine"), true);
    assert.equal(earned(u1, "closing_bell"), true);
    assert.equal(earned(u1, "minimum_effort"), true);
    assert.equal(earned(u1, "flawless"), true);
    assert.equal(earned(u1, "grinder"), true);
    assert.equal(u1.summary.sessions_count, 2);
    assert.equal(earned(snap.users.get(2), "bad_day"), true);
    assert.equal(u1.achievements.find(a => a.id === "green_machine")?.earned_at, "2026-05-01T03:00:00.000Z");
});

test("every user gets at least one style, and newcomers are labelled as such", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 100, won: 50 }] },
    ]));
    assert.equal(snap.users.get(1)!.styles[0].id, "newcomer");
});

test("search ranks exact and prefix matches first", () => {
    const snap = computeSnapshot(data([
        { bets: [
            { user: 1, option: "1st 12", bet: 1, won: null },
            { user: 2, option: "1st 12", bet: 1, won: null },
            { user: 3, option: "1st 12", bet: 1, won: null },
        ] },
    ], { 1: "TheCopper", 2: "copper", 3: "CopperFox" }));
    assert.deepEqual(searchSnapshot(snap, "COPPER").map(r => r.user_name), ["copper", "CopperFox", "TheCopper"]);
    assert.deepEqual(searchSnapshot(snap, "   "), []);
    assert.deepEqual(searchSnapshot(snap, "zzz"), []);
});

test("net achievements stay earned after the net drops back", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 50_000, won: 100_000 }, { user: 2, option: "2nd 12", bet: 100_000, won: null }] },
        { bets: [{ user: 1, option: "1st 12", bet: 90_000, won: null }, { user: 2, option: "2nd 12", bet: 10, won: 20 }] },
    ]));
    const u1 = snap.users.get(1)!;
    assert.equal(u1.summary.net, 10_000);
    assert.equal(earned(u1, "net_100k"), true);
    assert.equal(u1.achievements.find(a => a.id === "net_100k")?.earned_at, "2026-05-01T01:00:00.000Z");
    assert.equal(earned(snap.users.get(2), "net_minus_100k"), true);
});

test("win rate achievements stay earned after the win rate drops", () => {
    const roulettes = [];
    for (let i = 0; i < 20; i++) {
        roulettes.push({ bets: [{ user: 1, option: "1st 12", bet: 10, won: i % 2 === 0 ? 20 : null }] });
    }
    for (let i = 0; i < 10; i++) {
        roulettes.push({ bets: [{ user: 1, option: "1st 12", bet: 10, won: null }] });
    }
    const u1 = computeSnapshot(data(roulettes)).users.get(1)!;
    assert.equal(u1.summary.win_rate < 50, true);
    assert.equal(earned(u1, "sharpshooter"), true);
});

test("stream achievements wait until the stream is over", () => {
    const raw = data([
        { bets: [{ user: 1, option: "1st 12", bet: 100, won: 50 }] },
        { bets: [{ user: 1, option: "2nd 12", bet: 100, won: 50 }] },
        { bets: [{ user: 1, option: "3rd 12", bet: 100, won: 50 }] },
    ]);
    const lastStart = new Date(raw.predictions.at(-1)!.start_time).getTime();
    assert.equal(earned(computeSnapshot(raw, new Date(lastStart + 3_600_000)).users.get(1), "flawless"), false);
    assert.equal(earned(computeSnapshot(raw, new Date(lastStart + 7 * 3_600_000)).users.get(1), "flawless"), true);
});

test("players who can only bet 0 points are noted as region locked", () => {
    const roulettes = [];
    for (let i = 0; i < 10; i++) {
        roulettes.push({ bets: [{ user: 1, option: "1st 12", bet: 0, won: i % 3 === 0 ? 0 : null }, { user: 2, option: "2nd 12", bet: 100, won: null }] });
    }
    const styles = computeSnapshot(data(roulettes)).users.get(1)!.styles;
    assert.equal(styles[0].id, "region_locked");
    // Bet-size habits make no sense without points.
    assert.equal(styles.some(s => ["steady", "wildcard", "minnow", "whale"].includes(s.id)), false);
});

test("a locked achievement never shows a full progress bar", () => {
    const roulettes = [];
    for (let i = 0; i < 40; i++) {
        roulettes.push({ hoursApart: i % 3 === 0 ? 24 : 1, final: i % 4 === 3, bets: [
            { user: 1, option: i % 4 === 3 ? "RED" : "1st 12", bet: 1000 + i, won: i % 5 === 0 ? 2000 : null },
            { user: 2, option: i % 4 === 3 ? "BLACK" : "2nd 12", bet: 500, won: i % 5 === 0 ? null : 300 },
        ] });
    }
    for (const user of computeSnapshot(data(roulettes)).users.values()) {
        for (const a of user.achievements) {
            if (!a.earned && a.progress) assert.ok(a.progress.current < a.progress.target, `${user.user_name} ${a.id}`);
        }
    }
});

test("styles are ranked rarest first, with pinned styles on top", () => {
    const style = (id: string, pinned = false) => ({ id, label: id, icon: "", tone: "neutral" as const, pinned, evaluate: () => null });
    const match = (id: string, score: number, pinned = false) => ({ style: style(id, pinned), result: { score, description: id } });
    const holders = new Map([["common", 50], ["rare", 2], ["mid", 10], ["also_mid", 10], ["newcomer", 90]]);

    const ranked = rankStyles([
        match("common", 1),
        match("mid", 0.2),
        match("rare", 0.1),
        match("also_mid", 0.9),
        match("newcomer", 2, true),
    ], holders);

    assert.deepEqual(ranked.map(s => s.id), ["newcomer", "rare", "also_mid", "mid", "common"]);
    assert.deepEqual(rankStyles([], holders).map(s => s.id), ["enigma"]);
});

test("players who only ever won or only ever lost get a style for it", () => {
    const roulettes = [];
    for (let i = 0; i < 3; i++) {
        roulettes.push({ bets: [{ user: 1, option: "1st 12", bet: 100, won: 200 }, { user: 2, option: "2nd 12", bet: 100, won: null }] });
    }
    const snap = computeSnapshot(data(roulettes));
    const ids = (user: number) => snap.users.get(user)!.styles.map(s => s.id);
    assert.ok(ids(1).includes("undefeated"));
    assert.ok(ids(2).includes("winless"));
    assert.ok(!ids(1).includes("winless") && !ids(2).includes("undefeated"));
    // The streak styles would only repeat the same thing.
    assert.ok(!ids(1).includes("heater") && !ids(2).includes("ice_cold"));
});

test("Patient Zero counts any bet in the first stream", () => {
    const snap = computeSnapshot(data([
        { bets: [{ user: 1, option: "1st 12", bet: 100, won: null }] },
        { bets: [{ user: 2, option: "1st 12", bet: 100, won: null }] },
        { hoursApart: 24, bets: [{ user: 3, option: "1st 12", bet: 100, won: null }] },
    ]));
    assert.equal(earned(snap.users.get(1), "og"), true);
    assert.equal(earned(snap.users.get(2), "og"), true);
    assert.equal(earned(snap.users.get(3), "og"), false);
});
