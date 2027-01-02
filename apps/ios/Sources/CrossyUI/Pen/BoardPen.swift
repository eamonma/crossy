// A pen on a room's board. It follows the pen, has each letter read, and puts it in its square through the selection, as
// every key does (SelectionModel.write). CrossyPen cuts the lines into letters, and a reader says what each one is. Until a
// letter has been read its lines stand in the square for the writer alone, over whatever is there, and nothing is sent.

import CrossyHand
import CrossyPen
import CrossyStore
import Observation
import SwiftUI

@MainActor
@Observable
final class BoardPen: PenTaking {
    /// What it asks of the room. It changes nothing by these.
    struct Room {
        let value: (Int) -> String?
        let hand: (Int) -> String?
        let isMine: (Int) -> Bool
        let isGuess: (Int) -> Bool
        /// A letter from here would be taken.
        let mayWrite: () -> Bool
        /// What is on the board is what the room has.
        let isLive: () -> Bool
    }

    enum Phase {
        /// The pen is down, and the line goes on.
        case drawing
        case lifted
        /// The system took the touch away.
        case cancelled
    }

    /// A letter that has been written and not yet read.
    struct Unread: Identifiable {
        let id = UUID()
        let square: Int
        let strokes: [PenStroke]
        /// As it will be sent, and how that is drawn.
        let hand: String?
        let path: Path
        let isGuess: Bool
        /// What the square had in it when the letter was written.
        let over: String?
        /// The app has been out of sight since.
        var hasBeenAway = false
    }

    /// Ink on its way out, in squares from the board's corner.
    struct Fading: Identifiable {
        let id = UUID()
        let path: Path
        let isGuess: Bool
    }

    /// What a written square was read as, while somebody asks.
    struct Shown: Equatable {
        let square: Int
        let hand: String
        var letter: Character
        /// The letter it is, and the others it may be. Only the writer has any to choose from.
        var choices: [Character]
        let isMine: Bool
    }

    /// The last reading of a letter of this person's.
    private struct Known {
        let hand: String
        let choices: [Character]
        var isInDoubt: Bool
    }

    let room: Room
    let selection: SelectionModel
    @ObservationIgnored private let makeReader: () -> (any LetterReader)?
    @ObservationIgnored private lazy var reader = makeReader()
    @ObservationIgnored private let own: any OwnLetters
    @ObservationIgnored private var letters = PenLetters(grid: PenGrid(rows: 0, cols: 0, blocks: []))

    /// The line under the pen, in squares from the board's corner.
    private(set) var line: PenStroke?
    /// The letter under way.
    private(set) var open: PenLetters.Letter?
    private var isOpenGuess = false
    /// What is being drawn will be a guess (D33).
    var isGuess: Bool { open == nil ? selection.isPencilOn : isOpenGuess }
    private(set) var unread: [Int: Unread] = [:]
    private(set) var fading: [Fading] = []
    /// The squares whose letters are out of sight, under one that is being written or read.
    private(set) var covered: Set<Int> = []
    private(set) var shown: Shown?
    private var known: [Int: Known] = [:]
    /// The tip is on the glass. Until it is up a finger starts nothing on what is written on.
    private(set) var isDown = false

    /// The pen has been up a while, and not in the middle of a word.
    @ObservationIgnored var onRest: () -> Void = {}
    /// The pen has come down on the board.
    @ObservationIgnored var onDown: () -> Void = {}

    @ObservationIgnored private var isInSight = true
    @ObservationIgnored private var waiting: Task<Void, Never>?
    @ObservationIgnored private var hiding: Task<Void, Never>?
    /// Something has been written since the keys were last away for it, or a finger last had the board.
    @ObservationIgnored private var hasWritten = false
    /// Where the cursor was as the pen came down.
    @ObservationIgnored private var stood: GridSelection?

    static let fade = 0.22

    init(
        room: Room, selection: SelectionModel, own: any OwnLetters = NoOwnLetters(),
        reader: @escaping () -> (any LetterReader)?
    ) {
        (self.room, self.selection, self.own, makeReader) = (room, selection, own, reader)
    }

