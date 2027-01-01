// Story, iOS's word view (design/post-game/ENDGAME-SURFACE.md section 5): a page and a tape. The
// page lists each go at the word, one person's back-to-back goes merged; the tape at the thumb is
// the replay's time axis, one tick a keystroke. A thumb on the tape runs the board, the row the
// playhead is in is marked, and the page keeps it in sight. A tap on a row plays that row's go
// and pauses at its end; Play goes on from there.
//
// Story is a sheet that rises between the board and the room's bar and stops above it (owner
// ruling 2026-12-12). The bar is never part of the sheet: play and the tape are the faces the
// room's transport holds while a word is open (StoryTransport, drawn by EndgameDockView), so a
// pull down moves the sheet and never the bar.
//
// The head is set in type, with no glass (owner's pick, 2026-12-13). Its first line is the label
// as a pager in quiet type, "‹ 7 Down ›", and a quiet close at its far end; under it the clue's
// text is the title, and under that the word's times. Nothing names a crossing word: the board
// lights a whole word, so the head names the open one.
//
// Story is left as a sheet is: the close, a pull down (from the grabber strip at any scroll, or
// from the page at its top) past a line, where the finger would carry it, or on a flick, or a
// screen reader's escape. It opens and closes on the form's one spring (EndgameSheetSpring),
// rising from past the screen's edge and going back past it; a release carries the finger's speed. A swipe sideways is a true pager: the next word's page, its
// head with it, follows the finger, and the word turns on release past half the width or on a
// flick. The chevrons turn it the same way. Under Reduce Motion nothing travels: a turn and a
// close cross-fade.
//
// Story draws what it is handed. The form holds the state (WordDetailState) and the clock, and
// every row is the values it is handed, so a name or a colour that lands late redraws it.
//
// With a TV paired, while the open word is up on the TV (RoomFollower.folds), the page folds away
// (apps/web/src/party/remote/WORD-ON-TV.md): the head keeps the word's name, the pager, Show again
// and Close, and the clue and its times under them; Story's own close steps aside for the TV's, and
// the bar is the room's play key alone (EndgameFoldBar). A turn of the page sends the new word up in
// the last one's place (RoomFollower.turned). The page comes back when the fold ends.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// What Story's controls ask of the form that holds it.
struct StoryActions {
    /// Close Story, back to the log.
    let back: () -> Void
    let toggle: () -> Void
    /// Hold the replay on a step: a nudge or a thumb, with where the thumb left the
    /// playhead on the tape.
    let hold: (_ step: Int, _ head: CGFloat?, _ underFinger: Bool) -> Void
    /// A row tapped: its go plays and pauses at its end (EndgameRowTap). `instant` under Reduce
    /// Motion or VoiceOver: the replay lands on the go's end.
    let tap: (_ row: Int, _ instant: Bool) -> Void
    /// Turn to the word `delta` away. Story moves its own pages, so the form only switches word.
    let move: (_ delta: Int) -> Void
    /// Where a finger holds the sheet, in points down from its place (nil once it lets go), for
    /// what the form shows beneath.
    var pulling: (_ offset: CGFloat?) -> Void = { _ in }
    /// The sheet let go or closed from `offset` at `velocity` points a second: the form springs
    /// it closed (`closes`: the bar's transport goes back to Paper's faces while the sheet is still
    /// on its way down) or back to its place, from there at that speed.
    var release: (_ offset: CGFloat, _ velocity: CGFloat, _ closes: Bool) -> Void = { _, _, _ in }
}

/// One frame of an open word.
struct StoryScene {
    let word: EndgameWord
    let story: EndgameWordStory
    let rows: EndgameStoryRows
    let clock: EndgameSteadyClock
    let detail: WordDetailState
    /// Keystrokes landed, and the playhead between them.
    let step: Int
    let position: Double
    let ring: EndgameWordRing?
    let pick: RenderedPick?
    let people: EndgamePeople
    let ground: GridGround

    var count: Int { story.keys.count }
    var running: Bool { detail.running }
    var atRest: Bool { !running && step >= count }
    var ink: Color { Color(rgb: ground.tokens.ink) }
    var label: String { EndgameSentences.clueName(word.clue) }
    func time(_ seconds: Double) -> String { EndgameSentences.clockDigits(seconds) }
    func name(_ userId: String) -> String? { EndgameStoryText.shown(people.name(userId)) }

    /// The title: the clue's text, or the word's name where the puzzle has none.
    var title: String {
        guard let text = word.text, !text.isEmpty else { return label }
        return text
    }

    /// The counts, as one line: also the rows' spoken value. It names nobody.
    var facts: String {
        let replayTyped = story.keys.filter { $0.value != nil }.count
        let replayPeople = Set(story.keys.map(\.userId)).count
        return [
            Copy.endgame.word.squares(count: word.cells.count),
            Copy.endgame.word.typed(count: replayTyped),
            Copy.endgame.word.people(count: replayPeople),
        ].joined(separator: " \u{00B7} ")
    }

    var times: String { EndgameStoryText.times(of: story, clock: time) }

    /// The tape's spoken value.
    var scrubValue: String {
        guard step > 0, step <= count else { return Copy.endgame.word.scrubStart }
        return Copy.endgame.word.scrubValue(
            landed: step, total: count, time: time(story.keys[step - 1].atSeconds))
    }

    var playLabel: String {
        EndgameStoryText.playLabel(running: running, step: step, count: count, label: label)
    }

    /// The row marked: the tapped row while its go plays, else the row the playhead is in.
    var current: Int? {
        rows.marked(step: step, replaying: detail.replaying, atRest: atRest, in: story)
    }

    /// Only the word's replay leads the page; a row's go plays where the finger chose it.
    var followsReplay: Bool { running && detail.replaying == nil }
}

enum StoryMetrics {
    static let margin: CGFloat = 20
    static let bar: CGFloat = 52
    /// Where the page keeps the row the playhead is in.
    static let follow = UnitPoint(x: 0.5, y: 0.6)
    /// The head's first line: its top, under the grabber, and its height, a whole target.
    static let lineTop: CGFloat = 8
    static let line: CGFloat = 44
}

/// Sizes for one text size. The page scrolls, so its prose grows the whole way and its title and
/// squares part of the way.
struct StorySizes {
    let scaled: CGFloat
    var prose: CGFloat { StoryType.prose * min(scaled, 2.6) }
    var small: CGFloat { StoryType.time * min(scaled, 2.2) }
    var title: CGFloat { min(scaled, 1.7) }
    var cell: CGFloat { min(scaled, 1.3) }
    /// At the accessibility sizes things stack that otherwise sit side by side, and the clue and
    /// its times scroll with the page.
    var stacked: Bool { scaled > 1.45 }
}

