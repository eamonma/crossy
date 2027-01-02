// The play on iOS: Paper (design/post-game/ENDGAME-SURFACE.md sections 2 and 6). Three bands: the
// room's bar, the board where it stood while solving, and the page below it to the bottom edge.
//
// The record is content, so it is printed on the room's own ground, with no card. The board's
// column line nearest 60 pt from the leading edge runs on down the page as the margin; times hang
// in it, sentences and words are set past it. A 44 pt running line at the top is the strip: the
// moment up in play as one line, and a stamp at its far end. The line is a short ink stroke out of
// the margin, set once for the room. The page never clears for a moment. Glass is only what the hand takes hold of: the room's one bar near
// the thumb (EndgameDock), which the log passes under. The bar belongs to the room, not to the
// page or to Story: its transport holds Paper's faces, and Story's while a word is open.
//
// Every frame asks the player once and draws the board and the page from that one answer: the
// clock (EndgameClock, 18.5.1) puts the moment, the stamp, the count and the time left on the
// frame, and this draws them; a moment told live lights the squares it has reached and ticks its
// count (EndgameLive). In play the board is outlined, never veiled. The arithmetic is EndgamePaperPage, under test.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The page's place on the screen: under the board, or in a wide window beside it, to the bottom
/// edge, and the home indicator's band at its foot.
public struct EndgamePageFrame: Equatable, Sendable {
    public let frame: CGRect
    public let safeBottom: CGFloat

    public init(frame: CGRect, safeBottom: CGFloat) {
        self.frame = frame
        self.safeBottom = safeBottom
    }

    /// The page is at the board's side and not under it.
    func isBeside(_ viewport: CGRect) -> Bool { frame.minY < viewport.maxY - 1 }
}

extension EndgamePaperPage {
    /// The page for a room on a screen: its margin on the board's column line nearest MARGIN, so
    /// type under the board hangs from its lattice. The play and the list share it. Beside a board
    /// there is no lattice over it to hang from.
    static func measured(
        numbers: EndgamePaperNumbers, viewport: CGRect, camera: GridCamera, place: EndgamePageFrame,
        textScale: CGFloat, words: [EndgameWord]
    ) -> EndgamePaperPage {
        let margin =
            place.isBeside(viewport)
            ? numbers.marginNear
            : columnLine(
                near: numbers.marginNear, left: viewport.minX - place.frame.minX + camera.offset.x,
                square: camera.scale * GridModule.unit, snap: numbers.marginSnap)
        return EndgamePaperPage(
            numbers: numbers, width: place.frame.width, height: place.frame.height,
            safeBottom: place.safeBottom, margin: margin, textScale: textScale,
            wideTags: words.contains { $0.clue.number > 99 })
    }
}

struct EndgamePaperForm: View {
    let model: EndgameModel
    @Bindable var player: EndgamePlayer
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let place: EndgamePageFrame
    let command: EndgameCommand?
    /// The room's reaction key (EndgameReactions.swift): a circle leading the room's bar, and at
    /// rest a press on a square opens the fan there (D). Nil where no room is wired.
    var reactions: EndgameReactionKey? = nil
    /// The remote (Room/RoomFollower.swift): with a TV paired the bar drives the room's replay.
    /// Nil, or hidden with no TV: the bar is the person's alone.
    var remote: RoomFollower? = nil
    /// The titles' credits (EndgameMarquee), at rest; a press plays one title's moment alone.
    var marquee: EndgameMarquee? = nil
    var playMoment: ((Int) -> Void)? = nil
    /// What everyone was like, then this puzzle and the next: the timeline after its last row (EndgameTail).
    var personalities: PersonalitiesRoom? = nil
    var next: [any FinishRow] = []
    /// Whose squares are lit on the finished board at rest, and what puts them out as it leaves its rest.
    var light: PersonalityLight? = nil
    var release: () -> Void = {}
    /// Stepping back from the finished board to everyone round it (Around/). Nil where there is no way to.
    var around: AroundBoard? = nil

    private let numbers = EndgamePaperNumbers.ios
    /// Story's close has committed: the bar takes Paper's faces while the sheet goes.
    @State private var storyClosing = false

