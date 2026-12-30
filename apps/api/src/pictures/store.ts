// Where the pictures of puzzles are kept: beside them in Postgres, each once, under its own hash (DESIGN.md
// D51).
import { eq } from "drizzle-orm";
import { schema } from "@crossy/db";
import type { Db } from "../db/client";

const { puzzlePictures } = schema;

export interface PictureStore {
  /** Keep a picture under its hash. Keeping it again changes nothing. */
  put(hash: string, bytes: Uint8Array): Promise<void>;
  /** The bytes under a hash, or null when there are none. */
  get(hash: string): Promise<Uint8Array | null>;
}

export const pictureStore = (db: Db): PictureStore => ({
  async put(hash, bytes) {
    await db
      .insert(puzzlePictures)
      .values({ hash, bytes })
      .onConflictDoNothing();
  },
  async get(hash) {
    const [found] = await db
      .select({ bytes: puzzlePictures.bytes })
      .from(puzzlePictures)
      .where(eq(puzzlePictures.hash, hash));
    return found?.bytes ?? null;
  },
});
