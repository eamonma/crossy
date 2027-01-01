// The solve screen's layout, Home Row (design/solve/UX.md, owner ruling 2026-12-05).
// One pure function of (screen size, safe area, text size) produces every band and every
// key frame, in screen coordinates; the views are thin readers of the result. The
// function takes no clue, no puzzle, no room state: that is how clue length can never
// move the board, the slot, a key, or the reaction key (rule L2), and how the board's
// frame is final on the first rendered frame (DESIGN.md §2, the constant-built inset).
// The text size is a setting, like the screen, never content: it sets the slot's height
// (design/solve/ACCESSIBILITY.md, A2), and the board band pays for it point for point.
//
// Construction runs from the bottom up: the safe area, the class's pad, the verb row,
// three letter rows on the class's pitch, the gap, the constant clue slot, the gap, and
// the board band reaching up to the toolbar's gap. Leftover height belongs to the band,
// and the board sits on the band's floor, so slack rises (L5).

import CoreGraphics

/// The solve screen's device class, picked by width alone (design/solve/UX.md).
public enum SolveDeviceClass: Equatable, Sendable {
    /// Under 380 pt: the SE and mini class.
    case compact
    /// 380 to 419 pt: the standard phones.
    case standard
    /// 420 pt and up: the Plus and Pro Max class.
    case large

    public init(width: CGFloat) {
        if width < 380 {
            self = .compact
        } else if width < 420 {
            self = .standard
        } else {
            self = .large
        }
    }
}

/// The per-class constants (design/solve/UX.md, the device-class table). Every gap is
/// 12 pt or less (L5). The clue slot's height is the one text-size-dependent value:
/// three lines plus the class's air (design/solve/ACCESSIBILITY.md), the step's line on
/// compact and standard, the clue's on large, clamped at AX1 by `SlotTypeScale`.
public struct SolveClassMetrics: Equatable, Sendable {
    public let gapAboveBoard: CGFloat
    public let gapBoardToClue: CGFloat
    /// The air the slot holds around its three lines: 10, 14, 22.
    public let clueAir: CGFloat
    /// 3 x line + air: 58, 62 and 76 at Large.
    public let clueHeight: CGFloat
    public let gapClueToDeck: CGFloat
    public let keyHeight: CGFloat
    /// Key height plus the vertical gap between rows.
    public let rowPitch: CGFloat
    /// The air under the verb row, above the safe area.
    public let bottomPad: CGFloat

    public init(_ deviceClass: SolveDeviceClass, textSize: SlotTextSize = .large) {
        switch deviceClass {
        case .compact:
            gapAboveBoard = 4
            gapBoardToClue = 8
            clueAir = 10
            gapClueToDeck = 8
            keyHeight = 44
            rowPitch = 50
            bottomPad = 8
        case .standard:
            gapAboveBoard = 4
            gapBoardToClue = 6
            clueAir = 14
            gapClueToDeck = 8
            keyHeight = 50
            rowPitch = 57
            bottomPad = 24
        case .large:
            gapAboveBoard = 6
            gapBoardToClue = 10
            clueAir = 22
            gapClueToDeck = 10
            keyHeight = 53
            rowPitch = 61
            bottomPad = 28
        }
        let scale = SlotTypeScale(textSize)
        let line = deviceClass == .large ? scale.clueLine : scale.stepLine
        clueHeight = 3 * line + clueAir
    }

    /// A wide window's keys (Wide/WideWindow.swift). Its gaps are its layout's, so there are none here.
    init(_ letters: WidePlaces.Letters, clueHeight: CGFloat) {
        (gapAboveBoard, gapBoardToClue, clueAir, gapClueToDeck, bottomPad) = (0, 0, 0, 0, 0)
        self.clueHeight = clueHeight
        keyHeight = letters.keyHeight
        rowPitch = letters.rowPitch
    }
}