    /// The open word, and the square a tap opened it from: it goes when the word closes.
    @State private var detail: WordDetailState?
    @State private var awake = false
    @State private var awakeToken = 0
    @State private var awakeUntil: TimeInterval = 0
    /// The Marquee's height as laid out.
    @State private var marqueeHeight = EndgameMarqueeView.least
    /// The timeline after its last row: how tall it is, how far the page is drawn up past Finished board,
    /// and where its parts stand in it.
    @State private var tailHeight: CGFloat = 0
    @State private var scroll = EndgamePageScroll()
    @State private var wordTargets: [PersonalityTarget.Kind: CGRect] = [:]
    @State private var nextTargets: [FinishPlace: [FinishNext.Press: CGRect]] = [:]
    @State private var nextRows: [FinishPlace: CGRect] = [:]
    /// Whoever was pressed last. The rows change size round them, and theirs stays under the finger.
    @State private var pressedRow: PersonalityTarget.Kind?
    /// When the page came up. Until it has been seen, what it measures moves nothing.
    @State private var opened = Date().timeIntervalSinceReferenceDate
    /// What a screen reader is on, after the last row.
    @AccessibilityFocusState private var tailFocus: TailFocus?
    /// Everyone's sentence has been opened and nothing touched since: the page goes where that shows best,
    /// as each of its measures comes in.
    @State private var isOpening = false
    /// A touch on the page: when it landed, and the place on the log under the line then.
    @State private var pageTouch: (at: TimeInterval, logY: Double)?
    @State private var press: (at: TimeInterval, origin: CGPoint)?
    @State private var holding = false
    @State private var holdTask: Task<Void, Never>?
    @State private var repeatTask: Task<Void, Never>?
    @State private var lastRestRow = -1
    /// The word a screen reader is on, reading the board one word at a time.
    @State private var boardWord = 0
    /// Sentence rows' set heights, measured outside the timeline.
    @State private var sentenceHeights: [Int: CGFloat] = [:]
    /// The share of SENTENCE the room's sentences are set at: a step down when the longest would
    /// not fit over the glass.
    @State private var fit: CGFloat = 1
    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1
    /// D: the square a press opened the fan on, while the fan stands there.
    @State private var reactPress: EndgameReactPress?
    /// D: the still press waiting to open the fan, and whether the fan owns the finger now.
    @State private var pressTask: Task<Void, Never>?
    @State private var pressOwns = false
    /// Where a finger holds Story, down from its place, while a pull is under way.
    @State private var storyFinger: CGFloat?
    /// Story on its way: rising as a word opens, closing past the screen's edge, or back to its
    /// place after a pull (EndgameSheetSpring). Nil at rest in its place.
    @State private var sheet: EndgameSheetSpring?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Rigs only: a swipe or a pull held part way in Story.
    @State private var storyPose: StoryPose?
    /// The quiet phone's page while the TV says the names: no one's colour (ruling 52).
    @Environment(\.endgamePlainBoard) private var plain

    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }
    /// The people as the page under the board draws them: plain on a quiet phone mid-reveal.
    private var people: EndgamePeople { plain ? model.people.plain : model.people }
    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var canvas: Color { Color(rgb: ground.tokens.canvas) }
    private var rows: [EndgameRow] { player.rows }
    private var sentenceRows: [Int] { rows.indices.filter { !rows[$0].isWord } }
    /// The room's longest time, as the margin sets it: the column is measured for it.
    private var longestTime: String { EndgameSentences.clockDigits(rows.map(\.t).max() ?? 0) }

    private var camera: GridCamera {
        GridCamera.initial(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion
        ).clamped(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion)
    }

    /// The room's bar, on Paper's baseline whatever the text size.
    private var dock: EndgameDock { EndgameDock(page: place, numbers: numbers) }

    /// The page, measured for this room at this text size.
    private var page: EndgamePaperPage {
        EndgamePaperPage.measured(
            numbers: numbers, viewport: viewport, camera: camera, place: place, textScale: scaled,
            words: model.words)
    }

    /// A row's sentence size: SENTENCE at the reader's text size, a step down where it must fit.
    private func sentenceSize(_ p: EndgamePaperPage) -> CGFloat {
        EndgameType.step(atMost: numbers.sentence * fit) * p.type
    }

    private var animating: Bool {
        if frozen { return false }
        if awake || player.motion != .still || sheet != nil { return true }
        return detail?.running == true
    }

    /// Every sentence has its height, and what follows the last row its places.
    private var isLaid: Bool {
        sentenceHeights.count == sentenceRows.count && (personalities == nil || !wordTargets.isEmpty)
            && next.allSatisfy { nextRows[$0.place] != nil }
    }

    /// Rigs only: the moment to stop drawing on, and whether it has come.
    @State private var freezeOn: EndgameMoment?
    @State private var frozen = false

    private func shows(_ moment: EndgameMoment?, _ f: EndgamePlayer.Frame) -> Bool {
        switch moment {
        case .caption?: return (f.caption?.age ?? 0) >= player.numbers.arrive && f.playing
        case .stamp?: return (f.stamp?.age ?? 0) >= player.numbers.press * 2
        case .hold?: return player.boosted && f.playing
        case .repair?:
            guard f.playing, let c = f.caption, c.live, c.row == f.lit,
                let pick = rows[c.row].rendered?.pick, pick.kind == "written-over",
                f.pos >= Double(EndgameLive.moment(pick, player.log))
            else { return false }
            let back = EndgameLive.cells(pick, log: player.log, at: f.pos).count
            return back > 0 && back < pick.cells.count
        case nil: return false
        }
    }

    var body: some View {
        let p = page
        let sentence = sentenceSize(p)
        let heights = p.heights(rows, sentences: sentenceHeights)
        let line = p.line(longest: sentenceHeights.values.max() ?? 0, sentence: sentence)
        // Read here so a press or a measure re-renders the timeline's content even while it is paused.
        let _ = (tailHeight, marqueeHeight, light)
        TimelineView(.animation(minimumInterval: nil, paused: !animating)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let f = player.frame(at: t)
            let end = tailMeasures(f, p: p, line: line, heights: heights, sentence: sentence)
            let parts = detail.flatMap { model.story($0.word) }
            let step = detailStep(parts, at: t)
            // Story's place this frame, and how present it is: the log beneath fades back and
            // the board's dimming lifts on this one number, so all three share the sheet's timing.
            let sheetY: CGFloat = sheetOffset(at: t)
            let presence: Double = sheetPresence(sheetY)
            let snapshot = model.memory.take(
                stageFrame(
                    f, t: t, parts: parts, step: step, presence: presence, light: resting(f) ? light : nil))
            let scene = detail.flatMap { d in
                parts.map { model.storyScene(d, parts: $0, step: step, at: t, ground: ground, people: people) }
            }
            ZStack(alignment: .topLeading) {
                RoomPart {
                    StageBoard(
                        puzzle: model.puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
                        snapshot: snapshot, label: boardLabel(model, pos: f.pos),
                        reading: model.boardReading(
                            boardWord, snapshot: snapshot,
                            adjust: { boardWord = model.reading.adjusted(boardWord, by: $0) },
                            open: { word in detail?.word.clue == word.clue ? () : open(word) }),
                        around: around
                    )
                }
                .contentShape(Rectangle())
                .gesture(boardGesture)
                .modifier(StageStepsBack(around: around, camera: camera, puzzle: model.puzzle))
                .offset(x: viewport.minX, y: viewport.minY)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.board))

                RoomPart {
                    pageView(
                        f, p: p, line: line, end: end, heights: heights, sentence: sentence, presence: presence)
                }
                    .frame(width: p.width, height: p.height, alignment: .topLeading)
                    .offset(x: place.frame.minX, y: place.frame.minY)

                // Story takes the page while a word is open (18.5.3), from the board's floor to
                // above the bar; the log stays mounted beneath it, hidden and inert.
                if let detail, let parts, let scene {
                    let frame = EndgameStory.frame(viewport: viewport, dock: dock, page: place)
                    RoomPart {
                        EndgameStory(
                            scene: scene, size: frame.size, actions: storyActions(parts),
                            offset: sheetY,
                            neighbour: { delta in model.restingScene(
                                    beside: detail.word, by: delta, at: t, ground: ground, people: people) },
                            pose: storyPose, remote: remote.flatMap { $0.face == .hidden ? nil : $0 })
                    }
                        // While the word replays, a still touch on its page is the hold for 2x
                        // (section 2.6), a row's go included. A tap on a row lifts before a hold
                        // arms. The tape is the bar's, so a thumb on it never boosts.
                        .simultaneousGesture(storyHoldGesture)
                        .offset(x: frame.minX, y: frame.minY)
                        // It rises and goes on its own spring; nothing else animates it in or out.
                        .transition(.identity)
                        // Under Reduce Motion it does not travel: it fades on the same timing.
                        .opacity(reduceMotion ? presence : 1)
                        .accessibilitySortPriority(EndgameReadingOrder.priority(.head))
                }

                // The room's bar, over the page and Story alike: a pull down moves the sheet and
                // never the bar.
                // While the open word is up on the TV the bar is the room's play key alone
                // (RoomFollower.folds, EndgameFoldBar).
                Group {
                    if folded {
                        EndgameFoldBar(dock: dock, ground: ground) { playFromFold() }
                            .transition(.opacity)
                    } else {
                        RoomPart { dockView(f, scene: scene, parts: parts) }
                            .transition(.opacity)
                    }
                }
                .animation(reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome, value: folded)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.transport))

                // A word up on the TV: its line floats over the bar while the log is up.
                RoomPart { shownLine }

                if let key = reactions {
                    RoomPart { reactLayer(key, lit: f.lit) }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            // Paper sets no head line: the room's time pill is its clock, and the room's clue
            // list opens on the word open here (EndgameRoomClock.swift).
            .preference(
                key: EndgameReplayClockKey.self,
                value: EndgameReplayClock.reading(
                    playing: f.playing, pos: f.pos, count: player.log.count,
                    wordOpen: detail != nil, clock: f.clock, placed: f.placed,
                    total: model.placedTotal))
            .preference(key: EndgameOpenWordKey.self, value: detail?.word.clue)
            // The finished board at rest, where the titles' earned squares stand glazed.
            .preference(
                key: EndgameBoardAtRestKey.self,
                value: !f.playing && detail == nil && sheet == nil
                    && f.pos >= (player.positions.last ?? 0) - 1e-6)
            // The room reads in one order: the board, the head (or Story), the bar, the log.
            .accessibilityElement(children: .contain)
            .onChange(of: f.finished) { _, finished in
                if finished { settle() }
            }
            .onChange(of: f.lit) { _, lit in restChanged(lit) }
            // Playing, a drag, a step or a word takes the sentence away, and its light with it.
            .onChange(of: resting(f)) { _, rests in
                if !rests { release() }
            }
            // Onto Finished board, off it, or the page changed under it.
            .onChange(of: headsForEnd(f), initial: true) { _, here in tailSettles(here, end) }
            .onChange(of: end) { was, end in tailChanges(end, was: was, atEnd: atEnd(f)) }
            // The row play has reached, for the handle: it changes only as lit or ink does.
            .onChange(of: f.lit >= 0 ? f.lit : f.ink) { _, _ in player.report(at: now) }
            .onChange(of: shows(freezeOn, f)) { _, hit in if hit { frozen = true } }
            // The sheet's spring has landed: in its place, or gone past the screen's edge.
            .onChange(of: sheet?.done(at: t) ?? false) { _, done in
                guard done, let landed = sheet else { return }
                sheet = nil
                if landed.to > 0 { closeDetail() }
            }
            .onChange(of: replayDone(parts, at: t)) { _, done in
                if done, let parts, var d = detail {
                    d.settle(count: parts.count)
                    detail = d
                    wake()
                }
            }
        }
        .background {
            PaperMeasure(rows: sentenceRows, width: p.column) { i in
                sentenceText(i, size: sentence, p: p).padding(.vertical, sentence * 0.6)
            } onHeights: { sentenceHeights = $0 }
        }
        .background(shortcuts)
        .onAppear { layoutLog() }
        .onChange(of: sentenceHeights) { _, measured in
            fit = EndgamePaperPage.fit(
                fit, base: numbers.sentence, tallest: measured.values.max() ?? 0,
                space: page.sentenceSpace)
            layoutLog()
        }
        .onChange(of: scaled) { _, _ in fit = 1 }
        .onChange(of: light) { _, _ in wake() }
        .onChange(of: place) { _, _ in layoutLog() }
        .modifier(EndgameScripted(
            command: command, isAtRest: isLaid && !animating, scroll: scroll, hasNext: !next.isEmpty,
            run: { action in
                run(action)
                return true
            }))
        // A word opening or closing closes the fan: the transport's faces morph and the square it
        // lands on changes.
        .onChange(of: detail == nil) { _, _ in
            if let key = reactions { reactDriver(key).close() }
        }
        .onChange(of: reactions?.fan.wrappedValue.isOpen ?? false) { _, open in
            if !open { reactPress = nil }
        }
        .onChange(of: folded) { _, now in if now { foldReplay() } }
        .onChange(of: tailFocus) { _, place in showFocus(place) }
        // Two fingers took the board: the one that landed first holds nothing and opens nothing.
        .onChange(of: around?.model.isShown == true) { _, back in if back { letGoOfBoard() } }
        .onDisappear {
            holdTask?.cancel()
            repeatTask?.cancel()
            pressTask?.cancel()
        }
    }

    // MARK: - Layout

    /// The log's rows as the page sets them, handed to the player: the point of each the line
    /// meets. The player keeps its place across a new layout.
    private func layoutLog() {
        guard sentenceHeights.count == sentenceRows.count else { return }
        let p = page
        let sentence = sentenceSize(p)
        let centres = p.centres(
            rows, heights: p.heights(rows, sentences: sentenceHeights), sentence: sentence)
        guard zip(centres, player.centres).contains(where: { abs($0 - $1) > 0.5 }) else { return }
        player.layout(centres: centres)
        wake()
    }

    // MARK: - Frames

    private func detailStep(_ parts: EndgameStoryParts?, at t: TimeInterval) -> Int {
        guard let parts, let detail else { return 0 }
        return detail.step(at: t, clock: parts.clock, count: parts.count)
    }

    private func replayDone(_ parts: EndgameStoryParts?, at t: TimeInterval) -> Bool {
        guard let parts, let detail else { return false }
        return detail.done(at: t, clock: parts.clock)
    }

    private func stageFrame(
        _ f: EndgamePlayer.Frame, t: TimeInterval, parts: EndgameStoryParts?, step: Int,
        presence: Double, light: PersonalityLight?
    ) -> StageFrame {
        let log = player.log
        if let parts, let detail {
            // The word lit strongly as Story is present, and the log's own lit row as it goes:
            // the board's dimming follows the sheet.
            var frame = model.wordFrame(detail, parts: parts, step: step, now: t)
            frame.presence = presence
            frame.beneath = EndgamePace.litCells(f.lit >= 0 ? rows[f.lit] : nil)
            return frame
        }
        model.memory.detailStep = 0
        let index = log.indexAt(f.pos)
        let flashes = f.forward ? model.painter.flashes(from: model.memory.index, to: index) : []
        model.memory.index = index
        let restDots = !f.playing && f.lit == player.endRow && index >= log.count
        return StageFrame(
            paints: model.board(atIndex: index), lit: litCells(f), strong: false,
            dots: restDots ? model.dots : [], instant: f.instant, flashes: flashes, now: t,
            playing: f.playing, light: light)
    }

    /// The squares lit on a frame: the lit row's. A moment told live in play lights the squares
    /// it has reached (`EndgameLive`).
    private func litCells(_ f: EndgamePlayer.Frame) -> [Int] {
        guard f.lit >= 0 else { return [] }
        if f.playing, let c = f.caption, c.live, c.row == f.lit, let pick = rows[f.lit].rendered {
            return EndgameLive.cells(pick.pick, log: player.log, at: f.pos)
        }
        return EndgamePace.litCells(rows[f.lit])
    }

    /// The moment up: the clock's, during play and at rest after a play until the log moves.
    /// A word's view takes the page, so none while one is open.
    private func caption(_ f: EndgamePlayer.Frame) -> EndgameClock.CaptionUp? {
        detail == nil ? f.caption : nil
    }

    /// The moment up as the strip tells it now: its first sentence, with the count a live moment
    /// has reached.
    private func stripLine(_ c: EndgameClock.CaptionUp?, _ f: EndgamePlayer.Frame) -> RenderedPick? {
        guard let c, let pick = rows[c.row].rendered else { return nil }
        return firstSentence(c.live ? EndgameLive.told(pick.pick, log: player.log, at: f.pos) : pick.pick)
    }

    /// The moment up as it was sent, first sentence only: what the strip sizes its line for, so a
    /// count ticking up to it never resizes or moves the line.
    private func stripSent(_ c: EndgameClock.CaptionUp?) -> RenderedPick? {
        guard let c, c.live, let pick = rows[c.row].rendered else { return nil }
        return firstSentence(pick.pick)
    }

    private func firstSentence(_ told: EndgamePick) -> RenderedPick? {
        let first = EndgamePick(
            slot: told.slot, kind: told.kind, atSeconds: told.atSeconds,
            playFromSeconds: told.playFromSeconds, cells: told.cells,
            sentences: Array(told.sentences.prefix(1)))
        return EndgameSentences.render(first, nameOf: model.people.name)
    }

    /// How much of the moment up shows in the strip: its row gives way, and the running line
    /// clears, by the same measure.
    private func shown(_ c: EndgameClock.CaptionUp?) -> Double {
        c.map { EndgamePaperPage.shown(age: $0.age, out: $0.opacity, arrive: player.numbers.arrive) }
            ?? 0
    }

    private func stamp(_ f: EndgamePlayer.Frame) -> EndgameClock.StampUp? {
        detail == nil ? f.stamp : nil
    }

    // MARK: - The page

    private func pageView(
        _ f: EndgamePlayer.Frame, p: EndgamePaperPage, line: CGFloat, end: EndgameTail, heights: [CGFloat],
        sentence: CGFloat, presence: Double
    ) -> some View {
        let c = caption(f)
        // The moment's own row gives way while the strip tells it, so its words show once.
        var under: [Int: Double] = [:]
        if let c { under[c.row] = shown(c) }
        // While the room plays on a TV the TV tells the moments big: the log steps away, and the
        // page is the board, the strip and the bar.
        let quiet = liveRemote?.quiet ?? false
        let marquee = marqueeUp(f)
        return ZStack(alignment: .topLeading) {
            ZStack(alignment: .topLeading) {
                // The board's column line, carried on down the page from under the titles' row. It
                // belongs to the log, so it goes with the log while Story has the page.
                Rectangle().fill(Color(rgb: ground.board.gridLine))
                    .frame(width: 1, height: p.height)
                    .offset(x: p.margin - 0.5, y: marquee == nil ? 0 : marqueeHeight)
                    .animation(MarqueeArrival.makesRoom, value: marquee == nil)
                    .modifier(PageFoot(page: p))
                    .opacity(1 - presence)
                    .accessibilityHidden(true)

                // A pull down on Story brings it back as Story goes.
                logView(f, p: p, line: line, heights: heights, sentence: sentence, under: under)
                    .opacity(1 - presence)
                    .opacity(quiet ? 0 : 1)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.22), value: quiet)
                    .allowsHitTesting(false)
                    .accessibilityHidden(detail != nil || quiet)
                    .accessibilitySortPriority(EndgameReadingOrder.priority(.record))

                finishView(f, p: p, line: line, heights: heights, sentence: sentence)
                    .opacity(1 - presence)
                    .opacity(quiet ? 0 : 1)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.22), value: quiet)
                    .allowsHitTesting(false)
                    .accessibilityHidden(detail != nil || quiet)
                    .accessibilitySortPriority(EndgameReadingOrder.priority(.finish))

                // The strip: the moment up as one line in the running line, under the board, and a
                // stamp at its far end. The page under it never clears.
                if detail == nil {
                    stripView(f, p: p)
                }
            }
            .frame(width: p.width, height: p.height, alignment: .topLeading)
            .clipped()
            // No container of its own: the head and the log read in the room's order, either side of
            // the bar.
            .overlay { pageScroller(end) }

            // At rest on the finished room, the running line holds the titles' credits. The row scrolls
            // sideways, so it stands beside the page's one gesture and not under it.
            if let marquee {
                EndgameMarqueeView(marquee: marquee, ground: ground, scale: p.type) { playMoment?($0) }
                    .frame(width: p.width)
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { marqueeHeight = $0 }
                    .transition(MarqueeArrival.transition)
                    .accessibilitySortPriority(EndgameReadingOrder.priority(.head))
            }

            // At rest on a moment that names a word, the running line offers it to the TV.
            if let remote = liveRemote, let word = liftWord(f) {
                RoomWordTVButton(
                    remote: remote, clue: word, ground: ground,
                    size: 15 * min(p.type, EndgameStrip.most), named: true
                )
                .frame(
                    width: p.width - p.textX - numbers.trailing, height: numbers.runningLine,
                    alignment: .leading
                )
                .offset(x: p.textX - 12)
                .transition(.opacity)
            }
        }
        .frame(width: p.width, height: p.height, alignment: .topLeading)
    }

    // MARK: - After the last row (EndgameTail)

    /// The board rests on the finished room, with nothing over it: no play, no drag or glide, no word,
    /// no TV playing the room.
    private func resting(_ f: EndgamePlayer.Frame) -> Bool {
        atEnd(f) && detail == nil && sheet == nil && !(liveRemote?.quiet ?? false)
    }

    /// The log rests on its last row, wherever the page stands past it.
    private func atEnd(_ f: EndgamePlayer.Frame) -> Bool {
        player.motion == .still && f.lit == player.endRow
    }

    private func tailMeasures(
        _ f: EndgamePlayer.Frame, p: EndgamePaperPage, line: CGFloat, heights: [CGFloat], sentence: CGFloat
    ) -> EndgameTail {
        guard let row = rows.last, let height = heights.last else { return .none }
        // As it will stand once the log is there, so that a page on its way is not sent on when it lands.
        let hasTitles = marquee != nil && playMoment != nil && !(liveRemote?.quiet ?? false)
        let holds = caption(f) != nil || stamp(f) != nil || liftWord(f) != nil
        return EndgameTail(
            line: line, clear: hasTitles ? marqueeHeight : holds ? numbers.runningLine : 0,
            row: p.pitch, hang: EndgamePaperPage.hang(row, height: height, sentence: sentence), end: height,
            tail: personalities == nil && next.isEmpty ? 0 : tailHeight, floor: p.floor,
            isTall: place.isBeside(viewport))
    }

    /// The log rests on its last row, or is on its way there by itself.
    private func headsForEnd(_ f: EndgamePlayer.Frame) -> Bool {
        if case .gliding(let glide) = player.motion { return glide.row == player.endRow }
        return atEnd(f)
    }

    /// Onto Finished board by a step or at the end of play, or off it: the page and the log go together.
    private func tailSettles(_ here: Bool, _ end: EndgameTail) {
        guard !scroll.isHeld else { return }
        drawPage(to: here ? end.home : 0)
    }

    private func tailChanges(_ end: EndgameTail, was: EndgameTail, atEnd: Bool) {
        guard atEnd, !scroll.isHeld else { return }
        drawPage(to: end.keeps(scroll.to, was: was))
        if isOpening { showSentence() }
    }

    /// Draw the page up past Finished board, or back to it.
    private func drawPage(to place: CGFloat) {
        guard now - opened > 0.5 else { return scroll.stand(at: place) }
        scroll.go(to: place, at: now)
    }

    /// What everyone was like, then this puzzle and the next, in the text column under the last row.
    private func tailView(_ p: EndgamePaperPage) -> some View {
        VStack(alignment: .leading, spacing: EndgameTail.gap * p.type) {
            if let personalities {
                PersonalityWordsView(
                    told: personalities.told, open: personalities.press.isOpen, lit: light?.userId,
                    people: people, ground: ground, page: p, scroll: scroll,
                    press: pressWords, onTargets: { found in
                        let was = wordTargets
                        wordTargets = found
                        if isOpening { showSentence() } else { holdPressed(was) }
                    }, focus: $tailFocus
                )
                .transition(.opacity)
            }
            ForEach(next, id: \.place) { row in
                FinishRowView(
                    row: row, ground: ground, scale: p.type, scroll: scroll,
                    onTargets: { nextTargets[row.place] = $0 }, focus: $tailFocus
                )
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .named(TailSpace.name)) } action: {
                    nextRows[row.place] = $0
                }
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.3), value: personalities == nil)
        .animation(.easeOut(duration: 0.3), value: next.map(\.shown))
        .frame(width: p.column, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
        .coordinateSpace(.named(TailSpace.name))
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tailHeight = $0 }
    }

    /// What a finger at `point` on the page lands on after the last row; nil where the page is the log's.
    private func tailTarget(at point: CGPoint, _ laid: Laid) -> TailTarget? {
        let p = laid.page
        guard detail == nil, !(liveRemote?.quiet ?? false), point.y < p.floor else { return nil }
        let top = tailPlace(laid)
        let at = CGPoint(x: point.x - p.textX, y: point.y - top)
        // The first line's own height reaches up into the air under Finished board.
        guard at.y >= -PersonalityTarget.least / 4 else { return nil }
        if personalities != nil,
            let kind = PersonalityTarget.hit(at, in: wordTargets, floor: p.floor - top)
        {
            return .word(kind)
        }
        guard at.y >= 0 else { return nil }
        for row in next {
            let targets = nextTargets[row.place] ?? [:]
            let choices = row.choices.compactMap { c in targets[c.press].map { (press: c.press, frame: $0) } }
            if let press = FinishNextTarget.hit(
                at, row: nextRows[row.place] ?? .zero, choices: choices, isButtonsOnly: row.place == .puzzle,
                floor: p.floor - top)
            {
                return .next(press)
            }
        }
        return nil
    }

    /// The tail in its place under the last row while that row is near enough to draw.
    @ViewBuilder
    private func finishView(
        _ f: EndgamePlayer.Frame, p: EndgamePaperPage, line: CGFloat, heights: [CGFloat], sentence: CGFloat
    ) -> some View {
        let last = rows.count - 1
        let centres = player.centres
        if heights.indices.contains(last), centres.indices.contains(last), seen(f, p: p, line: line).last == last {
            let hang = EndgamePaperPage.hang(rows[last], height: heights[last], sentence: sentence)
            let top = EndgamePaperPage.rowTop(line: line, centre: centres[last], y: f.y, hang: hang)
            ZStack(alignment: .topLeading) {
                if let row = model.spoken.last, row.row == last {
                    Color.clear.frame(width: p.column, height: heights[last])
                        .accessibilityRepresentation { spokenRow(row).tailFocus($tailFocus, at: .finished) }
                        .accessibilitySortPriority(1)
                        .offset(x: p.textX, y: top)
                }
                if personalities != nil || !next.isEmpty {
                    tailView(p)
                        .opacity(
                            EndgamePaperPage.ink(
                                centre: centres[last], y: f.y, quiet: numbers.quiet, reach: numbers.inkReach)
                        )
                        .offset(x: p.textX, y: top + heights[last])
                }
            }
            .modifier(PageShift(scroll: scroll))
            .modifier(PaperTop(page: p, top: logTop(f, p: p), isUnderTitles: marqueeUp(f) != nil))
            .accessibilityElement(children: .contain)
        }
    }

    private func press(_ target: TailTarget) {
        switch target {
        case .word(let kind): pressWords(kind)
        case .next(let choice):
            SolveHaptics.shared.play(.travelTick)
            next.first { row in row.choices.contains { $0.press == choice } }?.act(choice)
        }
    }

    private func pressWords(_ target: PersonalityTarget.Kind) {
        guard let personalities else { return }
        // The words are the finished board's, and so are one person's squares.
        if !atEnd(player.frame(at: now)) {
            player.browse(to: player.endRow, at: now, travel: false)
        }
        isOpening = target == .everyone && !personalities.press.isOpen
        var said: String?
        pressedRow = nil
        withAnimation(EndgameSheetSpring.layout) {
            said = personalities.pressed(target, nameOf: people.name)
        }
        if case .person = target {
            SolveHaptics.shared.play(.travelTick)
            pressedRow = target
            // Where nothing on the page changes size, nothing else will say so.
            holdPressed(wordTargets)
        }
        if let said { announce(said) }
        wake()
    }

    /// The rows have changed size round whoever was pressed: the line about them has come, and somebody else's
    /// has gone.
    private func holdPressed(_ was: [PersonalityTarget.Kind: CGRect]) {
        guard let pressedRow, let before = was[pressedRow], let row = wordTargets[pressedRow] else { return }
        // Measured on a moving page, a row that has not changed is a hair out.
        let moved = max(abs(row.minY - before.minY), abs(row.maxY - before.maxY))
        guard moved > 0.5 || was == wordTargets else { return }
        let laid = laid
        drawPage(
            to: measures(laid).holds(
                was: before.minY, head: row.minY, foot: row.maxY, top: tailPlace(laid) + scroll.at(now),
                floor: laid.page.floor, clear: clearance(laid), from: scroll.to))
    }

    /// How far down the page something has to stand to be read, under the titles.
    private func clearance(_ laid: Laid) -> CGFloat {
        logTop(player.frame(at: now), p: laid.page).clear + EndgamePaperPage.runningFade / 3
    }

    /// A screen reader has come to something after the last row: clear of the bar, and of the page's top.
    private func showFocus(_ place: TailFocus?) {
        guard let place, detail == nil, player.motion == .still else { return }
        isOpening = false
        let laid = laid
        // Past the last row there is the finished board alone. Nobody has moved the log by reading on.
        if !atEnd(player.frame(at: now)) { player.land(on: player.endRow) }
        let end = measures(laid)
        guard place != .finished, let (head, foot) = stands(place) else { return drawPage(to: end.home) }
        let top = tailPlace(laid)
        drawPage(
            to: end.brings(
                head: top + head, foot: top + foot, floor: laid.page.floor,
                clear: clearance(laid),
                from: scroll.at(now)))
    }

    /// Where something after the last row stands, from the top of the tail.
    private func stands(_ place: TailFocus) -> (head: CGFloat, foot: CGFloat)? {
        func box(_ rect: CGRect?) -> (CGFloat, CGFloat)? { rect.map { ($0.minY, $0.maxY) } }
        switch place {
        case .finished: return nil
        case .word(let kind): return box(wordTargets[kind])
        case .question(let at):
            guard let row = nextRows[at] else { return nil }
            let first = next.first { $0.place == at }?.choices.first?.press
            return (row.minY, first.flatMap { nextTargets[at]?[$0]?.minY } ?? row.maxY)
        case .next(let press): return box(nextTargets.values.lazy.compactMap { $0[press] }.first)
        }
    }

    /// Everyone's sentence has just been opened: as much of the sentence, and of the way back under it, as
    /// the page has room for.
    private func showSentence() {
        guard let button = wordTargets[.everyone],
            let first = wordTargets.filter({ $0.key != .everyone }).values.map(\.minY).min()
        else { return }
        show(to: button.maxY, from: first)
    }

    private func show(to foot: CGFloat, from head: CGFloat? = nil) {
        let laid = laid
        let top = tailPlace(laid)
        drawPage(
            to: measures(laid).shows(
                foot: top + foot, floor: laid.page.floor, head: head.map { top + $0 },
                clear: clearance(laid),
                from: scroll.at(now)))
    }

    /// Where the tail begins, down the page.
    private func tailPlace(_ laid: Laid) -> CGFloat {
        laid.line - scroll.at(now) + CGFloat((player.centres.last ?? 0) - player.frame(at: now).y)
            + tailTop(laid.heights, laid.sentence)
    }

    /// The running line: the strip tells the moment up, set from the margin's text column to the
    /// trailing edge, and a stamp lands at its far end when play skips a quiet stretch. The room's
    /// time pill is the clock, the board's label says the squares in place, and the play button's
    /// hint says how long the replay runs.
    private func stripView(_ f: EndgamePlayer.Frame, p: EndgamePaperPage) -> some View {
        let c = caption(f)
        return EndgameStripView(
            line: stripLine(c, f), sent: stripSent(c), people: people,
            scale: min(p.type, EndgameStrip.most), ink: ink, ground: canvas, age: c?.age ?? 0,
            out: c?.opacity ?? 0, arrive: player.numbers.arrive, stamp: stamp(f),
            life: player.numbers.stamp, press: player.numbers.press
        )
        .padding(.top, 6)
        .frame(
            width: p.width - p.textX - numbers.trailing, height: numbers.runningLine,
            alignment: .topLeading
        )
        .offset(x: p.textX)
        .allowsHitTesting(false)
        // Never said (section 3: nothing is announced while play runs); its words are its row's,
        // which the log reads in place, so a screen reader meets them once.
        .accessibilityHidden(true)
    }

    /// The log's top edge this frame: the page runs up to it, and only the strip or a standing
    /// stamp holds the running line clear. A tap reads it too, so what shows is what takes a tap.
    private func logTop(_ f: EndgamePlayer.Frame, p: EndgamePaperPage) -> EndgamePaperPage.LogTop {
        let band = EndgamePaperPage.band(
            stampAge: stamp(f)?.age, life: player.numbers.stamp, press: player.numbers.press,
            still: reduceMotion)
        let marquee = marqueeUp(f) != nil
        return p.logTop(
            open: max(band, shown(caption(f)), liftWord(f) == nil ? 0 : 1, marquee ? 1 : 0),
            band: marquee ? marqueeHeight : nil)
    }

    /// The credits stand in the running line while the board rests on the finished room and the
    /// line has nothing else to say: no moment up, no stamp, no word open, no TV playing.
    private func marqueeUp(_ f: EndgamePlayer.Frame) -> EndgameMarquee? {
        guard let marquee, playMoment != nil, !f.playing, detail == nil, caption(f) == nil,
            stamp(f) == nil, !(liveRemote?.quiet ?? false),
            f.pos >= (player.positions.last ?? 0) - 1e-6
        else { return nil }
        return marquee
    }

    /// The remote, while a TV is paired to the room.
    private var liveRemote: RoomFollower? { remote.flatMap { $0.face == .hidden ? nil : $0 } }

    /// The open word is up on the room's TV: Story keeps the word's controls alone, and the word's
    /// own replay on this board folds away with its tape (RoomFollower.folds).
    private var folded: Bool {
        guard let d = detail, let remote = liveRemote else { return false }
        return remote.folds(d.word.clue)
    }

    /// The fold's play key: the room plays on from where it rests, which takes the word down; this
    /// phone closes the word and follows.
    private func playFromFold() {
        closeDetail()
        // A close that resumed this phone's own play told the room nothing: hold it, then press
        // play as a person would, which the remote sends.
        if player.isPlaying { player.pause(at: now) }
        toggle()
    }

    /// The word went up on the TV: its replay here stops and the word stands whole, as the TV
    /// plays its tries.
    private func foldReplay() {
        guard var d = detail, d.running, let parts = model.story(d.word) else { return }
        d.rest(count: parts.count)
        detail = d
        wake()
    }

    /// The word a moment names, at rest on that moment with a TV paired and the press offered
    /// (EndgameLift): the running line lifts it to the TV. Nil while playing or in a word's view.
    private func liftWord(_ f: EndgamePlayer.Frame) -> EndgameClue? {
        guard detail == nil, !f.playing, let remote = liveRemote, rows.indices.contains(f.lit),
            let word = EndgameLift.word(rows[f.lit]), remote.wordControl(for: word) != nil
        else { return nil }
        return word
    }

    /// The rows near enough to draw.
    private func seen(_ f: EndgamePlayer.Frame, p: EndgamePaperPage, line: CGFloat) -> [Int] {
        EndgamePaperPage.visible(
            player.centres, around: f.y, above: Double(line) + 260, below: Double(p.height - line) + 60)
    }

    private func logView(
        _ f: EndgamePlayer.Frame, p: EndgamePaperPage, line: CGFloat, heights: [CGFloat],
        sentence: CGFloat, under: [Int: Double]
    ) -> some View {
        let y = f.y
        let centres = player.centres
        let times = p.timeColumn(longest: longestTime)
        let seen = seen(f, p: p, line: line)
        // The page runs up to its top edge; only the strip or a standing stamp holds the running
        // line clear.
        let top = logTop(f, p: p)
        return ZStack(alignment: .topLeading) {
            ForEach(seen, id: \.self) { i in
                if heights.indices.contains(i) {
                    let hang = EndgamePaperPage.hang(rows[i], height: heights[i], sentence: sentence)
                    let ink = EndgamePaperPage.ink(
                        centre: centres[i], y: y, quiet: numbers.quiet, reach: numbers.inkReach)
                    PaperRow(
                        index: i, row: rows[i], height: heights[i], page: p, sentenceSize: sentence,
                        people: people, ground: ground,
                        sentence: AnyView(sentenceText(i, size: sentence, p: p)), times: times
                    )
                    .equatable()
                    // A moment shows once: while the strip tells it its row is not drawn, and it
                    // comes back in step with the strip's fade, at its own ink once it has gone.
                    .opacity(under[i].map { EndgamePaperPage.underCaption(ink, shown: EndgamePaperPage.veil($0)) } ?? ink)
                    .offset(y: EndgamePaperPage.rowTop(line: line, centre: centres[i], y: y, hang: hang))
                }
            }
        }
        .overlay(alignment: .topLeading) {
            // The line: a short ink stroke out of the page's edge, clear of the times. It never moves in
            // the solve, and goes up with Finished board as the page is drawn past it.
            let mark = EndgamePaperPage.mark(line: line, tick: times.tick, stroke: numbers.lineStroke.height)
            Rectangle().fill(ink)
                .frame(width: mark.width, height: mark.height)
                .offset(x: mark.minX, y: mark.minY)
                .accessibilityHidden(true)
        }
        .modifier(PageShift(scroll: scroll))
        .modifier(PaperTop(page: p, top: top, isUnderTitles: marqueeUp(f) != nil))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.endgame.log.name))
        // A screen reader reaches every row, in order, each one element (section 3).
        .accessibilityChildren {
            VStack(spacing: 0) {
                // The last row reads with what follows it, while it is in sight (finishView).
                ForEach(model.spoken.filter { seen.last != rows.count - 1 || $0.row != rows.count - 1 }, id: \.row) {
                    row in
                    spokenRow(row).frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            // In what is seen of the page, so none of them is under the bar.
            .frame(height: p.floor)
        }
    }

    @ViewBuilder
    private func sentenceText(_ i: Int, size: CGFloat, p: EndgamePaperPage) -> some View {
        if let pick = rows[i].rendered, !pick.says {
            // A pick this build cannot say: its time in the margin and no words, one line tall.
            Text(verbatim: " ")
                .font(.system(size: size))
                .hidden()
                .accessibilityHidden(true)
        } else if let pick = rows[i].rendered {
            // A row is set as its caption is: a headline over its deck, so the one settles into
            // the other.
            EndgameSentenceView(
                pick: pick, people: people, size: size, ink: ink,
                deckSize: EndgameType.deck(of: size / p.type) * p.type)
        } else {
            Text(verbatim: Copy.endgame.log.finished)
                .font(.system(size: size, weight: .semibold))
                .tracking(EndgameType.tracking(size))
                .foregroundStyle(ink)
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

    private func activate(_ row: EndgameSpokenRow, word: Int) {
        switch row.kind {
        case .word: openWord(row: row.row, word: word)
        case .moment:
            player.browse(to: row.row, at: now, travel: false)
            wake()
        }
    }

    // MARK: - The transport

    /// The room's bar (EndgameDock): the react circle, and the transport beside it holding
    /// Paper's faces, or Story's while a word is open until its close commits. The faces morph in
    /// place in one cross-fade on the chrome timing; nothing travels (EndgameDock.facesChange). It keeps its size at any text size and
    /// offers the large content viewer.
    private func dockView(
        _ f: EndgamePlayer.Frame, scene: StoryScene?, parts: EndgameStoryParts?
    ) -> some View {
        let d = dock
        let faces = EndgameDock.faces(wordOpen: scene != nil, closing: storyClosing, steps: false)
        let remote = remote.flatMap { $0.face == .hidden ? nil : $0 }
        return EndgameDockView(
            dock: d, react: reactions.map { glassHandle($0) }, ground: ground, still: false,
            faces: faces, divided: faces != .story && remote?.face == .out
        ) {
            if faces == .story, let scene, let parts {
                StoryTransport(
                    scene: scene, actions: storyActions(parts),
                    faces: EndgameDock.StoryFaces(width: d.transport.width, height: d.bar.height))
                    .transition(.opacity)
            } else if let remote {
                RoomRemoteTransport(
                    remote: remote, ground: ground, people: people,
                    size: d.transport.size, still: reduceMotion,
                    pressAt: { pressFace(at: $0, width: d.transport.width) }
                ) {
                    paperFaces(f, width: d.transport.width)
                }
                .transition(.opacity)
            } else {
                paperFaces(f, width: d.transport.width)
                    .transition(.opacity)
            }
        }
    }

    /// The word up on the room's TV, over the bar while no word's view is open (a word's own
    /// view says it in its head). A tap opens that word.
    @ViewBuilder private var shownLine: some View {
        let d = dock
        ZStack {
            if let remote, remote.face != .hidden, detail == nil, let shown = remote.shown {
                RoomShownLine(shown: shown, people: people, ground: ground) {
                    if let word = model.words.first(where: { $0.clue == shown.clue }) { open(word) }
                }
                .frame(maxWidth: d.bar.width)
                .position(x: d.bar.midX, y: d.bar.minY - RoomShownLine.gap - RoomShownLine.height / 2)
                .transition(reduceMotion ? .opacity : .opacity.combined(with: .offset(y: 8)))
            }
        }
        .animation(
            reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome,
            value: detail == nil ? remote?.shown?.take : nil)
        .accessibilitySortPriority(EndgameReadingOrder.priority(.transport))
    }

    /// A tap that went through the remote's mover beat: the face beneath it.
    private func pressFace(at point: CGPoint, width: CGFloat) {
        let p = EndgameDock.PaperFaces(width: width, height: numbers.transport)
        if p.previous.contains(point) {
            step(-1)
        } else if p.play.contains(point) {
            toggle()
        } else if p.next.contains(point) {
            step(1)
        }
    }

    /// The speed's slot: the speed, or with a TV paired the TV's menu, which holds it.
    @ViewBuilder private var leadSlot: some View {
        let reading = EndgameSpeedReading(chosen: player.chosenSpeed, held: player.boosted)
        if let remote, remote.face != .hidden {
            RoomTVSlot(remote: remote, ink: ink, speed: reading) { chooseSpeed($0) }
        } else {
            EndgameSpeedControl(reading: reading, ink: ink, minWidth: 56) { chooseSpeed($0) }
        }
    }

    /// Paper's faces: the speed, a hairline rule, then previous, play and pause, next sharing the
    /// rest of the transport (EndgameDock.PaperFaces).
    private func paperFaces(_ f: EndgamePlayer.Frame, width: CGFloat) -> some View {
        let p = EndgameDock.PaperFaces(width: width, height: numbers.transport)
        let spoken = f.playing ? Copy.endgame.play.pause : Copy.endgame.play.start
        return ZStack(alignment: .topLeading) {
            Color.clear
            leadSlot
            .frame(width: p.speed.width, height: p.speed.height)
            .position(x: p.speed.midX, y: p.speed.midY)
            Rectangle().fill(ink.opacity(0.14)).frame(width: 1, height: 22)
                .position(x: p.rule + 0.5, y: p.speed.midY)
                .accessibilityHidden(true)
            stepButton(-1, frame: p.previous)
            Button {
                toggle()
            } label: {
                EndgamePlayGlyph(playing: f.playing)
                    .frame(width: p.play.width, height: p.play.height)
                    .contentShape(Rectangle())
            }
            .buttonStyle(PaperPress())
            .accessibilityLabel(Text(verbatim: spoken))
            // How long the replay runs, the line Paper's head used to print.
            .accessibilityHint(
                Text(
                    verbatim: EndgameReplayClock.playHint(
                        underWay: f.playing || (f.lit != player.endRow && f.playSecond > 0.01),
                        length: player.length, left: f.left)))
            .accessibilityShowsLargeContentViewer {
                Image(systemName: f.playing ? "pause.fill" : "play.fill")
                Text(verbatim: spoken)
            }
            .frame(width: p.play.width, height: p.play.height)
            .position(x: p.play.midX, y: p.play.midY)
            stepButton(1, frame: p.next)
        }
        .font(.system(size: EndgameType.control, weight: .semibold).monospacedDigit())
        .foregroundStyle(ink)
    }

    private func stepButton(_ direction: Int, frame: CGRect) -> some View {
        let label = direction < 0 ? Copy.endgame.step.previous : Copy.endgame.step.next
        let symbol = direction < 0 ? "chevron.left" : "chevron.right"
        return Image(systemName: symbol)
            .font(.system(size: 16, weight: .semibold))
            .frame(width: frame.width, height: frame.height)
            .contentShape(Rectangle())
            .onTapGesture { step(direction) }
            .onLongPressGesture(
                minimumDuration: EndgameTiming.stepRepeat.first, maximumDistance: 20, perform: {},
                onPressingChanged: { pressing in stepHold(direction, pressing) })
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(Text(verbatim: label))
            .accessibilityAction { step(direction) }
            .accessibilityShowsLargeContentViewer {
                Image(systemName: symbol)
                Text(verbatim: label)
            }
            .position(x: frame.midX, y: frame.midY)
    }

    // MARK: - Speed

    /// Something is playing that a hold can speed up: the board, or a word's replay. Not while
    /// the reaction fan stands: a thumb on Story's react key is no hold for 2x.
    private var holdable: Bool {
        (player.isPlaying || detail?.running == true) && reactions?.fan.wrappedValue.isOpen != true
    }

    /// A still touch becomes a hold at HOLD_AFTER, if something is playing then.
    private func armHold() {
        holdTask?.cancel()
        guard holdable else { return }
        holdTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(EndgameTouch.holdAfter))
            guard !Task.isCancelled, holdable else { return }
            startHold()
        }
    }

    /// Twice the chosen speed while the finger stays, with a light tick going in. The speed
    /// control reads it; the hold has no mark of its own.
    private func startHold() {
        holding = true
        changeRate { player.boost(true, at: now) }
        SolveHaptics.shared.play(.travelTick)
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

    /// The word's page under a still touch: a hold while its replay runs. A touch that travels is
    /// Story's (a swipe, a scrub) and ends the hold.
    private var storyHoldGesture: some Gesture {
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

    // MARK: - The word's view

    private func storyActions(_ parts: EndgameStoryParts) -> StoryActions {
        StoryActions(
            back: closeDetail,
            toggle: toggleWord,
            hold: { step, head, underFinger in holdWord(step, head: head, underFinger: underFinger) },
            tap: { row, instant in tapRow(row, instant: instant) },
            move: { moveDetail($0, animated: false) },
            pulling: { y in
                // A pull is read in two-point steps, so a finger does not redraw the board and
                // the log on every point. Story itself follows the finger exactly.
                let stepped = y.map { ($0 / 2).rounded() * 2 }
                if stepped != storyFinger { storyFinger = stepped }
            },
            // Let go or closed: the sheet springs on from where it stands at that speed. Under a
            // pull the bar keeps Story's faces; once the close commits it takes Paper's while the
            // sheet goes on down.
            release: { from, velocity, closes in
                storyFinger = nil
                if closes { storyClosing = true }
                guard !reduceMotion else {
                    sheet = nil
                    return
                }
                sheet = EndgameSheetSpring(
                    from: from, to: closes ? sheetTravel : 0, velocity: velocity, at: now)
                wake()
            })
    }

    /// How far Story goes to be gone: from its place to past the screen's bottom edge, under the
    /// bar, so nothing of it lingers there.
    private var sheetTravel: CGFloat {
        let frame = EndgameStory.frame(viewport: viewport, dock: dock, page: place)
        return max(frame.height, place.frame.maxY - frame.minY)
    }

    /// Where Story stands, down from its place: under a finger, on its spring, or in its place.
    private func sheetOffset(at t: TimeInterval) -> CGFloat {
        if let storyFinger { return storyFinger }
        return sheet?.offset(at: t) ?? 0
    }

    /// How present Story is at a place, 1 up and 0 gone; 0 with no word open.
    private func sheetPresence(_ y: CGFloat) -> Double {
        detail == nil ? 0 : EndgameSheetSpring.presence(offset: y, travel: sheetTravel)
    }

    /// Story's play button: pause where the replay stands, or play on from the playhead.
    private func toggleWord() {
        guard var d = detail, let parts = model.story(d.word) else { return }
        if d.running {
            d.hold(d.step(at: now, clock: parts.clock, count: parts.count))
        } else {
            d.play(count: parts.count, at: now, rate: player.rate)
            model.memory.detailStep = d.run?.from ?? 0
        }
        detail = d
        wake()
    }

    private func holdWord(_ step: Int, head: CGFloat?, underFinger: Bool) {
        guard var d = detail else { return }
        d.hold(step, head: head, underFinger: underFinger)
        detail = d
        wake()
    }

    /// A row tapped: its go plays at the chosen speed, or lands on its end.
    private func tapRow(_ row: Int, instant: Bool) {
        guard var d = detail, let parts = model.story(d.word), parts.rows.rows.indices.contains(row)
        else { return }
        let go = EndgameRowReplay(row: parts.rows.rows[row], clock: parts.clock)
        // Only the go's own letters flash, not the ones the jump crossed.
        if d.tap(go, instant: instant, at: now, rate: player.rate) == .play {
            model.memory.detailStep = go.from
        }
        detail = d
        wake()
    }

    // MARK: - Gestures

    /// The page under a finger (section 2.4). Up and down it scrolls as the system's own pages do
    /// (EndgamePageScroll), the log and the board with it; sideways steps. During play a still touch is the
    /// hold. A clear tap opens the word nearest it in a word row, goes to a sentence or the end, or presses
    /// what follows. Anything else does nothing.
    @ViewBuilder private func pageScroller(_ end: EndgameTail) -> some View {
        #if os(iOS)
            EndgamePageScroller(track: EndgamePageTrack(centres: player.centres, tail: end), hand: hand)
        #endif
    }

    private var hand: EndgamePageHand {
        EndgamePageHand(
            stands: { pageTrack.offset(y: player.frame(at: now).y, past: scroll.at(now)) },
            touched: pageTouched, strayed: pageStrayed, lifted: pageLifted, took: takePage, moved: movePage,
            threw: throwPage, landed: landPage, swiped: { if detail == nil { step($0) } })
    }

    /// The page's measures as they stand, for a finger.
    private struct Laid {
        let page: EndgamePaperPage
        let line: CGFloat
        let heights: [CGFloat]
        let sentence: CGFloat
    }

    private var laid: Laid {
        let p = page
        let sentence = sentenceSize(p)
        return Laid(
            page: p, line: p.line(longest: sentenceHeights.values.max() ?? 0, sentence: sentence),
            heights: p.heights(rows, sentences: sentenceHeights), sentence: sentence)
    }

    private func pageTouched(_ point: CGPoint) {
        pageTouch = (now, player.frame(at: now).y)
        scroll.touched = tailTarget(at: point, laid)
        // A standing fan yields to a touch on the page, which still lands.
        if let key = reactions { reactDriver(key).tapAway() }
        // During play, or while a word replays, a still press is the hold.
        armHold()
    }

    private func pageStrayed() {
        endHold()
        scroll.touched = nil
    }

    private func pageLifted(_ point: CGPoint?) {
        let touch = pageTouch
        let pressed = scroll.touched
        pageTouch = nil
        scroll.touched = nil
        if endHold() { return }
        guard let point, let touch, detail == nil else { return }
        if let pressed { return press(pressed) }
        let laid = laid
        guard point.y < laid.page.floor, logTop(player.frame(at: now), p: laid.page).takesTap(at: point.y),
            EndgameTouch.isTap(distance: 0, duration: now - touch.at)
        else { return }
        let at = EndgameTouch.logPoint(point, lineY: laid.line - scroll.at(now), logY: touch.logY)
        let drawn = laid.page.drawn(rows, centres: player.centres, heights: laid.heights, sentence: laid.sentence)
        switch EndgameTouch.target(at: at, rows: drawn) {
        case .word(let row, let word):
            let middle = drawn[row].words.map { $0[word].midY - at.y + point.y } ?? point.y
            guard !EndgamePaperPage.isCovered(middle: middle, floor: laid.page.floor) else { return }
            openWord(row: row, word: word)
        case .moment(let row):
            if row == player.endRow, scroll.to > 0 { drawPage(to: measures(laid).home) }
            player.browse(to: row, at: now, travel: true)
            wake()
        case nil: break
        }
    }

    private func measures(_ laid: Laid) -> EndgameTail {
        tailMeasures(
            player.frame(at: now), p: laid.page, line: laid.line, heights: laid.heights, sentence: laid.sentence)
    }

    /// How far under the last row's own place on the line the tail begins.
    private func tailTop(_ heights: [CGFloat], _ sentence: CGFloat) -> CGFloat {
        guard let row = rows.last, let height = heights.last else { return 0 }
        return height - EndgamePaperPage.hang(row, height: height, sentence: sentence)
    }

    private var pageTrack: EndgamePageTrack { EndgamePageTrack(centres: player.centres, tail: measures(laid)) }

    /// A finger draws the page along, from wherever it stands or was on its way.
    private func takePage() -> CGFloat {
        isOpening = false
        pressedRow = nil
        pageStrayed()
        let past = scroll.at(now)
        scroll.take()
        scroll.stand(at: past)
        if !atEnd(player.frame(at: now)) {
            player.beginDrag(at: now)
            scroll.hasScrubbed = true
        }
        scroll.track = pageTrack
        return scroll.track.offset(y: player.y, past: past)
    }

    /// The page is `offset` down. In the log the log moves, and the board with it. Past the last row only the
    /// page does.
    private func movePage(to offset: CGFloat) -> Bool {
        // Play, a step, a word, or somebody else's remote has it now.
        let isElsewhere = player.motion == .still && !atEnd(player.frame(at: now))
        guard scroll.isHeld, detail == nil, !player.isMovingItself, !isElsewhere else {
            scroll.letGo()
            player.landed(at: now)
            return false
        }
        let place = scroll.track.place(at: offset)
        if let past = place.past {
            if player.motion != .still, !player.isLeaving {
                player.drag(to: place.y)
                player.landed(at: now)
            }
            scroll.stand(at: past)
        } else {
            if player.motion == .still {
                player.beginDrag(at: now)
                scroll.hasScrubbed = true
            }
            player.drag(to: place.y)
            scroll.stand(at: 0)
        }
        return true
    }

    /// Let go on its way to `offset`: where it comes to rest.
    private func throwPage(to offset: CGFloat) -> CGFloat {
        let rest = pageTrack.rest(near: offset)
        if scroll.hasScrubbed || rest.row != player.endRow { player.letGo(onto: rest.row, at: now) }
        scroll.hasScrubbed = false
        return rest.offset
    }

    private func landPage() {
        guard scroll.isHeld else { return }
        scroll.letGo()
        let end = measures(laid)
        if player.motion != .still {
            player.landed(at: now)
            wake()
        }
        // What stands on the page may have changed under the finger.
        if atEnd(player.frame(at: now)) { drawPage(to: min(end.most, max(end.least, scroll.to))) }
    }

    /// A tap on a square opens its word, play running or not (`EndgameTouch.board`). During play a
    /// still press holds for 2x; at rest or paused it opens the reaction fan over the square (D),
    /// the finger sliding on to choose.
    private var boardGesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                // The other finger has come down, and the two of them have the board.
                if around?.model.isShown == true { return }
                if pressOwns, let key = reactions, let open = reactPress {
                    pressDriver(key, open).moved(open.slot(at: roomPoint(value.location)))
                    return
                }
                if press == nil {
                    press = (now, value.startLocation)
                    // A standing fan yields to a touch on the board, which still lands.
                    if let key = reactions { reactDriver(key).tapAway() }
                    armHold()
                    armPress(at: value.startLocation)
                } else if hypot(value.translation.width, value.translation.height)
                    >= EndgameTouch.tapSlop
                {
                    // A touch that travels is no hold, and opens no fan.
                    pressTask?.cancel()
                    endHold()
                }
            }
            .onEnded { value in
                defer { press = nil }
                pressTask?.cancel()
                pressTask = nil
                if pressOwns {
                    pressOwns = false
                    if let key = reactions, let open = reactPress {
                        let at = roomPoint(value.location)
                        pressDriver(key, open).ended(
                            open.slot(at: at), onKey: open.square.insetBy(dx: -8, dy: -8).contains(at))
                    }
                    return
                }
                if endHold() { return }
                guard let press else { return }
                let travel = hypot(value.translation.width, value.translation.height)
                // During play too: `open` pauses play, and closing the word resumes it.
                guard
                    EndgameTouch.board(distance: travel, duration: now - press.at, playing: holdable)
                        == .openWord
                else { return }
                openWord(at: value.location)
            }
    }

    private func letGoOfBoard() {
        press = nil
        pressTask?.cancel()
        pressTask = nil
        pressOwns = false
        endHold()
        if let key = reactions { reactDriver(key).close() }
    }

    // MARK: - Reactions (EndgameReactions.swift)

    /// The square a reaction lands on now: the pressed square, the open word, the word the line
    /// lights, the moment's word, the room's cursor.
    private func reactTarget(lit: Int, cursor: Int) -> Int {
        EndgameReactionTarget.cell(
            pressed: reactPress?.cell, storyWord: detail?.word.cells, storyFrom: detail?.cell,
            lit: EndgamePace.litCells(rows.indices.contains(lit) ? rows[lit] : nil),
            moment: EndgameReactionTarget.momentWord(rows, line: lit), cursor: cursor)
    }

    /// The fan driven from the bar's circle, in Paper and in Story alike. Its
    /// target is asked when it fires, so a reaction during play lands on the word lit then.
    private func reactDriver(_ key: EndgameReactionKey) -> EndgameReactDriver {
        EndgameReactDriver(key: key, still: false, cols: model.puzzle.cols) {
            reactTarget(lit: player.frame(at: now).lit, cursor: key.cursor)
        }
    }

    /// The fan driven from a pressed square, which it lands on.
    private func pressDriver(_ key: EndgameReactionKey, _ open: EndgameReactPress) -> EndgameReactDriver {
        EndgameReactDriver(key: key, still: false, cols: model.puzzle.cols) { open.cell }
    }

    /// The glass's handle: open while the fan stands and no square holds it. Taking hold of the
    /// glass's key closes a fan standing over a square first.
    private func glassHandle(_ key: EndgameReactionKey) -> EndgameReactHandle {
        let driver = reactDriver(key)
        return driver.handle(open: driver.fan.isOpen && reactPress == nil) {
            if reactPress != nil {
                driver.close()
                reactPress = nil
            }
        }
    }

    /// The ring on the square a reaction will land on, and the fan over a pressed square.
    @ViewBuilder
    private func reactLayer(_ key: EndgameReactionKey, lit: Int) -> some View {
        let fan = key.fan.wrappedValue
        ZStack(alignment: .topLeading) {
            Color.clear.allowsHitTesting(false)
            if fan.isOpen {
                let cell = reactTarget(lit: lit, cursor: key.cursor)
                EndgameReactRing(
                    frame: camera.frame(of: cell, cols: model.puzzle.cols)
                        .offsetBy(dx: viewport.minX, dy: viewport.minY),
                    ground: ground)
            }
            if fan.isOpen, let open = reactPress {
                EndgameReactCapsule(
                    react: pressDriver(key, open).handle(open: true), ground: ground,
                    capsule: open.capsule, square: open.square, still: false)
            }
        }
        .animation(.crossyChrome, value: fan.isOpen)
    }

    /// A board point in the room's space, where the pressed square and its fan are measured.
    private func roomPoint(_ local: CGPoint) -> CGPoint {
        CGPoint(x: local.x + viewport.minX, y: local.y + viewport.minY)
    }

    /// D opens at rest only: during play a press is the hold for 2x.
    private var pressOpens: Bool {
        guard reactions != nil else { return false }
        return EndgameReactionPress.opens(playing: player.isPlaying, wordOpen: detail != nil)
    }

    /// D: a still press at rest opens the fan over its square once it has waited out a tap.
    private func armPress(at local: CGPoint) {
        pressTask?.cancel()
        guard pressOpens else { return }
        pressTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(EndgameReactionPress.delay))
            guard !Task.isCancelled, pressOpens,
                let cell = camera.cell(at: local, rows: model.puzzle.rows, cols: model.puzzle.cols),
                openPress(cell: cell) != nil
            else { return }
            pressOwns = true
        }
    }

    /// Open the fan over a playable square, held as the finger holds it.
    @discardableResult
    private func openPress(cell: Int) -> EndgameReactPress? {
        guard let key = reactions, !model.puzzle.blocks.contains(cell),
            cell >= 0, cell < model.puzzle.cellCount
        else { return nil }
        let square = camera.frame(of: cell, cols: model.puzzle.cols)
            .offsetBy(dx: viewport.minX, dy: viewport.minY)
        let open = EndgameReactPress(
            cell: cell, square: square,
            capsule: EndgameReactionPress.capsule(
                square: square, bounds: viewport, top: viewport.minY + occlusion.top,
                count: key.fan.wrappedValue.emojis.count),
            count: key.fan.wrappedValue.emojis.count)
        // Another home's fan yields first.
        if key.fan.wrappedValue.isOpen { reactDriver(key).close() }
        reactPress = open
        KeyHaptics.shared.tick()
        pressDriver(key, open).began()
        return open
    }

    private func openWord(row: Int, word: Int) {
        guard case .word(_, _, let words) = rows[row], words.indices.contains(word),
            let w = model.words.first(where: { $0.clue == words[word].clue })
        else { return }
        open(w)
    }

    private func openWord(at point: CGPoint) {
        guard let cell = camera.cell(at: point, rows: model.puzzle.rows, cols: model.puzzle.cols)
        else { return }
        openWord(cell: cell)
    }

    /// The word at a square by the board-tap rule (section 2.7), the line's row its context.
    private func openWord(cell: Int) {
        guard
            let word = model.word(
                at: cell, line: rows[player.currentRow(at: now)], open: detail)
        else { return }
        open(word, cell: cell)
    }

    // MARK: - Intents

    private func run(_ action: EndgameCommand.Action) {
        switch action {
        case .toggle: toggle()
        case .step(let d): step(d)
        case .openWord(let cell): openWord(cell: cell)
        case .closeWord: closeDetail()
        case .land(let row):
            player.browse(to: row, at: now, travel: false)
            wake()
        case .hold(let on):
            if on, holdable, !holding { startHold() } else if !on { endHold() }
        case .holdWord(let step): holdWord(step, head: nil, underFinger: false)
        case .tapRow(let row): tapRow(row, instant: false)
        case .toggleWord: toggleWord()
        // The remote's switch: the surface's (EndgameSurface).
        case .watching, .playTitles, .playMoment: break
        case .showOnTV: if let d = detail { remote?.show(d.word.clue) }
        case .closeOnTV: remote?.closeShown()
        case .freeze(let moment): freezeOn = moment
        case .touchPage(let x, let y):
            let at = CGPoint(x: x, y: y)
            pageTouched(at)
            pageLifted(at)
        case .dragPage(let y):
            let from = takePage()
            for part in 1...8 { _ = movePage(to: from - CGFloat(y * part) / 8) }
            _ = movePage(to: throwPage(to: from - CGFloat(y)))
            landPage()
        case .swipeWord(let x): storyPose = StoryPose(swipe: CGFloat(x), pull: nil)
        case .pullWord(let y):
            storyPose = StoryPose(swipe: nil, pull: CGFloat(y))
            storyFinger = CGFloat(y)
        case .letGoWord(let v):
            storyPose = StoryPose(letGo: StoryPose.LetGo(from: storyPose?.pull ?? 0, velocity: CGFloat(v)))
        case .closeStory:
            storyPose = StoryPose(close: true)
        // The room's clue list (18.5.4): the word a clue names, by its clue.
        case .openClue(let clue):
            if let word = EndgameClueList.word(clue, in: model.words) { open(word) }
        case .react(let cell, let slot):
            guard let key = reactions else { return }
            if let cell {
                guard pressOpens, let open = openPress(cell: cell) else { return }
                pressDriver(key, open).moved(slot)
            } else {
                glassHandle(key).began()
                reactDriver(key).moved(slot)
            }
        }
    }

    /// Run the frames until what was just started is over, whichever of them lasts longest.
    private func wake(for seconds: TimeInterval = 0.42) {
        awake = true
        awakeToken += 1
        awakeUntil = max(awakeUntil, now + seconds)
        let token = awakeToken
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(max(0, awakeUntil - now)))
            if token == awakeToken { awake = false }
        }
    }

    private func toggle() {
        if detail != nil { closeDetail() }
        player.toggle(at: now)
        wake()
    }

    private func settle() {
        player.settle(at: now)
        wake()
    }

    private func restChanged(_ lit: Int) {
        defer { lastRestRow = lit }
        guard lit >= 0, lit != lastRestRow, rows[lit].isPick else { return }
        SolveHaptics.shared.play(.travelTick)
    }

    private func step(_ direction: Int, travel: Bool = true) {
        let row = player.step(direction, at: now, travel: travel)
        wake()
        // While play runs nothing is announced; a step stops play and says its moment, politely.
        if let line = EndgamePlayVoice.step(onto: rows[row], playing: player.isPlaying) {
            announce(line)
        }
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
        player.browse(to: min(rows.count - 1, max(0, from + delta)), at: now, travel: false)
        wake()
    }

    /// Open a word with its replay from the top. The tapped square rides on the open word and goes
    /// when it closes; play resumes on close if it was running when the first word opened.
    private func open(_ word: EndgameWord, cell: Int? = nil) {
        let opening = detail == nil
        let playing = player.playState == .playing
        let resume = detail?.resumePlay ?? playing
        if playing { player.pause(at: now) }
        model.memory.detailStep = 0
        // A word opening from the log rises from past the screen's edge; a word opened while
        // Story is up, or still on its way, takes the sheet where it stands.
        if detail == nil || storyClosing, !reduceMotion {
            let from = detail == nil ? sheetTravel : sheetOffset(at: now)
            let velocity = sheet?.velocity(at: now) ?? 0
            sheet = EndgameSheetSpring(from: from, to: 0, velocity: velocity, at: now)
        }
        storyFinger = nil
        storyPose = nil
        storyClosing = false
        detail = WordDetailState(
            opening: word, resumePlay: resume, cell: cell, at: now, rate: player.rate)
        // Another word taking the view, or one opened while Story is still going, is no new peek.
        if opening { player.peek(open: true) }
        wake()
    }

    private func closeDetail() {
        guard let d = detail else { return }
        detail = nil
        storyFinger = nil
        sheet = nil
        storyPose = nil
        storyClosing = false
        if d.resumePlay { player.play(at: now) }
        player.peek(open: false)
        wake()
    }

    /// The previous or next word, in the order the log meets them, as a ring. Story turns its own
    /// pages and asks for the word alone; a key cross-fades (`animated`).
    private func moveDetail(_ delta: Int, animated: Bool = true) {
        guard let d = detail, let word = model.word(after: d.word, by: delta) else { return }
        // Up on the TV, the new word goes up in this one's place (RoomFollower.turned).
        liveRemote?.turned(from: d.word.clue, to: word.clue)
        model.memory.detailStep = 0
        SolveHaptics.shared.play(.travelTick)
        let next = WordDetailState(
            opening: word, resumePlay: d.resumePlay, cell: nil, at: now, rate: player.rate,
            direction: delta < 0 ? -1 : 1)
        if animated {
            withAnimation(.easeOut(duration: 0.22)) { detail = next }
        } else {
            detail = next
        }
        wake()
    }

    /// Enter opens the word under the line, or the first clue a pick under the line names.
    private func openUnderLine() {
        switch rows[player.currentRow(at: now)] {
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

    /// Escape closes the word, and on the page puts everyone's sentence away.
    private func escape() {
        if detail != nil {
            closeDetail()
        } else if personalities?.closes == true {
            pressWords(.everyone)
        }
    }

    /// A hardware keyboard: Space plays, Right and Left step and land at once, Down and Up (or J
    /// and K) move one row, Enter opens a word, Escape closes a word
    /// or everyone's sentence.
    private var shortcuts: some View {
        ZStack {
            Button("") { toggle() }.keyboardShortcut(.space, modifiers: [])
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
            Button("") { escape() }
                .keyboardShortcut(.escape, modifiers: [])
        }
        .opacity(0)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// MARK: - A printed row

/// One row of the page: its time hung in the margin, its words or its sentence past it. Drawn
/// only: the page's one gesture reads where a tap landed.
struct PaperRow: View, Equatable {
    let index: Int
    let row: EndgameRow
    let height: CGFloat
    let page: EndgamePaperPage
    let sentenceSize: CGFloat
    let people: EndgamePeople
    let ground: GridGround
    let sentence: AnyView
    /// The times' column and size, measured for the room's longest time.
    var times: EndgamePaperPage.TimeColumn? = nil

    nonisolated static func == (a: PaperRow, b: PaperRow) -> Bool {
        a.index == b.index && a.row == b.row && a.height == b.height && a.page == b.page
            && a.sentenceSize == b.sentenceSize && a.ground == b.ground
            && a.people == b.people && a.times == b.times
    }

    var body: some View {
        let column = times ?? page.timeColumn(longest: EndgameSentences.clockDigits(row.t))
        HStack(alignment: .top, spacing: 0) {
            // Set clear of the line's tick, at the size the room's longest time fits.
            Text(verbatim: EndgameSentences.clockDigits(row.t))
                .font(.system(size: column.size, weight: .medium).monospacedDigit())
                .lineLimit(1).minimumScaleFactor(0.8)
                .frame(width: column.width, alignment: .trailing)
                .padding(.leading, column.x)
                .padding(.trailing, page.numbers.timeInset)
                .frame(width: page.margin, alignment: .trailing)
                .padding(.top, row.isWord ? 0 : sentenceSize * 1.22 - 8 * page.small)
                .frame(height: height, alignment: row.isWord ? .center : .top)
            content
                .padding(.leading, page.numbers.gutter)
                .frame(height: height, alignment: .leading)
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .allowsHitTesting(false)
    }

    @ViewBuilder private var content: some View {
        switch row {
        case .word(_, _, let words):
            VStack(alignment: .leading, spacing: 0) {
                let lines = page.wordLines(words)
                ForEach(lines.indices, id: \.self) { l in
                    let side = page.wordSide(lines[l])
                    HStack(spacing: page.numbers.wordGap) {
                        ForEach(lines[l], id: \.clue) { word in
                            HStack(spacing: 0) {
                                Text(
                                    verbatim: Copy.solve.clueTag(
                                        number: word.clue.number,
                                        direction: word.clue.direction.rawValue)
                                )
                                .font(.system(size: EndgameType.time * page.small, weight: .medium).monospacedDigit())
                                .lineLimit(1).minimumScaleFactor(0.6)
                                .frame(width: page.tag, alignment: .leading)
                                PaperWordSquares(word: word, side: side, people: people, ground: ground)
                                    .equatable()
                            }
                            .frame(height: page.pitch)
                        }
                    }
                }
            }
        case .pick, .end:
            sentence.frame(width: page.column, alignment: .leading)
        }
    }
}

/// A word's squares as the board draws them: the board's own paper, lattice, wash and glyph,
/// joined edge to edge. One Canvas, so a hundred of them cost little.
private struct PaperWordSquares: View, Equatable {
    let word: EndgameRowWord
    let side: CGFloat
    let people: EndgamePeople
    let ground: GridGround

    nonisolated static func == (a: PaperWordSquares, b: PaperWordSquares) -> Bool {
        a.word == b.word && a.side == b.side && a.ground == b.ground
            && a.people == b.people
    }

    var body: some View {
        let n = CGFloat(max(1, word.chips.count))
        Canvas { context, _ in
            let ink = Color(rgb: ground.tokens.ink)
            let lattice = Color(rgb: ground.board.gridLine)
            for (i, chip) in word.chips.enumerated() {
                let rect = CGRect(x: CGFloat(i) * side + 0.5, y: 0.5, width: side, height: side)
                context.fill(Path(rect), with: .color(Color(rgb: ground.board.cell)))
                if let owner = chip.owner {
                    context.fill(
                        Path(rect),
                        with: .color(Color(rgb: people.color(owner)).opacity(StageModule.washAlpha)))
                }
                // The type ladder at this chip's size (design/solve/REBUS.md R24).
                context.drawSquareValue(
                    chip.letter, side: side, centre: CGPoint(x: rect.midX, y: rect.midY),
                    weight: Font.Weight(cssAxis: ground.glyphWeight), color: ink,
                    sizeScale: 1.04)
            }
            var lines = Path()
            for i in 1..<max(2, word.chips.count) where i < word.chips.count {
                let x = CGFloat(i) * side + 0.5
                lines.move(to: CGPoint(x: x, y: 0.5))
                lines.addLine(to: CGPoint(x: x, y: side + 0.5))
            }
            context.stroke(lines, with: .color(lattice), lineWidth: 0.6)
            context.stroke(
                Path(CGRect(x: 0.5, y: 0.5, width: side * n, height: side)), with: .color(lattice),
                lineWidth: 1)
        }
        .frame(width: side * n + 1, height: side + 1)
        .accessibilityHidden(true)
    }
}

// MARK: - The speed control

/// What the speed control reads: the chosen speed, and whether a finger holds it doubled.
struct EndgameSpeedReading: Equatable {
    let chosen: Double
    let held: Bool
}

/// The speed (section 2.6), in the transport's own type with no chip around it. A tap steps up
/// one, round to 0.5x after 2x; a long press lists the steps. Quiet at 1x, full ink at any other
/// speed, and full ink at the doubled speed while a finger holds: the hold has no mark of its own.
/// Its slot is as wide as its widest step, so stepping moves nothing beside it.
struct EndgameSpeedControl: View {
    let reading: EndgameSpeedReading
    let ink: Color
    /// The least it takes across: 44 alone, less where a neighbour's own target pads it.
    var minWidth: CGFloat = 44
    let choose: (Double) -> Void

    var body: some View {
        let shown = EndgameSpeed.reading(chosen: reading.chosen, held: reading.held)
        let spoken = EndgameSpeed.spoken(chosen: reading.chosen, held: reading.held)
        Menu {
            ForEach(EndgameSpeed.steps.reversed(), id: \.self) { s in
                Button {
                    choose(s)
                } label: {
                    if abs(s - reading.chosen) < 1e-9 {
                        Label(EndgameSpeed.label(s), systemImage: "checkmark")
                    } else {
                        Text(verbatim: EndgameSpeed.label(s))
                    }
                }
            }
        } label: {
            ZStack {
                Text(verbatim: EndgameSpeed.widest()).hidden()
                Text(verbatim: EndgameSpeed.label(shown.speed))
                    .foregroundStyle(ink.opacity(shown.quiet ? EndgameType.quiet : 1))
                    .contentTransition(.numericText(value: shown.speed))
            }
            .font(.system(size: EndgameType.control, weight: .semibold).monospacedDigit())
            .lineLimit(1)
            .frame(minWidth: minWidth, minHeight: 44)
            .contentShape(Rectangle())
            .animation(.snappy(duration: 0.18), value: shown.speed)
        } primaryAction: {
            choose(EndgameSpeed.next(after: reading.chosen))
        }
        // A hold is no gesture a screen reader can make: a swipe up or down steps the speed
        // instead, and 2x is one swipe from 1x.
        .accessibilityLabel(Text(verbatim: spoken.label))
        .accessibilityValue(Text(verbatim: spoken.value))
        .accessibilityAdjustableAction { direction in
            choose(EndgameSpeed.adjusted(reading.chosen, by: direction == .increment ? 1 : -1))
        }
        .accessibilityShowsLargeContentViewer {
            Text(verbatim: EndgameSpeed.label(shown.speed))
        }
    }
}

/// A press that answers under the thumb, quieter than a key's.
private struct PaperPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 1), value: configuration.isPressed)
    }
}

