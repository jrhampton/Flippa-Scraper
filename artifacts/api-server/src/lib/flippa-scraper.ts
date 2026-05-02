import axios from "axios";
import * as cheerio from "cheerio";
import { db } from "@workspace/db";
import { listingsTable, scrapeJobsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { gunzipSync } from "zlib";
import puppeteer, { type Browser, type Page } from "puppeteer";
import os from "os";
import path from "path";

const SITEMAP_INDEX_URL =
  "http://flippa-filestore-production.s3.amazonaws.com/sitemaps/sitemap.xml.gz";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Resolve Chromium binary — Puppeteer installs it into ~/.cache/puppeteer
function findChromiumExec(): string | undefined {
  const cacheDir = path.join(os.homedir(), ".cache", "puppeteer");
  try {
    const { readdirSync } = require("fs");
    const chromeDir = path.join(cacheDir, "chrome");
    const builds = readdirSync(chromeDir) as string[];
    for (const build of builds.sort().reverse()) {
      const exec = path.join(
        chromeDir,
        build,
        "chrome-linux64",
        "chrome",
      );
      try {
        require("fs").accessSync(exec);
        return exec;
      } catch {
        // try next
      }
    }
  } catch {
    // not found
  }
  return undefined;
}

async function launchBrowser(): Promise<Browser> {
  const executablePath = findChromiumExec();
  logger.info({ executablePath }, "Launching Puppeteer browser");
  return puppeteer.launch({
    headless: true,
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-first-run",
      "--no-zygote",
      "--single-process",
      "--disable-extensions",
    ],
  });
}

async function fetchGzippedXml(url: string): Promise<string> {
  const response = await axios.get<Buffer>(url, {
    responseType: "arraybuffer",
    timeout: 30000,
    headers: { "User-Agent": USER_AGENT },
  });
  const buf = Buffer.from(response.data);
  try {
    return gunzipSync(buf).toString("utf-8");
  } catch {
    return buf.toString("utf-8");
  }
}

interface SubSitemap {
  url: string;
  lastmod: string;
}

async function getSitemapIndex(): Promise<SubSitemap[]> {
  const xml = await fetchGzippedXml(SITEMAP_INDEX_URL);
  const $ = cheerio.load(xml, { xmlMode: true });
  const sitemaps: SubSitemap[] = [];
  $("sitemap").each((_, el) => {
    const url = $("loc", el).first().text().trim();
    const lastmod = $("lastmod", el).first().text().trim();
    if (url) sitemaps.push({ url, lastmod });
  });
  return sitemaps;
}

async function getListingIdsFromSitemap(sitemapUrl: string): Promise<string[]> {
  const xml = await fetchGzippedXml(sitemapUrl);
  const $ = cheerio.load(xml, { xmlMode: true });
  const ids: string[] = [];
  $("url loc").each((_, el) => {
    const href = $(el).text().trim();
    const match = href.match(/flippa\.com\/(\d+)/);
    if (match) ids.push(match[1]);
  });
  return ids;
}

