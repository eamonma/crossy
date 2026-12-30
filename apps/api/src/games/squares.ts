// Reading the board the session last wrote, from inside the database (DESIGN.md section 9, read coupling).
// INV-6: a letter is looked at there and never comes into this process.
import { sql } from "drizzle-orm";
import { schema } from "@crossy/db";

const { gameState } = schema;

/** The board's squares: a bare list before checks were kept, and now a part. */
export const squares = sql`case jsonb_typeof(${gameState.board}) when 'array' then ${gameState.board}
  else ${gameState.board} -> 'cells' end`;

/** How many squares hold something. A pencilled letter counts, and so does a wrong one. */
export const filledCount = sql<number>`(select count(*)::int from jsonb_array_elements(${squares}) square
  where square ->> 'v' is not null)`;
