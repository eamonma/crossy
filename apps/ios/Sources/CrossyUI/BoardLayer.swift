// Every layer the solve board paints, and what each does while the board makes room for a clue
// that names another (design/solve/SALIENCE.md Y1). The tests hold this table equal to
// vectors/salience/layers.json, and hold every paint call of the board to a layer named here, so
// a new mark on the board fails until it has a tier.

/// A layer's rank while the board makes room.
public enum BoardTier: String, Sendable, Equatable {
    /// Letters, numbers, your own marks, wrong marks: never steps back.
    case never
    /// The linked entries and a call's marks.
    case asks
    /// Friends' marks and stickers: gives up half.
    case back
}

public enum BoardLayer: String, CaseIterable, Sendable, Equatable {
    case blackSquare, plainSquare, lines, frame
    /// A maker's picture, with the veil and the rims that keep what is written on it readable (Pictures/).
    case picture
    case letter, pencilLetter, number, circle, shading
    case ownSquare, ownWord, ownOutline, pencilUnderline
    case rebusRing, rebusLens
    case wrongMark, checkReveal, conflictFlash
    /// A friend's ring round their square in the outlined style, held to 3:1.
    case friendRing
    case crosstopher
    /// The endgame's word view, over a finished board.
    case wordLoupe
    case linked, calledWord, calledSquare
    case friendCoat, friendArrow, friendPuck, friendPhoto, friendCount
    /// The hairline round a friend's word in the outlined style.
    case friendWordOutline
    case sticker
    /// Who wrote each letter, on a finished board or with one person's squares lit from round the board
    /// (Around/), which this rule never meets (Y3).
    case ownerColour

    public var tier: BoardTier {
        switch self {
        case .blackSquare, .plainSquare, .picture, .lines, .frame, .letter, .pencilLetter, .number, .circle,
            .shading, .ownSquare, .ownWord, .ownOutline, .pencilUnderline, .rebusRing, .rebusLens,
            .wrongMark, .checkReveal, .conflictFlash, .friendRing, .crosstopher, .wordLoupe:
            return .never
        case .linked, .calledWord, .calledSquare:
            return .asks
        case .friendCoat, .friendArrow, .friendPuck, .friendPhoto, .friendCount,
            .friendWordOutline, .sticker, .ownerColour:
            return .back
        }
    }
}
