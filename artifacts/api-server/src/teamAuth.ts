import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";

// One shared team password (TEAM_PASSWORD) guards the whole API. Signing in
// sets a signed cookie; changing TEAM_PASSWORD signs everyone out.

export const TEAM_COOKIE = "manetta_team";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 30;

const sha256 = (value: string) => createHash("sha256").update(value).digest();

function signature(expires: number, password: string): string {
  return createHmac("sha256", sha256(`manetta-team:${password}`)).update(String(expires)).digest("base64url");
}

export function makeTeamToken(password: string, now = Date.now()): string {
  const expires = now + MAX_AGE_MS;
  return `${expires}.${signature(expires, password)}`;
}

export function isValidTeamToken(token: unknown, password: string | undefined, now = Date.now()): boolean {
  if (typeof token !== "string" || !password) return false;
  const [expiresText, given] = token.split(".");
  const expires = Number(expiresText);
  if (!given || !Number.isSafeInteger(expires) || expires <= now) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(signature(expires, password));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** GET status, POST login and POST logout, mounted at /api/auth. */
export function teamAuthRouter(): Router {
  const router = Router();
  // Wrong guesses across all callers; past the cap, sign-in pauses until the window ends.
  let failures = 0;
  let windowStart = Date.now();

  router.get("/status", (req, res) => {
    res.json({ signedIn: isValidTeamToken(req.cookies?.[TEAM_COOKIE], process.env.TEAM_PASSWORD) });
  });

  router.post("/login", (req, res) => {
    const password = process.env.TEAM_PASSWORD;
    if (!password) {
      return res.status(503).json({ error: "Sign-in isn't set up yet: TEAM_PASSWORD is missing on the server." });
    }
    if (Date.now() - windowStart > FAILURE_WINDOW_MS) {
      failures = 0;
      windowStart = Date.now();
    }
    if (failures >= MAX_FAILURES) {
      return res.status(429).json({ error: "Too many wrong passwords. Try again in 10 minutes." });
    }
    const given = typeof req.body?.password === "string" ? req.body.password : "";
    if (!timingSafeEqual(sha256(given), sha256(password))) {
      failures += 1;
      return res.status(401).json({ error: "That password isn't right." });
    }
    res.cookie(TEAM_COOKIE, makeTeamToken(password), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: MAX_AGE_MS,
      path: "/",
    });
    return res.json({ signedIn: true });
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(TEAM_COOKIE, { path: "/" });
    res.json({ signedIn: false });
  });

  return router;
}

/** Every /api route mounted after this needs a valid team cookie. */
export function requireTeam(req: Request, res: Response, next: NextFunction): void {
  if (isValidTeamToken(req.cookies?.[TEAM_COOKIE], process.env.TEAM_PASSWORD)) return next();
  res.status(401).json({ error: "Sign in with the team password." });
}
