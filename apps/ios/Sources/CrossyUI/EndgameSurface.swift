// The endgame on iOS (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md): a finished room played
// back. The surface's one entry. It takes what the device holds (the two routes' answers, the grid
// and its words, the roster and its colours, the finished board) and the room's own layout, and
// draws the form that follows (ENDGAME.md section 3):
//
//   the play   both routes answered: the board, the log and the word detail
//   the list   Reduce Motion, or a person without the keystrokes: the picks as a list
//   nothing    neither route answered, or the answers are on their way: the room's own finished
//              board stays, with no play control and no notice
//
// The board is drawn in the solve board's own frame (the same camera fit), so nothing moves when
// the stage takes it; the bay is the space the keyboard left. The device decides no moment and
// chooses no sentence. It looks up, formats, draws and paces.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

/// Everything a form draws from, built once per answer.
@MainActor
final class EndgameModel {
    let puzzle: GridPuzzle
    let words: [EndgameWord]
    let people: EndgamePeople
    let log: EndgamePlayLog?
    let picks: [RenderedPick]
    let rows: [EndgameRow]
    let player: EndgamePlayer?
    /// The squares that carry a pick dot at rest: every square of every pick this build can say.
    let dots: Set<Int>
    let painter: StagePainter
    /// The finished board as the room holds it, for a person without the keystrokes.
    let letters: [Int: String]
    let memory = StageMemory()
    /// The words a row can open, in the order the log meets them.
    let wordOrder: [EndgameRowWord]
    /// The log's rows as a screen reader reaches them, built once.
    let spoken: [EndgameSpokenRow]

    init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], people: EndgamePeople,
        letters: [Int: String]
    ) {
        self.puzzle = puzzle
        self.words = words
        self.people = people
        self.letters = letters
        let wire: [EndgamePick]
        var keystrokes: EndgameKeystrokes?
        switch data {
        case .play(let k, let p):
            keystrokes = k
            wire = p
        case .list(let p): wire = p
        case .loading, .rest: wire = []
        }
        picks = EndgameSentences.renderAll(wire, nameOf: people.name)
        dots = Set(picks.flatMap(\.pick.cells))
        if let keystrokes {
            let log = EndgamePlayLog(keystrokes)
            self.log = log
            rows = EndgameRows.rows(
                log: log, finished: keystrokes.rows, picks: picks, words: EndgameRows.index(words))
            // The speed is remembered on the device, 1x until changed (section 2.6).
            player = EndgamePlayer(log: log, rows: rows, speed: EndgameSpeed.stored())
        } else {
            log = nil
            rows = []
            player = nil
        }
        wordOrder = EndgameRows.wordsInOrder(rows)
        spoken = EndgameSpokenRow.rows(rows)
        painter = StagePainter(log: log, colorOf: people.color)
    }

    /// The finished board for a person without the keystrokes: the letters, in ink, unmarked,
    /// since who placed what is not theirs to see.
    func plainBoard() -> [StagePaint?] {
        (0..<puzzle.cellCount).map { cell in
            letters[cell].map { StagePaint(value: $0, wash: nil, ring: nil) }
        }
    }

    func picksOf(_ word: EndgameWord) -> [RenderedPick] {
        EndgameRows.picksOf(picks, clue: word.clue, cells: word.cells)
    }

    private let stories = EndgameStoryCache()

    /// A word's Story: its goes, rows and clock. Nil without the keystrokes.
    func story(_ word: EndgameWord) -> EndgameStoryParts? {
        log.map { stories.parts(word, log: $0, rows: rows) }
    }

    /// The word at a square by the board-tap rule (section 2.7).
    func word(at cell: Int, line: EndgameRow?, open: WordDetailState?) -> EndgameWord? {
        guard !puzzle.blocks.contains(cell) else { return nil }
        return EndgameWordPick.word(
            at: cell, words: words, rows: rows, line: line, open: open?.word.clue, tapped: open?.cell)
    }

    /// The last board painted, by keystrokes landed: most frames land nothing new.
    private var cached: (index: Int, paints: [StagePaint?])?

    func board(atIndex index: Int) -> [StagePaint?] {
        if let cached, cached.index == index { return cached.paints }
        let paints = log == nil ? plainBoard() : painter.board(index: index, puzzle: puzzle)
        cached = (index, paints)
        return paints
    }

    var placedTotal: Int { puzzle.playableCellCount }

    /// Take up where a model built before this one stood: the player's place and motion, and what
    /// the board last drew, so a keystroke already flashed does not flash again.
    func takeUp(from old: EndgameModel, at t: Double) {
        if let player, let before = old.player { player.resume(from: before, at: t) }
        memory.index = old.memory.index
        memory.detailStep = old.memory.detailStep
    }
}

extension EndgameMember {
    /// The room's roster as the endgame takes it: who, their name and their colour. Presence is
    /// left out, so a member coming or going never builds the endgame again.
    public static func roster(_ participants: [Participant]) -> [EndgameMember] {
        participants.map {
            EndgameMember(userId: $0.userId, name: $0.displayName, wireColor: $0.color)
        }
    }
}

/// What a model is built from that can change under it. The model holds the roster of its build
/// (names in its sentences, colours on its squares) and the ground's colours, so any change here
/// builds it again. On a cold open of a finished room the play data can land while the roster is
/// still the REST seed's, with no names and no colours; the welcome's roster is a new build.
struct EndgameBuild: Equatable {
    let data: EndgameData
    let members: [EndgameMember]
    let ground: GridGround
}

