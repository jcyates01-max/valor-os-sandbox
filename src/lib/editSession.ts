// Tracks which jobs (estimate versions) were BORN in the current editing
// session — either created by the initial build flow or produced by a
// copy-on-write fork.
//
// Copy-on-write rule: the first actual change to a version that was NOT born
// in this session forks a new minor. Every later change in the same session
// lands on that same (session-owned) version. A session that changes nothing
// creates nothing, because nothing calls into the forker.
//
// A "session" starts when the estimator layout mounts (page load / entering
// the builder) and ends when it unmounts.

const owned = new Map<string, string>(); // estimateId -> jobId owned this session

export function resetEditSession(): void {
  owned.clear();
}

export function claimSessionJob(estimateId: string, jobId: string): void {
  owned.set(estimateId, jobId);
}

export function ownsSessionJob(estimateId: string, jobId: string): boolean {
  return owned.get(estimateId) === jobId;
}
