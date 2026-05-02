import { Router } from "express";
import { db } from "@workspace/db";
import { scrapeJobsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { runScrapeJob } from "../lib/flippa-scraper";
import {
  getActiveScheduledJobId,
  setActiveScheduledJobId,
  getNextRunTime,
} from "../lib/scheduler";

const router = Router();

let manualJobId: number | null = null;

function isAnyJobActive() {
  return manualJobId !== null || getActiveScheduledJobId() !== null;
}

router.post("/scrape", async (req, res) => {
  if (isAnyJobActive()) {
    const activeId = manualJobId ?? getActiveScheduledJobId();
    if (activeId !== null) {
      const [activeJob] = await db
        .select()
        .from(scrapeJobsTable)
        .where(eq(scrapeJobsTable.id, activeId))
        .limit(1);

      if (
        activeJob &&
        (activeJob.status === "running" || activeJob.status === "pending")
      ) {
        res.status(409).json({ error: "A scrape job is already running" });
        return;
      }
    }
    manualJobId = null;
    setActiveScheduledJobId(null);
  }

  const maxPages =
    typeof req.body?.maxPages === "number" ? req.body.maxPages : 5;
  const category =
    typeof req.body?.category === "string" ? req.body.category : undefined;

  try {
    const [job] = await db
      .insert(scrapeJobsTable)
      .values({ status: "pending" })
      .returning();

    manualJobId = job.id;
    res.json(serializeJob(job));

    setImmediate(() => {
      runScrapeJob(job.id, maxPages, category)
        .then(() => {
          manualJobId = null;
        })
        .catch(() => {
          manualJobId = null;
        });
    });
  } catch (err) {
    req.log.error({ err }, "Failed to create scrape job");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/scrape/status", async (req, res) => {
  try {
    const [job] = await db
      .select()
      .from(scrapeJobsTable)
      .orderBy(desc(scrapeJobsTable.id))
      .limit(1);

    if (!job) {
      res.status(404).json({ error: "No scrape jobs found" });
      return;
    }

    res.json(serializeJob(job));
  } catch (err) {
    req.log.error({ err }, "Failed to get scrape status");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/scrape/schedule", (_req, res) => {
  res.json({
    intervalHours: 8,
    nextRunAt: getNextRunTime().toISOString(),
  });
});

function serializeJob(job: typeof scrapeJobsTable.$inferSelect) {
  return {
    id: job.id,
    status: job.status,
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    listingsFound: job.listingsFound,
    listingsNew: job.listingsNew,
    error: job.error,
  };
}

export default router;
