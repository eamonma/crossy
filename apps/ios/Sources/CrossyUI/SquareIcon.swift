// Crossy's own icons on the phone: the Squares set, drawn once in packages/icons for every platform and
// written here as SF Symbols (Resources/Squares.xcassets, by `pnpm icons:gen`). They stand for a
// feature; a system symbol stays wherever it says what a press does.
import SwiftUI

public enum SquareIcon: String, CaseIterable, Sendable {
    case newGame = "squares.new"
    case puzzles = "squares.puzzles"
    case rooms = "squares.rooms"
    case studio = "squares.studio"

    /// A symbol, so the system sizes it with the text beside it and tints it when its tab is chosen.
    public var image: Image { Image(rawValue, bundle: .module) }
}