    /// The pen is over this board from now on. What was under way on another is gone with it.
    func stands(over puzzle: GridPuzzle) {
        let grid = PenGrid(rows: puzzle.rows, cols: puzzle.cols, blocks: puzzle.blocks)
        guard grid != letters.grid else { return }
        letters = PenLetters(grid: grid)
        (line, unread, known, shown, fading) = (nil, [:], [:], nil, [])
        settleBoard()
    }

    var cols: Int { letters.grid.cols }

    // MARK: - The pen

    func comesDown() {
        waiting?.cancel()
        stood = selection.selection
        isDown = true
        onDown()
    }

    func goesUp() { isDown = false }

    /// A finger has the board, and the keys are its own.
    func fingerHasIt() { hasWritten = false }

    func takesPress(at point: (x: Double, y: Double)) -> Bool {
        open == nil || open?.square != letters.grid.square(atX: point.x, point.y)
    }

    /// One line, as it comes, in squares from the board's corner.
    func draw(_ stroke: PenStroke?, _ phase: Phase) {
        guard room.mayWrite() else { return stop() }
        waiting?.cancel()
        switch phase {
        case .drawing:
            guard let stroke else { return }
            line = stroke
            take(letters.draws(stroke))
        case .lifted:
            line = nil
            hasWritten = true
            if let stroke { take(letters.drew(stroke, on: board)) }
            wait()
        case .cancelled:
            if let line { fadeOut([(line.path, isGuess)]) }
            line = nil
            wait()
        }
    }

    /// The pen touched a square and drew nothing.
    func pressed(_ stroke: PenStroke) {
        line = nil
        wait()
        // While it might have been a line the cursor went along with it. A press on the square it is then on would turn it.
        if let stood, stood != selection.selection { selection.jump(to: stood) }
        guard let point = stroke.points.first, let square = letters.grid.square(atX: point.x, point.y),
            open?.square != square, unread[square] == nil
        else { return }
        if room.hand(square) == nil {
            selection.tap(cell: square)
        } else {
            stand(on: square)
        }
        ask(square)
    }

    private var board: PenLetters.Board {
        PenLetters.Board(
            isFull: { [self] in room.value($0) != nil || unread[$0] != nil },
            stands: { [self] in unread[$0] != nil || standing($0) != nil })
    }

    private func take(_ events: [PenLetters.Event]) {
        let was = open?.square
        for event in events {
            switch event {
            case .stands(let square): stand(on: square)
            case .letter(let strokes, in: let square): take(strokes, in: square)
            case .rubbedOut(let squares, by: let line): rubOut(squares, by: line)
            case .nothing(let line): fadeOut([(line.path, selection.isPencilOn)])
            }
        }
        if let now = letters.open?.square, now != was || open == nil { isOpenGuess = selection.isPencilOn }
        settleBoard()
    }

    private func settleBoard() {
        if open != letters.open { open = letters.open }
        var squares = Set(unread.keys)
        if let open { squares.insert(open.square) }
        if covered != squares { covered = squares }
    }

    private func stand(on square: Int) {
        if let shown, shown.square != square { self.shown = nil }
        // In the square of an open rebus entry the pen adds to it, as a key does.
        guard selection.rebus?.cell != square else { return }
        let now = selection.selection
        let next = GridSelection(
            cell: square, isAcross: letters.grid.isAcross(from: now.cell, to: square, now: now.isAcross))
        if next != now { selection.jump(to: next) }
    }

    private func wait() {
        waiting?.cancel()
        waiting = Task { [weak self] in
            try? await Task.sleep(for: .seconds(PenLetters.pause))
            guard !Task.isCancelled else { return }
            self?.finish()
            try? await Task.sleep(for: .seconds(PenLetters.rest - PenLetters.pause))
            guard !Task.isCancelled, let self, self.hasWritten else { return }
            self.hasWritten = false
            self.onRest()
        }
    }

