export const MARKETPLACE_RETENTION_DAYS = 7;
export const MARKETPLACE_RETENTION_WINDOW_MS = MARKETPLACE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const MARKETPLACE_RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHOTO_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;

export async function marketplaceHmacSha256(secret: string, value: string): Promise<string> {
  if (!secret) throw new Error("A non-empty HMAC key is required.");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isMarketplaceRetentionSecretValid(expected: string, supplied: string): boolean {
  if (!expected) return false;
  let difference = expected.length ^ supplied.length;
  const width = Math.max(expected.length, supplied.length);
  for (let index = 0; index < width; index++) {
    difference |= (expected.charCodeAt(index) || 0) ^ (supplied.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export function isMarketplaceRetentionEligible(
  retentionStartedAt: string | null,
  expiresAt: string,
  now = Date.now(),
): boolean {
  const start = Date.parse(retentionStartedAt || expiresAt);
  return Number.isFinite(start) && start <= now - MARKETPLACE_RETENTION_WINDOW_MS;
}

export function getMarketplacePhotoPaths(listingId: string, input: readonly unknown[]): string[] {
  if (!UUID.test(listingId)) return [];
  const prefix = listingId + "/";
  const unique = new Set<string>();
  for (const value of input) {
    if (typeof value !== "string" || !value.startsWith(prefix)) continue;
    const filename = value.slice(prefix.length);
    if (PHOTO_FILE.test(filename)) unique.add(value);
  }
  return [...unique];
}
