import { hmacSha256Hex } from "./crypto.ts";

Deno.test("HMAC-SHA-256 matches RFC 4231 test case 2", async () => {
  const actual = await hmacSha256Hex("Jefe", "what do ya want for nothing?");
  if (actual !== "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843") {
    throw new Error("HMAC-SHA-256 result did not match the published test vector.");
  }
});

Deno.test("HMAC fingerprints are deterministic and keyed", async () => {
  const first = await hmacSha256Hex("test-secret-a", "contact:203.0.113.5");
  const same = await hmacSha256Hex("test-secret-a", "contact:203.0.113.5");
  const otherKey = await hmacSha256Hex("test-secret-b", "contact:203.0.113.5");
  const otherMessage = await hmacSha256Hex("test-secret-a", "list:203.0.113.5");
  if (first !== same) throw new Error("Identical HMAC input must be deterministic.");
  if (first === otherKey) throw new Error("Changing the key must change the fingerprint.");
  if (first === otherMessage) throw new Error("Changing the message must change the fingerprint.");
});