    /// The letter under way is whole: the pen has been up for the pause, or the board is going away.
    func finish() { take(letters.finishes()) }

    // MARK: - Reading

    private func take(_ strokes: [PenStroke], in square: Int) {
        let hand = Hand(strokes)?.text
        var drawn = Hand(drawing: strokes)
        // The writer sees what everybody will.
        if let hand, case .hand(let sent) = Hand.read(text: hand) { drawn = sent }
        let one = Unread(
            square: square, strokes: strokes, hand: hand, path: drawn.path(), isGuess: isOpenGuess,
            over: room.value(square))
        unread[square] = one
        known[square] = nil
        if shown?.square == square { shown = nil }
        read(one)
    }

    private func read(_ one: Unread) {
        guard let reader else { return drop(one) }
        Task {
            let reading = await reader.read(one.strokes)
            settle(one.id, in: one.square, reading)
        }
    }

    private func settle(_ id: UUID, in square: Int, _ reading: LetterReading) {
        // Something has been written over it meanwhile, or it was rubbed out.
        guard let one = unread[square], one.id == id else { return }
        // The reader reads only while the app is in front, and the board may be another by then (`returns`).
        guard isInSight, !one.hasBeenAway else { return }
        guard room.mayWrite() else { return drop(one) }
        unread[square] = nil
        selection.write(cell: square, value: reading.letter, hand: one.hand, isGuess: one.isGuess)
        if let hand = one.hand, room.hand(square) == hand {
            known[square] = Known(hand: hand, choices: reading.choices, isInDoubt: !reading.isSure)
        }
        settleBoard()
    }

    /// A letter that will not be one. It goes where its writer can see it go.
    private func drop(_ one: Unread) {
        unread[one.square] = nil
        fadeOut([(placed(one.path, in: one.square), one.isGuess)])
        settleBoard()
    }

    // MARK: - Going away, and coming back

    /// The app is out of sight. A letter still unread is kept, and not sent from there.
    func leaves() {
        finish()
        isInSight = false
        for square in unread.keys { unread[square]?.hasBeenAway = true }
    }

    /// The app is in sight, or the room is live again. What was kept is read now, unless somebody has written in its square
    /// since: theirs stands. It waits for the room, since a board that is not live may not show that they have.
    func returns() {
        isInSight = true
        guard room.isLive() else { return }
        for one in unread.values where one.hasBeenAway {
            guard room.mayWrite(), room.value(one.square) == one.over else {
                drop(one)
                continue
            }
            unread[one.square]?.hasBeenAway = false
            read(one)
        }
    }

    /// The board takes no more letters. What was under way goes where it can be seen to.
    func stop() {
        waiting?.cancel()
        var going: [(Path, Bool)] = []
        if let line { going.append((line.path, isGuess)) }
        if let open = letters.drops() { going.append((placed(open.path, in: open.square), isOpenGuess)) }
        going += unread.values.map { (placed($0.path, in: $0.square), $0.isGuess) }
        (line, unread) = (nil, [:])
        fadeOut(going)
        settleBoard()
    }

    // MARK: - Rubbing out

    private func rubOut(_ squares: [Int], by line: PenStroke) {
        var going = [(line.path, selection.isPencilOn)]
        for square in squares {
            if let open, open.square == square { going.append((placed(open.path, in: square), isOpenGuess)) }
            if let one = unread[square] {
                going.append((placed(one.path, in: square), one.isGuess))
            } else if let hand = standing(square)?.hand, case .hand(let drawn) = Hand.read(text: hand) {
                going.append((placed(drawn.path(), in: square), room.isGuess(square)))
            }
            (unread[square], known[square]) = (nil, nil)
            if shown?.square == square { shown = nil }
            selection.rubOut(cell: square)
        }
        fadeOut(going)
    }

    private func placed(_ path: Path, in square: Int) -> Path {
        let corner = letters.grid.corner(of: square)
        return path.applying(CGAffineTransform(translationX: corner.x, y: corner.y))
    }

