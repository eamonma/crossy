// The rows of `device_tokens`, which are iPhones, and `android_devices` (DESIGN.md D39): the phones that
// are sent an account's notifications. A token is never logged.
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { schema } from "@crossy/db";
import { DEVICES_MAX, isAndroid } from "@crossy/protocol";
import type { ApnsHost, Device } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";

const { deviceTokens: iphones, androidDevices: androids } = schema;

/** All of an account's phones of either kind, the newest registered first. */
async function allDevicesOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly Device[]> {
  const apple = await db
    .select({
      token: iphones.token,
      environment: iphones.apnsEnvironment,
      at: iphones.registeredAt,
    })
    .from(iphones)
    .where(eq(iphones.userId, userId))
    .orderBy(desc(iphones.registeredAt));
  const google = await db
    .select({ token: androids.installationId, at: androids.registeredAt })
    .from(androids)
    .where(eq(androids.userId, userId))
    .orderBy(desc(androids.registeredAt));
  const all: { at: Date; device: Device }[] = [
    ...apple.map(({ at, token, environment }) => ({
      at,
      // The column's CHECK holds it to the two.
      device: { token, environment: environment as ApnsHost },
    })),
    ...google.map(({ at, token }) => ({
      at,
      device: { token, platform: "android" as const },
    })),
  ];
  return all
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map(({ device }) => device);
}

/** An account's phones, the newest registered first. */
export async function devicesOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly Device[]> {
  return (await allDevicesOf(db, userId)).slice(0, DEVICES_MAX);
}

/**
 * Send this account's notifications to this phone, and nobody else's. The row is taken out and written
 * again, so a phone that was somebody else's a moment ago is not theirs after. An account keeps its ten
 * newest.
 */
export async function registerDevice(
  db: Db,
  userId: string,
  device: Device,
  now: Date,
): Promise<void> {
  const { token } = device;
  await db.transaction(async (tx) => {
    // Two at one moment: the first stands, and says the same.
    if (isAndroid(device)) {
      await tx.delete(androids).where(eq(androids.installationId, token));
      await tx
        .insert(androids)
        .values({ installationId: token, userId, registeredAt: now })
        .onConflictDoNothing();
    } else {
      await tx.delete(iphones).where(eq(iphones.token, token));
      await tx
        .insert(iphones)
        .values({
          token,
          userId,
          apnsEnvironment: device.environment,
          registeredAt: now,
        })
        .onConflictDoNothing();
    }
    const old = (await allDevicesOf(tx, userId)).slice(DEVICES_MAX);
    await forget(tx, old);
  });
}

async function forget(tx: DbTx, devices: readonly Device[]): Promise<void> {
  const tokens = (android: boolean) =>
    devices.filter((one) => isAndroid(one) === android).map((d) => d.token);
  const [apple, google] = [tokens(false), tokens(true)];
  if (apple.length > 0)
    await tx.delete(iphones).where(inArray(iphones.token, apple));
  if (google.length > 0)
    await tx.delete(androids).where(inArray(androids.installationId, google));
}

/** The body does not say which kind of phone it is, so both tables are asked. */
export async function forgetDevice(db: Db, token: string): Promise<void> {
  await db.delete(iphones).where(eq(iphones.token, token));
  await db.delete(androids).where(eq(androids.installationId, token));
}

/** Forget what Apple or Google says is gone, unless the app has registered it again since it was asked. */
export async function forgetDead(
  db: Db,
  tokens: readonly string[],
  askedAt: Date,
): Promise<void> {
  if (tokens.length === 0) return;
  await db
    .delete(iphones)
    .where(
      and(
        inArray(iphones.token, [...tokens]),
        lte(iphones.registeredAt, askedAt),
      ),
    );
  await db
    .delete(androids)
    .where(
      and(
        inArray(androids.installationId, [...tokens]),
        lte(androids.registeredAt, askedAt),
      ),
    );
}

/** An account is being deleted. */
export async function forgetDevicesOf(tx: DbTx, userId: string): Promise<void> {
  await tx.delete(iphones).where(eq(iphones.userId, userId));
  await tx.delete(androids).where(eq(androids.userId, userId));
}