/// The verbs' five keys. In a row (design/solve/UX.md): the reaction key as wide as REBUS, previous and next at
/// DeckLayout.verbArrowRatio of it (owner, 2026-12-06), the bar between, and the pencil key as wide as backspace at
/// the trailing end (D33).
struct VerbKeys: Equatable {
    let reaction: CGRect
    let previous: CGRect
    let direction: CGRect
    let next: CGRect
    let pencil: CGRect

    init(in row: CGRect) {
        func key(after last: CGRect?, _ width: CGFloat) -> CGRect {
            CGRect(
                x: last.map { $0.maxX + DeckLayout.keySpacing } ?? row.minX, y: row.minY, width: max(0, width),
                height: row.height)
        }
        reaction = key(after: nil, DeckLayout.verbKeyWidth(deckWidth: row.width))
        previous = key(after: reaction, DeckLayout.verbArrowWidth(deckWidth: row.width))
        direction = key(after: previous, DeckLayout.directionBarWidth(deckWidth: row.width))
        next = key(after: direction, DeckLayout.verbArrowWidth(deckWidth: row.width))
        pencil = key(after: next, DeckLayout.pencilKeyWidth(deckWidth: row.width))
    }
}

/// The verbs where a wide window has too little width for them in a row: three keys over three, the last of the upper
/// three another's (WidePlaces.keysButton). The reaction key is first, so that the open fan has the other places and
/// stands over nothing.
struct VerbBlock: Equatable {
    let upper: [CGRect]
    let lower: [CGRect]

    init(in block: CGRect) {
        let height = (block.height - DeckLayout.keySpacing) / 2
        func row(_ y: CGFloat) -> [CGRect] { Self.row(3, in: block, y: y, height: height) }
        upper = row(block.minY)
        lower = row(block.maxY - height)
    }

    var keys: VerbKeys {
        VerbKeys(reaction: upper[0], previous: lower[0], direction: lower[1], next: lower[2], pencil: upper[1])
    }

    /// The fan: the rest of the upper row, and the lower row, with the call at its end.
    func fan(count: Int, withCall: Bool) -> (slots: [CGRect], call: CGRect) {
        let over = Array(upper.dropFirst().prefix(count))
        let under = count - over.count
        let block = lower[0].union(lower[2])
        let row = Self.row(max(1, under + (withCall ? 1 : 0)), in: block, y: block.minY, height: block.height)
        let last = row[row.count - 1]
        let round = min(last.width, last.height)
        return (
            over + row.prefix(under),
            CGRect(x: last.midX - round / 2, y: last.midY - round / 2, width: round, height: round))
    }

    private static func row(_ count: Int, in block: CGRect, y: CGFloat, height: CGFloat) -> [CGRect] {
        let width = (block.width - DeckLayout.keySpacing * CGFloat(count - 1)) / CGFloat(count)
        return (0..<count).map {
            CGRect(x: block.minX + CGFloat($0) * (width + DeckLayout.keySpacing), y: y, width: width, height: height)
        }
    }
}

extension VerbKeys {
    init(reaction: CGRect, previous: CGRect, direction: CGRect, next: CGRect, pencil: CGRect) {
        (self.reaction, self.previous, self.direction, self.next, self.pencil) =
            (reaction, previous, direction, next, pencil)
    }
}

/// The room container's safe-area insets: `top` is the status bar plus the system
/// toolbar, `bottom` the home indicator.
public struct SolveSafeArea: Equatable, Sendable {
    public var top: CGFloat
    public var bottom: CGFloat

    public init(top: CGFloat, bottom: CGFloat) {
        self.top = top
        self.bottom = bottom
    }
}

public struct SolveLayout: Equatable, Sendable {
    /// One horizontal band of the screen, for the tiling check (L6).
    public struct Band: Equatable, Sendable {
        public let name: String
        public let range: ClosedRange<CGFloat>
    }

