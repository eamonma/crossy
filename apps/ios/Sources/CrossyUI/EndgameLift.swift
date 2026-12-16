// Lift a moment to the TV (design/post-game/ENDGAME-SURFACE.md 2.8, "The TV stages, the phones
// glance"): at rest on a moment, the running line under the board offers the word the moment
// names, and the remote sends today's show-a-word press for it (RoomWordTVButton). A moment that
// names no word offers nothing. Pure.

import CrossyProtocol

public enum EndgameLift {
    /// The word a row's moment names: the first its sentences name. Nil for a word row, the end
    /// row, or a moment that names no word.
    public static func word(_ row: EndgameRow) -> EndgameClue? {
        row.rendered?.clues.first
    }
}
