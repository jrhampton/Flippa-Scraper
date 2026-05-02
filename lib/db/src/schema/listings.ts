import { pgTable, serial, text, numeric, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const listingsTable = pgTable("listings", {
  id: serial("id").primaryKey(),
  flippaId: text("flippa_id").notNull().unique(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  listingUrl: text("listing_url").notNull(),
  askingPrice: numeric("asking_price", { precision: 15, scale: 2 }),
  category: text("category"),
  listingType: text("listing_type"),
  monthlyRevenue: numeric("monthly_revenue", { precision: 15, scale: 2 }),
  monthlyProfit: numeric("monthly_profit", { precision: 15, scale: 2 }),
  monthlyPageviews: numeric("monthly_pageviews", { precision: 15, scale: 2 }),
  monetization: text("monetization"),
  description: text("description"),
  imageUrl: text("image_url"),
  businessAge: text("business_age"),
  listedAt: text("listed_at"),
  scrapedAt: timestamp("scraped_at").notNull().defaultNow(),
});

export const scrapeJobsTable = pgTable("scrape_jobs", {
  id: serial("id").primaryKey(),
  status: text("status").notNull().default("pending"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  listingsFound: integer("listings_found"),
  listingsNew: integer("listings_new"),
  error: text("error"),
});

export const insertListingSchema = createInsertSchema(listingsTable).omit({ id: true, scrapedAt: true });
export type InsertListing = z.infer<typeof insertListingSchema>;
export type Listing = typeof listingsTable.$inferSelect;

export const insertScrapeJobSchema = createInsertSchema(scrapeJobsTable).omit({ id: true });
export type InsertScrapeJob = z.infer<typeof insertScrapeJobSchema>;
export type ScrapeJob = typeof scrapeJobsTable.$inferSelect;

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  isSubscribed: boolean("is_subscribed").notNull().default(false),
  subscribedAt: timestamp("subscribed_at"),
  lastLoginAt: timestamp("last_login_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, lastLoginAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