    private func fadeOut(_ paths: [(path: Path, isGuess: Bool)]) {
        guard !paths.isEmpty else { return }
        let going = paths.map { Fading(path: $0.path, isGuess: $0.isGuess) }
        fading += going
        Task {
            try? await Task.sleep(for: .seconds(Self.fade + 0.05))
            fading.removeAll { one in going.contains { $0.id == one.id } }
        }
    }

    // MARK: - What a letter was read as

    /// The reading of this square's letter, if it is still the one on the board.
    private func standing(_ square: Int) -> Known? {
        known[square].flatMap { $0.hand == room.hand(square) && room.isMine(square) ? $0 : nil }
    }

    /// The letters nobody is sure of, each with what it was read as. The writer's alone.
    var doubts: [Int: String] {
        known.reduce(into: [:]) { found, one in
            guard one.value.isInDoubt, standing(one.key) != nil, !covered.contains(one.key) else { return }
            found[one.key] = room.value(one.key)
        }
    }

    /// Say what a written square was read as, and to its writer what else it may be. Pressed again, it goes. False for a
    /// square with no hand in it.
    @discardableResult
    func ask(_ square: Int) -> Bool {
        guard !covered.contains(square), let hand = room.hand(square), let value = room.value(square), value.count == 1,
            let letter = value.first, HandShapes.shared.path(hand) != nil
        else {
            shown = nil
            return false
        }
        if let shown, shown.square == square, shown.hand == hand {
            self.shown = nil
            return true
        }
        let isMine = room.isMine(square) && room.mayWrite()
        let reading = standing(square)
        known[square]?.isInDoubt = false
        shown = Shown(square: square, hand: hand, letter: letter, choices: [letter], isMine: isMine)
        if isMine, let reading {
            offer(reading.choices, for: hand)
        } else if isMine, let reader, case .hand(let written) = Hand.read(text: hand) {
            // Written before this room was opened here: it is read again.
            Task { offer(await reader.read(written.strokes).choices, for: hand) }
        }
        hide(after: 4)
        return true
    }

    private static let mostChoices = 5

    private func offer(_ choices: [Character], for hand: String) {
        guard let shown, shown.hand == hand else { return }
        self.shown?.choices = Array(([shown.letter] + choices.filter { $0 != shown.letter }).prefix(Self.mostChoices))
    }

    /// The writer says what it is: the same hand, and another letter.
    func choose(_ letter: Character) {
        guard let shown, shown.isMine, room.hand(shown.square) == shown.hand, room.isMine(shown.square) else {
            self.shown = nil
            return
        }
        if letter != shown.letter {
            selection.write(cell: shown.square, value: letter, hand: shown.hand, isGuess: room.isGuess(shown.square))
            self.shown?.letter = letter
            if case .hand(let written) = Hand.read(text: shown.hand) { own.putRight(written.strokes, as: letter) }
        }
        known[shown.square] = Known(hand: shown.hand, choices: shown.choices, isInDoubt: false)
        hide(after: 0.7)
    }

    /// Nil once the square holds something else.
    var reading: Shown? { shown.flatMap { room.hand($0.square) == $0.hand ? $0 : nil } }

    private func hide(after seconds: Double) {
        hiding?.cancel()
        hiding = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled { self?.shown = nil }
        }
    }
}

extension BoardPen.Room {
    @MainActor
    init(_ store: GameStore) {
        self.init(
            value: { store.renderValue($0) }, hand: { store.renderHand($0) },
            isMine: { store.selfUserId != nil && store.renderWriter($0) == store.selfUserId },
            isGuess: { store.renderPencil($0) },
            mayWrite: {
                store.status == .ongoing && store.sync != .connecting
                    && !store.participants.contains { $0.userId == store.selfUserId && $0.role == .spectator }
            },
            isLive: { store.sync == .live })
    }
}

extension PenStroke {
    /// To fill, in the squares it was drawn in.
    var path: Path { Hand(drawing: [self]).path() }
}

extension PenLetters.Letter {
    var path: Path { Hand(drawing: strokes).path() }
}
