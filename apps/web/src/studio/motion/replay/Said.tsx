// What is said while a run is played again: one sentence, large, and what kind of moment it is over
// it. The rest waits until the replay is held.
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { Figures } from "../../Figures";
import { Spoken } from "./Part";
import type { Shown } from "./Part";

const words = Copy.studioMotion.replay;

export function Said({ replay, state }: Shown) {
  const { sentence, playing, fast, skipped, following, moment } = state;
  const { run } = replay;
  const kind = fast
    ? words.fast
    : skipped > 0
      ? words.skipped({ count: skipped })
      : "";
  const why =
    playing && !fast && moment.part === "fill" && moment.at >= 0
      ? run.isDead(moment.step)
      : false;
  return (
    <div className="rp-said">
      <p className="rp-kind">
        <span className="rp-tag">{words.label}</span>
        <Figures>{kind}</Figures>
      </p>
      {following !== null && (
        <div className="rp-following">
          <p>
            <b>{words.following({ entry: run.nameOf(following.slot) })}</b>
            {following.tried > 0
              ? words.followed({ count: following.tried })
              : words.notChosen}
            {following.emptied > 0 &&
              ` ${words.emptied({ count: following.emptied })}`}
          </p>
          <Button variant="quietLink" onClick={() => replay.follow(null)}>
            {words.stopFollowing}
          </Button>
        </div>
      )}
      <h2 className="rp-sentence" data-fast={fast || undefined}>
        <Figures>{sentence}</Figures>
      </h2>
      <Spoken {...state} />
      {why && (
        <Button variant="quietLink" onClick={() => replay.pause()}>
          {words.why}
        </Button>
      )}
    </div>
  );
}