    /// How far past the verb row (above or below) a held finger still counts as on
    /// the fan: hold-slide is a coarse gesture and the thumb occludes the target.
    public static let fanHoldSlack: CGFloat = 18
    /// How far past the reaction key a release still reads as on the key.
    public static let reactionKeySlack: CGFloat = 10
    /// The largest shortfall the full-width snap absorbs (design/solve/UX.md).
    public static let fullWidthSnapLimit: CGFloat = 8
    /// Rule L1's tolerance: the bottom letter row within this of the system's.
    public static let homeRowTolerance: CGFloat = 10

    /// The system keyboard's bottom letter-row centre, as an offset above the safe
    /// area's bottom edge: 122 pt on the large class and 108 on the others with a home
    /// indicator (both read off iOS 27 simulator screenshots, 440x956 and 390x844), 81
    /// on a phone with none (derived from a 216 pt keyboard of four 54 pt rows on
    /// 375x667, not measured).
    static func systemBottomLetterRow(
        screenHeight: CGFloat, safeBottom: CGFloat, deviceClass: SolveDeviceClass
    ) -> CGFloat {
        let offset: CGFloat =
            deviceClass == .large ? 122 : (safeBottom > 0 ? 108 : 81)
        return screenHeight - safeBottom - offset
    }

    public let screen: CGSize
    public let safeArea: SolveSafeArea
    public let deviceClass: SolveDeviceClass
    /// The slot's type at the layout's text size, already clamped at AX1: two text
    /// sizes past the clamp produce equal layouts.
    public let slotType: SlotTypeScale
    public let metrics: SolveClassMetrics
    /// The largest rectangle the board may take: full width, from the toolbar's gap to
    /// the clue slot's gap. The board itself is `boardFrame(rows:cols:)`.
    public let boardBand: CGRect
    public let clueSlot: CGRect
    /// The three letter rows, top to bottom, each the deck's full width at key height.
    public let letterRows: [CGRect]
    public let verbRow: CGRect
    public let reactionKey: CGRect
    public let previousKey: CGRect
    public let directionBar: CGRect
    public let nextKey: CGRect
    /// The pencil key (D33): the verb row's trailing end, under backspace.
    public let pencilKey: CGRect
    /// How far the full-width snap lowered the deck (and the clue slot on it) from
    /// the class's resting position: 0, or the board's shortfall of 8 pt or less.
    public let deckDrop: CGFloat
    /// The layout's estimate of the system keyboard's bottom letter-row centre (L1).
    public let systemBottomLetterRowEstimate: CGFloat

    /// The whole deck: the letter rows through the verb row, or in a wide window, where the
    /// verb row may stand elsewhere, the letter rows.
    public let deck: CGRect

    /// The letter rows alone.
    public var letterDeck: CGRect { letterRows[0].union(letterRows[2]) }

    /// Where a deck-less state (Watching, the abandoned notice) stands its content: a
    /// phone's letter rows.
    let words: CGRect

    /// The grid's viewport: the screen's top edge (the board may bleed under the
    /// transparent toolbar when panned) down to the board band's floor, full width. The
    /// board's window ends here: what rests, what a pan may hide and what a finger may
    /// press are all measured against it (L4). The finished board is drawn no farther.
    public let gridViewport: CGRect

    /// Where the board being solved is drawn: on under the clue slot to the deck's top, and
    /// never under a key (L4). Its window is `gridViewport`'s still, since the rest is
    /// occluded (`gridOcclusion(rows:cols:in:)`).
    public let boardDrawing: CGRect

    /// The finished room's record: the clue slot and the deck, the space the keyboard left.
    let bay: CGRect
    /// The finished room's story: under the board band, the full width, to the screen's
    /// bottom edge.
    let story: CGRect

    /// The largest a square of the board is drawn: past it a board gains nothing from the room there is.
    let largestSquare: CGFloat
    /// The verbs in two rows, where a wide window has them so; nil for a row of them.
    let verbBlock: VerbBlock?

    /// A wide window's own answer, which this layout was made from (Wide/); nil on a phone.
    let places: WidePlaces?

    // MARK: - The function

