import "./RouletteAnalyticsPage.css";
import Footer from "../components/Footer";
import RouletteAnalytics from "../components/StatisticsComponents/RouletteAnalytics.tsx";
import SiteHeader from "../components/SiteHeader";
import IntervalMenu from "../components/StatisticsComponents/IntervalMenu.tsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StatsInterval, type Analytics, type PredictionEntry } from "../types/analytics.ts";
import PredictionDetails from "../components/StatisticsComponents/PredictionDetailsView.tsx";
import UserStatsDialog, { type CachedUserStats } from "../components/StatisticsComponents/UserStatsDialog.tsx";
import UserSearch from "../components/StatisticsComponents/UserSearch.tsx";
import { loadIndividual, loadIntervals } from "../utils/statisticsQueries.ts";
import { ProfileProvider } from "../components/Profiles/ProfileProvider.tsx";
import { UserStatsContext, type UserStatsContextValue } from "../components/Profiles/UserStatsContext.ts";

/** An open dialog. Only the top of the stack is shown; closing it reveals the one below. */
type DialogEntry =
    | { key: number; kind: "prediction"; prediction: PredictionEntry }
    | { key: number; kind: "user"; userId: string; fallbackName?: string; fallbackImage?: string | null };

let nextDialogKey = 0;

export default function RouletteAnalyticsPage() {
    const [interval, setInterval] = useState<StatsInterval>(StatsInterval.CURRENT_MONTH.queryParam);
    const [availableIntervals, setAvailableIntervals] = useState<StatsInterval[]>([]);
    const [analytics, setAnalytics] = useState<Analytics | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [dialogs, setDialogs] = useState<DialogEntry[]>([]);
    // Recently loaded user stats, so going back to a user dialog doesn't refetch.
    const [userStatsCache] = useState(() => new Map<string, CachedUserStats>());

    useEffect(() => {
        loadIntervals(setAvailableIntervals);
        loadIndividual({ setLoading, setError, setAnalytics, interval });
    }, [interval]);

    const openPrediction = useCallback((prediction: PredictionEntry) => {
        setDialogs((stack) => {
            const top = stack.at(-1);
            if (top?.kind === "prediction" && top.prediction.prediction_id === prediction.prediction_id) return stack;
            return [...stack, { key: nextDialogKey++, kind: "prediction", prediction }];
        });
    }, []);

    const openUser = useCallback((userId: string | number, fallbackName?: string, fallbackImage?: string | null) => {
        const id = String(userId);
        setDialogs((stack) => {
            const top = stack.at(-1);
            if (top?.kind === "user" && top.userId === id) return stack;
            return [...stack, { key: nextDialogKey++, kind: "user", userId: id, fallbackName, fallbackImage }];
        });
    }, []);

    const closeTopDialog = useCallback(() => {
        setDialogs((stack) => stack.slice(0, -1));
    }, []);

    const userStats = useMemo<UserStatsContextValue>(
        () => ({ available: true, openUser, openPrediction }),
        [openUser, openPrediction]
    );

    const topDialog = dialogs.at(-1);

    return (
        <ProfileProvider>
        <UserStatsContext.Provider value={userStats}>
        <div className="page-root">
            {topDialog?.kind === "prediction" && (
                <PredictionDetails key={topDialog.key} prediction={topDialog.prediction} onClose={closeTopDialog} />
            )}
            {topDialog?.kind === "user" && (
                <UserStatsDialog
                    key={topDialog.key}
                    userId={topDialog.userId}
                    fallbackName={topDialog.fallbackName}
                    fallbackImage={topDialog.fallbackImage}
                    cache={userStatsCache}
                    onOpenPrediction={openPrediction}
                    onClose={closeTopDialog}
                />
            )}
            <SiteHeader titleExtra="Analytics" />

            <main className="roulette-stats-page">
                <div className="analytics-toolbar">
                    <div className="analytics-toolbar__titles">
                        <h1>Prediction analytics</h1>
                        <p>Who's winning, who's losing, and who should probably stop.</p>
                    </div>
                    <div className="analytics-toolbar__controls">
                        <UserSearch />
                        <IntervalMenu
                            value={interval}
                            options={availableIntervals}
                            onChange={setInterval}
                        />
                    </div>
                </div>

                {error ? (
                    <div className="state-message state-message--error" role="alert">
                        <p>Couldn't load analytics: {error}</p>
                        <button type="button" className="btn-ghost" onClick={() => loadIndividual({ setLoading, setError, setAnalytics, interval })}>
                            Try again
                        </button>
                    </div>
                ) : loading || !analytics ? (
                    <div className="state-message" aria-busy="true">
                        <div className="spinner" />
                        <p>Crunching the numbers…</p>
                    </div>
                ) : (
                    <RouletteAnalytics analytics={analytics} onSelectPrediction={openPrediction} />
                )}
            </main>
            <Footer />
        </div>
        </UserStatsContext.Provider>
        </ProfileProvider>
    );
}
