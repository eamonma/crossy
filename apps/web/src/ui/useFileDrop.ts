import { useEffect, useRef, useState } from "react";

/** How long after the last word of a drag it is over. A browser says one is going on far more often. */
const DRAG_OVER_MS = 600;

/** A file dragged over the page, and dropped anywhere in the window: missing the page would otherwise open
 * the file in its place. Answers whether one is being dragged. */
export function useFileDrop(
  onFiles: (files: readonly File[]) => void,
): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    let last: ReturnType<typeof setTimeout> | undefined;
    const ofFiles = (e: DragEvent): boolean =>
      e.dataTransfer?.types.includes("Files") === true;
    const dragged = (e: DragEvent): void => {
      if (!ofFiles(e)) return;
      e.preventDefault();
      setOver(true);
      clearTimeout(last);
      last = setTimeout(() => setOver(false), DRAG_OVER_MS);
    };
    const dropped = (e: DragEvent): void => {
      if (!ofFiles(e)) return;
      e.preventDefault();
      clearTimeout(last);
      setOver(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length > 0) latest.current(files);
    };
    window.addEventListener("dragover", dragged);
    window.addEventListener("drop", dropped);
    return () => {
      clearTimeout(last);
      window.removeEventListener("dragover", dragged);
      window.removeEventListener("drop", dropped);
    };
  }, []);
  return over;
}