    public static func make(
        screen: CGSize, safeArea: SolveSafeArea, textSize: SlotTextSize = .large
    ) -> SolveLayout {
        SolveLayout(screen: screen, safeArea: safeArea, textSize: textSize)
    }

    private init(screen: CGSize, safeArea: SolveSafeArea, textSize: SlotTextSize) {
        self.screen = screen
        self.safeArea = safeArea
        let deviceClass = SolveDeviceClass(width: screen.width)
        let m = SolveClassMetrics(deviceClass, textSize: textSize)
        self.deviceClass = deviceClass
        self.slotType = SlotTypeScale(textSize)
        self.metrics = m

        let inset = ChromeLayout.inset
        let deckWidth = max(0, screen.width - inset * 2)
        let top = max(0, safeArea.top)
        let bottom = max(0, safeArea.bottom)
        let estimate = Self.systemBottomLetterRow(
            screenHeight: screen.height, safeBottom: bottom, deviceClass: deviceClass)
        systemBottomLetterRowEstimate = estimate

        // The full-width snap: a height-bound board that would fall short of the
        // screen's width by 8 pt or less reads as a sliver of canvas beside it, a
        // mistake. The deck drops by exactly the shortfall (out of the pad under the
        // verb row, the clue slot riding on it) and the board runs the full width,
        // unless the drop would break rule L1, which wins.
        let restingVerbTop = screen.height - bottom - m.bottomPad - m.keyHeight
        let restingBand =
            restingVerbTop - m.rowPitch * 3 - m.gapClueToDeck - m.clueHeight
            - m.gapBoardToClue - (top + m.gapAboveBoard)
        let shortfall = screen.width - restingBand
        let restingBottomRow = restingVerbTop - m.rowPitch + m.keyHeight / 2
        let snaps =
            shortfall > 0 && shortfall <= Self.fullWidthSnapLimit && shortfall <= m.bottomPad
            && abs(restingBottomRow + shortfall - estimate) <= Self.homeRowTolerance
        deckDrop = snaps ? shortfall : 0

        // Bottom up: the verb row sits the class's pad (less any snap) above the
        // safe area.
        let verbTop = restingVerbTop + deckDrop
        verbRow = CGRect(x: inset, y: verbTop, width: deckWidth, height: m.keyHeight)
        letterRows = (0..<3).map { row in
            CGRect(
                x: inset, y: verbTop - m.rowPitch * CGFloat(3 - row),
                width: deckWidth, height: m.keyHeight)
        }

        let clueBottom = letterRows[0].minY - m.gapClueToDeck
        clueSlot = CGRect(
            x: inset, y: clueBottom - m.clueHeight, width: deckWidth, height: m.clueHeight)

        let bandTop = top + m.gapAboveBoard
        let bandBottom = max(bandTop, clueSlot.minY - m.gapBoardToClue)
        boardBand = CGRect(
            x: 0, y: bandTop, width: screen.width, height: bandBottom - bandTop)

        let keys = VerbKeys(in: verbRow)
        reactionKey = keys.reaction
        previousKey = keys.previous
        directionBar = keys.direction
        nextKey = keys.next
        pencilKey = keys.pencil

        places = nil
        largestSquare = GridCamera.maxCellPoints
        verbBlock = nil
        deck = letterRows[0].union(verbRow)
        words = letterRows[0].union(letterRows[2])
        gridViewport = CGRect(x: 0, y: 0, width: screen.width, height: boardBand.maxY)
        boardDrawing = CGRect(x: 0, y: 0, width: screen.width, height: letterRows[0].minY)
        bay = clueSlot.union(verbRow)
        story = CGRect(
            x: 0, y: gridViewport.maxY, width: screen.width, height: max(0, screen.height - gridViewport.maxY))
        pictureInPictureRestLine = clueSlot.maxY
    }

    // MARK: - The board

