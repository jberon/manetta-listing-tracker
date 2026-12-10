import test from "node:test";
import assert from "node:assert/strict";
import {
  currentDailyWindowStart,
  nextDailyRunAt,
  runIndependentDailyWorkloads,
  startPeriodicWork,
} from "./dailySchedule";

test("daily refresh follows New York daylight time in summer", () => {
  const now = new Date("2026-07-15T14:00:00.000Z");
  assert.equal(new Date(currentDailyWindowStart(now)).toISOString(), "2026-07-15T09:30:00.000Z");
  assert.equal(new Date(nextDailyRunAt(now)).toISOString(), "2026-07-16T09:30:00.000Z");
});

test("daily refresh follows New York standard time in winter", () => {
  const now = new Date("2026-01-15T14:00:00.000Z");
  assert.equal(new Date(currentDailyWindowStart(now)).toISOString(), "2026-01-15T10:30:00.000Z");
  assert.equal(new Date(nextDailyRunAt(now)).toISOString(), "2026-01-16T10:30:00.000Z");
});

test("pre-run catch-up window uses the previous New York calendar day", () => {
  const now = new Date("2026-03-09T08:00:00.000Z");
  assert.equal(new Date(currentDailyWindowStart(now)).toISOString(), "2026-03-08T09:30:00.000Z");
  assert.equal(new Date(nextDailyRunAt(now)).toISOString(), "2026-03-09T09:30:00.000Z");
});

test("buyer daily work starts even while residential work is blocked", async () => {
  let releaseResidential!: () => void;
  const residentialBlocked = new Promise<void>(resolve => { releaseResidential = resolve; });
  let buyerStarted = false;
  const work = runIndependentDailyWorkloads(
    async () => { await residentialBlocked; },
    async () => { buyerStarted = true; },
  );
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(buyerStarted, true);
  releaseResidential();
  await work;
});

test("buyer daily work runs when residential freshness skips its refresh", async () => {
  let buyerRuns = 0;
  const outcomes = await runIndependentDailyWorkloads(
    async () => "already_fresh",
    async () => { buyerRuns++; },
  );
  assert.equal(buyerRuns, 1);
  assert.deepEqual(outcomes.map(outcome => outcome.status), ["fulfilled", "fulfilled"]);
});

test("periodic buyer wake-up retries without overlapping work", async () => {
  let calls = 0;
  let releaseFirst!: () => void;
  const firstBlocked = new Promise<void>(resolve => { releaseFirst = resolve; });
  const timer = startPeriodicWork(async () => {
    calls++;
    if (calls === 1) await firstBlocked;
  }, 10);
  try {
    await new Promise(resolve => setTimeout(resolve, 35));
    assert.equal(calls, 1);
    releaseFirst();
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(calls >= 2);
  } finally {
    clearInterval(timer);
  }
});