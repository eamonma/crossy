// The rows of `device_tokens`, which are iPhones, `android_devices` and `web_push_subscriptions` (DESIGN.md
// D39): the phones and browsers that are sent an account's notifications. And of `android_live_rooms`: the
// room an Android phone follows while its person is away (PROTOCOL.md section 12a). A token is never logged,
// and nor is an address.
import { and, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { schema } from "@crossy/db";
import { BROWSERS_MAX, DEVICES_MAX, isAndroid, isWeb } from "@crossy/protocol";
import type { ApnsHost, Device, Phone, WebDevice } from "@crossy/protocol";
import type { Db, DbTx } from "../db/client";

const {
  deviceTokens: iphones,
  androidDevices: androids,
  androidLiveRooms: liveRooms,
  webPushSubscriptions: browsers,
} = schema;

/** How long a browser is new. Its maker may not know it for some of that time, and says that it is gone. */
const NEW_MS = 10 * 60_000;
const newSince = (at: Date): Date => new Date(at.getTime() - NEW_MS);

/** All of an account's phones of either kind, the newest registered first. */
async function allPhonesOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly Phone[]> {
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
  const all: { at: Date; device: Phone }[] = [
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

/** All of an account's browsers, the newest registered first. */
async function allBrowsersOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly WebDevice[]> {
  const rows = await db
    .select()
    .from(browsers)
    .where(eq(browsers.userId, userId))
    .orderBy(desc(browsers.registeredAt));
  return rows.map(({ address, p256dh, auth }) => ({
    token: address,
    platform: "web",
    keys: { p256dh, auth },
  }));
}

/** An account's phones and then its browsers, the newest registered of each first. */
export async function devicesOf(
  db: Db | DbTx,
  userId: string,
): Promise<readonly Device[]> {
  return [
    ...(await allPhonesOf(db, userId)).slice(0, DEVICES_MAX),
    ...(await allBrowsersOf(db, userId)).slice(0, BROWSERS_MAX),
  ];
}

/** Whether an account has a phone that is sent its notifications. */
export async function hasPhone(db: Db, userId: string): Promise<boolean> {
  return (await allPhonesOf(db, userId)).length > 0;
}

/** Which of these addresses were registered so lately that a maker may not know them yet. */
export async function browsersRegisteredLately(
  db: Db,
  addresses: readonly string[],
  now: Date,
): Promise<readonly string[]> {
  const rows = await db
    .select({ address: browsers.address })
    .from(browsers)
    .where(
      and(
        inArray(browsers.address, [...addresses]),
        gt(browsers.registeredAt, newSince(now)),
      ),
    );
  return rows.map(({ address }) => address);
}

/**
 * Send this account's notifications to this phone or browser, and nobody else's. The row is taken out and
 * written again, so one that was somebody else's a moment ago is not theirs after. An account keeps its ten
 * newest phones and its ten newest browsers.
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
    if (isWeb(device)) {
      await tx.delete(browsers).where(eq(browsers.address, token));
      await tx
        .insert(browsers)
        .values({ address: token, userId, ...device.keys, registeredAt: now })
        .onConflictDoNothing();
      const old = (await allBrowsersOf(tx, userId)).slice(BROWSERS_MAX);
      if (old.length > 0)
        await tx.delete(browsers).where(
          inArray(
            browsers.address,
            old.map((one) => one.token),
          ),
        );
      return;
    }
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
    const old = (await allPhonesOf(tx, userId)).slice(DEVICES_MAX);
    await forgetPhones(tx, old);
  });
}

async function forgetPhones(tx: DbTx, phones: readonly Phone[]): Promise<void> {
  const tokens = (android: boolean) =>
    phones.filter((one) => isAndroid(one) === android).map((d) => d.token);
  const [apple, google] = [tokens(false), tokens(true)];
  if (apple.length > 0)
    await tx.delete(iphones).where(inArray(iphones.token, apple));
  if (google.length > 0)
    await tx.delete(androids).where(inArray(androids.installationId, google));
}

/** This device is sent nothing more. The body does not say which kind it is, so every table is asked. */
export async function forgetDevice(db: Db, token: string): Promise<void> {
  await db.delete(liveRooms).where(eq(liveRooms.installationId, token));
  await db.delete(iphones).where(eq(iphones.token, token));
  await db.delete(androids).where(eq(androids.installationId, token));
  await db.delete(browsers).where(eq(browsers.address, token));
}

/**
 * Forget what Apple, Google or a browser's maker says is gone, unless it was registered again since that was
 * asked. A new browser is kept whatever is said of it.
 */
export async function forgetDead(
  db: Db,
  tokens: readonly string[],
  askedAt: Date,
): Promise<void> {
  if (tokens.length === 0) return;
  await db
    .delete(liveRooms)
    .where(
      and(
        inArray(liveRooms.installationId, [...tokens]),
        lte(liveRooms.createdAt, askedAt),
      ),
    );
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
  await db
    .delete(browsers)
    .where(
      and(
        inArray(browsers.address, [...tokens]),
        lte(browsers.registeredAt, newSince(askedAt)),
      ),
    );
}

/** An account is being deleted. */
export async function forgetDevicesOf(tx: DbTx, userId: string): Promise<void> {
  await tx.delete(liveRooms).where(eq(liveRooms.userId, userId));
  await tx.delete(iphones).where(eq(iphones.userId, userId));
  await tx.delete(androids).where(eq(androids.userId, userId));
  await tx.delete(browsers).where(eq(browsers.userId, userId));
}

/** This Android phone follows this room, and no other. */
export async function followRoom(
  db: Db,
  token: string,
  userId: string,
  gameId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    // Written again, so the twelve hours a room is followed for start again.
    await tx.delete(liveRooms).where(eq(liveRooms.installationId, token));
    await tx
      .insert(liveRooms)
      .values({ installationId: token, userId, gameId })
      .onConflictDoNothing();
  });
}

/** This Android phone no longer follows this room. One it has gone on to follow since is left alone. */
export async function leaveRoom(
  db: Db,
  token: string,
  userId: string,
  gameId: string,
): Promise<void> {
  await db
    .delete(liveRooms)
    .where(
      and(
        eq(liveRooms.installationId, token),
        eq(liveRooms.userId, userId),
        eq(liveRooms.gameId, gameId),
      ),
    );
}
