import { useContext, useEffect, useState } from "react";
import type { Achievement, AchievementTier, PredictionEntry, UserBetEntry, UserProfileStats } from "../../types/analytics";
import { loadUserStats } from "../../utils/statisticsQueries";
import { formatNet, netClassName, parseDateToLocaleStringShort } from "../../utils/statisticsCommon";
import { ProfileContext, useProfile } from "../Profiles/ProfileContext";
import "./PredictionDetailsView.css";
import "./UserStatsDialog.css";

type UserStatsDialogProps = {
    userId: string | number;
    fallbackName?: string;
    fallbackImage?: string | null;
    /** Stats loaded in the last CACHE_TTL_MS, by user id, so going back to a dialog doesn't refetch. */
    cache: Map<string, CachedUserStats>;
    onOpenPrediction: (prediction: PredictionEntry) => void;
    onClose: () => void;
};

type LoadState =
    | { status: "loading" }
    | { status: "not-found" }
    | { status: "error"; message: string }
    | { status: "ready"; stats: UserProfileStats };

export type CachedUserStats = { stats: UserProfileStats; fetchedAt: number };

/** Matches the backend's cache lifetime, so a reopened dialog is never older than a fresh fetch could be. */
const CACHE_TTL_MS = 30_000;

function fromCache(cache: Map<string, CachedUserStats>, id: string): UserProfileStats | null {
    const entry = cache.get(id);
    if (!entry) return null;
    if (Date.now() - entry.fetchedAt > CACHE_TTL_MS) {
        cache.delete(id);
        return null;
    }
    return entry.stats;
}

const TIER_ORDER: Record<AchievementTier, number> = { legendary: 3, gold: 2, silver: 1, bronze: 0 };

function formatNumber(value: number): string {
    return Math.round(value).toLocaleString("en-US");
}

function formatPercent(value: number): string {
    return `${value.toFixed(1).replace(/\.0$/, "")}%`;
}

