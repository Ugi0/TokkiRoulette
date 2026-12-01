import { TWITCH_MOCK } from "./services/devMode.js";
import http, { IncomingMessage, ServerResponse } from "node:http";
import { URL } from "node:url";
import sendJson from "./utils/sendJson.js";
import authRoutes from "./routes/auth.js";
import webhookRoutes from "./routes/twitchWebhooks.js";
import spinResult from "./routes/spinResult.js";
import debugRoutes from "./routes/debug.js";
import { initWebSocketServer } from "./routes/wsServer.js";
import { handleResourcesRoute } from "./routes/resources.js";
import statsRoutes from "./routes/stats.js";
import { handleQuotesRoute } from "./routes/quotes.js";
import devRoutes from "./routes/dev.js";
import { handleCurrentPredictionRoute } from "./routes/currentPrediction.js";

const PORT = Number(process.env.PORT) || 8080;

const server = http.createServer(
  async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (!req.url || !req.headers.host) {
        return sendJson(res, 400, { error: "Bad request" });
      }

      const url = new URL(req.url, `http://${req.headers.host}`);

      // CORS preflight
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        return res.end();
      }


      if (!url.pathname.startsWith("/api")) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not Found");
      }

      url.pathname = url.pathname.slice(4) || "/";

      if (url.pathname === "/healthz") {
        return sendJson(res, 200, { ok: true });
      }

      if (url.pathname.startsWith("/auth")) {
        return await authRoutes(req, res, url);
      }

      if (TWITCH_MOCK && (url.pathname === "/dev" || url.pathname.startsWith("/dev/"))) {
        return await devRoutes(req, res, url);
      }

      if (url.pathname.startsWith("/debug")) {
        return await debugRoutes(req, res, url);
      }

      if (url.pathname.startsWith("/webhooks")) {
        return await webhookRoutes(req, res, url);
      }

      if (url.pathname.startsWith("/spin-result")) {
        return await spinResult(req, res, url);
      }

      if (url.pathname.startsWith("/analytics")) {
        return await statsRoutes(req, res, url);
      }

      if (url.pathname.startsWith("/resources")) {
        return await handleResourcesRoute(req, res, url);
      }

      if (url.pathname === "/prediction/current") {
        return await handleCurrentPredictionRoute(req, res);
      }

      if (url.pathname === "/quote") {
        return await handleQuotesRoute(req, res, url);
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Internal server error" });
    }
  }
);

initWebSocketServer(server);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  if (TWITCH_MOCK) {
    console.log("TWITCH_MOCK is on: Twitch is simulated. Control panel: http://localhost/api/dev");
  }
});

