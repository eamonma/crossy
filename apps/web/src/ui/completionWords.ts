// The completion moment's words in the room's chrome, not yet on the copy catalog: the room
// change list leaves the completion moment, post-game and analysis for their own round. They sit
// here, outside the copy ratchet, so the room files that show them (GameToolbar, Clues, LiveApp)
// can join it. When that round lands, these move to their keys and this file goes.
export const COMPLETION_WORDS = {
  /** The toolbar's badge once the room is solved. */
  done: "Done",
  /** The phone's clue bar label once the sheet opens on Analysis. */
  showCluesAndAnalysis: "Show all clues and analysis",
  /** The completed sheet's spoken title. */
  cluesAndAnalysis: "Clues and Analysis",
  /** The completed sheet's close button. */
  close: "Close",
  /** The contribution mosaic standing in for the solved board. */
  solvedGrid: "Solved crossword grid",
} as const;
