// What the camera looks at, and what is written under it: `picture | caption`.
import { SUITS } from "../look";
import type { Deck } from "../look";
import type { PictureName } from "../kit/pictures";

export const SHOTS: Deck<`${PictureName}|${string}`> = {
  ahead: [
    "jury|The queue, seated by importance",
    "king|He is also waiting",
    "cart|Earlier orders",
    "lobster|Has been here since Tuesday",
    "marlin|The queue is under guard",
    "shuttle|Priority boarding",
    "singer|Entertaining the queue",
    "fork|Cutlery for the queue",
    "muse|Waiting, beautifully",
  ],
  finding: [
    "sun|The sun, looking for words",
    "muse|Had a word. Lost the word.",
    "lawyer|Arguing for a longer word",
    "cherub|The sun, pleased with a verb",
    "marlin|Words sighted from the shore",
    "singer|Announcing a noun",
    "king|A word fit for a pig",
    "lid|Opening a fresh tin of words",
    "octopus|Reading eight dictionaries",
  ],
  placing: [
    "strongman|One square, held correctly",
    "shuttle|Squares are flown in",
    "fountain|The square fountain",
    "lid|Opening a fresh tin of squares",
    "judge|Measuring by eye",
    "lobster|Moved a square without asking",
    "fork|Left a bit",
    "king|Approves of corners",
    "sun|The big lamp, for seeing squares",
  ],
  writing: [
    "octopus|The Head of Clues",
    "cherub|A pencil sharp enough for any clue",
    "muse|The clue will come to her",
    "singer|Reading a clue to the back row",
    "books|Clues, volumes 1 to 900",
    "astronaut|Laughed at own clue",
    "marlin|Disagrees about a comma",
    "lawyer|Dictating with both claws",
    "fork|Not a pencil",
  ],
  checking: [
    "judge|The court will hear every clue",
    "jury|Twelve peers of a clue",
    "lobster|A witness",
    "marlin|Order in the grid",
    "lawyer|For the defence of a pun",
    "books|The rules about rivers",
    "king|Nods at every clue",
    "fork|The official fork",
    "cherub|A second pair of eyes",
  ],
  quiet: [
    "sun|The sun is thinking",
    "fountain|Please enjoy the fountain",
    "muse|Holding a pose",
    "books|Lemons have been provided",
    "cart|Stock, at rest",
    "fork|A fork, at ease",
    "king|Doing the breathing exercise",
    "octopus|Tea for all eight arms",
  ],
  ready: [
    "sun|The sun may go home",
    "astronaut|Cried a little",
    "strongman|May put the square down",
    "singer|The premiere",
    "fountain|Switched on for the occasion",
    "jury|A standing ovation, seated",
    "king|Worth every pig",
    "octopus|Takes a bow, and seven more",
  ],
  over: [
    "lobster|Took the blame",
    "cart|Leftovers",
    "books|A bitter day",
    "lid|Back in the tin",
    "shuttle|The turbine, switched off",
    "jury|Heard the news",
    "muse|Has seen the budget",
    "fork|Put down",
  ],
};
const partsOf = (shot: string): [PictureName, string] =>
  shot.split("|") as [PictureName, string];
export { partsOf };

export const CAPTIONS = Object.fromEntries(
  SUITS.map((suit) => [suit, SHOTS[suit].map((shot) => partsOf(shot)[1])]),
) as unknown as Deck;