function parseAmount(str: string | null | undefined): string | null {
  if (!str) return null;
  const cleaned = str.replace(/[,$\s/moa-zA-Z]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : String(num);
}

interface ParsedListing {
  flippaId: string;
  title: string;
  url: string;
  listingUrl: string;
  askingPrice: string | null;
  category: string | null;
  listingType: string | null;
  monthlyRevenue: string | null;
  monthlyProfit: string | null;
  monthlyPageviews: string | null;
  monetization: string | null;
  description: string | null;
  imageUrl: string | null;
  businessAge: string | null;
  listedAt: string | null;
}

function parseHtml(html: string, listingId: string, finalUrl: string): ParsedListing | null {
  const $ = cheerio.load(html);

  // Parse JSON-LD structured data
  let jsonLdData: Record<string, unknown> | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (jsonLdData) return;
    try {
      const parsed = JSON.parse($(el).html() ?? "");
      const graph = parsed?.["@graph"] as Array<Record<string, unknown>>;
      if (graph) {
        const product = graph.find((item) => item["@type"] === "Product");
        const webpage = graph.find((item) => item["@type"] === "WebPage");
        if (product || webpage) {
          jsonLdData = { product, webpage };
        }
      }
    } catch {
      // skip malformed
    }
  });

  if (!jsonLdData) return null;

  const product = (jsonLdData as { product?: Record<string, unknown> }).product;
  const webpage = (jsonLdData as { webpage?: Record<string, unknown> }).webpage;

  const offers = product?.offers as Record<string, unknown> | undefined;
  const askingPrice = offers?.price ? String(offers.price) : null;
  const category = (product?.category as string | null) ?? null;
  const imageUrl = (product?.image as string | null) ?? null;
  const description =
    (product?.description as string | null) ||
    (webpage?.description as string | null) ||
    null;

  const rawTitle =
    (webpage?.name as string | null) ||
    (product?.name as string | null) ||
    "Untitled";
  const title = rawTitle.replace(/\s*—\s*.*$/, "").trim() || rawTitle.trim();
  const listingUrl =
    (product?.url as string | null) ||
    (webpage?.url as string | null) ||
    finalUrl;

  // Parse HTML metric cards
  const metrics: Record<string, string> = {};
  $("div.tw-mr-8.tw-mb-5").each((_, el) => {
    const label = $(el)
      .find("span.tw-text-sm.tw-text-gray-500")
      .text()
      .trim();
    const value = $(el)
      .find("div.tw-text-lg.tw-font-semibold")
      .text()
      .trim();
    if (label && value) metrics[label] = value;
  });

  const monthlyRevenue = parseAmount(
    metrics["Monthly Revenue"] || metrics["Avg Monthly Revenue"] || null,
  );
  const monthlyProfit = parseAmount(
    metrics["Monthly Profit"] || metrics["Avg Monthly Profit"] || null,
  );
  const monthlyPageviews = parseAmount(
    metrics["Monthly Pageviews"] || metrics["Monthly Traffic"] || null,
  );
  const businessAge =
    metrics["Site Age"] ||
    metrics["Business Age"] ||
    metrics["Age"] ||
    null;
  const monetization =
    metrics["Monetization"] ||
    metrics["Revenue Sources"] ||
    metrics["Revenue Type"] ||
    null;

  const productName = product?.name as string | null;
  const listingType = productName?.split("|")[0]?.trim() || category;

  return {
    flippaId: listingId,
    title,
    url: listingUrl,
    listingUrl,
    askingPrice,
    category,
    listingType,
    monthlyRevenue,
    monthlyProfit,
    monthlyPageviews,
    monetization,
    description: description || null,
    imageUrl,
    businessAge,
    listedAt: null,
  };
}

async function fetchListingWithPuppeteer(
  page: Page,
  listingId: string,
): Promise<ParsedListing | null> {
  const url = `https://flippa.com/${listingId}`;
  try {
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 20000,
    });

    if (!response) return null;
    const status = response.status();
    if (status === 404) return null;
    if (status >= 500) return null;

    const finalUrl = page.url();
    const html = await page.content();
    return parseHtml(html, listingId, finalUrl);
  } catch (err) {
    logger.debug(
      { listingId, err: (err as Error).message },
      "Failed to fetch listing",
    );
    return null;
  }
}

