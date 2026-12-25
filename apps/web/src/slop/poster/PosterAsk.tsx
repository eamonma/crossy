// Where a puzzle is asked for. The poster is the text box: the words are cast in gold where they are typed,
// with nothing else in the way. Next leads to whom for, how large, how hard, the one switch and Make. A phone
// gives the poster the whole window, and a wider one hangs it on the wall in its frame.
import { useMedia } from "../../hooks/useMedia";
import type { AskShows } from "../useAsk";
import { PhonePoster } from "./PhonePoster";
import { usePoster } from "./usePoster";
import { WidePoster } from "./WidePoster";

/** The app's own line between a phone and a desk (styles.css). */
const PHONE = "(max-width: 47.99rem)";

export default function PosterAsk({ ask, onLeave, visit }: AskShows) {
  const poster = usePoster(ask, visit);
  const Drawn = useMedia(PHONE) ? PhonePoster : WidePoster;
  return <Drawn poster={poster} onLeave={onLeave} />;
}
