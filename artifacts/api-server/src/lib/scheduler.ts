import { db } from "@workspace/db";
import { scrapeJobsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { logger } from "./logger";
import { runScrapeJob } from "./flippa-scraper";

const INTERVAL_MS = 8 * 60 * 60 * 1000; // 8 hours
const DEFAULT_MAX_PAGES = 10;

let schedulerTimer: ReturnType<typeof setTimeout> | null = null;
let activeJobId: number | null = null;

export function getActiveScheduledJobId() {
  return activeJobId;
}

export function setActiveScheduledJobId(id: number | null) {
  activeJobId = id;
}

async function isJobRunning(): Promise<boolean> {
  if (activeJobId === null) return false;
  const [job] = await db
    .select({ status: scrapeJobsTable.status })
    .from(scrapeJobsTable)
    .where(eq(scrapeJobsTable.id, activeJobId))
    .limit(1);
  return job?.status === "running" || job?.status === "pending";
}

async function runScheduledScrape() {
  if (await isJobRunning()) {
    logger.info("Scheduler: scrape already in progress, skipping");
    return;
  }

  logger.info("Scheduler: starting scheduled scrape");

  try {
    const [job] = await db
      .insert(scrapeJobsTable)
      .values({ status: "pending" })
      .returning();

    activeJobId = job.id;

    runScrapeJob(job.id, DEFAULT_MAX_PAGES)
      .then(() => {
        activeJobId = null;
        logger.info({ jobId: job.id }, "Scheduler: scrape completed");
      })
      .catch((err: unknown) => {
        activeJobId = null;
        logger.error({ jobId: job.id, err: (err as Error).message }, "Scheduler: scrape failed");
      });
  } catch (err) {
    logger.error({ err: (err as Error).message }, "Scheduler: failed to create scrape job");
  }
}

function scheduleNext() {
  schedulerTimer = setTimeout(async () => {
    await runScheduledScrape();
    scheduleNext();
  }, INTERVAL_MS);
}

export function startScheduler() {
  logger.info({ intervalHours: INTERVAL_MS / 3600000 }, "Scheduler: starting, first run in 8 hours");
  scheduleNext();
}

export function stopScheduler() {
  if (schedulerTimer !== null) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
    logger.info("Scheduler: stopped");
  }
}

export function getNextRunTime(): Date {
  return new Date(Date.now() + INTERVAL_MS);
}
