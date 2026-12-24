// What a press on a chair opens: who sits there, since when, and, for whoever may, the way to take the
// chair back.
import { wholeName } from "@crossy/protocol";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { relativeTime } from "../ui/homeData";
import { CrewFace } from "./CrewFaces";
import { canRemove, canTakeBack } from "./questions";
import { calledAtTable } from "./words";

const C = Copy.crews.person;

export function PersonDetails({
  crew,
  userId,
  you,
  now,
  onRemove,
}: {
  crew: Crew;
  userId: string;
  you: string;
  now: Date;
  onRemove: () => void;
}) {
  const person = crew.people.find((one) => one.userId === userId);
  if (person === undefined) return null;
  const facts = person.asked
    ? [C.notIn]
    : [
        ...(crew.madeBy === userId ? [C.madeCrew] : []),
        ...(person.joinedAt === null || crew.madeBy === userId
          ? []
          : [C.joined({ ago: relativeTime(person.joinedAt, now) })]),
      ];
  return (
    <>
      <div className="flex items-center gap-2">
        <CrewFace
          person={person}
          name={calledAtTable(crew.people).get(userId) ?? ""}
          you={you}
          size="lg"
        />
        <div className="min-w-0">
          <div className="font-semibold text-text wrap-anywhere">
            {wholeName(person.name) ?? Copy.common.someone}
          </div>
          {facts.map((fact) => (
            <div key={fact} className="text-caption text-text-muted">
              {fact}
            </div>
          ))}
        </div>
      </div>
      {canRemove(crew, person, you) && (
        <Button variant="destructive" size="lg" onClick={onRemove}>
          {C.remove}
        </Button>
      )}
      {canTakeBack(crew, person, you) && (
        <Button variant="secondary" size="lg" onClick={onRemove}>
          {C.takeBack}
        </Button>
      )}
    </>
  );
}
