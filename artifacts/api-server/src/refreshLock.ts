// Shared in-process lock to prevent overlapping refresh runs
// (e.g. manual refresh from multiple tabs, or manual + scheduled job).
let refreshInProgress = false;
let lastCompletedAt: string | null = null;

export function isRefreshInProgress(): boolean {
  return refreshInProgress;
}

/** ISO timestamp of the most recent completed refresh (this process), or null. */
export function getLastRefreshCompletedAt(): string | null {
  return lastCompletedAt;
}

/**
 * Attempt to acquire the refresh lock.
 * Returns true if acquired; false if a refresh is already running.
 */
export function tryAcquireRefreshLock(): boolean {
  if (refreshInProgress) {
    return false;
  }
  refreshInProgress = true;
  return true;
}

export function releaseRefreshLock(): void {
  refreshInProgress = false;
  lastCompletedAt = new Date().toISOString();
}
