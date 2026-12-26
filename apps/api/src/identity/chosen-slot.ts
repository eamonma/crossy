// The colour a person chose last (PROTOCOL.md section 12g; DESIGN.md D40), a roster slot kept beside their
// name. Never choosing leaves it null, and then nothing here changes anything.
import { eq } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { DbTx } from "../db/client";

export async function chosenSlotOf(
  tx: DbTx,
  userId: string,
): Promise<number | null> {
  const rows = await tx
    .select({ slot: schema.users.chosenSlot })
    .from(schema.users)
    .where(eq(schema.users.userId, userId));
  return rows[0]?.slot ?? null;
}

export async function setChosenSlot(
  tx: DbTx,
  userId: string,
  slot: number,
): Promise<void> {
  await tx
    .update(schema.users)
    .set({ chosenSlot: slot })
    .where(eq(schema.users.userId, userId));
}
