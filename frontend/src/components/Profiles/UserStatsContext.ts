import { createContext, useContext } from "react";
import type { PredictionEntry } from "../../types/analytics";

export type UserStatsContextValue = {
    /** False outside the analytics page: avatars and names render as plain, non-clickable elements. */
    available: boolean;
    /** Opens the stats dialog for a user on top of any dialog already open. */
    openUser: (userId: string | number, fallbackName?: string, fallbackImage?: string | null) => void;
    /** Opens the details dialog for a prediction on top of any dialog already open. */
    openPrediction: (prediction: PredictionEntry) => void;
};

export const UserStatsContext = createContext<UserStatsContextValue>({
    available: false,
    openUser: () => {},
    openPrediction: () => {},
});

export function useUserStats() {
    return useContext(UserStatsContext);
}