/// Rigs only: a swipe or a pull held part way, as a finger would hold it, so a still can show it;
/// a held pull let go, or the close pressed, so a recording can show the motion that follows.
struct StoryPose: Equatable {
    struct LetGo: Equatable {
        let from: CGFloat
        let velocity: CGFloat
    }

    var swipe: CGFloat?
    var pull: CGFloat?
    var letGo: LetGo?
    var close = false
}

struct EndgameStory: View {
    let scene: StoryScene
    let size: CGSize
    let actions: StoryActions
    /// Where the sheet stands, down from its place, while no finger holds it: the form's spring
    /// (EndgameSheetSpring), rising on open and going down past the screen's edge on close.
    var offset: CGFloat = 0
    /// Nothing travels: the list's form, under Reduce Motion (section 3).
    var still = false
    /// The word `delta` away, at rest: the page beside this one while a page is on the move. Asked
    /// only then, so a neighbour costs nothing while Story stands still.
    var neighbour: ((_ delta: Int) -> StoryScene?)? = nil
    /// Rigs only: a swipe or a pull held part way.
    var pose: StoryPose? = nil
    /// The remote, with a TV paired: each word's head offers Show on TV, or Close while it is up.
    var remote: RoomFollower? = nil

    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    private var reduceMotion: Bool { still || systemReduceMotion }

    /// The drag under way: the axis it took, and where it was when it took it.
    @State private var axis: EndgameStoryDrag.Axis?
    @State private var tookAt: CGSize = .zero
    @State private var pulling = false
    /// The page's offset under a finger, and where it stood when the finger took it.
    @State private var held: CGFloat?
    @State private var grabbed: CGFloat = 0
    /// The page on its way back to its place once a finger lets go or a chevron turns it.
    @State private var settle: EndgameStorySettle?
    /// The page a turn left, as it stood, beside the new one until the turn settles.
    @State private var leaving: StoryLeaving?
    /// The sheet under a finger, down from its place.
    @State private var pull: CGFloat?
    @State private var closing = false
    /// The open page stands scrolled to its top: only then does a drag down on the page pull.
    @State private var atTop = true
    /// The drag started on the grabber strip, which pulls at any scroll.
    @State private var fromGrabber = false
    /// The drag's last travel down, to tell a scroll reaching the top still going down.
    @State private var lastDY: CGFloat = 0
    /// The sheet's top in the global space the drag is read in.
    @State private var sheetTop: CGFloat = 0

