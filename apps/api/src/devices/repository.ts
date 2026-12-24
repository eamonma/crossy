// The rows of `device_tokens` (DESIGN.md D39): the phones that are sent an account's notifications. A
// token is never logged.
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { schema } from "@crossy/db";
import { DEVICES_MAX } from "@crossy/protocol";
import type { ApnsHost, Device } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";

const { deviceTokens: devices } = schema;

/** An account's phones, the newest registered first. */
export async function devicesOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly Device[]> {
  const rows = await db
    .select({ token: devices.token, environment: devices.apnsEnvironment })
    .from(devices)
    .where(eq(devices.userId, userId))
    .orderBy(desc(devices.registeredAt))
    .limit(DEVICES_MAX);
  // The column's CHECK holds it to the two.
  return rows.map((row) => ({
    ...row,
    environment: row.environment as ApnsHost,
  }));
}

/**
 * Send this account's notifications to this phone, and nobody else's. The row is taken out and written
 * again, so a phone that was somebody else's a moment ago is not theirs after. An account keeps its ten
 * newest.
 */
export async function registerDevice(
  db: Db,
  userId: string,
  { token, environment }: Device,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(devices).where(eq(devices.token, token));
    // Two at one moment: the first stands, and says the same.
    await tx
      .insert(devices)
      .values({
        token,
        userId,
        apnsEnvironment: environment,
        registeredAt: now,
      })
      .onConflictDoNothing();
    const old = tx
      .select({ token: devices.token })
      .from(devices)
      .where(eq(devices.userId, userId))
      .orderBy(desc(devices.registeredAt))
      .offset(DEVICES_MAX);
    await tx.delete(devices).where(inArray(devices.token, old));
  });
}

export async function forgetDevice(db: Db, token: string): Promise<void> {
  await db.delete(devices).where(eq(devices.token, token));
}

/** Forget what Apple says is gone, unless the app has registered it again since it was asked. */
export async function forgetDead(
  db: Db,
  tokens: readonly string[],
  askedAt: Date,
): Promise<void> {
  if (tokens.length === 0) return;
  await db
    .delete(devices)
    .where(
      and(
        inArray(devices.token, [...tokens]),
        lte(devices.registeredAt, askedAt),
      ),
    );
}

/** An account is being deleted. */
export async function forgetDevicesOf(tx: DbTx, userId: string): Promise<void> {
  await tx.delete(devices).where(eq(devices.userId, userId));
}
