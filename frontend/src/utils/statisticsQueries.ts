import type { Analytics, PredictionDetails, StatsInterval, UserProfileStats, UserSearchResult } from "../types/analytics";

const endpoint = "/api/analytics/data";

export async function loadIntervals(setAvailableIntervals: React.Dispatch<React.SetStateAction<StatsInterval[]>>) {
    try {
        const response = await fetch("/api/analytics/intervals");
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        setAvailableIntervals(await response.json());
    } catch (err) {
        console.error("Failed to load intervals:", err);
    }
}

type loadIndividualProps = {
    setLoading: React.Dispatch<React.SetStateAction<boolean>>;
    setError: React.Dispatch<React.SetStateAction<string | null>>;
    setAnalytics: React.Dispatch<React.SetStateAction<Analytics | null>>;
    interval: StatsInterval;
}
    
export async function loadIndividual({ setLoading, setError, setAnalytics, interval }: loadIndividualProps) {
    try {
        setLoading(true);
        setError(null);

        const countParam = interval === "RECENT" ? "&limit=20" : "";
        const requestUrl = `${endpoint}?interval=${interval}${countParam}`;

        const response = await fetch(requestUrl, {
            credentials: "include",
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error ?? "Failed to load data;");
        }

        setAnalytics(data as Analytics | null);
    } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
        setLoading(false);
    }
}

export async function loadPredictionDetails(predictionId: string): Promise<PredictionDetails | null> {
    try {
        const response = await fetch(`/api/analytics/prediction/${encodeURIComponent(predictionId)}`);

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error ?? "Failed to load prediction details;");
        }

        return data as PredictionDetails | null;
    } catch (err) {
        console.error(err instanceof Error ? err.message : "Unknown error");
        return null;
    }
}

export async function searchUsers(query: string, signal?: AbortSignal): Promise<UserSearchResult[]> {
    const response = await fetch(`/api/analytics/users/search?q=${encodeURIComponent(query)}`, { signal });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data?.error ?? "Failed to search users;");
    }

    return (data ?? []) as UserSearchResult[];
}

export type UserStatsResult =
    | { status: "ready"; stats: UserProfileStats }
    | { status: "not-found" }
    | { status: "error"; message: string };

export async function loadUserStats(userId: string | number, signal?: AbortSignal): Promise<UserStatsResult> {
    try {
        const response = await fetch(`/api/analytics/users/${encodeURIComponent(String(userId))}`, { signal });

        if (response.status === 404) {
            return { status: "not-found" };
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data?.error ?? "Failed to load user stats;");
        }

        return { status: "ready", stats: data as UserProfileStats };
    } catch (err) {
        if (signal?.aborted) throw err;
        return { status: "error", message: err instanceof Error ? err.message : "Unknown error" };
    }
}
