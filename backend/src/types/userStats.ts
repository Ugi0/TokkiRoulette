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
    /** Profit when the bet won, null when it lost. */
    won_amount: number | null;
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
    /** Name and description stay hidden until earned. */
    secret: boolean;
    earned: boolean;
    earned_at: string | null;
    progress: { current: number; target: number } | null;
    /** Percentage (0-100) of players who have earned it. */
    rarity: number;
};

export type GamblingStyle = {
    id: string;
    label: string;
    description: string;
    icon: string;
    tone: "positive" | "negative" | "neutral";
};

export type UserSummary = {
    total_predictions: number;
    wins: number;
    losses: number;
    win_rate: number;
    total_wagered: number;
    total_won: number;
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
    sessions_count: number;
    rank_by_net: number;
    players_count: number;
};

export type UserProfileStats = {
    user_id: number;
    user_name: string;
    profile_image_url: string | null;
    summary: UserSummary;
    styles: GamblingStyle[];
    achievements: Achievement[];
    recent_predictions: UserBetEntry[];
    computed_at: string;
};

export type RawBetRow = {
    prediction_id: string;
    user_id: number;
    user_name: string | null;
    profile_image_url: string | null;
    option_id: string;
    bet_amount: number;
    won_amount: number | null;
    result_time: Date | string;
};

export type RawPredictionRow = {
    prediction_id: string;
    title: string;
    start_time: Date | string;
};

export type RawOptionRow = {
    prediction_id: string;
    option_id: string;
    title: string;
};

export type RawUserStatsData = {
    bets: RawBetRow[];
    predictions: RawPredictionRow[];
    options: RawOptionRow[];
};
