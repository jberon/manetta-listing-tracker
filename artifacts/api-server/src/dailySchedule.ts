const NEW_YORK_TIME_ZONE = "America/New_York";

type CalendarDate = { year: number; month: number; day: number };

function newYorkParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NEW_YORK_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find(part => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

function addCalendarDays(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function newYorkWallTimeToUtc(
  date: CalendarDate,
  hour: number,
  minute: number,
): number {
  const desiredAsUtc = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let candidate = desiredAsUtc;
  // Reconcile the desired New York wall clock with the active UTC offset.
  // Iteration handles both EST and EDT without a hard-coded offset.
  for (let attempt = 0; attempt < 3; attempt++) {
    const represented = newYorkParts(new Date(candidate));
    const representedAsUtc = Date.UTC(
      represented.year,
      represented.month - 1,
      represented.day,
      represented.hour,
      represented.minute,
      represented.second,
    );
    candidate += desiredAsUtc - representedAsUtc;
  }
  return candidate;
}

export function currentDailyWindowStart(
  now = new Date(),
  hour = 5,
  minute = 30,
): number {
  const local = newYorkParts(now);
  const today = { year: local.year, month: local.month, day: local.day };
  const todayTarget = newYorkWallTimeToUtc(today, hour, minute);
  return now.getTime() >= todayTarget
    ? todayTarget
    : newYorkWallTimeToUtc(addCalendarDays(today, -1), hour, minute);
}

export function nextDailyRunAt(
  now = new Date(),
  hour = 5,
  minute = 30,
): number {
  const local = newYorkParts(now);
  const today = { year: local.year, month: local.month, day: local.day };
  const todayTarget = newYorkWallTimeToUtc(today, hour, minute);
  return now.getTime() < todayTarget
    ? todayTarget
    : newYorkWallTimeToUtc(addCalendarDays(today, 1), hour, minute);
}

export function runIndependentDailyWorkloads<T, U>(
  residential: () => Promise<T>,
  buyer: () => Promise<U>,
) {
  return Promise.allSettled([residential(), buyer()]);
}

export function startPeriodicWork(
  work: () => Promise<unknown>,
  intervalMs: number,
) {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void Promise.resolve()
      .then(work)
      .catch(() => undefined)
      .finally(() => { running = false; });
  }, intervalMs);
  timer.unref();
  return timer;
}