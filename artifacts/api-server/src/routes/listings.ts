import { Router } from "express";
import { db } from "@workspace/db";
import { listingsTable } from "@workspace/db";
import { eq, desc, asc, gte, lte, ilike, and, sql, count } from "drizzle-orm";
import { ListListingsQueryParams, GetListingParams } from "@workspace/api-zod";

const router = Router();

router.get("/listings/stats", async (req, res) => {
  try {
    const [stats] = await db
      .select({
        totalListings: count(),
        avgPrice: sql<number>`avg(${listingsTable.askingPrice}::numeric)`,
        maxPrice: sql<number>`max(${listingsTable.askingPrice}::numeric)`,
        minPrice: sql<number>`min(${listingsTable.askingPrice}::numeric)`,
        totalRevenue: sql<number>`sum(${listingsTable.monthlyRevenue}::numeric)`,
        lastScraped: sql<string>`max(${listingsTable.scrapedAt})`,
      })
      .from(listingsTable);

    const categoryRows = await db
      .select({
        category: listingsTable.category,
        count: count(),
      })
      .from(listingsTable)
      .groupBy(listingsTable.category)
      .orderBy(desc(count()));

    res.json({
      totalListings: Number(stats.totalListings),
      avgPrice: stats.avgPrice ? Number(stats.avgPrice) : null,
      maxPrice: stats.maxPrice ? Number(stats.maxPrice) : null,
      minPrice: stats.minPrice ? Number(stats.minPrice) : null,
      totalRevenue: stats.totalRevenue ? Number(stats.totalRevenue) : null,
      lastScraped: stats.lastScraped ?? null,
      categoryBreakdown: categoryRows.map((r) => ({
        category: r.category,
        count: Number(r.count),
      })),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to get stats");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/listings/:id", async (req, res) => {
  const parsed = GetListingParams.safeParse({ id: Number(req.params.id) });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid listing ID" });
    return;
  }

  try {
    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, parsed.data.id))
      .limit(1);

    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }

    res.json(serializeListing(listing));
  } catch (err) {
    req.log.error({ err }, "Failed to get listing");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/listings", async (req, res) => {
  const parsed = ListListingsQueryParams.safeParse({
    page: req.query.page ? Number(req.query.page) : 1,
    limit: req.query.limit ? Number(req.query.limit) : 20,
    category: req.query.category,
    type: req.query.type,
    minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
    maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
    search: req.query.search,
    sortBy: req.query.sortBy || "newest",
  });

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }

  const { page, limit, category, type, minPrice, maxPrice, search, sortBy } = parsed.data;

  const safePage = Math.max(1, page ?? 1);
  const safeLimit = Math.min(100, Math.max(1, limit ?? 20));
  const offset = (safePage - 1) * safeLimit;

  const conditions = [];

  if (category) {
    conditions.push(eq(listingsTable.category, category));
  }
  if (type) {
    conditions.push(eq(listingsTable.listingType, type));
  }
  if (minPrice != null) {
    conditions.push(gte(sql`${listingsTable.askingPrice}::numeric`, minPrice));
  }
  if (maxPrice != null) {
    conditions.push(lte(sql`${listingsTable.askingPrice}::numeric`, maxPrice));
  }
  if (search) {
    conditions.push(ilike(listingsTable.title, `%${search}%`));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const orderMap: Record<string, ReturnType<typeof desc | typeof asc>> = {
    price_asc: asc(sql`${listingsTable.askingPrice}::numeric`),
    price_desc: desc(sql`${listingsTable.askingPrice}::numeric`),
    newest: desc(listingsTable.scrapedAt),
    oldest: asc(listingsTable.scrapedAt),
  };

  const orderBy = orderMap[sortBy ?? "newest"] ?? desc(listingsTable.scrapedAt);

  try {
    const [totalResult, rows] = await Promise.all([
      db.select({ count: count() }).from(listingsTable).where(where),
      db
        .select()
        .from(listingsTable)
        .where(where)
        .orderBy(orderBy)
        .limit(safeLimit)
        .offset(offset),
    ]);

    const total = Number(totalResult[0].count);
    const totalPages = Math.ceil(total / safeLimit);

    res.json({
      listings: rows.map(serializeListing),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to list listings");
    res.status(500).json({ error: "Internal server error" });
  }
});

function serializeListing(l: typeof listingsTable.$inferSelect) {
  return {
    id: l.id,
    flippaId: l.flippaId,
    title: l.title,
    url: l.url,
    listingUrl: l.listingUrl,
    askingPrice: l.askingPrice ? Number(l.askingPrice) : null,
    category: l.category,
    listingType: l.listingType,
    monthlyRevenue: l.monthlyRevenue ? Number(l.monthlyRevenue) : null,
    monthlyProfit: l.monthlyProfit ? Number(l.monthlyProfit) : null,
    monthlyPageviews: l.monthlyPageviews ? Number(l.monthlyPageviews) : null,
    monetization: l.monetization,
    description: l.description,
    imageUrl: l.imageUrl,
    businessAge: l.businessAge,
    listedAt: l.listedAt,
    scrapedAt: l.scrapedAt.toISOString(),
  };
}

export default router;
