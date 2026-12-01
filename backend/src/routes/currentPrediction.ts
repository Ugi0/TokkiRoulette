import { IncomingMessage, ServerResponse } from "http";
import { getCurrentPrediction } from "../services/db_queries.js";
import { isFinalPrediction } from "../utils/finalPrediction.js";
import sendJson from "../utils/sendJson.js";

export async function handleCurrentPredictionRoute(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "text/plain" });
    return res.end("Method Not Allowed");
  }

  const prediction = await getCurrentPrediction();

  return sendJson(res, 200, {
    id: prediction?.id ?? null,
    status: prediction?.status ?? null,
    final: prediction !== null && isFinalPrediction(prediction.title, prediction.options),
  });
}
