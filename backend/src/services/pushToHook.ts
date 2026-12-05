import { sendOrQueue } from "../routes/wsServer.js";
import { TwitchPredictionEndEvent } from "../types/events.js";
import { HookData } from "../types/hookData.js";
import { getTotalPredictionResults } from "./cache.js";
import { getResultsMessage, getUserSession } from "./db_queries.js";

export async function handlePredictionEndPush(endEvent: TwitchPredictionEndEvent) {
  // Change to endEvent.event.broadcaster_user_id if need to support other broadcasters in the future
  const sessionId = await getUserSession(process.env.TOKKI_USER_ID!);

  if (!sessionId) {
    console.error("No active session found for broadcaster:", endEvent.event.broadcaster_user_id);
    return;
  }

  const totalResults = await getTotalPredictionResults(endEvent);

  // The message is optional decoration: a failure (e.g. the table not created yet) must not block the results.
  const resultsMessage = await getResultsMessage().catch(err => {
    console.error("Failed to load results message:", err);
    return null;
  });

  const payload: Payload = {
    type: "results-ready",
    data: { ...totalResults, results_message: resultsMessage },
  };

  await pushToSession(sessionId, payload);
}

async function pushToSession(sessionId: string, payload: Payload) {
  const delivered = sendOrQueue(sessionId, JSON.stringify(payload));

  if (!delivered) {
    console.log("Websocket not open for session, queued results:", sessionId);
  }
}

type Payload = {
  type: string;
  data: HookData | null;
}