/// What a press after the last row lands on.
enum TailTarget: Equatable {
    case word(PersonalityTarget.Kind)
    case next(FinishNext.Press)

    var word: PersonalityTarget.Kind? { if case .word(let kind) = self { kind } else { nil } }
    var next: FinishNext.Press? { if case .next(let press) = self { press } else { nil } }
}

/// The page comes in with a fade at its top, under a stamp or the titles while they stand, and goes out
/// with one over the glass.
private struct PaperTop: ViewModifier {
    let page: EndgamePaperPage
    let top: EndgamePaperPage.LogTop
    let isUnderTitles: Bool

    func body(content: Content) -> some View {
        content
            .frame(width: page.width, height: page.height, alignment: .topLeading)
            .clipped()
            .mask(alignment: .top) {
                VStack(spacing: 0) {
                    Color.clear.frame(height: top.clear)
                    LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
                        .frame(height: top.fade)
                    Color.black
                }
                // The titles come and go while a finger moves the page, and it makes room as they do.
                .animation(MarqueeArrival.makesRoom, value: isUnderTitles)
            }
            .modifier(PageFoot(page: page))
    }
}

/// The page's foot: gone by the top of the glass, so nothing is read behind the bar or under it.
struct PageFoot: ViewModifier {
    let page: EndgamePaperPage

