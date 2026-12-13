// The endgame on iOS (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md): a finished room played
// back. The surface's one entry. It takes what the device holds (the two routes' answers, the grid
// and its words, the roster and its colours, the finished board) and the room's own layout, and
// draws the form that follows (ENDGAME.md section 3):
//
//   the play   both routes answered: the board, and the page printed under it (Paper,
//              EndgamePaper.swift): the log, its captions, the transport and the word detail
//   the list   Reduce Motion, or a person without the keystrokes: the picks as a list
//   nothing    neither route answered, or the answers are on their way: the room's own finished
//              board stays, with no play control and no notice
//
// The board is drawn in the solve board's own frame (the same camera fit), so nothing moves when
// the stage takes it; the page is everything under it, to the bottom edge, and the list's bay is
// the space the keyboard left. The device decides no moment and chooses no sentence. It looks up,
// formats, draws and paces.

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
            // The rows as iOS tells them: the opening in two rows, the finish taking in the words
            // it reports (ENDGAME-SURFACE.md section 2.1).
            rows = EndgameRows.told(
                log: log, finished: keystrokes.rows, picks: wire, words: words, nameOf: people.name)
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

/// A moment a rig can stop the drawing on: a caption landed, a stamp pressed down, a hold on.
public enum EndgameMoment: String, Equatable, Sendable {
    case caption, stamp, hold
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
        /// A finger holding the board during play, and lifting.
        case hold(Bool)
        /// Stop drawing on the first frame that shows `moment`, so a capture lands on it whatever
        /// the machine's load: the play's clock runs on wall time, a rig's script does not.
        case freeze(EndgameMoment)
        /// Open the word a clue names: the room's clue list, not only rigs (18.5.4).
        case openClue(EndgameClue)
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
    /// The page under the board, to the bottom edge, where the play is printed.
    let page: EndgamePageFrame
    /// The surface holds back until the room's own completion has settled (a live finish's bloom
    /// plays on the uncovered board first, ENDGAME.md section 3).
    let takesBoard: Bool
    /// Rigs only: the form the lab asks for, over the system's Reduce Motion.
    let reduceMotionOverride: Bool?
    /// Rigs only: a scripted intent.
    let command: EndgameCommand?
    /// The room's reaction tray is open across the verb row, where the transport stands: the
    /// transport steps aside until it closes (18.5.4).
    let transportYields: Bool

    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    @State private var model: EndgameModel?
    @State private var builtFor: EndgameBuild?

    /// `viewport` is the board's viewport and `bay` the record's space, both in this view's own
    /// coordinates (the room's screen space); `occlusion` the board's standing insets, so the
    /// stage fits the grid exactly where the solve board did.
    public init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], members: [EndgameMember],
        letters: [Int: String], ground: GridGround, viewport: CGRect, occlusion: GridOcclusion,
        bay: CGRect, page: EndgamePageFrame? = nil, takesBoard: Bool = true,
        reduceMotionOverride: Bool? = nil, command: EndgameCommand? = nil,
        transportYields: Bool = false
    ) {
        self.page =
            page
            ?? EndgamePageFrame(
                frame: CGRect(
                    x: 0, y: viewport.maxY, width: viewport.width,
                    height: max(0, bay.maxY - viewport.maxY)),
                safeBottom: 0)
        self.command = command
        self.transportYields = transportYields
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
                    EndgamePaperForm(
                        model: model, player: player, ground: ground, viewport: viewport,
                        occlusion: occlusion, place: page, bay: bay, command: command,
                        transportYields: transportYields)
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

    /// The page in a room laid out by SolveLayout: under the board band, the full width, to the
    /// screen's bottom edge, with the home indicator's band at its foot.
    public static func page(in layout: SolveLayout) -> EndgamePageFrame {
        let top = layout.gridViewport.maxY
        return EndgamePageFrame(
            frame: CGRect(
                x: 0, y: top, width: layout.screen.width, height: max(0, layout.screen.height - top)),
            safeBottom: max(0, layout.safeArea.bottom))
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
struct StageBoard: View {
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
func boardLabel(_ model: EndgameModel, pos: Double) -> String {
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
            case .toggle, .hold, .freeze: break
            case .holdWord(let step):
                guard var d = detail else { return }
                d.hold(step)
                detail = d
                wake()
            case .openClue(let clue):
                // A person without the keystrokes has no word view (section 3).
                guard model.log != nil, let word = EndgameClueList.word(clue, in: model.words)
                else { return }
                show(word, cell: nil)
                chosen = endId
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
