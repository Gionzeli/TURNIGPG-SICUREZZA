const ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Bounded dispatcher core for a future scheduled Cloud Function.
 * It deliberately has no scheduler/export side effects: production composition
 * must supply authenticated account enumeration and invoke this from a
 * separately reviewed trigger.
 */
export function createGoogleCalendarOutboxDispatcher({ outbox, worker, maxBatchSize = 25 }) {
  if (!outbox || typeof outbox.listDueJobs !== "function" ||
      !worker || typeof worker.process !== "function" ||
      !Number.isSafeInteger(maxBatchSize) || maxBatchSize < 1 || maxBatchSize > 100) {
    throw new TypeError("Google Calendar dispatcher dependencies or batch bound are invalid.");
  }

  return Object.freeze({
    async dispatchAccount({ accountId, limit = maxBatchSize }) {
      if (!ID.test(accountId ?? "") || !Number.isSafeInteger(limit) ||
          limit < 1 || limit > maxBatchSize) {
        const error = new Error("Google Calendar dispatch selector is invalid.");
        error.code = "invalid-argument";
        throw error;
      }

      const jobIds = await outbox.listDueJobs({ accountId, limit });
      if (!Array.isArray(jobIds) || jobIds.length > limit ||
          jobIds.some(id => typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) ||
          new Set(jobIds).size !== jobIds.length) {
        const error = new Error("Google Calendar due-job scan returned an invalid batch.");
        error.code = "failed-precondition";
        throw error;
      }

      const results = [];
      for (const jobId of jobIds) {
        // Sequential processing bounds provider concurrency and memory usage.
        results.push(await worker.process({ accountId, jobId }));
      }
      return Object.freeze({
        scanned: jobIds.length,
        processed: results.length,
        synced: results.filter(result => result?.status === "synced").length,
        retried: results.filter(result => result?.status === "retry").length,
        dead: results.filter(result => result?.status === "dead").length,
        superseded: results.filter(result => result?.status === "superseded").length,
        results: Object.freeze(results)
      });
    }
  });
}