    private var sizes: StorySizes { StorySizes(scaled: scaled) }
    private var margin: CGFloat { StoryMetrics.margin }
    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }
    /// The pages take the whole sheet: the bar under it is the room's.
    private var pagesHeight: CGFloat { size.height }

    var body: some View {
        let pulled = pose?.pull ?? pull ?? offset
        let progress = EndgameStoryPull.progress(pulled, height: size.height)
        ZStack(alignment: .topLeading) {
            TimelineView(.animation(minimumInterval: nil, paused: settle == nil)) { timeline in
                let t = timeline.date.timeIntervalSinceReferenceDate
                pages(x: pageOffset(at: t))
                    .onChange(of: settle?.done(at: t) ?? false) { _, done in
                        if done {
                            settle = nil
                            leaving = nil
                        }
                    }
            }
            .frame(width: size.width, height: pagesHeight, alignment: .topLeading)
            .clipped()
            .contentShape(Rectangle())
            .simultaneousGesture(drag)

            chrome
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { sheetTop = $0 }
        .background {
            // Pulled down, Story is a sheet over the log coming back beneath it.
            if pulled > 0, !reduceMotion {
                Rectangle().fill(Color(rgb: scene.ground.tokens.canvas))
                    .shadow(color: .black.opacity(0.12 * progress), radius: 16, y: -2)
            }
        }
        .offset(y: reduceMotion ? 0 : pulled)
        // Under Reduce Motion a pull fades the page a little instead of carrying it.
        .opacity(reduceMotion ? 1 - 0.4 * progress : 1)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: scene.label))
        .accessibilityAction(.escape) { close() }
        // Rigs only: a held pull let go, or the close pressed, as a finger would.
        .onChange(of: pose?.letGo) { _, release in
            guard let release else { return }
            pull = release.from
            letGo(velocity: release.velocity)
        }
        // A word opened again on a sheet still closing (the board, the clue list): it is open.
        .onChange(of: offset == 0) { _, rest in if rest, pull == nil { closing = false } }
        .onChange(of: pose?.close ?? false) { _, pressed in if pressed { close() } }
    }

    // MARK: The pages

    /// The open word's page, and while a page is on the move the one it reveals beside it: the
    /// page a turn left, or the neighbour, set at rest.
    private func pages(x: CGFloat) -> some View {
        let side = x < -0.5 ? 1 : x > 0.5 ? -1 : 0
        // A page turned while the word is up goes up in its place, so the page beside it and the
        // page a turn left are folded with it.
        let folded = self.folded
        var shown = [StoryLeafItem(scene: scene, side: 0)]
        if side != 0, let beside = besideScene(side), beside.word.clue != scene.word.clue {
            shown.append(StoryLeafItem(scene: beside, side: side))
        }
        let width = size.width
        return ZStack(alignment: .topLeading) {
            ForEach(shown) { item in
                StoryLeaf(
                    scene: item.scene, width: width, height: pagesHeight, sizes: sizes,
                    live: item.side == 0, reduceMotion: reduceMotion,
                    scrollLocked: axis == .across || pulling,
                    tap: actions.tap, step: step, onTop: { atTop = $0 }, remote: remote,
                    folded: folded
                )
                .offset(x: x + CGFloat(item.side) * width)
                .transition(.opacity)
            }
        }
    }

    private func besideScene(_ side: Int) -> StoryScene? {
        if let leaving, leaving.side == side { return leaving.scene }
        return neighbour?(side)
    }

    /// Where the open word's page stands: a rig's pose, under a finger, or settling.
    private func pageOffset(at t: TimeInterval) -> CGFloat {
        if let swipe = pose?.swipe { return swipe }
        if reduceMotion { return 0 }
        if let held { return held }
        return settle?.offset(at: t) ?? 0
    }

    /// The open word is up on the room's TV: Story keeps the word's controls alone.
    private var folded: Bool { remote?.folds(scene.word.clue) == true }

    // MARK: The grabber and the close

    /// A grabber at the top edge says the page pulls down; the close sits at the end of the head's
    /// first line. Both stay put while the page turns: they belong to Story, not to a word. While
    /// the word is up on the TV the close steps aside: Close in the head is the TV's.
    private var chrome: some View {
        let quiet = scene.ink.opacity(StoryType.quiet)
        return ZStack(alignment: .top) {
            Capsule().fill(scene.ink.opacity(0.18))
                .frame(width: 36, height: 5)
                .padding(.top, 5)
                .frame(maxWidth: .infinity)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            HStack {
                Spacer(minLength: 0)
                if !folded {
                    Button(action: close) {
                        Image(systemName: "xmark")
                            .font(.system(size: min(sizes.small, 22) * 0.92, weight: .semibold))
                            .foregroundStyle(quiet)
                            .frame(width: StoryMetrics.line, height: StoryMetrics.line)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(StoryPress())
                    .accessibilityLabel(Text(verbatim: Copy.endgame.word.close(label: scene.label)))
                    .accessibilitySortPriority(7)
                    .transition(.opacity)
                }
            }
            .padding(.trailing, max(0, margin - 17))
            .padding(.top, StoryMetrics.lineTop)
        }
        .frame(width: size.width, alignment: .top)
        .animation(reduceMotion ? nil : .crossyChrome, value: folded)
    }

    // MARK: Turning and closing

    /// One drag, one axis. Sideways the page follows the finger; down from the page's top it is a
    /// pull; anything else is the page's own scroll.
    private var drag: some Gesture {
        DragGesture(minimumDistance: EndgameStoryDrag.slop, coordinateSpace: .global)
            .onChanged { value in
                if axis == nil {
                    guard let taken = EndgameStoryDrag.axis(value.translation) else { return }
                    axis = taken
                    tookAt = value.translation
                    lastDY = value.translation.height
                    fromGrabber = EndgameStoryDrag.onGrabber(y: value.startLocation.y - sheetTop)
                    if taken == .across {
                        // A finger catches a settling page where it stands.
                        grabbed = reduceMotion ? 0 : (settle?.offset(at: now) ?? 0)
                        settle = nil
                    } else {
                        pulling =
                            !closing
                            && EndgameStoryDrag.pulls(
                                axis: taken, translation: value.translation, atTop: atTop,
                                onGrabber: fromGrabber)
                    }
                }
                // A scroll that reaches the page's top still going down becomes the pull, from
                // where the finger is: the sheet starts there, so nothing jumps.
                if let taken = axis, !closing,
                    EndgameStoryDrag.handsOff(
                        axis: taken, pulling: pulling, atTop: atTop,
                        moving: value.translation.height - lastDY)
                {
                    pulling = true
                    tookAt = value.translation
                }
                lastDY = value.translation.height
                switch axis {
                case .across?:
                    if !reduceMotion { held = grabbed + value.translation.width - tookAt.width }
                case .down? where pulling:
                    let y = EndgameStoryPull.offset(value.translation.height - tookAt.height)
                    pull = y
                    actions.pulling(y)
                default:
                    break
                }
            }
            .onEnded { value in
                let taken = axis
                let pulled = pulling
                axis = nil
                pulling = false
                fromGrabber = false
                switch taken {
                case .across?: release(value)
                case .down? where pulled: letGo(value)
                default: break
                }
            }
    }

    /// A swipe let go: the word turns past half the width or on a flick, or the page springs back.
    private func release(_ value: DragGesture.Value) {
        let velocity = value.velocity.width
        if reduceMotion {
            let turn = EndgameStoryPaging.turn(
                translation: value.translation.width, velocity: velocity, width: size.width)
            if turn != 0 { crossFade(turn) }
            return
        }
        let x = held ?? 0
        held = nil
        turnPage(EndgameStoryPaging.turn(translation: x, velocity: velocity, width: size.width), from: x, velocity: velocity)
    }

    /// Turn by `turn` (none springs back) from where the page stands: the board's word switches
    /// now, and the new page settles in from where its neighbour stood.
    private func turnPage(_ turn: Int, from x: CGFloat, velocity: CGFloat) {
        if turn != 0 {
            leaving = StoryLeaving(scene: scene, side: -turn)
            actions.move(turn)
        }
        settle = EndgameStorySettle(
            from: EndgameStoryPaging.handoff(offset: x, turn: turn, width: size.width),
            velocity: velocity, at: now)
    }

    /// A chevron: the same turn, from wherever the page stands.
    private func step(_ delta: Int) {
        if reduceMotion { return crossFade(delta) }
        turnPage(delta, from: settle?.offset(at: now) ?? 0, velocity: 0)
    }

    private func crossFade(_ delta: Int) {
        withAnimation(.easeOut(duration: 0.2)) { actions.move(delta) }
    }

    /// A pull let go: Story closes past the distance or on a flick, or springs back.
    private func letGo(_ value: DragGesture.Value) { letGo(velocity: value.velocity.height) }

    /// A pull let go: the sheet goes on from where the finger left it, at the finger's speed,
    /// closing (EndgameStoryPull.closes) or back to its place on the sheet's one spring.
    private func letGo(velocity: CGFloat) {
        let from = pull ?? offset
        pull = nil
        actions.pulling(nil)
        if EndgameStoryPull.closes(pull: from, velocity: velocity, height: size.height) {
            close(from: from, velocity: velocity)
        } else {
            actions.release(reduceMotion ? 0 : from, reduceMotion ? 0 : velocity, false)
        }
    }

    /// Close Story: it goes down and off past the screen's edge as a sheet does, on the spring it
    /// rose on, and the log comes back. Under Reduce Motion it fades.
    private func close() { close(from: pull ?? offset, velocity: 0) }

    private func close(from: CGFloat, velocity: CGFloat) {
        guard !closing else { return }
        closing = true
        pull = nil
        if reduceMotion {
            actions.release(0, 0, true)
            withAnimation(.easeOut(duration: 0.2)) { actions.back() }
            return
        }
        actions.release(from, velocity, true)
    }
}

// MARK: - Play and the tape, in the room's bar

/// Story's faces in the room's transport: play leads, the tape takes the rest. A thumb on the
/// tape runs the board; a screen reader swipes it one go at a time. Play keeps Paper's glyph and
/// size, and arrives in place as the faces change: it does not travel (EndgameDock.facesChange).
struct StoryTransport: View {
    let scene: StoryScene
    let actions: StoryActions
    /// The faces' places in the transport (EndgameDock.StoryFaces).
    let faces: EndgameDock.StoryFaces

    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1
    @State private var lastTick = -1

    private var sizes: StorySizes { StorySizes(scaled: scaled) }

    var body: some View {
        let stamp = scene.current.map { scene.rows.rows[$0] }.map {
            EndgameStoryText.stamp(time: scene.time($0.at), name: scene.name($0.userId))
        }
        ZStack(alignment: .topLeading) {
            Color.clear
            Button(action: actions.toggle) {
                EndgamePlayGlyph(playing: scene.running)
                    .frame(width: faces.play.width, height: faces.play.height)
                    .contentShape(Rectangle())
            }
            .buttonStyle(StoryPress())
            .accessibilityLabel(Text(verbatim: scene.playLabel))
            .frame(width: faces.play.width, height: faces.play.height)
            .position(x: faces.play.midX, y: faces.play.midY)
            tape(width: faces.tape.width, height: faces.tape.height, stamp: stamp)
                .position(x: faces.tape.midX, y: faces.tape.midY)
        }
        .foregroundStyle(scene.ink)
    }

