// The long jobs the Shoot pages start (sorting footage, making the block's
// videos): one at a time for a block, running in this process, with what they
// say kept so the page can show progress and the person can carry on with
// something else. A finished job stays readable until the next one starts.
const LINES = 40;

export function createShootJobs() {
  const jobs = new Map();
  return {
    /** Start run(log) for a block unless one is running. → the job as get() gives it */
    start(block, kind, run) {
      const current = jobs.get(block);
      if (current?.running) return this.get(block);
      const job = { kind, running: true, started: new Date().toISOString(), finished: null, lines: [], result: null, error: null };
      jobs.set(block, job);
      const log = (line) => { job.lines.push(String(line).slice(0, 300)); if (job.lines.length > LINES) job.lines.shift(); };
      Promise.resolve().then(() => run(log)).then((result) => { job.result = result ?? null; }, (error) => { job.error = String(error?.message ?? error).split("\n").slice(0, 12).join("\n"); }).finally(() => { job.running = false; job.finished = new Date().toISOString(); });
      return this.get(block);
    },
    /** → {kind, running, started, finished, lines, result, error} | null */
    get(block) {
      const job = jobs.get(block);
      return job ? { ...job, lines: [...job.lines] } : null;
    }
  };
}