    func body(content: Content) -> some View {
        content
            .frame(width: page.width, height: page.height, alignment: .topLeading)
            .mask(alignment: .top) {
                VStack(spacing: 0) {
                    Color.black
                    LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom)
                        .frame(height: EndgamePaperPage.footFade)
                    Color.clear.frame(height: max(0, page.height - page.glassTop))
                }
            }
    }
}

private struct PaperHeights: PreferenceKey {
    static let defaultValue: [Int: CGFloat] = [:]
    static func reduce(value: inout [Int: CGFloat], nextValue: () -> [Int: CGFloat]) {
        value.merge(nextValue()) { $1 }
    }
}

/// Measures the sentence rows as the page sets them. It lives outside the timeline, so it runs
/// when a size changes and never per frame.
private struct PaperMeasure<Row: View>: View {
    let rows: [Int]
    let width: CGFloat
    @ViewBuilder let row: (Int) -> Row
    let onHeights: ([Int: CGFloat]) -> Void

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(rows, id: \.self) { i in
                row(i)
                    .frame(width: width, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .background {
                        GeometryReader { g in
                            Color.clear.preference(key: PaperHeights.self, value: [i: g.size.height])
                        }
                    }
            }
        }
        .frame(width: 0, height: 0, alignment: .topLeading)
        .clipped()
        .hidden()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onPreferenceChange(PaperHeights.self) { heights in
            Task { @MainActor in if heights.count == rows.count { onHeights(heights) } }
        }
    }
}