    private func tape(width: CGFloat, height: CGFloat, stamp: String?) -> some View {
        let bar = min(EndgameStoryNumbers.tick * sizes.cell, height - 16)
        let layout = EndgameTapeLayout(story: scene.story, fit: width, beat: scene.clock.beatRatio)
        let live = !scene.atRest
        // The thumb's place, the paced playhead's, the end of a tapped go's last bar, or at rest
        // the end of the last bar. Either way the ticks lit are the board's step, which the tick
        // rule makes the ticks the playhead has reached.
        let head = layout.head(
            position: scene.position, thumb: scene.detail.head, atRest: scene.atRest,
            closesAt: scene.detail.closesAt, leavesFrom: scene.detail.leavesFrom)
        return StoryTape(
            story: scene.story, layout: layout, bar: bar, head: head, played: scene.step, live: live,
            ground: scene.ground,
            colors: Dictionary(
                scene.story.keys.map { ($0.userId, scene.people.color($0.userId)) },
                uniquingKeysWith: { a, _ in a })
        )
        .equatable()
        .frame(width: width, height: height, alignment: .topLeading)
        .overlay(alignment: .topLeading) {
            // The go's stamp rides over the playhead, clear of the thumb, inside the tape.
            if live, let stamp {
                StorySlug(text: stamp, within: width, ink: scene.ink, ground: Color(rgb: scene.ground.tokens.canvas))
                    .modifier(StoryRiding(x: min(width, max(0, head)), within: width))
                    .offset(y: -EndgameStoryHead.stampRise)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .contentShape(Rectangle())
        .gesture(scrub(layout))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: Copy.endgame.word.scrub))
        .accessibilityValue(Text(verbatim: "\(scene.scrubValue). \(scene.facts)"))
        .accessibilityAdjustableAction { direction in nudge(direction == .increment ? 1 : -1) }
    }

    /// A thumb on the tape runs the board. The playhead stays under it; a keystroke lands, its row
    /// is marked and its tick lights when the thumb reaches the tick's leading edge.
    private func scrub(_ layout: EndgameTapeLayout) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in seek(value.location.x, on: layout, underFinger: true) }
            .onEnded { value in seek(value.location.x, on: layout, underFinger: false) }
    }

    private func seek(_ x: CGFloat, on layout: EndgameTapeLayout, underFinger: Bool) {
        let at = min(layout.width + 6, max(-6, x))
        let step = layout.step(at: at)
        if step != lastTick {
            lastTick = step
            SolveHaptics.shared.play(.travelTick)
        }
        actions.hold(step, at, underFinger)
    }

    /// One go forward or back, for a screen reader's swipe up and down.
    private func nudge(_ direction: Int) {
        let ends = scene.story.goes.map(\.range.upperBound)
        let step = scene.step
        let to = direction > 0 ? (ends.first { $0 > step } ?? scene.count) : (ends.last { $0 < step } ?? 0)
        actions.hold(to, nil, false)
    }
}

/// The page a turn left, and the side it went to.
private struct StoryLeaving {
    let scene: StoryScene
    let side: Int
}

private struct StoryLeafItem: Identifiable {
    let scene: StoryScene
    let side: Int
    var id: EndgameClue { scene.word.clue }
}

// MARK: - One word's page

/// One word's page: its head and the page under it. The open word's is live; the one beside it
/// while a page is on the move is drawn only, and hidden from a screen reader.
private struct StoryLeaf: View {
    let scene: StoryScene
    let width: CGFloat
    let height: CGFloat
    let sizes: StorySizes
    let live: Bool
    let reduceMotion: Bool
    /// A turn or a pull has the finger: the page does not scroll under it.
    let scrollLocked: Bool
    let tap: (_ row: Int, _ instant: Bool) -> Void
    let step: (_ delta: Int) -> Void
    let onTop: (Bool) -> Void
    /// The remote, for the head's Show on TV.
    var remote: RoomFollower? = nil
    /// The open word is up on the TV (RoomFollower.folds): this page keeps the word's controls
    /// alone, as does the page beside it while a turn is on the move.
    var folded = false

    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    /// The row a finger just chose, which is in sight already and stays where it is.
    @State private var chosen: Int?
    @State private var top = true
    /// The clue and its times as set whole at this width, measured off the page, so whether
    /// they pin never depends on where they are drawn.
    @State private var factsHeight: CGFloat?
    @AccessibilityFocusState private var headingFocus: Bool

    private var margin: CGFloat { StoryMetrics.margin }