function formatRarity(rarity: number): string {
    if (rarity > 0 && rarity < 1) return "<1% of players";
    return `${rarity < 10 ? formatPercent(rarity) : `${Math.round(rarity)}%`} of players`;
}

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export default function UserStatsDialog({ userId, fallbackName, fallbackImage, cache, onOpenPrediction, onClose }: UserStatsDialogProps) {
    const id = String(userId);
    // The parent keys this component per dialog, so state starts fresh for each opened user.
    const [state, setState] = useState<LoadState>(() => {
        const cached = fromCache(cache, id);
        return cached ? { status: "ready", stats: cached } : { status: "loading" };
    });
    const { canRefresh, pending, refresh } = useContext(ProfileContext);
    const stats = state.status === "ready" ? state.stats : null;
    const { userName, imageUrl } = useProfile(
        id,
        stats?.user_name ?? fallbackName ?? "",
        stats ? stats.profile_image_url : fallbackImage
    );

    useEffect(() => {
        if (fromCache(cache, id)) return;
        const controller = new AbortController();

        loadUserStats(id, controller.signal)
            .then((result) => {
                if (result.status === "ready") {
                    cache.set(id, { stats: result.stats, fetchedAt: Date.now() });
                }
                setState(result);
            })
            .catch(() => {
                // Aborted because the dialog closed.
            });

        return () => controller.abort();
    }, [id, cache]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const retry = () => {
        setState({ status: "loading" });
        loadUserStats(id).then((result) => {
            if (result.status === "ready") {
                cache.set(id, { stats: result.stats, fetchedAt: Date.now() });
            }
            setState(result);
        });
    };

    const isRefreshing = pending.has(id);
    const summary = stats?.summary;

    return (
        <div
            className="pd-overlay"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="pd-dialog us-dialog" role="dialog" aria-modal="true" aria-labelledby="us-title">
                <header className="pd-header us-header">
                    <img className="us-avatar" src={imageUrl ?? "/default-pfp.jpg"} alt="" />
                    <div className="us-header__text">
                        <h3 id="us-title">{userName || "Loading…"}</h3>
                        {summary && (
                            <p>
                                <strong>#{summary.rank_by_net}</strong> of {summary.players_count} all-time by profit
                            </p>
                        )}
                    </div>
                    <div className="us-header__actions">
                        {canRefresh && (
                            <button
                                type="button"
                                className={`us-refresh${isRefreshing ? " us-refresh--pending" : ""}`}
                                onClick={() => refresh(id)}
                                disabled={isRefreshing}
                                title="Update name and picture from Twitch"
                                aria-label={`Update ${userName || "this user"}'s name and picture from Twitch`}
                            >
                                <span aria-hidden="true">↻</span>
                            </button>
                        )}
                        <button type="button" className="pd-close" onClick={onClose} aria-label="Close user stats">
                            &times;
                        </button>
                    </div>
                </header>

                {state.status === "loading" && (
                    <div className="state-message" aria-busy="true">
                        <div className="spinner" />
                        <p>Digging through the betting history…</p>
                    </div>
                )}

                {state.status === "not-found" && (
                    <div className="state-message">
                        <p className="pd-sad">˙◠˙</p>
                        <p>No stats for this user yet</p>
                    </div>
                )}

                {state.status === "error" && (
                    <div className="state-message state-message--error" role="alert">
                        <p>Couldn't load stats: {state.message}</p>
                        <button type="button" className="btn-ghost" onClick={retry}>
                            Try again
                        </button>
                    </div>
                )}

                {stats && <UserStatsBody stats={stats} onOpenPrediction={onOpenPrediction} />}
            </div>
        </div>
    );
}

function UserStatsBody({ stats, onOpenPrediction }: { stats: UserProfileStats; onOpenPrediction: (prediction: PredictionEntry) => void }) {
    const { summary } = stats;
    const streak = summary.current_streak;

    return (
        <div className="us-body">
            <div className="us-tiles">
                <StatTile label="Win rate" value={formatPercent(summary.win_rate)} />
                <StatTile label="Bets" value={formatNumber(summary.total_predictions)} sub={`${summary.wins} W / ${summary.losses} L`} />
                <StatTile label="Net" value={formatNet(summary.net)} tone={netClassName(summary.net)} />
                <StatTile label="Total wagered" value={formatNumber(summary.total_wagered)} />
                <StatTile label="Total won" value={formatNet(summary.total_won)} tone={netClassName(summary.total_won)} />
                <StatTile label="Total lost" value={formatNet(-summary.total_lost)} tone={netClassName(-summary.total_lost)} />
                <StatTile label="Average bet" value={formatNumber(summary.average_bet)} />
                <BetTile label="Biggest win" bet={summary.biggest_win} onOpenPrediction={onOpenPrediction} />
                <BetTile label="Biggest loss" bet={summary.biggest_loss} onOpenPrediction={onOpenPrediction} />
                <StatTile label="Longest win streak" value={String(summary.longest_win_streak)} />
                <StatTile label="Longest loss streak" value={String(summary.longest_loss_streak)} />
                <StatTile
                    label="Current streak"
                    value={streak ? `${streak.count} ${streak.type === "win" ? (streak.count === 1 ? "win" : "wins") : (streak.count === 1 ? "loss" : "losses")}` : "—"}
                    tone={streak ? (streak.type === "win" ? "positive" : "negative") : ""}
                />
                <StatTile
                    label="Active since"
                    value={summary.first_bet_time ? formatDate(summary.first_bet_time) : "—"}
                    sub={`${plural(summary.sessions_count, "stream")}${summary.last_bet_time ? ` · last ${formatDate(summary.last_bet_time)}` : ""}`}
                />
            </div>

            {stats.styles.length > 0 && (
                <section className="us-section">
                    <h4 className="us-section__title">Gambling style</h4>
                    <ul className="us-styles">
                        {stats.styles.map((style, index) => (
                            <li key={style.id} className={`us-style us-style--${style.tone}${index === 0 ? " us-style--headline" : ""}`}>
                                <span className="us-style__icon" aria-hidden="true">{style.icon}</span>
                                <div>
                                    <p className="us-style__label">{style.label}</p>
                                    <p className="us-style__description">{style.description}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {stats.achievements.length > 0 && (
                <AchievementsSection achievements={stats.achievements} />
            )}

            <section className="us-section">
                <h4 className="us-section__title">Latest roulettes</h4>
                {stats.recent_predictions.length === 0 ? (
                    <p className="us-empty">No roulettes yet.</p>
                ) : (
                    <ul className="us-bets">
                        {stats.recent_predictions.map((bet) => (
                            <li key={bet.prediction_id}>
                                <button type="button" className="us-bet" onClick={() => onOpenPrediction(bet)}>
                                    <span className="us-bet__main">
                                        <span className="us-bet__title">{bet.prediction_title}</span>
                                        <span className="us-bet__date">
                                            {parseDateToLocaleStringShort(new Date(bet.prediction_start_time))}
                                        </span>
                                    </span>
                                    <span className={`us-bet__option${bet.won ? " us-bet__option--won" : ""}`} title={bet.option_title}>
                                        {bet.option_title}
                                    </span>
                                    <span className="us-bet__amount">Bet {formatNumber(bet.bet_amount)}</span>
                                    <span className={`us-bet__net ${netClassName(bet.net_change)}`}>{formatNet(bet.net_change)}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

function StatTile({ label, value, sub, tone = "" }: { label: string; value: string; sub?: string; tone?: string }) {
    return (
        <div className="us-tile">
            <span className="us-tile__label">{label}</span>
            <span className={`us-tile__value ${tone}`}>{value}</span>
            {sub && <span className="us-tile__sub">{sub}</span>}
        </div>
    );
}

function BetTile({ label, bet, onOpenPrediction }: { label: string; bet: UserBetEntry | null; onOpenPrediction: (prediction: PredictionEntry) => void }) {
    if (!bet) {
        return <StatTile label={label} value="—" />;
    }

    return (
        <button type="button" className="us-tile us-tile--link" onClick={() => onOpenPrediction(bet)} title={`Open ${bet.prediction_title}`}>
            <span className="us-tile__label">{label}</span>
            <span className={`us-tile__value ${netClassName(bet.net_change)}`}>{formatNet(bet.net_change)}</span>
            <span className="us-tile__sub us-tile__sub--ellipsis">{bet.prediction_title}</span>
        </button>
    );
}

function sortEarned(a: Achievement, b: Achievement): number {
    return TIER_ORDER[b.tier] - TIER_ORDER[a.tier] || a.rarity - b.rarity;
}

function progressRatio(achievement: Achievement): number {
    const { progress } = achievement;
    return progress && progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0;
}

function sortLocked(a: Achievement, b: Achievement): number {
    // Visible ones before secrets, closest to unlocking first, then the shinier tiers.
    return Number(a.secret) - Number(b.secret)
        || progressRatio(b) - progressRatio(a)
        || TIER_ORDER[b.tier] - TIER_ORDER[a.tier];
}

function AchievementsSection({ achievements }: { achievements: Achievement[] }) {
    const earned = achievements.filter((a) => a.earned).sort(sortEarned);
    const locked = achievements.filter((a) => !a.earned).sort(sortLocked);
    // With nothing unlocked yet the locked list is all there is, so show it straight away.
    const [showLocked, setShowLocked] = useState(earned.length === 0);

    return (
        <section className="us-section">
            <div className="us-section__header">
                <h4 className="us-section__title">Achievements</h4>
                <span className="us-section__count">
                    {earned.length} / {achievements.length} unlocked
                </span>
            </div>

            {earned.length === 0 && !showLocked && <p className="us-empty">Nothing unlocked yet.</p>}

            <div className="us-badges">
                {earned.map((achievement) => (
                    <AchievementBadge key={achievement.id} achievement={achievement} />
                ))}
                {showLocked && locked.map((achievement) => (
                    <AchievementBadge key={achievement.id} achievement={achievement} />
                ))}
            </div>

            {locked.length > 0 && (
                <button type="button" className="btn-ghost us-locked-toggle" aria-expanded={showLocked} onClick={() => setShowLocked((prev) => !prev)}>
                    {showLocked ? "Hide locked" : `Show locked (${locked.length})`}
                </button>
            )}
        </section>
    );
}

function AchievementBadge({ achievement }: { achievement: Achievement }) {
    const hidden = achievement.secret && !achievement.earned;
    const { progress } = achievement;
    const showProgress = !achievement.earned && progress !== null && !hidden;

    return (
        <div className={`us-badge us-badge--${achievement.tier}${achievement.earned ? "" : " us-badge--locked"}`}>
            <span className="us-badge__icon" aria-hidden="true">{hidden ? "🔒" : achievement.icon}</span>
            <div className="us-badge__text">
                <div className="us-badge__top">
                    <span className="us-badge__name">{hidden ? "???" : achievement.name}</span>
                    <span className="us-badge__tier">{achievement.tier}</span>
                </div>
                <p className="us-badge__description">{hidden ? "???" : achievement.description}</p>
                {!hidden && <p className="us-badge__flavor">{achievement.flavor}</p>}

                {showProgress && (
                    <div className="us-progress" title={`${progress.current} / ${progress.target}`}>
                        <div className="us-progress__bar">
                            <div className="us-progress__fill" style={{ width: `${progressRatio(achievement) * 100}%` }} />
                        </div>
                        <span className="us-progress__label">
                            {formatNumber(progress.current)} / {formatNumber(progress.target)}
                        </span>
                    </div>
                )}

                <p className="us-badge__meta">
                    <span>{formatRarity(achievement.rarity)}</span>
                    {achievement.earned && achievement.earned_at && <span>Earned {formatDate(achievement.earned_at)}</span>}
                </p>
            </div>
        </div>
    );
}