/// A scripted intent, for rigs only (simctl cannot tap; the DemoRoom precedent). Each new `id`
/// runs its action once, exactly as the matching touch would.
public struct EndgameCommand: Equatable, Sendable {
    public enum Action: Equatable, Sendable {
        case toggle
        case step(Int)
        case openWord(cell: Int)
        case closeWord
        case land(row: Int)
        /// Hold the open word's replay at a step, as a tap on a row or a thumb on the tape would.
        case holdWord(step: Int)
    }

    public let id: Int
    public let action: Action

    public init(id: Int, action: Action) {
        self.id = id
        self.action = action
    }
}

/// The endgame, for a completed room whose device opted in.
public struct EndgameSurface: View {
    let data: EndgameData
    let puzzle: GridPuzzle
    let words: [EndgameWord]
    let members: [EndgameMember]
    let letters: [Int: String]
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let bay: CGRect
    /// The surface holds back until the room's own completion has settled (a live finish's bloom
    /// plays on the uncovered board first, ENDGAME.md section 3).
    let takesBoard: Bool
    /// Rigs only: the form the lab asks for, over the system's Reduce Motion.
    let reduceMotionOverride: Bool?
    /// Rigs only: a scripted intent.
    let command: EndgameCommand?

    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    @State private var model: EndgameModel?
    @State private var builtFor: EndgameBuild?

    /// `viewport` is the board's viewport and `bay` the record's space, both in this view's own
    /// coordinates (the room's screen space); `occlusion` the board's standing insets, so the
    /// stage fits the grid exactly where the solve board did.
    public init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], members: [EndgameMember],
        letters: [Int: String], ground: GridGround, viewport: CGRect, occlusion: GridOcclusion,
        bay: CGRect, takesBoard: Bool = true, reduceMotionOverride: Bool? = nil,
        command: EndgameCommand? = nil
    ) {
        self.command = command
        self.data = data
        self.puzzle = puzzle
        self.words = words
        self.members = members
        self.letters = letters
        self.ground = ground
        self.viewport = viewport
        self.occlusion = occlusion
        self.bay = bay
        self.takesBoard = takesBoard
        self.reduceMotionOverride = reduceMotionOverride
    }

    private var reduceMotion: Bool { reduceMotionOverride ?? systemReduceMotion }

    private var people: EndgamePeople { EndgamePeople(members: members, ground: ground) }

    public var body: some View {
        ZStack(alignment: .topLeading) {
            if takesBoard, let model {
                if let player = model.player, !reduceMotion {
                    EndgamePlayForm(
                        model: model, player: player, ground: ground, viewport: viewport,
                        occlusion: occlusion, bay: bay, command: command)
                        .transition(.opacity)
                } else if model.log != nil || !model.picks.isEmpty, isListData {
                    EndgameListForm(
                        model: model, ground: ground, viewport: viewport, occlusion: occlusion,
                        bay: bay, command: command)
                        .transition(.opacity)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .animation(.easeOut(duration: 0.32), value: takesBoard && model != nil)
        .onAppear { rebuild() }
        .onChange(of: build) { _, _ in rebuild() }
    }

    private var build: EndgameBuild { EndgameBuild(data: data, members: members, ground: ground) }

    /// The record's space in a room laid out by SolveLayout: the clue slot and the deck, the
    /// space the keyboard left, from the slot's top to the verb row's floor.
    public static func bay(in layout: SolveLayout) -> CGRect {
        layout.clueSlot.union(layout.verbRow)
    }

    private var isListData: Bool {
        switch data {
        case .play, .list: return true
        case .loading, .rest: return false
        }
    }

    /// Build the model again when what it is built from changed. Built again on the same answer
    /// (a roster or a ground), the new model takes up the old one's place and motion; the play
    /// form's own state (an open word, a press) stays with the form, which keeps its identity
    /// across the swap.
    private func rebuild() {
        let next = build
        guard builtFor != next else { return }
        let sameAnswer = builtFor?.data == next.data
        builtFor = next
        switch data {
        case .loading, .rest:
            model = nil
        case .play, .list:
            let built = EndgameModel(
                data: data, puzzle: puzzle, words: words, people: people, letters: letters)
            if sameAnswer, let model {
                built.takeUp(from: model, at: Date().timeIntervalSinceReferenceDate)
            }
            model = built
        }
    }
}

// MARK: - The board, shared by both forms

/// The stage in the solve board's frame, read off one frame.
private struct StageBoard: View {
    let puzzle: GridPuzzle
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let snapshot: StageSnapshot
    let label: String

    var camera: GridCamera {
        GridCamera.initial(
            viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion
        ).clamped(viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion)
    }

    var body: some View {
        EndgameStageCanvas(puzzle: puzzle, ground: ground, camera: camera, snapshot: snapshot)
            .background(Color(rgb: ground.tokens.canvas))
            .frame(width: viewport.width, height: viewport.height)
            .accessibilityElement()
            .accessibilityAddTraits(.isImage)
            .accessibilityLabel(Text(verbatim: label))
    }
}

/// The board's spoken label: the moment, and how many squares of the total are in place.
@MainActor
private func boardLabel(_ model: EndgameModel, pos: Double) -> String {
    guard let log = model.log else {
        return Copy.solve.grid.name(cols: model.puzzle.cols, rows: model.puzzle.rows)
    }
    let index = log.indexAt(pos)
    return Copy.endgame.board.moment(
        time: EndgameSentences.clockDigits(log.toSeconds(pos)), placed: log.placed[index],
        total: model.placedTotal)
}

/// The bay's glass: one piece, the deck's own material.
private struct BayGlass: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, BayMetrics.padding)
            .modifier(ChromeGlassSurface(cornerRadius: BayMetrics.corner))
    }
}