    /// The board's frame for a grid: as large as fits in the band, sitting on the
    /// band's floor (width-bound boards put the slack above them) and centred
    /// horizontally (height-bound boards split it into side margins), L5. A grid whose
    /// fit would put cells under the legibility floor takes the whole band and pans in
    /// it, today's behavior (the zoom model is queued).
    public func boardFrame(
        rows: Int, cols: Int,
        minimumCell: CGFloat = GridCamera.legibilityFloorScale * GridModule.unit
    ) -> CGRect {
        guard rows > 0, cols > 0, boardBand.width > 0, boardBand.height > 0 else {
            return boardBand
        }
        let cell = min(boardBand.width / CGFloat(cols), boardBand.height / CGFloat(rows))
        guard cell >= minimumCell else { return boardBand }
        let width = cell * CGFloat(cols)
        let height = cell * CGFloat(rows)
        return CGRect(
            x: boardBand.midX - width / 2, y: boardBand.maxY - height,
            width: width, height: height)
    }

    /// The grid camera's standing occlusion in the viewport's own space (which shares
    /// the screen's origin): the window between it and the viewport's floor is exactly
    /// the board's frame, so a fitting board lands where the layout put it. Built from
    /// the layout alone, never a reported frame (DESIGN.md §2).
    public func gridOcclusion(rows: Int, cols: Int) -> GridOcclusion {
        GridOcclusion(
            top: max(0, boardFrame(rows: rows, cols: cols).minY), bottom: 0, largestSquare: largestSquare)
    }

    /// The same window, for a board drawn past the band's floor.
    func gridOcclusion(rows: Int, cols: Int, in drawing: CGRect) -> GridOcclusion {
        var occlusion = gridOcclusion(rows: rows, cols: cols)
        occlusion.bottom = max(0, drawing.maxY - gridViewport.maxY)
        return occlusion
    }

    // MARK: - The fan in the verb row

    /// The open fan's emoji keys: the span of previous, the bar, next and the pencil key
    /// (which steps aside while the fan stands, D33), split into `count` equal keys at
    /// the deck's spacing. Never the reaction key's frame and never above the verb row,
    /// so nothing covers the board or the letters.
    public func fanSlots(count: Int, withCall: Bool = false) -> [CGRect] {
        guard count > 0 else { return [] }
        if let verbBlock { return verbBlock.fan(count: count, withCall: withCall).slots }
        let minX = previousKey.minX
        // With the call key (design/solve/FLARE.md F1) the emoji stop short of it by the
        // wider gap, so the call never reads as a sixth reaction.
        let maxX = withCall ? callKey.minX - Self.callGap : verbRow.maxX
        let span = maxX - minX
        let spacing = DeckLayout.keySpacing
        let width = (span - spacing * CGFloat(count - 1)) / CGFloat(count)
        return (0..<count).map { index in
            CGRect(
                x: minX + CGFloat(index) * (width + spacing), y: verbRow.minY,
                width: width, height: verbRow.height)
        }
    }

    /// The verb row's frames in one fan state (17.1b): the reaction key, identical in
    /// both, and the row's `count` glass pieces. The row is one piece of the instrument
    /// that re-divides itself: closed, the pieces ARE the verb keys (the first is
    /// previous, the last is next, every middle piece rides inside the direction bar so
    /// the bar reads as one surface); open, they are the fan's equal slots. The render
    /// moves each piece between its two frames on one spring, so previous and next
    /// narrow in place and the bar divides into the middle emoji keys, which fan out
    /// past its closed edges.
    public struct VerbRowFrames: Equatable, Sendable {
        public let reactionKey: CGRect
        public let pieces: [CGRect]
    }

    public func verbRowFrames(fanOpen: Bool, count: Int, withCall: Bool = false) -> VerbRowFrames {
        guard count > 0 else { return VerbRowFrames(reactionKey: reactionKey, pieces: []) }
        let pieces: [CGRect]
        if fanOpen {
            pieces = fanSlots(count: count, withCall: withCall)
        } else {
            pieces = (0..<count).map { piece in
                switch Self.closedVerbKey(piece: piece, count: count) {
                case .previousClue: return previousKey
                case .nextClue: return nextKey
                default: return directionBar
                }
            }
        }
        return VerbRowFrames(reactionKey: reactionKey, pieces: pieces)
    }

