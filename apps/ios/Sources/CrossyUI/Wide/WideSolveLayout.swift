// A wide window's places as the room's layout, which every piece of the room already reads. All of the difference
// from a phone is settled here, as the layout is made: what reads it asks the same questions of both.

import CoreGraphics

extension SolveLayout {
    init(_ places: WidePlaces, in window: WideWindow) {
        self.places = places
        screen = window.screen
        safeArea = window.safeArea
        deviceClass = .large
        let size = min(window.textSize.rawValue + places.typeSteps, SlotTypeScale.clamp.rawValue)
        slotType = SlotTypeScale(SlotTextSize(rawValue: size) ?? window.textSize)
        deckDrop = 0

        boardBand = places.board
        gridViewport = CGRect(x: places.board.minX, y: 0, width: places.board.width, height: places.board.maxY)
        boardDrawing = gridViewport
        clueSlot = places.clue
        words = places.words
        (bay, story) = (places.story, places.story)

        // Put away, the letters are under the window's foot, where they go down to and come up from.
        let letters =
            places.letters
            ?? WidePlaces.Letters(x: 0, y: window.screen.height, width: window.screen.width, keyHeight: 0, rowPitch: 0)
        letterRows = (0..<3).map(letters.row)
        deck = letterRows[0].union(letterRows[2])
        systemBottomLetterRowEstimate = letterRows[2].midY
        metrics = SolveClassMetrics(letters, clueHeight: places.clue.height)
        pictureInPictureRestLine = letterRows[0].minY - Self.airOverLetters

        largestSquare = WideSums.largestSquare

        verbRow = places.verbs
        verbBlock = places.verbsAreInTwoRows ? VerbBlock(in: places.verbs) : nil
        let keys = verbBlock?.keys ?? VerbKeys(in: places.verbs)
        reactionKey = keys.reaction
        previousKey = keys.previous
        directionBar = keys.direction
        nextKey = keys.next
        pencilKey = keys.pencil
    }

    /// Between the letters and a floating video.
    private static let airOverLetters: CGFloat = 8

    /// The board itself, as its camera opens it: the whole grid, or what is in sight of one too
    /// large to read whole.
    func restingBoard(rows: Int, cols: Int) -> CGRect {
        GridCamera.initial(
            viewport: gridViewport.size, rows: rows, cols: cols, occlusion: gridOcclusion(rows: rows, cols: cols)
        )
        .frame(rows: rows, cols: cols)
        .offsetBy(dx: gridViewport.minX, dy: gridViewport.minY)
        .intersection(boardBand)
    }

    /// The letter keys stand.
    var hasLetters: Bool { places == nil || places?.letters != nil }
    /// The clue is in the phone's clue bar, and not set by a layout.
    var hasClueBar: Bool { places?.clueSetter != .layout }
    /// The board goes on under the clue bar, to the keys (L4).
    var drawsUnderClueBar: Bool { boardDrawing.maxY > gridViewport.maxY }
}
