// Text on the clipboard, when it is there already and when it has to be asked for first.

/**
 * Safari lets a page write to the clipboard only inside the press, so text still on its way is handed
 * over there and then, as something that will come. A browser without that (`ClipboardItem`) takes the
 * text once it is here.
 */
export async function writeClipboard(
  text: string | Promise<string>,
): Promise<void> {
  const { clipboard } = navigator;
  if (
    typeof text !== "string" &&
    typeof ClipboardItem === "function" &&
    typeof clipboard.write === "function"
  )
    return clipboard.write([
      new ClipboardItem({
        "text/plain": text.then((it) => new Blob([it], { type: "text/plain" })),
      }),
    ]);
  return clipboard.writeText(await text);
}
