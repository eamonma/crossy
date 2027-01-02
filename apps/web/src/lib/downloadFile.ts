/** Save something as a file, as the browser saves any other. */
export function downloadFile(file: Blob, name: string): void {
  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // On the next tick, when the click has read it.
  setTimeout(() => URL.revokeObjectURL(href), 0);
}
