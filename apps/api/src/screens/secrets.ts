// The screen seat's secrets (PROTOCOL.md section 12b): the TV's `pollSecret` and the seat token,
// each 256 random bits as 43 characters of base64url. The server keeps only their SHA-256 hex and
// compares in constant time. Neither a secret nor its hash is ever logged or put in a URL.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 256 random bits as unpadded base64url: 43 characters (`SEAT_TOKEN_PATTERN`). */
export function mintSecret(): string {
  return randomBytes(32).toString("base64url");
}

/** The lowercase hex SHA-256 of a secret's bytes, as stored. */
export function sha256Hex(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

/**
 * Whether `secret` hashes to `storedHex`, compared in constant time over the two digests. The
 * candidate is hashed first, so the comparison's length never depends on the caller's input.
 */
export function secretMatches(secret: string, storedHex: string): boolean {
  const candidate = createHash("sha256").update(secret, "utf8").digest();
  const stored = Buffer.from(storedHex, "hex");
  if (stored.length !== candidate.length) return false;
  return timingSafeEqual(candidate, stored);
}
