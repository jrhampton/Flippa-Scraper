import axios from "axios";
import { db } from "@workspace/db";
import { listingsTable, scrapeJobsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

interface FlippaListing {
  id: number | string;
  title?: string;
  stub?: string;
  slug?: string;
  url?: string;
  listing_currency?: string;
  asking_price?: number | string;
  auction_minimum_bid?: number | string;
  site_type?: string;
  type?: string;
  monthly_revenue?: number | string;
  monthly_net?: number | string;
  monthly_pageviews?: number | string;
  monetization?: string;
  headline?: string;
  summary?: string;
  business_created_at?: string;
  created_at?: string;
  thumbnail_image?: string;
  image_urls?: string[];
  attributes?: Record<string, unknown>;
  website?: {
    url?: string;
    monthly_revenue?: number;
    monthly_profit?: number;
    monthly_pageviews?: number;
  };
}

interface FlippaSearchResponse {
  data?: FlippaListing[];
  listings?: FlippaListing[];
  results?: FlippaListing[];
  meta?: {
    total_count?: number;
    total_pages?: number;
    current_page?: number;
  };
  pagination?: {
    total_count?: number;
    total_pages?: number;
  };
}

const FLIPPA_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://flippa.com/search",
  Origin: "https://flippa.com",
};

async function fetchFlippaPage(page: number, category?: string): Promise<FlippaSearchResponse | null> {
  const params: Record<string, string | number> = {
    page,
    per_page: 20,
    sort_by: "newest",
    status: "open",
  };

  if (category) {
    params["filter[site_type]"] = category;
  }

  const urls = [
    "https://flippa.com/api/v1/listings",
    "https://flippa.com/search.json",
  ];

  for (const url of urls) {
    try {
      const response = await axios.get<FlippaSearchResponse>(url, {
        params,
        headers: FLIPPA_HEADERS,
        timeout: 15000,
      });
      if (response.data) {
        return response.data;
      }
    } catch (err) {
      logger.warn({ url, err: (err as Error).message }, "Flippa endpoint failed, trying next");
    }
  }

  return null;
}

function extractListingData(raw: FlippaListing) {
  const flippaId = String(raw.id);
  const title = raw.title || raw.stub || raw.headline || "Untitled";
  const slug = raw.slug || flippaId;
  const listingUrl = `https://flippa.com/listings/${slug}`;
  const siteUrl = raw.url || raw.website?.url || listingUrl;

  const rawPrice = raw.asking_price ?? raw.auction_minimum_bid;
  const askingPrice = rawPrice != null ? String(rawPrice) : null;

  const monthlyRevenue =
    raw.monthly_revenue != null
      ? String(raw.monthly_revenue)
      : raw.website?.monthly_revenue != null
        ? String(raw.website.monthly_revenue)
        : null;

  const monthlyProfit =
    raw.monthly_net != null
      ? String(raw.monthly_net)
      : raw.website?.monthly_profit != null
        ? String(raw.website.monthly_profit)
        : null;

  const monthlyPageviews =
    raw.monthly_pageviews != null
      ? String(raw.monthly_pageviews)
      : raw.website?.monthly_pageviews != null
        ? String(raw.website.monthly_pageviews)
        : null;

  const category = raw.site_type || raw.type || null;
  const listingType = raw.type || null;
  const monetization = raw.monetization || null;
  const description = raw.summary || raw.headline || null;

  let imageUrl: string | null = null;
  if (raw.thumbnail_image) {
    imageUrl = raw.thumbnail_image;
  } else if (raw.image_urls && raw.image_urls.length > 0) {
    imageUrl = raw.image_urls[0];
  }

  const listedAt = raw.created_at || raw.business_created_at || null;

  let businessAge: string | null = null;
  if (raw.business_created_at) {
    const created = new Date(raw.business_created_at);
    const now = new Date();
    const months = Math.floor(
      (now.getFullYear() - created.getFullYear()) * 12 +
        (now.getMonth() - created.getMonth()),
    );
    if (months >= 12) {
      businessAge = `${Math.floor(months / 12)} year${Math.floor(months / 12) !== 1 ? "s" : ""}`;
    } else {
      businessAge = `${months} month${months !== 1 ? "s" : ""}`;
    }
  }

  return {
    flippaId,
    title,
    url: siteUrl,
    listingUrl,
    askingPrice,
    category,
    listingType,
    monthlyRevenue,
    monthlyProfit,
    monthlyPageviews,
    monetization,
    description,
    imageUrl,
    businessAge,
    listedAt,
  };
}

export async function runScrapeJob(
  jobId: number,
  maxPages = 5,
  category?: string,
) {
  logger.info({ jobId, maxPages, category }, "Starting Flippa scrape job");

  await db
    .update(scrapeJobsTable)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(scrapeJobsTable.id, jobId));

  let totalFound = 0;
  let totalNew = 0;

  try {
    for (let page = 1; page <= maxPages; page++) {
      logger.info({ jobId, page }, "Fetching Flippa page");

      const data = await fetchFlippaPage(page, category);

      if (!data) {
        logger.warn({ jobId, page }, "No data returned from Flippa");
        break;
      }

      const rawListings = data.data || data.listings || data.results || [];

      if (rawListings.length === 0) {
        logger.info({ jobId, page }, "No more listings found, stopping");
        break;
      }

      totalFound += rawListings.length;

      for (const raw of rawListings) {
        try {
          const listing = extractListingData(raw);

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
        } catch (err) {
          logger.warn({ err: (err as Error).message, raw }, "Failed to upsert listing");
        }
      }

      await new Promise((r) => setTimeout(r, 1000));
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