    var body: some View {
        let current = scene.current
        // The clue is never cut: it stays pinned under the pager while it leaves the rows their
        // room, and scrolls with the page once it would squeeze them (EndgameStoryHead.pins).
        let pinned = EndgameStoryHead.pins(
            facts: factsHeight, page: EndgameStoryHead.pageFloor(height), stacked: sizes.stacked)
        VStack(alignment: .leading, spacing: 0) {
            pager
            if pinned || folded { facts.padding(.horizontal, margin) }
            if !folded {
                page(pinned: pinned, current: current)
                    .transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .crossyChrome, value: folded)
        .foregroundStyle(scene.ink)
        .frame(width: width, height: height, alignment: .topLeading)
        .background(alignment: .topLeading) {
            facts.padding(.horizontal, margin)
                .frame(width: width)
                .fixedSize(horizontal: false, vertical: true)
                .hidden()
                .accessibilityHidden(true)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { factsHeight = $0 }
        }
        .allowsHitTesting(live)
        .accessibilityHidden(!live)
        .onChange(of: live) { _, now in
            guard now else { return }
            headingFocus = true
            onTop(top)
        }
    }

    // MARK: The head

    /// The head's first line: the label as a pager, in quiet type. The chevrons step through the
    /// ring of words, each a whole target; the label between them is the page's heading. With a TV
    /// paired, Show on TV (or Show again and Close) is the word's, so it rides this line and turns
    /// with the page.
    /// The end of the line is left for the close, which Story holds still.
    private var pager: some View {
        let quiet = scene.ink.opacity(StoryType.quiet)
        return HStack(spacing: -12) {
            if let ring = scene.ring {
                StoryStepButton(
                    spoken: Copy.endgame.word.previous(label: EndgameSentences.clueName(ring.previous))
                ) {
                    step(-1)
                } label: {
                    chevron("chevron.left", quiet)
                }
                .accessibilitySortPriority(9)
            }
            EndgameClueLabel(
                clue: scene.word.clue, size: sizes.small, ink: quiet,
                spoken: EndgameStoryText.heading(label: scene.label, clue: scene.word.text))
            .allowsHitTesting(false)
            // A screen reader lands on the heading when a word opens, and on the new one when
            // the view turns to another word.
            .accessibilityFocused($headingFocus)
            .accessibilitySortPriority(10)
            .onAppear { if live { headingFocus = true } }
            if let ring = scene.ring {
                StoryStepButton(spoken: Copy.endgame.word.next(label: EndgameSentences.clueName(ring.next))) {
                    step(1)
                } label: {
                    chevron("chevron.right", quiet)
                }
                .accessibilitySortPriority(8)
            }
            Spacer(minLength: 20)
            HStack(spacing: 0) {
                if let remote {
                    RoomWordTVButton(
                        remote: remote, clue: scene.word.clue, ground: scene.ground, size: sizes.small,
                        compact: sizes.stacked
                    )
                    .accessibilitySortPriority(7.5)
                }
                // The close's place, which Story holds still over every page; while the word is
                // up the close steps aside and the TV's keys end at the margin.
                Color.clear.frame(width: folded ? margin : StoryMetrics.line + max(0, margin - 17), height: 1)
                    .accessibilityHidden(true)
            }
        }
        .padding(.leading, scene.ring == nil ? margin : max(0, margin - 18))
        .frame(minHeight: StoryMetrics.line)
        .padding(.top, StoryMetrics.lineTop)
    }

    private func chevron(_ symbol: String, _ ink: Color) -> some View {
        Image(systemName: symbol)
            .font(.system(size: min(sizes.small, 22) * 0.8, weight: .semibold))
            .foregroundStyle(ink)
            .frame(width: StoryMetrics.line, height: StoryMetrics.line)
    }

    /// The clue, which is the title, and the word's labelled times under it.
    private var facts: some View {
        VStack(alignment: .leading, spacing: 5) {
            EndgameClueTitle(text: scene.title, scale: sizes.title, ink: scene.ink)
                .equatable()
            Text(verbatim: scene.times)
                .font(.system(size: sizes.small, weight: .medium))
                .foregroundStyle(scene.ink.opacity(StoryType.quiet))
        }
        .padding(.top, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    // MARK: The page

    private func page(pinned: Bool, current: Int?) -> some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    if !pinned { facts.padding(.bottom, 8) }
                    if let pick = scene.pick {
                        StorySentence(pick: pick, people: scene.people, size: sizes.prose, ink: scene.ink)
                    }
                    // Each go is read on its own: its time, then what it left in the word. The
                    // rows together are named, and the counts under them are read after them.
                    rows(current: current)
                        .padding(.top, scene.pick == nil ? 4 : 12)
                        .accessibilityElement(children: .contain)
                        .accessibilityLabel(Text(verbatim: Copy.endgame.word.history))
                    Text(verbatim: scene.facts)
                        .font(.system(size: sizes.small, weight: .medium))
                        .foregroundStyle(scene.ink.opacity(StoryType.quiet))
                        .padding(.top, 12)
                }
                .padding(.horizontal, margin)
                .padding(.top, pinned ? 12 : 6)
                // Room to scroll the last line clear of the floor's fade and its band.
                .padding(.bottom, 36 + EndgameStoryHead.floorBand)
                .frame(width: width, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDisabled(scrollLocked)
            // The pinned head's floor reads clean: once the page scrolls, nothing shows right
            // under the times, and rows fade in below that band before any edge can show.
            // The floor draws nothing under the tape's stamp, and the fade above it comes down to
            // nothing, so no line shows half cut there (EndgameStoryHead.floorBand).
            .modifier(
                PageFade(
                    height: 32 * min(sizes.scaled, 2), clear: 24 * min(sizes.scaled, 2), steep: true,
                    floor: EndgameStoryHead.floorBand))
            .modifier(StoryTopReader { at in
                top = at
                if live { onTop(at) }
            })
            .onChange(of: current) { _, row in
                guard live, let row, row != chosen,
                    EndgameStoryHead.follows(pinned: pinned, underFinger: scene.detail.underFinger)
                else { return }
                if reduceMotion || scene.detail.underFinger {
                    // Under a thumb the page keeps up at once; it does not trail the tape.
                    proxy.scrollTo(row, anchor: EndgameStoryHead.follow(pinned: pinned))
                } else {
                    withAnimation(.easeInOut(duration: 0.28)) {
                        proxy.scrollTo(row, anchor: EndgameStoryHead.follow(pinned: pinned))
                    }
                }
            }
            // A word opens on its row under a pinned head, and on its clue under one that scrolls.
            .onAppear {
                if live, pinned, let current {
                    proxy.scrollTo(current, anchor: EndgameStoryHead.follow(pinned: pinned))
                }
            }
            // The word's replay takes the lead back from a chosen row; a row's own go does not.
            .onChange(of: scene.followsReplay) { _, follows in if follows { chosen = nil } }
            // A thumb on the tape takes the lead back too.
            .onChange(of: scene.detail.underFinger) { _, under in if under { chosen = nil } }
        }
    }

    private func rows(current: Int?) -> some View {
        let sizes = sizes
        let story = scene.story
        let n = CGFloat(max(1, story.cells.count))
        let width = width - 2 * margin
        // One column for every row's time. A merged row's is a span, set on two lines there, so
        // the column is a word wider for it and the other rows keep their place.
        let times = scene.rows.rows.map { $0.time(scene.time) }
        let timeWidth = EndgameStoryRows.timeWidth(times: times, size: min(sizes.small, StoryType.time * 1.45))
        let lead = sizes.stacked ? 0 : timeWidth + 10
        let side = min(EndgameStoryNumbers.wordSquare * sizes.cell, (width - lead - 18) / n)
        let beside = width - lead - side * n - 12
        // One long name does not push every row's name above its squares: beside them it wraps to
        // three lines before it is cut.
        let above = sizes.stacked || beside < 96
        return VStack(alignment: .leading, spacing: above ? 4 : 0) {
            ForEach(scene.rows.rows) { row in
                StoryRow(
                    time: times[row.id], name: scene.name(row.userId),
                    color: scene.people.color(row.userId),
                    cells: cells(row.marks, by: row.userId), side: side, timeWidth: timeWidth,
                    above: above, stacked: sizes.stacked, small: sizes.small,
                    state: current.map { row.id < $0 ? .past : row.id == $0 ? .now : .ahead } ?? .rest,
                    ground: scene.ground
                )
                .equatable()
                .id(row.id)
                .onTapGesture { choose(row) }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: EndgameStorySpoken.row(time: times[row.id], marks: row.marks)))
                .accessibilityAddTraits(current == row.id ? [.isButton, .isSelected] : .isButton)
                .accessibilityAction { choose(row) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// A row plays its go: the board jumps to the go's start, plays it at Story's pace and pauses
    /// at its end, where Play goes on. Again while it plays, straight to its end; again once it
    /// has, the go once more. Under Reduce Motion or VoiceOver it lands on the go's end.
    private func choose(_ row: EndgameStoryRows.Row) {
        chosen = row.id
        tap(row.id, reduceMotion || voiceOver)
    }

    /// A go's own letters at full strength on their colour; what it left alone, quiet.
    private func cells(_ marks: [EndgameWordStory.Mark], by userId: String) -> [StoryCell] {
        let rest = EndgameStoryNumbers.restInk
        return marks.map { mark in
            switch mark {
            case .empty:
                return StoryCell()
            case .stands(let letter, let correct, let by):
                return StoryCell(
                    letter: letter, ink: rest, ring: correct ? nil : scene.people.color(by),
                    ringStrength: min(1, rest + 0.2))
            case .typed(let letter, let correct):
                let color = scene.people.color(userId)
                return StoryCell(letter: letter, wash: correct ? color : nil, ring: correct ? nil : color)
            case .erased(let letter):
                return StoryCell(letter: letter, ink: 0.5, struck: true)
            }
        }
    }
}

/// Reads whether a page stands scrolled to its top.
private struct StoryTopReader: ViewModifier {
    let changed: (Bool) -> Void

    func body(content: Content) -> some View {
        // The app's floor is iOS 18, which reads the scroll; the package's macOS test host may not.
        if #available(iOS 18, macOS 15, *) {
            content.onScrollGeometryChange(for: Bool.self) { g in
                g.contentOffset.y + g.contentInsets.top <= 1
            } action: { _, top in
                changed(top)
            }
        } else {
            content
        }
    }
}

extension EndgameStory {
    /// Where Story sits: from the board's floor to just above the room's bar, the full width. It
    /// is printed on the room's ground; the bar under it belongs to the room, never to the sheet.
    /// Beside a board it has the page's own place.
    static func frame(viewport: CGRect, dock: EndgameDock, page: EndgamePageFrame? = nil) -> CGRect {
        let floor = dock.bar.minY - EndgameDock.clear
        if let page, page.isBeside(viewport) {
            return CGRect(
                x: page.frame.minX, y: page.frame.minY, width: page.frame.width, height: max(0, floor - page.frame.minY))
        }
        return CGRect(
            x: viewport.minX, y: viewport.maxY, width: viewport.width,
            height: max(0, floor - viewport.maxY))
    }
}

// MARK: - What the forms share

extension EndgameModel {
    /// The stage while a word is open: the finished board, the word lit strongly, its squares
    /// as the replay stands. Squares change without a fade under a thumb; in forward replay a
    /// letter erased or written over flashes, as in play.
    func wordFrame(
        _ detail: WordDetailState, parts: EndgameStoryParts, step: Int, now t: TimeInterval
    ) -> StageFrame {
        let replay = parts.replay
        var paints = board(atIndex: log?.count ?? 0)
        for cell in detail.word.cells {
            paints[cell] = painter.paint(replay.tape(cell, step: step).standing, cell: cell)
        }
        var flashes: [(cell: Int, color: CrossyDesign.RGBColor)] = []
        let last = memory.detailStep
        if detail.running, step > last, step - last <= StageModule.flashMost {
            for s in (last + 1)...step {
                if let e = replay.flash(atStep: s) { flashes.append((e.cell, people.color(e.userId))) }
            }
        }
        memory.detailStep = step
        return StageFrame(
            paints: paints, lit: detail.word.cells, strong: true, dots: [],
            instant: detail.underFinger, flashes: flashes, now: t)
    }

    /// The word `delta` from `word`, standing whole: the page beside the open one while Story's
    /// page is on the move.
    func restingScene(
        beside word: EndgameWord, by delta: Int, at t: TimeInterval, ground: GridGround,
        people: EndgamePeople? = nil
    ) -> StoryScene? {
        guard let next = self.word(after: word, by: delta), let parts = story(next) else { return nil }
        var detail = WordDetailState(opening: next, resumePlay: false, cell: nil, at: t)
        detail.rest(count: parts.count)
        return storyScene(detail, parts: parts, step: parts.count, at: t, ground: ground, people: people)
    }

    /// `people` draws the scene's colours: the model's own unless the page is plain (ruling 52).
    func storyScene(
        _ detail: WordDetailState, parts: EndgameStoryParts, step: Int, at t: TimeInterval,
        ground: GridGround, people: EndgamePeople? = nil
    ) -> StoryScene {
        StoryScene(
            word: detail.word, story: parts.story, rows: parts.rows, clock: parts.clock,
            detail: detail, step: step,
            position: detail.position(at: t, clock: parts.clock, count: parts.count),
            ring: EndgameWordRing(order: wordOrder.map(\.clue), at: detail.word.clue),
            pick: picksOf(detail.word).first, people: people ?? self.people, ground: ground)
    }

    /// The word `delta` from `word` in the order the log meets them, as a ring.
    func word(after word: EndgameWord, by delta: Int) -> EndgameWord? {
        guard let i = wordOrder.firstIndex(where: { $0.clue == word.clue }) else { return nil }
        let n = wordOrder.count
        let next = wordOrder[((i + delta) % n + n) % n]
        return words.first { $0.clue == next.clue }
    }
}

// MARK: - A row

/// One row of the page: its time in the column, the word as its go left it, and who. A row that
/// merges goes carries their span as its time and is otherwise the same. Everything it draws is a
/// value it is handed and compares (name, colour, ground), so a name the roster brings late, a
/// colour the welcome corrects or a ground that turns makes a new row and nothing goes stale.
struct StoryRow: View, Equatable {
    enum State: Equatable { case rest, past, now, ahead }

    let time: String
    /// The name shown, nil for the colour alone.
    let name: String?
    let color: CrossyDesign.RGBColor
    let cells: [StoryCell]
    let side: CGFloat
    let timeWidth: CGFloat
    /// The name sits above the squares, not beside them.
    let above: Bool
    /// The time sits above the squares too.
    let stacked: Bool
    let small: CGFloat
    let state: State
    let ground: GridGround

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    /// The time. In its column a span breaks before its last time; on a line of its own with the
    /// name (the stacked row) it runs on.
    private func clock(column: Bool) -> some View {
        Text(verbatim: column ? EndgameStoryRows.lines(ofTime: time).joined(separator: "\n") : time)
            .font(.system(size: small, weight: .medium).monospacedDigit())
            .foregroundStyle(ink.opacity(state == .now ? 1 : StoryType.quiet))
            .multilineTextAlignment(.trailing)
            .lineLimit(column ? 2 : 1)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var who: some View { StoryPerson(name: name, color: color, size: small) }

    var body: some View {
        Group {
            if stacked {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        clock(column: false)
                        who
                    }
                    StoryStrip(cells: cells, side: side, ground: ground).equatable()
                }
            } else if above {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    clock(column: true).frame(width: timeWidth, alignment: .trailing)
                    VStack(alignment: .leading, spacing: 4) {
                        who
                        StoryStrip(cells: cells, side: side, ground: ground).equatable()
                    }
                }
            } else {
                HStack(alignment: .center, spacing: 10) {
                    clock(column: true).frame(width: timeWidth, alignment: .trailing)
                    StoryStrip(cells: cells, side: side, ground: ground).equatable()
                    who.padding(.leading, 2)
                    Spacer(minLength: 0)
                }
            }
        }
        .foregroundStyle(ink)
        // The gap between rows belongs to the rows, so the whole pitch takes a tap.
        .padding(.vertical, 3)
        .frame(maxWidth: .infinity, minHeight: max(side + 7, 36), alignment: .leading)
        .contentShape(Rectangle())
        .opacity(state == .ahead ? EndgameStoryNumbers.ahead : 1)
        .overlay(alignment: .leading) {
            // Where the replay is: a short stroke out of the page's edge, on the row it is in.
            Rectangle().fill(ink)
                .frame(width: 10, height: 2)
                .offset(x: -StoryMetrics.margin)
                .opacity(state == .now ? 1 : 0)
        }
        .animation(.easeOut(duration: 0.14), value: state)
    }
}

