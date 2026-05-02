import jwt from "jsonwebtoken";
import axios from "axios";

const SESSION_SECRET = process.env.SESSION_SECRET ?? "dev-secret-please-set-SESSION_SECRET";
const BEEHIIV_API_KEY = process.env.BEEHIIV_API_KEY;
const BEEHIIV_PUBLICATION_ID = process.env.BEEHIIV_PUBLICATION_ID;
const BEEHIIV_SUBSCRIBE_URL = process.env.BEEHIIV_SUBSCRIBE_URL ?? "";

export const STUB_MODE = !BEEHIIV_API_KEY || !BEEHIIV_PUBLICATION_ID;

export interface JwtPayload {
  userId: number;
  email: string;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, SESSION_SECRET, { expiresIn: "30d" });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, SESSION_SECRET) as JwtPayload;
}

export function getSubscribeUrl(): string {
  return BEEHIIV_SUBSCRIBE_URL || "https://beehiiv.com";
}

export async function checkBeehiivSubscription(email: string): Promise<boolean> {
  if (STUB_MODE) {
    return true;
  }

  try {
    const response = await axios.get(
      `https://api.beehiiv.com/v2/publications/${BEEHIIV_PUBLICATION_ID}/subscriptions/by_email/${encodeURIComponent(email)}`,
      {
        headers: { Authorization: `Bearer ${BEEHIIV_API_KEY}` },
        validateStatus: (s) => s < 500,
      }
    );
    const subscriber = response.data?.data;
    return subscriber?.status === "active";
  } catch {
    return false;
  }
}

export async function subscribeToBeehiiv(email: string): Promise<void> {
  if (STUB_MODE) return;

  await axios.post(
    `https://api.beehiiv.com/v2/publications/${BEEHIIV_PUBLICATION_ID}/subscriptions`,
    { email, send_welcome_email: true },
    {
      headers: {
        Authorization: `Bearer ${BEEHIIV_API_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );
}
