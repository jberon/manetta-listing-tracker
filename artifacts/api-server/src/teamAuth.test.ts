import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import cookieParser from "cookie-parser";
import { isValidTeamToken, makeTeamToken, requireTeam, teamAuthRouter } from "./teamAuth";

// Same order as app.ts: public health check, then sign-in routes, then the gate.
async function startApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", teamAuthRouter());
  app.use("/api", requireTeam);
  app.delete("/api/notes/:id", (_req, res) => res.json({ deleted: true }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => server.close() };
}

const login = (base: string, password: string) =>
  fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });

test("tokens are tied to the password and expire", () => {
  const now = Date.now();
  const token = makeTeamToken("correct horse", now);
  assert.equal(isValidTeamToken(token, "correct horse", now), true);
  assert.equal(isValidTeamToken(token, "new password", now), false);
  assert.equal(isValidTeamToken(token, "correct horse", now + 31 * 24 * 60 * 60 * 1000), false);
  assert.equal(isValidTeamToken(`${token}x`, "correct horse", now), false);
  assert.equal(isValidTeamToken(token, undefined, now), false);
});

test("without TEAM_PASSWORD, sign-in is refused and the API stays closed", async (t) => {
  delete process.env.TEAM_PASSWORD;
  const { base, close } = await startApp();
  t.after(close);
  assert.equal((await login(base, "anything")).status, 503);
  assert.equal((await fetch(`${base}/api/notes/1`, { method: "DELETE" })).status, 401);
  assert.equal((await fetch(`${base}/api/healthz`)).status, 200);
});

test("the team password unlocks the API and logout locks it again", async (t) => {
  process.env.TEAM_PASSWORD = "correct horse battery staple";
  t.after(() => delete process.env.TEAM_PASSWORD);
  const { base, close } = await startApp();
  t.after(close);

  assert.equal((await fetch(`${base}/api/notes/1`, { method: "DELETE" })).status, 401);
  assert.equal((await login(base, "wrong")).status, 401);

  const ok = await login(base, "correct horse battery staple");
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.match(cookie, /^manetta_team=/);
  assert.match(ok.headers.get("set-cookie") ?? "", /HttpOnly/i);

  const status = await fetch(`${base}/api/auth/status`, { headers: { cookie } });
  assert.deepEqual(await status.json(), { signedIn: true });
  assert.equal((await fetch(`${base}/api/notes/1`, { method: "DELETE", headers: { cookie } })).status, 200);

  process.env.TEAM_PASSWORD = "a different password";
  assert.equal((await fetch(`${base}/api/notes/1`, { method: "DELETE", headers: { cookie } })).status, 401);
});

test("repeated wrong passwords pause sign-in", async (t) => {
  process.env.TEAM_PASSWORD = "correct horse battery staple";
  t.after(() => delete process.env.TEAM_PASSWORD);
  const { base, close } = await startApp();
  t.after(close);
  for (let i = 0; i < 30; i++) await login(base, `guess ${i}`);
  assert.equal((await login(base, "correct horse battery staple")).status, 429);
});