// MARK: - The play

private struct EndgamePlayForm: View {
    let model: EndgameModel
    @Bindable var player: EndgamePlayer
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let bay: CGRect
    let command: EndgameCommand?

    /// The open word, and the square a tap opened it from: it goes when the word closes.
    @State private var detail: WordDetailState?
    @State private var awake = false
    @State private var awakeToken = 0
    @State private var dragAxis: Axis?
    /// A touch on the log: where and when it landed, and the place on the log drawn under the
    /// line then. A touch with a new origin is a new touch, so a cancelled one leaves nothing.
    @State private var logTouch: (origin: CGPoint, at: TimeInterval, logY: Double)?
    /// Where the log's rows and words are drawn, in the log's own space.
    @State private var rowFrames: [Int: CGRect] = [:]
    @State private var wordFrames: [LogSpace.WordKey: CGRect] = [:]
    @State private var press: (at: TimeInterval, origin: CGPoint)?
    @State private var holding = false
    @State private var holdTask: Task<Void, Never>?
    @State private var repeatTask: Task<Void, Never>?
    @State private var lastRestRow = -1
    @Environment(\.dynamicTypeSize) private var typeSize

    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }
    private var ink: Color { Color(rgb: ground.tokens.ink) }

    private var animating: Bool {
        if awake || player.motion != .still { return true }
        return detail?.running == true
    }

    private var logHeight: CGFloat { max(0, bay.height - BayMetrics.headHeight - 6) }
    private var lineY: CGFloat { logHeight * EndgamePace.line }

    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: !animating)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let f = player.frame(at: t)
            let parts = detail.flatMap { model.story($0.word) }
            let step = detailStep(parts, at: t)
            let snapshot = model.memory.take(stageFrame(f, t: t, parts: parts, step: step))
            ZStack(alignment: .topLeading) {
                StageBoard(
                    puzzle: model.puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
                    snapshot: snapshot, label: boardLabel(model, pos: f.pos)
                )
                .contentShape(Rectangle())
                .gesture(boardGesture)
                .offset(x: viewport.minX, y: viewport.minY)
                .accessibilitySortPriority(3)

                // The log stays mounted under the word's view, hidden and inert.
                bayView(f)
                    .frame(width: bay.width - BayMetrics.padding * 2, height: bay.height)
                    .modifier(BayGlass())
                    .offset(x: bay.minX, y: bay.minY)
                    .opacity(detail == nil ? 1 : 0)
                    .allowsHitTesting(detail == nil)
                    .accessibilityHidden(detail != nil)

                if let detail, let parts {
                    let page = EndgameStory.frame(viewport: viewport, bay: bay)
                    EndgameStory(
                        scene: storyScene(detail, parts, step: step, at: t), size: page.size,
                        actions: storyActions(parts))
                        // While the word replays, a still touch on its page is the hold for 2x
                        // (section 2.6). Story's own touches stop the replay first, so a thumb
                        // on the tape or a tap on a row never boosts.
                        .simultaneousGesture(pageHoldGesture)
                        .offset(x: page.minX, y: page.minY)
                        .transition(.opacity.combined(with: .offset(y: 6)))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .animation(.easeOut(duration: 0.18), value: detail == nil)
            .onChange(of: f.finished) { _, finished in
                if finished { settle() }
            }
            .onChange(of: f.lit) { _, lit in restChanged(lit) }
            .onChange(of: replayDone(parts, at: t)) { _, done in
                if done, let parts, var d = detail {
                    d.rest(count: parts.count)
                    detail = d
                    wake()
                }
            }
        }
        .background(shortcuts)
        .onChange(of: command) { _, next in
            guard let next else { return }
            switch next.action {
            case .toggle:
                player.toggle(at: now)
                wake()
            case .step(let d): step(d)
            // As the matching tap would.
            case .openWord(let cell): openWord(cell: cell)
            case .closeWord: closeDetail()
            case .land(let row):
                player.land(on: row)
                wake()
            case .holdWord(let step): holdWord(step, head: nil, underFinger: false)
            }
        }
        .onDisappear {
            holdTask?.cancel()
            repeatTask?.cancel()
        }
    }

    // MARK: Frames

    private func detailStep(_ parts: EndgameStoryParts?, at t: TimeInterval) -> Int {
        guard let parts, let detail else { return 0 }
        return detail.step(at: t, clock: parts.clock, count: parts.count)
    }

    private func replayDone(_ parts: EndgameStoryParts?, at t: TimeInterval) -> Bool {
        guard let parts, let detail else { return false }
        return detail.done(at: t, clock: parts.clock)
    }

    private func stageFrame(
        _ f: EndgamePlayer.Frame, t: TimeInterval, parts: EndgameStoryParts?, step: Int
    ) -> StageFrame {
        let log = player.log
        if let parts, let detail {
            return model.wordFrame(detail, parts: parts, step: step, now: t)
        }
        model.memory.detailStep = 0
        let index = log.indexAt(f.pos)
        let flashes =
            f.forward ? model.painter.flashes(from: model.memory.index, to: index) : []
        model.memory.index = index
        let restDots = !f.playing && f.lit == player.endRow && index >= log.count
        return StageFrame(
            paints: model.board(atIndex: index),
            lit: EndgamePace.litCells(f.lit >= 0 ? player.rows[f.lit] : nil), strong: false,
            dots: restDots ? model.dots : [], instant: f.instant, flashes: flashes, now: t)
    }

    // MARK: The bay

    private func bayView(_ f: EndgamePlayer.Frame) -> some View {
        VStack(spacing: 6) {
            head(f)
            logView(f)
        }
    }

    // MARK: The word's view

    private func storyScene(
        _ d: WordDetailState, _ parts: EndgameStoryParts, step: Int, at t: TimeInterval
    ) -> StoryScene {
        model.storyScene(d, parts: parts, step: step, at: t, ground: ground)
    }

    private func storyActions(_ parts: EndgameStoryParts) -> StoryActions {
        StoryActions(
            back: closeDetail,
            toggle: {
                guard var d = detail else { return }
                if d.running {
                    d.hold(d.step(at: now, clock: parts.clock, count: parts.count))
                } else {
                    d.play(count: parts.count, at: now, rate: player.rate)
                    model.memory.detailStep = d.run?.from ?? 0
                }
                detail = d
                wake()
            },
            hold: { step, head, underFinger in holdWord(step, head: head, underFinger: underFinger) },
            move: { moveDetail($0) })
    }

    private func holdWord(_ step: Int, head: CGFloat?, underFinger: Bool) {
        guard var d = detail else { return }
        d.hold(step, head: head, underFinger: underFinger)
        detail = d
        wake()
    }

    private func head(_ f: EndgamePlayer.Frame) -> some View {
        // Both times are wall seconds at the current speed (section 2.4).
        let line: String =
            f.playing || (f.lit != player.endRow && f.playSecond > 0.01)
            ? Copy.endgame.play.left(time: EndgameSentences.clockDigits(f.left.rounded(.up)))
            : Copy.endgame.play.length(
                time: EndgameSentences.clockDigits(player.length.rounded(.up)))
        return BayHead(
            ground: ground, playing: f.playing,
            clock: EndgameSentences.clockDigits(f.clock), line: line,
            placed: Copy.endgame.play.placed(placed: f.placed, total: model.placedTotal),
            speed: EndgameSpeedReading(chosen: player.chosenSpeed, held: player.boosted),
            onSpeed: { chooseSpeed($0) },
            onPlay: {
                player.toggle(at: now)
                wake()
            },
            onStep: { step($0) },
            onStepHold: { direction, pressing in stepHold(direction, pressing) })
    }

    private func logView(_ f: EndgamePlayer.Frame) -> some View {
        let ink = f.ink
        return ZStack(alignment: .topLeading) {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(player.rows.enumerated()), id: \.offset) { i, row in
                    LogRowView(
                        index: i, row: row, inked: i == ink, people: model.people, ground: ground
                    )
                    .equatable()
                    .background {
                        GeometryReader { g in
                            Color.clear.preference(
                                key: LogSpace.RowFrames.self,
                                value: [i: g.frame(in: .named(LogSpace.name))])
                        }
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .coordinateSpace(.named(LogSpace.name))
            .onPreferenceChange(LogSpace.RowFrames.self) { frames in
                Task { @MainActor in layoutLog(frames) }
            }
            .onPreferenceChange(LogSpace.WordFrames.self) { frames in
                Task { @MainActor in wordFrames = frames }
            }
            .offset(y: lineY - f.y)
        }
        .frame(height: logHeight, alignment: .topLeading)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .clipped()
        .mask {
            LinearGradient(
                stops: [
                    .init(color: .clear, location: 0), .init(color: .black, location: 0.12),
                    .init(color: .black, location: 0.86), .init(color: .clear, location: 1),
                ], startPoint: .top, endPoint: .bottom)
        }
        .overlay(alignment: .topLeading) {
            LogLine(ground: ground)
                .padding(.horizontal, 5 - BayMetrics.padding)
                .offset(y: lineY - BayMetrics.tick.height / 2)
        }
        .contentShape(Rectangle())
        .gesture(logGesture)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.endgame.log.name))
        // A screen reader reaches every row, in order, each one element (section 3): a word row
        // opens its first word and offers each other word as an action; a sentence row or the end
        // row reads its time and sentence, and activating it sets the board to that moment.
        .accessibilityChildren {
            // Every row's frame a slice of the log's own, so a log of any length stays on screen
            // and none of its rows falls out of reach.
            VStack(spacing: 0) {
                ForEach(model.spoken, id: \.row) { row in
                    spokenRow(row)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .frame(height: logHeight)
        }
    }

    private func spokenRow(_ row: EndgameSpokenRow) -> some View {
        Button {
            activate(row, word: 0)
        } label: {
            Text(verbatim: row.label)
        }
        .accessibilityActions {
            ForEach(row.actions, id: \.word) { action in
                Button {
                    activate(row, word: action.word)
                } label: {
                    Text(verbatim: action.name)
                }
            }
        }
    }

    private func spoken(_ i: Int) -> String { EndgameSpokenRow.moment(player.rows[i]) }

    private func activate(_ row: EndgameSpokenRow, word: Int) {
        switch row.kind {
        case .word: openWord(row: row.row, word: word)
        case .moment:
            player.land(on: row.row)
            wake()
        }
    }

    private func layoutLog(_ measured: [Int: CGRect]) {
        rowFrames = measured
        guard measured.count == player.rows.count else { return }
        let centres = player.rows.indices.map { Double(measured[$0]?.midY ?? 0) }
        // Half a point is noise, not a new layout.
        let moved = zip(centres, player.centres).contains { abs($0 - $1) > 0.5 }
        if moved { player.layout(centres: centres) }
    }

    /// The log as drawn, for reading a tap: each row's span and, in a word row, its words' frames.
    /// A word row whose words are not all measured yet has none, and opens its first word.
    private var drawnRows: [EndgameTouch.DrawnRow]? {
        guard rowFrames.count == player.rows.count else { return nil }
        return player.rows.indices.map { i in
            let frame = rowFrames[i] ?? .zero
            guard case .word(_, _, let words) = player.rows[i] else {
                return EndgameTouch.DrawnRow(span: frame.minY...frame.maxY, words: nil)
            }
            let drawn = words.indices.compactMap { wordFrames[LogSpace.WordKey(row: i, word: $0)] }
            return EndgameTouch.DrawnRow(
                span: frame.minY...frame.maxY, words: drawn.count == words.count ? drawn : [])
        }
    }

    // MARK: Gestures

    /// The log under a finger, its one gesture (section 2.4). A touch that travels 6 pt is a drag,
    /// wherever it started: up and down scrubs, the board following; sideways steps. A touch that
    /// lifts as a clear tap opens the word it landed nearest in a word row, or goes to a sentence
    /// or the end. A still press during play is the hold for 2x; at rest it does nothing.
    private var logGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if logTouch?.origin != value.startLocation {
                    logTouch = (value.startLocation, now, player.frame(at: now).y)
                    dragAxis = nil
                    // During play a still press on the page is the hold of section 2.6.
                    armHold()
                }
                let dx = value.translation.width
                let dy = value.translation.height
                if dragAxis == nil {
                    guard EndgameTouch.isDrag(value.translation) else { return }
                    // A touch that became a drag ends the hold.
                    endHold()
                    dragAxis = abs(dx) > abs(dy) ? .horizontal : .vertical
                    if dragAxis == .vertical { player.beginDrag(at: now) }
                }
                if dragAxis == .vertical { player.drag(by: dy) }
            }
            .onEnded { value in
                let touch = logTouch
                let axis = dragAxis
                logTouch = nil
                dragAxis = nil
                if endHold() { return }
                switch axis {
                case .vertical:
                    player.endDrag(predicted: value.predictedEndTranslation.height, at: now)
                    wake()
                case .horizontal:
                    let dx = value.translation.width
                    let flung = value.predictedEndTranslation.width
                    if abs(dx) > 36 || abs(flung) > 90 { step(dx < 0 || flung < -90 ? 1 : -1) }
                case nil:
                    let travel = hypot(value.translation.width, value.translation.height)
                    guard let touch, touch.origin == value.startLocation,
                        EndgameTouch.isTap(distance: travel, duration: now - touch.at)
                    else { return }
                    tapLog(
                        at: EndgameTouch.logPoint(touch.origin, lineY: lineY, logY: touch.logY))
                }
            }
    }

    /// A clear tap on the log, at a point in the log's own space.
    private func tapLog(at point: CGPoint) {
        guard let rows = drawnRows else { return }
        switch EndgameTouch.target(at: point, rows: rows) {
        case .word(let row, let word): openWord(row: row, word: word)
        case .moment(let row):
            player.glide(to: row, at: now)
            wake()
        case nil: break
        }
    }

    private func openWord(row: Int, word: Int) {
        guard case .word(_, _, let words) = player.rows[row], words.indices.contains(word),
            let w = model.words.first(where: { $0.clue == words[word].clue })
        else { return }
        open(w)
    }

    /// During play the board is the screen: a tap moves on, a still press plays at twice the
    /// chosen speed while it lasts (section 2.6). At rest or paused it is the index: a tap on a
    /// square opens its word, and a press does nothing.
    private var boardGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if press == nil {
                    press = (now, value.startLocation)
                    armHold()
                } else if hypot(value.translation.width, value.translation.height)
                    >= EndgameTouch.tapSlop
                {
                    // A touch that travels is no hold.
                    endHold()
                }
            }
            .onEnded { value in
                defer { press = nil }
                if endHold() { return }
                guard let press else { return }
                let travel = hypot(value.translation.width, value.translation.height)
                guard EndgameTouch.isTap(distance: travel, duration: now - press.at) else { return }
                if player.isPlaying {
                    player.skip(at: now)
                } else {
                    openWord(at: value.location)
                }
            }
    }

    private func openWord(at point: CGPoint) {
        let camera = GridCamera.initial(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion
        ).clamped(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion)
        guard let cell = camera.cell(at: point, rows: model.puzzle.rows, cols: model.puzzle.cols)
        else { return }
        openWord(cell: cell)
    }

    /// The word at a square by the board-tap rule, the line's row its context.
    private func openWord(cell: Int) {
        guard
            let word = model.word(
                at: cell, line: player.rows[player.currentRow(at: now)], open: detail)
        else { return }
        open(word, cell: cell)
    }

    // MARK: Speed

    /// Something is playing that a hold can speed up: the board, or a word's replay.
    private var holdable: Bool { player.isPlaying || detail?.running == true }

    /// A still touch becomes a hold at HOLD_AFTER, if something is playing then.
    private func armHold() {
        holdTask?.cancel()
        guard holdable else { return }
        holdTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(EndgameTouch.holdAfter))
            guard !Task.isCancelled, holdable else { return }
            holding = true
            changeRate { player.boost(true, at: now) }
            SolveHaptics.shared.play(.travelTick)
        }
    }

    /// The word's page under a still touch: a hold while its replay runs. A touch that travels is
    /// Story's (a swipe, a scrub) and ends the hold.
    private var pageHoldGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if press == nil {
                    press = (now, value.startLocation)
                    armHold()
                } else if hypot(value.translation.width, value.translation.height)
                    >= EndgameTouch.tapSlop
                {
                    endHold()
                }
            }
            .onEnded { _ in
                press = nil
                endHold()
            }
    }

    /// Lift, or travel: back to the chosen speed. Returns whether a hold was on, so its lift is
    /// no tap.
    @discardableResult
    private func endHold() -> Bool {
        holdTask?.cancel()
        holdTask = nil
        guard holding else { return false }
        holding = false
        changeRate { player.boost(false, at: now) }
        return true
    }

    /// The speed control: remembered on the device, taken up at once, with a light tick.
    private func chooseSpeed(_ s: Double) {
        guard abs(s - player.chosenSpeed) > 1e-9 else { return }
        EndgameSpeed.store(s)
        changeRate { player.choose(speed: s, at: now) }
        SolveHaptics.shared.play(.travelTick)
    }

    /// Change the rate. A word's replay goes on from where it stands at the new rate (Story's
    /// `retime`), so speed and the hold apply in the word's view as in the play.
    private func changeRate(_ change: () -> Void) {
        let before = player.rate
        change()
        if var d = detail, d.running, abs(player.rate - before) > 1e-9 {
            d.retime(rate: player.rate, at: now)
            detail = d
        }
        wake()
    }

    // MARK: Intents

    private func wake() {
        awake = true
        awakeToken += 1
        let token = awakeToken
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(420))
            if token == awakeToken { awake = false }
        }
    }

    private func settle() {
        player.settle(at: now)
        wake()
    }

    private func restChanged(_ lit: Int) {
        defer { lastRestRow = lit }
        guard lit >= 0, lit != lastRestRow, player.rows[lit].isPick else { return }
        SolveHaptics.shared.play(.travelTick)
    }

    private func step(_ direction: Int, travel: Bool = true) {
        let row = player.step(direction, at: now, travel: travel)
        wake()
        // While play runs nothing is announced; a step says its sentence, politely.
        announce(spoken(row))
    }

    private func stepHold(_ direction: Int, _ pressing: Bool) {
        repeatTask?.cancel()
        guard pressing else { return }
        repeatTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(EndgameTiming.stepRepeat.first))
            while !Task.isCancelled {
                step(direction)
                try? await Task.sleep(for: .seconds(EndgameTiming.stepRepeat.then))
            }
        }
    }

    private func moveRow(_ delta: Int) {
        let from = player.currentRow(at: now)
        player.land(on: min(player.rows.count - 1, max(0, from + delta)))
        wake()
    }

    /// Open a word with its replay from the top. The tapped square rides on the open word and goes
    /// when it closes; play resumes on close if it was running when the first word opened.
    private func open(_ word: EndgameWord, cell: Int? = nil) {
        let resume = detail?.resumePlay ?? player.isPlaying
        if player.isPlaying { player.pause(at: now) }
        model.memory.detailStep = 0
        detail = WordDetailState(
            opening: word, resumePlay: resume, cell: cell, at: now, rate: player.rate)
        wake()
    }

    private func closeDetail() {
        guard let d = detail else { return }
        detail = nil
        if d.resumePlay { player.play(at: now) }
        wake()
    }

    /// The previous or next word, in the order the log meets them, as a ring. The page leaves and
    /// arrives the way it went.
    private func moveDetail(_ delta: Int) {
        guard let d = detail, let word = model.word(after: d.word, by: delta) else { return }
        model.memory.detailStep = 0
        SolveHaptics.shared.play(.travelTick)
        withAnimation(.easeOut(duration: 0.22)) {
            detail = WordDetailState(
                opening: word, resumePlay: d.resumePlay, cell: nil, at: now, rate: player.rate,
                direction: delta < 0 ? -1 : 1)
        }
        wake()
    }

    /// Enter opens the word under the line, or the first clue a pick under the line names.
    private func openUnderLine() {
        let row = player.currentRow(at: now)
        switch player.rows[row] {
        case .word(_, _, let words):
            if let first = words.first, let w = model.words.first(where: { $0.clue == first.clue }) {
                open(w)
            }
        case .pick(_, let p):
            if let clue = p.clues.first, let w = model.words.first(where: { $0.clue == clue }) {
                open(w)
            }
        case .end: break
        }
    }

    /// A hardware keyboard: Space plays, Right and Left step and land at once, Down and Up (or J
    /// and K) move one row, Enter opens a word, Escape closes it.
    private var shortcuts: some View {
        ZStack {
            Button("") {
                player.toggle(at: now)
                wake()
            }.keyboardShortcut(.space, modifiers: [])
            Button("") { detail == nil ? step(1, travel: false) : () }
                .keyboardShortcut(.rightArrow, modifiers: [])
            Button("") { detail == nil ? step(-1, travel: false) : () }
                .keyboardShortcut(.leftArrow, modifiers: [])
            Button("") { detail == nil ? moveRow(1) : moveDetail(1) }
                .keyboardShortcut(.downArrow, modifiers: [])
            Button("") { detail == nil ? moveRow(-1) : moveDetail(-1) }
                .keyboardShortcut(.upArrow, modifiers: [])
            Button("") { detail == nil ? moveRow(1) : moveDetail(1) }
                .keyboardShortcut("j", modifiers: [])
            Button("") { detail == nil ? moveRow(-1) : moveDetail(-1) }
                .keyboardShortcut("k", modifiers: [])
            Button("") { detail == nil ? openUnderLine() : () }
                .keyboardShortcut(.return, modifiers: [])
            Button("") { closeDetail() }
                .keyboardShortcut(.escape, modifiers: [])
        }
        .opacity(0)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Post an announcement a screen reader speaks when it can, without interrupting.
@MainActor
func announce(_ text: String) {
    #if canImport(UIKit)
        var attributed = AttributedString(text)
        attributed.accessibilitySpeechAnnouncementPriority = .low
        AccessibilityNotification.Announcement(attributed).post()
    #endif
}

// MARK: - The list

/// The picks as a plain list on the board (ENDGAME-SURFACE.md section 3): Reduce Motion, where
/// nothing advances by itself and nothing travels, and a person without the keystrokes, whose
/// board does not change.
private struct EndgameListForm: View {
    let model: EndgameModel
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let bay: CGRect
    let command: EndgameCommand?

    @State private var chosen: Int?
    /// The open word, and the square a tap opened it from: it goes when the word closes.
    @State private var detail: WordDetailState?
    @State private var awake = false
    @State private var press: (at: TimeInterval, origin: CGPoint)?

    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }

    private var items: [MomentsList.Item] {
        if let player = model.player {
            return player.rows.indices.compactMap { i in
                let row = player.rows[i]
                return row.isWord ? nil : MomentsList.Item(id: i, t: row.t, pick: row.rendered)
            }
        }
        let end = model.picks.count
        return model.picks.enumerated().map { MomentsList.Item(id: $0.offset, t: $0.element.pick.atSeconds, pick: $0.element) }
            + [MomentsList.Item(id: end, t: model.picks.last?.pick.atSeconds ?? 0, pick: nil)]
    }

    private var endId: Int { items.last?.id ?? 0 }

    var body: some View {
        // Read here so a choice re-renders the timeline's content even while it is paused.
        let chosenNow = chosen
        let detailNow = detail
        TimelineView(.animation(minimumInterval: nil, paused: !awake && detailNow?.running != true)) {
            timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let parts = detailNow.flatMap { model.story($0.word) }
            let (pos, snapshot) = frame(at: t, chosen: chosenNow, detail: detailNow, parts: parts)
            ZStack(alignment: .topLeading) {
                StageBoard(
                    puzzle: model.puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
                    snapshot: snapshot, label: boardLabel(model, pos: pos)
                )
                .contentShape(Rectangle())
                .gesture(boardTap)
                .offset(x: viewport.minX, y: viewport.minY)
                .accessibilitySortPriority(3)

                VStack(spacing: 6) {
                    BayHead(
                        ground: ground, playing: nil, clock: clock(pos), line: nil,
                        placed: placed(pos),
                        onStep: { step($0) }, onStepHold: { _, _ in })
                    MomentsList(
                        items: items, chosen: chosen, people: model.people, ground: ground,
                        onChoose: { choose($0) })
                }
                .frame(width: bay.width - BayMetrics.padding * 2, height: bay.height)
                .modifier(BayGlass())
                .offset(x: bay.minX, y: bay.minY)
                .opacity(detailNow == nil ? 1 : 0)
                .allowsHitTesting(detailNow == nil)
                .accessibilityHidden(detailNow != nil)

                // Story at rest: every row shown, nothing replays by itself, the tape scrubs under
                // a thumb, and moving between words fades without travel.
                if let d = detailNow, let parts {
                    let page = EndgameStory.frame(viewport: viewport, bay: bay)
                    EndgameStory(
                        scene: model.storyScene(
                            d, parts: parts,
                            step: d.step(at: t, clock: parts.clock, count: parts.count), at: t,
                            ground: ground),
                        size: page.size, actions: storyActions(parts), still: true
                    )
                    .offset(x: page.minX, y: page.minY)
                    .transition(.opacity)
                }
            }
            .onChange(of: detailNow.flatMap { d in parts.map { d.done(at: t, clock: $0.clock) } } ?? false) {
                _, done in
                if done, let parts, var d = detail {
                    d.rest(count: parts.count)
                    detail = d
                    wake()
                }
            }
        }
        .onAppear { if chosen == nil { chosen = endId } }
        .onChange(of: command) { _, next in
            guard let next else { return }
            switch next.action {
            case .step(let d): step(d)
            case .land(let row): choose(row)
            // As the matching tap would.
            case .openWord(let cell): openWord(cell: cell)
            case .closeWord: close()
            case .toggle: break
            case .holdWord(let step):
                guard var d = detail else { return }
                d.hold(step)
                detail = d
                wake()
            }
        }
    }

    private func index(for id: Int?) -> Int {
        guard let log = model.log, let player = model.player else { return 0 }
        guard let id, player.rows.indices.contains(id) else { return log.count }
        return log.indexAt(player.positions[id])
    }

    private func frame(
        at t: TimeInterval, chosen: Int?, detail: WordDetailState?, parts: EndgameStoryParts?
    ) -> (Double, StageSnapshot) {
        let index = index(for: chosen)
        if let detail, let parts {
            let step = detail.step(at: t, clock: parts.clock, count: parts.count)
            let frame = model.wordFrame(detail, parts: parts, step: step, now: t)
            return (Double(index), model.memory.take(frame))
        }
        let litCells: [Int]
        if let id = chosen, let item = items.first(where: { $0.id == id }) {
            litCells = item.pick?.pick.cells ?? []
        } else {
            litCells = []
        }
        let atEnd = chosen == endId && detail == nil
        let snapshot = model.memory.take(
            StageFrame(
                paints: model.board(atIndex: index), lit: litCells, strong: false,
                dots: atEnd ? model.dots : [], instant: false, flashes: [], now: t))
        return (Double(index), snapshot)
    }

    private func clock(_ pos: Double) -> String {
        guard let log = model.log else {
            let t = items.first { $0.id == chosen }?.t ?? 0
            return EndgameSentences.clockDigits(t)
        }
        return EndgameSentences.clockDigits(log.toSeconds(pos))
    }

    private func placed(_ pos: Double) -> String? {
        guard let log = model.log else { return nil }
        return Copy.endgame.play.placed(
            placed: log.placed[log.indexAt(pos)], total: model.placedTotal)
    }

    private func wake() {
        awake = true
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(320))
            awake = false
        }
    }

    private func choose(_ id: Int) {
        chosen = id
        wake()
        if let item = items.first(where: { $0.id == id }) {
            announce("\(EndgameSentences.clockDigits(item.t)) \(item.pick?.text ?? Copy.endgame.log.finished)")
        }
    }

    private func step(_ direction: Int) {
        let ids = items.map(\.id)
        guard !ids.isEmpty else { return }
        let at = ids.firstIndex(of: chosen ?? endId) ?? ids.count - 1
        choose(ids[(at + direction + ids.count) % ids.count])
    }

    /// A clear tap on the board opens a word (section 2.7); a press does nothing.
    private var boardTap: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if press?.origin != value.startLocation { press = (now, value.startLocation) }
            }
            .onEnded { value in
                defer { press = nil }
                guard let press else { return }
                let travel = hypot(value.translation.width, value.translation.height)
                guard EndgameTouch.isTap(distance: travel, duration: now - press.at) else { return }
                openWord(at: value.location)
            }
    }

    /// A word opens from the board where there are keystrokes, by the board-tap rule with the
    /// chosen moment as the line, at rest on its last step. A person without the keystrokes has
    /// no word view.
    private func openWord(at point: CGPoint) {
        let camera = GridCamera.initial(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion
        ).clamped(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion)
        guard let cell = camera.cell(at: point, rows: model.puzzle.rows, cols: model.puzzle.cols)
        else { return }
        openWord(cell: cell)
    }

    private func openWord(cell: Int) {
        let rows = model.rows
        guard model.log != nil,
            let word = model.word(
                at: cell, line: chosen.flatMap { rows.indices.contains($0) ? rows[$0] : nil },
                open: detail)
        else { return }
        show(word, cell: cell)
        chosen = endId
    }

    private func show(_ word: EndgameWord, cell: Int?, direction: Int = 1) {
        guard let parts = model.story(word) else { return }
        var d = WordDetailState(
            opening: word, resumePlay: false, cell: cell, at: now, direction: direction)
        d.rest(count: parts.count)
        detail = d
        wake()
    }

    private func storyActions(_ parts: EndgameStoryParts) -> StoryActions {
        StoryActions(
            back: { close() },
            toggle: {
                guard var d = detail else { return }
                if d.running {
                    d.hold(d.step(at: now, clock: parts.clock, count: parts.count))
                } else {
                    d.play(count: parts.count, at: now, rate: model.player?.chosenSpeed ?? EndgameSpeed.standard)
                    model.memory.detailStep = d.run?.from ?? 0
                }
                detail = d
                wake()
            },
            hold: { step, head, underFinger in
                guard var d = detail else { return }
                d.hold(step, head: head, underFinger: underFinger)
                detail = d
                wake()
            },
            move: { delta in
                guard let d = detail, let word = model.word(after: d.word, by: delta) else { return }
                SolveHaptics.shared.play(.travelTick)
                withAnimation(.easeOut(duration: 0.22)) { show(word, cell: nil, direction: delta) }
            })
    }

    /// Back: the word closes and its square goes with it, so tap, Back, tap opens it again.
    private func close() {
        detail = nil
        wake()
    }
}

/// The finished board at rest, plain: the letters in ink and nothing else. What a rig stands under
/// the surface in place of the room's own board.
public struct EndgameRestBoard: View {
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion

    public init(
        puzzle: GridPuzzle, letters: [Int: String], ground: GridGround, viewport: CGRect,
        occlusion: GridOcclusion
    ) {
        self.puzzle = puzzle
        self.letters = letters
        self.ground = ground
        self.viewport = viewport
        self.occlusion = occlusion
    }

    public var body: some View {
        let shown = (0..<puzzle.cellCount).map { cell in
            letters[cell].map { StagePaint(value: $0, wash: nil, ring: nil) }
        }
        StageBoard(
            puzzle: puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
            snapshot: StageSnapshot(
                shown: shown, previous: shown,
                changedAt: Array(repeating: -.infinity, count: shown.count), flashes: [:], lit: [],
                litBefore: [], litChangedAt: -.infinity, strong: false, dots: [], now: 0),
            label: Copy.solve.grid.name(cols: puzzle.cols, rows: puzzle.rows)
        )
        .offset(x: viewport.minX, y: viewport.minY)
    }
}
