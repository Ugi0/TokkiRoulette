import db from "./db.js";
import { RawBetRow, RawOptionRow, RawPredictionRow, RawUserStatsData } from "../types/userStats.js";

export async function loadUserStatsData(): Promise<RawUserStatsData> {
    const [bets, predictions, options] = await Promise.all([
        db.query<RawBetRow>(`
            SELECT
                r.prediction_id,
                r.user_id,
                par.user_name,
                par.profile_image_url,
                v.option_id,
                r.bet_amount,
                r.won_amount,
                r.result_time
            FROM results AS r
            JOIN votes AS v
                ON v.prediction_id = r.prediction_id
                AND v.user_id = r.user_id
            LEFT JOIN participants AS par
                ON par.user_id = r.user_id
            WHERE r.roulette_prediction = true;
        `),
        db.query<RawPredictionRow>(`
            SELECT p.id AS prediction_id, p.title, p.start_time
            FROM predictions AS p
            WHERE p.roulette_prediction = true;
        `),
        db.query<RawOptionRow>(`
            SELECT o.prediction_id, o.option_id, o.title
            FROM options AS o
            JOIN predictions AS p ON p.id = o.prediction_id
            WHERE p.roulette_prediction = true;
        `),
    ]);

    return { bets: bets.rows, predictions: predictions.rows, options: options.rows };
}