/// A name beside its colour, or the colour alone.
struct StoryPerson: View {
    let name: String?
    let color: CrossyDesign.RGBColor
    let size: CGFloat

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.38) {
            Circle().fill(Color(rgb: color))
                .frame(width: size * 0.56, height: size * 0.56)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] + size * 0.06 }
            if let name {
                Text(verbatim: name)
                    .font(.system(size: size, weight: .medium))
                    .lineLimit(3)
                    .minimumScaleFactor(0.8)
                    .truncationMode(.tail)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// One square of a row.
struct StoryCell: Equatable {
    var letter: String?
    /// The glyph's strength.
    var ink = 1.0
    var wash: CrossyDesign.RGBColor?
    var ring: CrossyDesign.RGBColor?
    var ringStrength = 1.0
    /// Erased: the letter that went, struck through.
    var struck = false
}

/// A word's squares as the board draws them (section 4): paper and lattice, a wash under a correct
/// letter, a ring around a wrong one. One Canvas.
struct StoryStrip: View, Equatable {
    let cells: [StoryCell]
    let side: CGFloat
    let ground: GridGround

    var body: some View {
        let n = CGFloat(max(1, cells.count))
        Canvas { context, _ in
            let ink = Color(rgb: ground.tokens.ink)
            let scale = side / GridModule.unit
            for (i, cell) in cells.enumerated() {
                let rect = CGRect(x: CGFloat(i) * side + 0.5, y: 0.5, width: side, height: side)
                context.fill(Path(rect), with: .color(Color(rgb: ground.board.cell)))
                if let wash = cell.wash {
                    context.fill(Path(rect), with: .color(Color(rgb: wash).opacity(StageModule.washAlpha)))
                }
                if let ring = cell.ring {
                    let inset = (StageModule.ringInset + StageModule.ringStroke / 2) * scale
                    context.stroke(
                        Path(
                            roundedRect: rect.insetBy(dx: inset, dy: inset),
                            cornerRadius: StageModule.ringRadius * scale),
                        with: .color(Color(rgb: ring).opacity(cell.ringStrength)),
                        lineWidth: max(1, StageModule.ringStroke * scale))
                }
                if let letter = cell.letter {
                    // The type ladder at this square's size (design/solve/REBUS.md R24).
                    context.drawSquareValue(
                        letter, side: side, centre: CGPoint(x: rect.midX, y: rect.midY),
                        weight: Font.Weight(cssAxis: ground.glyphWeight),
                        color: ink.opacity(cell.ink))
                }
                if cell.struck {
                    var strike = Path()
                    strike.move(to: CGPoint(x: rect.minX + side * 0.22, y: rect.minY + side * 0.78))
                    strike.addLine(to: CGPoint(x: rect.minX + side * 0.78, y: rect.minY + side * 0.22))
                    context.stroke(strike, with: .color(ink.opacity(0.7)), lineWidth: max(1, 1.8 * scale))
                }
            }
            var lines = Path()
            for i in 1..<max(2, cells.count) where i < cells.count {
                let x = CGFloat(i) * side + 0.5
                lines.move(to: CGPoint(x: x, y: 0.5))
                lines.addLine(to: CGPoint(x: x, y: side + 0.5))
            }
            context.stroke(lines, with: .color(Color(rgb: ground.board.gridLine)), lineWidth: 0.6)
            context.stroke(
                Path(CGRect(x: 0.5, y: 0.5, width: side * n, height: side)),
                with: .color(Color(rgb: ground.board.gridLine)), lineWidth: 1)
        }
        .frame(width: side * n + 1, height: side + 1)
        .accessibilityHidden(true)
    }
}

// MARK: - The tape

/// The tape, drawn once per change: one tick per keystroke in its typist's colour (filled when the
/// letter was right, hollow when wrong, short for an erasure), cut into goes, and the playhead.
struct StoryTape: View, Equatable {
    let story: EndgameWordStory
    let layout: EndgameTapeLayout
    let bar: CGFloat
    let head: CGFloat
    /// Keystrokes played: the board's step. By the tick rule, the ticks the head has reached.
    let played: Int
    let live: Bool
    let ground: GridGround
    let colors: [String: CrossyDesign.RGBColor]

    var body: some View {
        Canvas { context, size in
            let ink = Color(rgb: ground.tokens.ink)
            let base = (size.height + bar) / 2 + 3
            let ahead = EndgameStoryNumbers.tapeAhead
            for (i, tick) in layout.ticks.enumerated() {
                let e = story.keys[i]
                let color = Color(rgb: colors[e.userId] ?? ground.tokens.ink)
                let tall = e.value == nil ? bar * 0.34 : bar
                let rect = CGRect(x: tick.x, y: base - 3 - tall, width: tick.width, height: tall)
                let radius = min(2.5, tick.width / 2)
                let strength = live && i >= played ? ahead : 1
                if e.value == nil {
                    context.fill(
                        Path(roundedRect: rect, cornerRadius: radius), with: .color(ink.opacity(0.55 * strength)))
                } else if e.correct {
                    context.fill(Path(roundedRect: rect, cornerRadius: radius), with: .color(color.opacity(strength)))
                } else if tick.width >= 5 {
                    context.stroke(
                        Path(roundedRect: rect.insetBy(dx: 0.8, dy: 0.8), cornerRadius: max(0.5, radius - 0.6)),
                        with: .color(color.opacity(strength)), lineWidth: 1.6)
                } else {
                    // Too thin to be hollow: a wrong letter is a lighter tick.
                    context.fill(
                        Path(roundedRect: rect, cornerRadius: radius), with: .color(color.opacity(0.38 * strength)))
                }
            }
            // The line stands on the playhead: a tick lights as the line arrives at it. At rest it
            // stands at the end of the last bar, where the replay left it.
            let x = min(size.width - 1, max(1, head))
            var stem = Path()
            stem.move(to: CGPoint(x: x, y: base - bar - 9))
            stem.addLine(to: CGPoint(x: x, y: base + 3))
            context.stroke(stem, with: .color(ink), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
        .accessibilityHidden(true)
    }
}

/// A slug of ink with its words in the ground's colour, square-cornered like a square of the
/// board: the same mark the play stamps a beat with. Never wider than `within`: a long name is
/// cut at its end, and the time before it stays whole.
struct StorySlug: View {
    let text: String
    let within: CGFloat
    let ink: Color
    let ground: Color
    var size: CGFloat = StoryType.time

    var body: some View {
        let pad = (size * 0.5).rounded()
        StoryCapped(width: max(0, within - pad * 2)) {
            Text(verbatim: text)
                .font(.system(size: size, weight: .semibold).monospacedDigit())
                .lineLimit(1)
                .truncationMode(.tail)
        }
        .foregroundStyle(ground)
        .padding(.horizontal, pad)
        .frame(height: (size * 1.62).rounded())
        .background(RoundedRectangle(cornerRadius: size * 0.34, style: .continuous).fill(ink))
        .fixedSize()
    }
}

/// Sizes its content at its own width, up to `width` and no more.
struct StoryCapped: Layout {
    let width: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let view = subviews.first else { return .zero }
        let ideal = view.sizeThatFits(.unspecified)
        let w = EndgameStoryRiding.width(ideal.width, within: width)
        return CGSize(width: w, height: view.sizeThatFits(ProposedViewSize(width: w, height: nil)).height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(
            at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
    }
}

/// Keeps the playhead's label over the playhead, and inside the tape.
private struct StoryRiding: ViewModifier {
    let x: CGFloat
    let within: CGFloat
    @State private var width: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .offset(x: EndgameStoryRiding.offset(x: x, width: width, within: within))
    }
}

// MARK: - Small parts

/// A pick's paragraph in prose: its first sentence leading, what followed it quieter, the last two
/// words bound.
struct StorySentence: View {
    let pick: RenderedPick
    let people: EndgamePeople
    let size: CGFloat
    let ink: Color

    /// How many characters the first sentence runs to.
    private var leadCount: Int {
        guard pick.pick.sentences.count > 1 else { return .max }
        let first = EndgamePick(
            slot: pick.pick.slot, kind: pick.pick.kind, atSeconds: pick.pick.atSeconds,
            playFromSeconds: pick.pick.playFromSeconds, cells: pick.pick.cells,
            sentences: Array(pick.pick.sentences.prefix(1)))
        return EndgameSentences.render(first, nameOf: people.name)?.text.count ?? .max
    }

    /// The pieces with the last piece of text's last two words bound; names are left alone.
    static func unwidowed(_ parts: [SentencePart]) -> [SentencePart] {
        guard case .text(let t)? = parts.last else { return parts }
        // The words before this piece count toward having one to spare.
        let lead = parts.count > 1 ? "x x " : ""
        let bound = StoryType.unwidowed(lead + t)
        return parts.dropLast() + [.text(String(bound.dropFirst(lead.count)))]
    }

    private func run(_ parts: [SentencePart], leading: Bool) -> Text {
        func styled(_ s: String) -> Text {
            Text(verbatim: s)
                .fontWeight(leading ? .medium : .regular)
                .foregroundStyle(ink.opacity(leading ? 1 : StoryType.quiet))
        }
        var out = Text(verbatim: "")
        for part in parts {
            switch part {
            case .text(let t): out = Text("\(out)\(styled(t))")
            case .person(let id, let name):
                let dot = Text(Image(systemName: "circle.fill"))
                    .font(.system(size: size * 0.42))
                    .baselineOffset(size * 0.11)
                    .foregroundStyle(Color(rgb: people.color(id)))
                // A name never parts from its dot.
                out = Text("\(out)\(dot)\(Text(verbatim: "\u{202F}"))\(styled(name))")
            }
        }
        return out
    }

    var body: some View {
        var left = leadCount
        var head: [SentencePart] = []
        var deck: [SentencePart] = []
        for part in pick.parts {
            switch part {
            case .text(let t):
                let first = String(t.prefix(max(0, left)))
                let rest = String(t.dropFirst(first.count))
                if !first.isEmpty { head.append(.text(first)) }
                if !rest.isEmpty { deck.append(.text(rest)) }
                left = left == .max ? .max : max(0, left - t.count)
            case .person(_, let name):
                if left > 0 { head.append(part) } else { deck.append(part) }
                left = left == .max ? .max : max(0, left - name.count)
            }
        }
        if deck.isEmpty { head = Self.unwidowed(head) } else { deck = Self.unwidowed(deck) }
        return Text("\(run(head, leading: true))\(run(deck, leading: false))")
            .font(.system(size: size))
            .lineSpacing(StoryType.leading(size, .prose))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: pick.text))
    }
}

/// Previous or next word: a tap moves one, a hold keeps going.
private struct StoryStepButton<Label: View>: View {
    let spoken: String
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    @State private var pressed = false
    @State private var repeating: Task<Void, Never>?

    var body: some View {
        label()
            .contentShape(Rectangle())
            .scaleEffect(pressed ? 0.96 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 1), value: pressed)
            .onTapGesture(perform: action)
            .onLongPressGesture(
                minimumDuration: EndgameTiming.stepRepeat.first, maximumDistance: 20, perform: {},
                onPressingChanged: { pressing in
                    pressed = pressing
                    repeating?.cancel()
                    guard pressing else { return }
                    let action = action
                    repeating = Task { @MainActor in
                        try? await Task.sleep(for: .seconds(EndgameTiming.stepRepeat.first))
                        while !Task.isCancelled {
                            action()
                            try? await Task.sleep(for: .seconds(EndgameTiming.stepRepeat.then))
                        }
                    }
                })
            .onDisappear { repeating?.cancel() }
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(Text(verbatim: spoken))
            .accessibilityAction { action() }
    }
}

/// Play and pause, one glyph for Paper's transport and Story's, so play is the same control on
/// either side of the morph.
struct EndgamePlayGlyph: View {
    let playing: Bool
    var size: CGFloat = 21

    var body: some View {
        Image(systemName: playing ? "pause.fill" : "play.fill")
            .font(.system(size: size, weight: .bold))
            .contentTransition(.symbolEffect(.replace))
            .offset(x: playing ? 0 : size * 0.08)
    }
}

private struct StoryPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 1), value: configuration.isPressed)
    }
}
