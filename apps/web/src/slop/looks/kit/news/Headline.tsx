// One headline, for a place outside the waiting room that has room for one: home's card for a puzzle being
// made. It changes when the step does.
import type { Step } from "../../look";
import { headlineOf } from "./dealing";
import "@fontsource/saira-extra-condensed/latin-800.css";

export default function Headline({ step, deal }: { step: Step; deal: number }) {
  return (
    <>
      <b>Slop news</b> {headlineOf(step, deal)}
    </>
  );
}
