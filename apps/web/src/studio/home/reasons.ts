// Why something could not be done to a puzzle, in words.
import { DocumentUnreadable, SchemaTooNew } from "@crossy/studio";
import { Copy } from "@crossy/copy/studio";
import { AccountFull, AccountUnreachable, StorageFailed } from "../contracts";

export function reasonOf(error: unknown): string {
  const { damaged, list, newer, storage } = Copy.studio;
  if (error instanceof StorageFailed && error.reason === "full")
    return storage.full;
  if (error instanceof AccountUnreachable) return list.unreachable;
  if (error instanceof AccountFull) return list.full;
  // Trying again never helps these, and its own page says the same.
  if (error instanceof DocumentUnreadable) return damaged.title;
  if (error instanceof SchemaTooNew) return newer.title;
  return list.failed;
}
