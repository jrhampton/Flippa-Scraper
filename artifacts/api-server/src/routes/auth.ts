import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  checkBeehiivSubscription,
  subscribeToBeehiiv,
  signToken,
  verifyToken,
  getSubscribeUrl,
  STUB_MODE,
} from "../lib/auth";

const router = Router();

const emailSchema = z.object({ email: z.string().email() });

router.post("/auth/verify", async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email address" });
    return;
  }

  const { email } = parsed.data;

  try {
    const isSubscribed = await checkBeehiivSubscription(email);

    if (!isSubscribed) {
      res.status(403).json({
        error: "not_subscribed",
        message: "You need to subscribe to our newsletter first.",
        subscribeUrl: getSubscribeUrl(),
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    let userId: number;

    if (existing) {
      await db
        .update(usersTable)
        .set({ lastLoginAt: new Date(), isSubscribed: true, subscribedAt: existing.subscribedAt ?? new Date() })
        .where(eq(usersTable.id, existing.id));
      userId = existing.id;
    } else {
      const [created] = await db
        .insert(usersTable)
        .values({ email, isSubscribed: true, subscribedAt: new Date() })
        .returning();
      userId = created.id;
    }

    const token = signToken({ userId, email });

    res.json({
      token,
      user: { email, userId },
      stubMode: STUB_MODE,
    });
  } catch (err) {
    req.log.error({ err }, "Auth verify failed");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/auth/subscribe", async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email address" });
    return;
  }

  const { email } = parsed.data;

  try {
    await subscribeToBeehiiv(email);
    res.json({ ok: true, stubMode: STUB_MODE });
  } catch (err) {
    req.log.error({ err }, "Beehiiv subscribe failed");
    res.status(500).json({ error: "Failed to subscribe" });
  }
});

router.get("/auth/me", (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const payload = verifyToken(authHeader.slice(7));
    res.json({ email: payload.email, userId: payload.userId });
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
});

router.get("/auth/config", (_req, res) => {
  res.json({
    stubMode: STUB_MODE,
    subscribeUrl: getSubscribeUrl(),
  });
});

export default router;
