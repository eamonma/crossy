// Short things to shout on a star, a seal or a ribbon.
//
// These decks and the ones in each look's folder are jokes, and are not in the copy catalog: its table is
// one object that every page of the app loads, and a look's jokes load with the look and nowhere else. They
// are held to Slop's own list of banned words all the same (looks.test.tsx reads it from copy/slop.yaml).
// A joke is about nobody in particular, and about no country, religion or disaster. Nor may one hint that
// a clue or a grid was sent back, since nobody is told so.
import type { Deck } from "../look";

export const SEALS: Deck = {
  ahead: [
    "Hold the line!",
    "VIP queue",
    "Now with rope!",
    "Free waiting!",
    "Worth the wait*",
    "As seen in line",
    "Please hold",
    "Standing room only",
  ],
  finding: [
    "Now with words!",
    "Real nouns!",
    "100% alphabet",
    "Solar powered",
    "Contains verbs",
    "Hand picked",
    "Free range vowels",
    "26 letters!",
    "Farm fresh",
  ],
  placing: [
    "So square!",
    "Blacker black",
    "4 corners!",
    "Extra grid",
    "Symmetry!",
    "Marble effect",
    "Wow, a row",
    "Now in 2D",
    "Structural!",
  ],
  writing: [
    "Low in puns",
    "Real ink",
    "8 arms!",
    "Extra commas",
    "New clue smell",
    "Certified wit",
    "Typed by hand",
    "May contain rivers",
    "Bold!",
  ],
  checking: [
    "Judge on site",
    "Exhibit A",
    "Triple sealed",
    "Nearly legal",
    "Pedant proof",
    "Court is in",
    "Fact inside!",
    "Under oath",
    "Wigs included",
  ],
  quiet: [
    "Still gold!",
    "More seals!",
    "Bonus seal",
    "Seal of seals",
    "Ask about corn",
    "Extra shiny",
    "Slow cooked",
    "Limited edition",
    "Batteries included",
  ],
  ready: [
    "Ta-da!",
    "1 whole crossword",
    "Fresh!",
    "Serve at once",
    "As promised",
    "Hot!",
    "All seals must go",
    "Finally!",
  ],
  over: [
    "Sold out",
    "Closed",
    "Oh well",
    "Void",
    "Out of sun",
    "Returned",
    "Not today",
    "Sorry!",
  ],
};
