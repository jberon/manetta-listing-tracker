import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { registerRoutes } from "./routes/routes";
import cookieParser from "cookie-parser";
import { requireTeam, teamAuthRouter } from "./teamAuth";

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(
  express.json({
    limit: "256kb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: false, limit: "64kb" }));

app.use(cookieParser());
app.use("/api", router); // health check stays public
app.use("/api/auth", teamAuthRouter());
app.use("/api", requireTeam); // every route below needs the team password
void registerRoutes(app);

export default app;
