// Whether a person's own sentence may say tonight (design/post-game/PERSONALITIES.md, the words;
// vectors/endgame/personalities/tonight.json). Read on the device's own clock: the evening runs from
// five in the afternoon to four in the morning, and the small hours belong to the evening before.
const EVENING = 17;
const MORNING = 4;

/** The evening a moment is in, named by the date it began on, or null in the daytime. */
function eveningOf(at: Date): string | null {
  const hour = at.getHours();
  if (hour >= MORNING && hour < EVENING) return null;
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  if (hour < MORNING) day.setDate(day.getDate() - 1);
  return `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
}

export function isTonight(finishedAt: string | null, now: Date): boolean {
  if (finishedAt === null) return false;
  const finish = new Date(finishedAt);
  if (Number.isNaN(finish.getTime()) || finish > now) return false;
  const evening = eveningOf(finish);
  return evening !== null && evening === eveningOf(now);
}
