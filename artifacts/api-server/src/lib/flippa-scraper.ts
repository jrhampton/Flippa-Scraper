import axios, { type AxiosInstance } from "axios";
import * as cheerio from "cheerio";
import { db } from "@workspace/db";
import { listingsTable, scrapeJobsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { gunzipSync } from "zlib";

const SITEMAP_INDEX_URL =
  "http://flippa-filestore-production.s3.amazonaws.com/sitemaps/sitemap.xml.gz";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

const BROWSER_HEADERS = {
  "User-Agent": USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "max-age=0",
  "Sec-Ch-Ua":
    '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"macOS"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function jitter(base: number, variance = 0.4) {
  return base + Math.random() * base * variance;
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
}

async function getSitemapIndex(): Promise<SubSitemap[]> {
  const xml = await fetchGzippedXml(SITEMAP_INDEX_URL);
  const $ = cheerio.load(xml, { xmlMode: true });
  const sitemaps: SubSitemap[] = [];
  $("sitemap").each((_, el) => {
    const url = $("loc", el).first().text().trim();
    if (url) sitemaps.push({ url });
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
  // Remove currency symbols, commas, spaces, units like /mo USD etc.
  const cleaned = str.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) || num === 0 ? null : String(num);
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

function parseHtml(
  html: string,
  listingId: string,
  finalUrl: string,
): ParsedListing | null {
  const $ = cheerio.load(html);

  let product: Record<string, unknown> | undefined;
  let webpage: Record<string, unknown> | undefined;

  $('script[type="application/ld+json"]').each((_, el) => {
    if (product && webpage) return;
    try {
      const parsed = JSON.parse($(el).html() ?? "");
      const graph = parsed?.["@graph"] as Array<Record<string, unknown>>;
      if (graph) {
        product =
          product ?? graph.find((item) => item["@type"] === "Product");
        webpage =
          webpage ?? graph.find((item) => item["@type"] === "WebPage");
      }
    } catch {
      /* skip */
    }
  });

  if (!product && !webpage) return null;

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
  const title =
    rawTitle
      .replace(/\s*—\s*.*$/, "")
      .replace(/\s*\|.*$/, "")
      .trim() || rawTitle.trim();

  const listingUrl =
    (product?.url as string | null) ||
    (webpage?.url as string | null) ||
    finalUrl;

  // Parse metric cards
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
    metrics["Monthly Revenue"] ?? metrics["Avg Monthly Revenue"] ?? null,
  );
  const monthlyProfit = parseAmount(
    metrics["Monthly Profit"] ?? metrics["Avg Monthly Profit"] ?? null,
  );
  const monthlyPageviews = parseAmount(
    metrics["Monthly Pageviews"] ?? metrics["Monthly Traffic"] ?? null,
  );
  const businessAge =
    metrics["Site Age"] ?? metrics["Business Age"] ?? metrics["Age"] ?? null;
  const monetization =
    metrics["Monetization"] ??
    metrics["Revenue Sources"] ??
    metrics["Revenue Type"] ??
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

// Shared axios client with cookie jar behaviour via header forwarding
function createClient(): AxiosInstance {
  return axios.create({
    timeout: 20000,
    maxRedirects: 5,
    headers: BROWSER_HEADERS,
    responseType: "text",
    validateStatus: (s) => s < 600,
  });
}

async function fetchListingWithRetry(
  client: AxiosInstance,
  listingId: string,
  cookies: string,
): Promise<{ html: string | null; finalUrl: string; status: number }> {
  const url = `https://flippa.com/${listingId}`;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await client.get<string>(url, {
        headers: cookies ? { Cookie: cookies } : {},
      });

      if (resp.status === 404) return { html: null, finalUrl: url, status: 404 };
      if (resp.status === 403 || resp.status === 429) {
        if (attempt < maxAttempts) {
          const wait = 30_000 * attempt; // 30s, 60s
          logger.warn(
            { listingId, status: resp.status, attempt, wait },
            "Rate-limited — backing off",
          );
          await delay(wait);
          continue;
        }
        return { html: null, finalUrl: url, status: resp.status };
      }
      if (resp.status >= 500)
        return { html: null, finalUrl: url, status: resp.status };

      const finalUrl =
        (resp.request as { res?: { responseUrl?: string } })?.res
          ?.responseUrl ?? url;
      return { html: resp.data as string, finalUrl, status: resp.status };
    } catch (err) {
      if (attempt === maxAttempts) {
        logger.debug(
          { listingId, err: (err as Error).message },
          "Fetch failed after retries",
        );
      }
      await delay(jitter(5000));
    }
  }
  return { html: null, finalUrl: url, status: 0 };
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
  const client = createClient();

  try {
    // ── Step 1: Warm up — visit homepage to acquire session cookies ───────────
    let cookies = "";
    try {
      logger.info({ jobId }, "Warming up session via Flippa homepage");
      const warmup = await client.get<string>("https://flippa.com/", {
        responseType: "text",
      });
      const setCookies = warmup.headers["set-cookie"];
      if (setCookies) {
        cookies = setCookies
          .map((c: string) => c.split(";")[0])
          .join("; ");
      }
      logger.info({ jobId, hasCookies: !!cookies }, "Warmup complete");
    } catch (err) {
      logger.warn({ err: (err as Error).message }, "Warmup request failed");
    }
    await delay(jitter(2000));

    // ── Step 2: Get sitemap index ─────────────────────────────────────────────
    logger.info({ jobId }, "Fetching sitemap index from S3");
    const sitemaps = await getSitemapIndex();
    logger.info({ jobId, totalSitemaps: sitemaps.length }, "Sitemap index loaded");

    // ── Step 3: Sample from the FIRST sitemaps (newest listings) ─────────────
    // The sitemap index lists sitemaps from newest to oldest. We sample
    // across the first 50 entries to get variety without hitting old/dead IDs.
    const POOL_SIZE = Math.min(50, sitemaps.length);
    const LISTINGS_PER_SITEMAP = 50;
    const spread = Math.max(1, Math.floor(POOL_SIZE / maxPages));
    const listingIds: string[] = [];

    for (let i = 0; i < maxPages; i++) {
      const idx = (i * spread) % POOL_SIZE;
      try {
        const ids = await getListingIdsFromSitemap(sitemaps[idx].url);
        // Highest IDs = most recently added within this batch
        const sample = ids.slice(-LISTINGS_PER_SITEMAP);
        listingIds.push(...sample);
        logger.info(
          { jobId, poolIdx: idx, idsFound: ids.length, sampled: sample.length, totalIds: listingIds.length },
          "Sub-sitemap sampled",
        );
        await delay(200);
      } catch (err) {
        logger.warn({ err: (err as Error).message }, "Failed to fetch sub-sitemap");
      }
    }

    logger.info(
      { jobId, totalListingIds: listingIds.length },
      "Starting to fetch listing pages",
    );

    // ── Step 4: Fetch and parse each listing ──────────────────────────────────
    let consecutiveBlocks = 0;

    for (const listingId of listingIds) {
      try {
        const { html, finalUrl, status } = await fetchListingWithRetry(
          client,
          listingId,
          cookies,
        );

        if (!html) {
          if (status === 403 || status === 429) {
            consecutiveBlocks++;
            if (consecutiveBlocks >= 5) {
              logger.warn(
                { jobId, consecutiveBlocks },
                "Too many consecutive blocks — pausing 2 minutes",
              );
              await delay(120_000);
              consecutiveBlocks = 0;
            }
          }
          await delay(jitter(1000));
          continue;
        }

        consecutiveBlocks = 0;
        const listing = parseHtml(html, listingId, finalUrl);

        if (!listing) {
          await delay(jitter(1000));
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

        if (totalFound % 10 === 0) {
          await db
            .update(scrapeJobsTable)
            .set({ listingsFound: totalFound, listingsNew: totalNew })
            .where(eq(scrapeJobsTable.id, jobId));
          logger.info({ jobId, totalFound, totalNew }, "Scrape progress");
        }

        // Polite 2–3 second delay between requests
        await delay(jitter(2000, 0.5));
      } catch (err) {
        logger.warn(
          { listingId, err: (err as Error).message },
          "Error processing listing",
        );
        await delay(jitter(2000));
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
  }
}