    /// The verb key a piece IS while the fan is closed: previous on the first, next on
    /// the last, the direction bar's face on the centre piece (whose slot shares the
    /// bar's centre, so the face never slides sideways), nil for the pieces that ride
    /// hidden inside the bar until it divides.
    public static func closedVerbKey(piece: Int, count: Int) -> VerbKey? {
        guard count >= 3 else { return piece == 0 ? .direction : nil }
        if piece == 0 { return .previousClue }
        if piece == count - 1 { return .nextClue }
        return piece == count / 2 ? .direction : nil
    }

    /// The deck's entrance travel (17.1b): the instrument rises the way the system
    /// keyboard does, from just below the screen's bottom edge, so its first frame
    /// puts the deck's top edge exactly at the screen's bottom.
    public var deckRise: CGFloat { screen.height - letterRows[0].minY }

    /// The fan slot under a finger (screen coordinates), with `fanHoldSlack` of grace
    /// above, below and past the trailing edge; nil on the reaction key, left of the
    /// span, or off the row.
    public func fanSlot(at point: CGPoint, count: Int, withCall: Bool = false) -> Int? {
        guard count > 0 else { return nil }
        if verbBlock != nil {
            return fanSlots(count: count, withCall: withCall).firstIndex { Self.reach($0).contains(point) }
        }
        let slack = Self.fanHoldSlack
        guard point.y >= verbRow.minY - slack, point.y <= verbRow.maxY + slack else {
            return nil
        }
        let minX = previousKey.minX
        // With the call key the emoji end halfway into the gap before it; past that the
        // finger is on the call key, never on an emoji.
        let maxX = withCall ? callKey.minX - Self.callGap / 2 : verbRow.maxX + slack
        guard point.x >= minX - DeckLayout.keySpacing, point.x <= maxX else {
            return nil
        }
        let slots = fanSlots(count: count, withCall: withCall)
        let pitch = slots[0].width + DeckLayout.keySpacing
        let index = Int(((point.x - minX) / pitch).rounded(.down))
        return min(max(index, 0), count - 1)
    }

    /// A key of a fan in two rows, and half the gap round it: a finger between two rows is on one of them.
    private static func reach(_ key: CGRect) -> CGRect {
        key.insetBy(dx: -DeckLayout.keySpacing / 2, dy: -DeckLayout.keySpacing / 2)
    }

    // MARK: - The call key (design/solve/FLARE.md F1)

    /// The gap between the last emoji and the call key: half again the deck's spacing, so
    /// with the call's round face it reads as its own key, never a sixth reaction, while
    /// every emoji key keeps the 44 pt touch floor on the narrowest phone.
    public static let callGap: CGFloat = DeckLayout.keySpacing * 1.5

    /// The call key: round, the verb row's height across, at the row's trailing end under
    /// backspace, where the pencil key stands while the fan is closed. It stands only while
    /// the fan is open for a seated player in an ongoing game (F2).
    public var callKey: CGRect {
        if let verbBlock { return verbBlock.fan(count: ReactionPolicy.defaultSet.count, withCall: true).call }
        return CGRect(
            x: verbRow.maxX - verbRow.height, y: verbRow.minY,
            width: verbRow.height, height: verbRow.height)
    }

    /// Whether a point is on the call key: the key, or the emoji gap's far half and the
    /// fan's slack past the row's end and above and below it.
    public func isOnCallKey(_ point: CGPoint) -> Bool {
        if verbBlock != nil { return Self.reach(callKey).contains(point) }
        let slack = Self.fanHoldSlack
        guard point.y >= verbRow.minY - slack, point.y <= verbRow.maxY + slack else {
            return false
        }
        return point.x > callKey.minX - Self.callGap / 2 && point.x <= verbRow.maxX + slack
    }