async function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runScrapeJob(
  jobId: number,
  maxPages = 5,
  _category?: string,
) {
  logger.info({ jobId, maxPages }, "Starting Flippa sitemap scrape job");

  await db
    .update(scrapeJobsTable)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(scrapeJobsTable.id, jobId));

  let totalFound = 0;
  let totalNew = 0;
  let browser: Browser | null = null;

  try {
    // Step 1: Get sitemap index (all sitemaps share the same lastmod,
    // so we keep the natural order from S3 which puts newest first)
    logger.info({ jobId }, "Fetching sitemap index from S3");
    const sitemaps = await getSitemapIndex();

    logger.info(
      { jobId, totalSitemaps: sitemaps.length },
      "Sitemap index loaded",
    );

    // Step 2: Use the FIRST N sitemaps (top of the index = most recently added
    // listings with the highest numeric IDs), sampled at intervals for variety
    const POOL_SIZE = Math.min(50, sitemaps.length);
    const LISTINGS_PER_SITEMAP = 50;
    const spread = Math.max(1, Math.floor(POOL_SIZE / maxPages));

    const listingIds: string[] = [];
    for (let i = 0; i < maxPages; i++) {
      const idx = (i * spread) % POOL_SIZE;
      try {
        const ids = await getListingIdsFromSitemap(sitemaps[idx].url);
        // Take the last N IDs (highest listing IDs = most recently created)
        const sample = ids.slice(-LISTINGS_PER_SITEMAP);
        listingIds.push(...sample);
        logger.info(
          {
            jobId,
            poolIdx: idx,
            idsFound: ids.length,
            sampled: sample.length,
            totalIds: listingIds.length,
          },
          "Sub-sitemap fetched",
        );
        await delay(200);
      } catch (err) {
        logger.warn(
          { err: (err as Error).message },
          "Failed to fetch sub-sitemap",
        );
      }
    }

    logger.info(
      { jobId, totalListingIds: listingIds.length },
      "Starting to fetch listing pages via Puppeteer",
    );

    // Step 3: Launch Puppeteer browser
    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9",
    });

    // Warm up: visit the homepage so Cloudflare sets cookies
    logger.info({ jobId }, "Warming up with homepage visit");
    await page.goto("https://flippa.com/", {
      waitUntil: "domcontentloaded",
      timeout: 20000,
    });
    await delay(1500);

    // Step 4: Fetch and parse listing pages
    for (const listingId of listingIds) {
      try {
        const listing = await fetchListingWithPuppeteer(page, listingId);

        if (!listing) {
          await delay(500);
          continue;
        }

        totalFound++;

        const existing = await db
          .select({ id: listingsTable.id })
          .from(listingsTable)
          .where(eq(listingsTable.flippaId, listing.flippaId))
          .limit(1);

        if (existing.length === 0) {
          await db.insert(listingsTable).values(listing);
          totalNew++;
        } else {
          await db
            .update(listingsTable)
            .set({ ...listing, scrapedAt: new Date() })
            .where(eq(listingsTable.flippaId, listing.flippaId));
        }

        // Update progress every 10 listings
        if (totalFound % 10 === 0) {
          await db
            .update(scrapeJobsTable)
            .set({ listingsFound: totalFound, listingsNew: totalNew })
            .where(eq(scrapeJobsTable.id, jobId));
          logger.info(
            { jobId, totalFound, totalNew },
            "Scrape progress update",
          );
        }

        // Polite delay between requests (1–2 seconds)
        await delay(1000 + Math.random() * 1000);
      } catch (err) {
        logger.warn(
          { listingId, err: (err as Error).message },
          "Error processing listing",
        );
        await delay(1000);
      }
    }

    await db
      .update(scrapeJobsTable)
      .set({
        status: "completed",
        completedAt: new Date(),
        listingsFound: totalFound,
        listingsNew: totalNew,
      })
      .where(eq(scrapeJobsTable.id, jobId));

    logger.info({ jobId, totalFound, totalNew }, "Scrape job completed");
  } catch (err) {
    const msg = (err as Error).message;
    logger.error({ jobId, err: msg }, "Scrape job failed");

    await db
      .update(scrapeJobsTable)
      .set({
        status: "failed",
        completedAt: new Date(),
        listingsFound: totalFound,
        listingsNew: totalNew,
        error: msg,
      })
      .where(eq(scrapeJobsTable.id, jobId));
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
