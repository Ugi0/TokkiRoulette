export const StatsInterval = {
    CURRENT_MONTH: { queryParam: "CURRENT_MONTH" },
    LAST_MONTH: { queryParam: "LAST_MONTH" },
    LAST_3_MONTHS: { queryParam: "LAST_3_MONTHS" },
    LAST_6_MONTHS: { queryParam: "LAST_6_MONTHS" },
    LAST_12_MONTHS: { queryParam: "LAST_12_MONTHS" },
    ALL_TIME: { queryParam: "ALL_TIME" },
    RECENT: { queryParam: "RECENT" },
} as const;

export type StatsInterval =
    (typeof StatsInterval)[keyof typeof StatsInterval]["queryParam"];

export type LeaderboardEntry = {
    user_id: number;
    user_name: string;
    profile_image_url?: string | null;
    chat_color?: string | null;
    bet_amount?: number | string;
    total_net: number | string;
    predictions_count: number | string;
};

export type SingleEntry = {
    user_id: number;
    user_name: string;
    profile_image_url?: string | null;
    chat_color?: string | null;
    prediction_id: string;
    bet_amount: number;
    won_amount: number | null;
    net_change?: number | string;
    bet_time?: string;
};

export type Analytics = {
    leaderboardEntries: {
        topWinners: LeaderboardEntry[];
        topLosers: LeaderboardEntry[];
    }
    singleEntries: {
        topProfit: SingleEntry[];
        topLost: SingleEntry[];
    },
    interval: StatsInterval;
    winRatios: {
        highest: WinRatioEntry[];
        lowest: WinRatioEntry[];
    };
    predictions: PredictionEntry[];
};

export type PredictionEntry = {
    prediction_id: string;
    prediction_start_time: string;
    prediction_title: string;
};

export type WinRatioEntry = {
    user_id: number;
    user_name: string;
    profile_image_url?: string | null;
    win_percentage: number;
    total_predictions: number;
    won_predictions: number;
}

export type PredictionDetails = {
    prediction_id: string;
    prediction_title: string;
    prediction_start_time: string;
    options: {
        title: string;
        won: boolean;
        votes: SingleEntry[];
    }[];
}

export type UserSearchResult = {
    user_id: number;
    user_name: string;
    profile_image_url: string | null;
    predictions_count: number;
};

export type PredictionRef = {
    prediction_id: string;
    prediction_title: string;
    prediction_start_time: string;
};

export type UserBetEntry = PredictionRef & {
    option_title: string;
    bet_amount: number;
    /** Profit when won, null when lost. */
    won_amount: number | null;
    /** won_amount, or -bet_amount when lost. */
    net_change: number;
    won: boolean;
};

export type AchievementTier = "bronze" | "silver" | "gold" | "legendary";

export type Achievement = {
    id: string;
    name: string;
    description: string;
    flavor: string;
    icon: string;
    tier: AchievementTier;
    /** When true and not earned, the name, description and flavor are hidden. */
    secret: boolean;
    earned: boolean;
    earned_at: string | null;
    progress: { current: number; target: number } | null;
    /** 0-100, % of players who have earned it. */
    rarity: number;
};

export type GamblingStyle = {
    id: string;
    label: string;
    description: string;
    icon: string;
    tone: "positive" | "negative" | "neutral";
};

export type UserProfileStats = {
    user_id: number;
    user_name: string;
    profile_image_url: string | null;
    summary: {
        total_predictions: number;
        wins: number;
        losses: number;
        /** 0-100 */
        win_rate: number;
        total_wagered: number;
        /** Sum of profits on wins. */
        total_won: number;
        /** Sum of bets lost (positive number). */
        total_lost: number;
        net: number;
        average_bet: number;
        biggest_win: UserBetEntry | null;
        biggest_loss: UserBetEntry | null;
        longest_win_streak: number;
        longest_loss_streak: number;
        current_streak: { type: "win" | "loss"; count: number } | null;
        first_bet_time: string | null;
        last_bet_time: string | null;
        /** Streams the user bet in. */
        sessions_count: number;
        /** 1 = highest net. */
        rank_by_net: number;
        players_count: number;
    };
    /** Ordered most relevant first. */
    styles: GamblingStyle[];
    /** All achievements, earned and locked. */
    achievements: Achievement[];
    /** Newest first, up to 20. */
    recent_predictions: UserBetEntry[];
    computed_at: string;
};