    /// Whether a release lands on the reaction key (with a small slack): the tap
    /// fallback that stands the fan open, or closes a standing one.
    public func isOnReactionKey(_ point: CGPoint) -> Bool {
        reactionKey.insetBy(dx: -Self.reactionKeySlack, dy: -Self.reactionKeySlack)
            .contains(point)
    }

    // MARK: - The clue list over the keys (17.4)

    /// The open clue list's frame (17.4, design/solve/UX.md): it hangs from the clue
    /// slot's bottom edge and unrolls down over the deck (letter rows, verb row and the
    /// pad under it) to the safe-area bottom, at the slot's width. Choosing a clue is
    /// when you want the board and the one time you do not need keys, so the list takes
    /// the keys' half of the screen and never the board's (L4 holds while it is open).
    public var clueListFrame: CGRect {
        let bottom = max(clueSlot.maxY, screen.height - max(0, safeArea.bottom))
        return CGRect(
            x: clueSlot.minX, y: clueSlot.maxY, width: clueSlot.width,
            height: bottom - clueSlot.maxY)
    }

    /// The open browser's whole surface: the slot, which stays put as the pinned
    /// header, and the list beneath it. The melt's open frame mid-solve.
    public var clueBrowserFrame: CGRect { clueSlot.union(clueListFrame) }

    // MARK: - The keyboard's frame

    /// DESIGN: where a Picture in Picture or FaceTime window's bottom edge should rest
    /// while the deck stands. The owner's rulings, both 2026-12-14: "the pip should sit
    /// over the clues", and, once its bottom edge sat on the Q row's top, "the video is
    /// too close to the keyboard". So the line is the clue slot's bottom edge. The window
    /// covers exactly the clue, and the deck keeps the air it always had above it (the
    /// class's `gapClueToDeck`). Read off the layout: no number of its own, so it holds on
    /// every device class and at every text size by construction.
    /// A wide window's clue may stand anywhere, so there the line is just over the letters.
    public let pictureInPictureRestLine: CGFloat

    /// The frame the room publishes to the system as the keyboard's while the deck stands
    /// (DeckClaim). DERIVED, never tuned: iOS rests a floating window's bottom edge a
    /// margin above the keyboard's top (SystemPictureInPicture, a measurement), so the
    /// published top is the rest line plus that margin, which puts it inside the letter
    /// rows. The frame is not the deck's outline; it is only what the system has to be
    /// told for the window to land on the rest line, and since nothing in it is drawn or
    /// touched its shape is free. Clamped so it can never reach up over the clue slot or
    /// start below the screen. It runs edge to edge and down to the screen's bottom, which
    /// is where the system keyboard's own frame ends.
    public var keyboardClaim: CGRect {
        let wanted = pictureInPictureRestLine + SystemPictureInPicture.restMargin(for: deviceClass)
        let top = min(screen.height, max(pictureInPictureRestLine, wanted))
        return CGRect(x: 0, y: top, width: screen.width, height: screen.height - top)
    }

    // MARK: - The bands (L6)

    /// The screen, top to bottom, as abutting bands.
    public var bands: [Band] {
        let top = max(0, safeArea.top)
        let safeBottom = screen.height - max(0, safeArea.bottom)
        let edges: [(String, CGFloat)] = [
            ("status bar and toolbar", 0),
            ("gap above the board", top),
            ("board band", boardBand.minY),
            ("gap under the board", boardBand.maxY),
            ("clue slot", clueSlot.minY),
            ("gap under the clue", clueSlot.maxY),
            ("deck", letterRows[0].minY),
            ("pad under the deck", verbRow.maxY),
            ("safe area", safeBottom),
        ]
        return edges.enumerated().map { index, edge in
            let upper = index + 1 < edges.count ? edges[index + 1].1 : screen.height
            return Band(name: edge.0, range: min(edge.1, upper)...max(edge.1, upper))
        }
    }
}
