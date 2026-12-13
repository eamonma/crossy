// Story, iOS's word view (design/post-game/ENDGAME-SURFACE.md section 5): a page and a tape. The
// page lists each go at the word, one person's back-to-back goes merged; the tape at the thumb is
// the replay's time axis, one tick a keystroke. A thumb on the tape runs the board, the row the
// playhead is in is marked, and the page keeps it in sight. A tap on a row plays that row's go
// and pauses at its end; Play goes on from there.
//
// The head: "25 Across" small, the pager to the previous and next words beside it, and under them
// the clue's text as the title with the word's times. Nothing names a crossing word: the board
// lights a whole word, so the head names the open one.
//
// Story draws what it is handed. The form holds the state (WordDetailState) and the clock, and
// every row is the values it is handed, so a name or a colour that lands late redraws it.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// What Story's controls ask of the form that holds it.
struct StoryActions {
    let back: () -> Void
    let toggle: () -> Void
    /// Hold the replay on a step: a nudge or a thumb, with where the thumb left the
    /// playhead on the tape.
    let hold: (_ step: Int, _ head: CGFloat?, _ underFinger: Bool) -> Void
    /// A row tapped: its go plays and pauses at its end (EndgameRowTap). `instant` under Reduce
    /// Motion or VoiceOver: the replay lands on the go's end.
    let tap: (_ row: Int, _ instant: Bool) -> Void
    let move: (_ delta: Int) -> Void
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
    func tag(_ clue: EndgameClue) -> String {
        Copy.solve.clueTag(number: clue.number, direction: clue.direction.rawValue)
    }
    func name(_ userId: String) -> String? { EndgameStoryText.shown(people.name(userId)) }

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

struct EndgameStory: View {
    let scene: StoryScene
    let size: CGSize
    let actions: StoryActions
    /// Nothing travels: the list's form, under Reduce Motion (section 3).
    var still = false
    /// The room's reaction key, leading the glass at the thumb (B'); nil where no room is wired.
    var react: EndgameReactHandle? = nil

    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    private var reduceMotion: Bool { still || systemReduceMotion }
    @State private var dragX: CGFloat = 0
    @State private var turning: Bool?
    /// The row a finger just chose, which is in sight already and stays where it is.
    @State private var chosen: Int?
    @State private var lastTick = -1
    @AccessibilityFocusState private var headingFocus: Bool

    private var sizes: StorySizes { StorySizes(scaled: scaled) }
    private var margin: CGFloat { StoryMetrics.margin }

    var body: some View {
        let current = scene.current
        let pinned = !sizes.stacked
        let barTop = max(0, size.height - StoryMetrics.bar)
        let stamp = current.map { scene.rows.rows[$0] }.map {
            EndgameStoryText.stamp(time: scene.time($0.at), name: scene.name($0.userId))
        }
        ZStack(alignment: .topLeading) {
            VStack(alignment: .leading, spacing: 0) {
                head
                    .padding(.leading, margin)
                    .padding(.trailing, 12)
                VStack(alignment: .leading, spacing: 0) {
                    if pinned { facts.padding(.horizontal, margin) }
                    page(pinned: pinned, current: current)
                }
                // A new word is a new page, from its top. The head and its pager stay.
                .id(scene.word.clue)
                .transition(turn)
                .offset(x: dragX)
                .contentShape(Rectangle())
                .simultaneousGesture(turnGesture)
            }
            .foregroundStyle(scene.ink)
            .frame(width: size.width, height: max(0, barTop - 6), alignment: .topLeading)

            deck(stamp)
                .frame(width: max(0, size.width - 24), height: StoryMetrics.bar)
                .offset(x: 12, y: barTop)
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: scene.label))
    }

    // MARK: The head

    private var head: some View {
        HStack(alignment: .center, spacing: 8) {
            EndgameClueLabel(
                clue: scene.word.clue, size: sizes.small, ink: scene.ink,
                spoken: EndgameStoryText.heading(label: scene.label, clue: scene.word.text))
            // A screen reader lands on the heading when a word opens, and on the new one when
            // the view moves to another word.
            .accessibilityFocused($headingFocus)
            .onAppear { headingFocus = true }
            .onChange(of: scene.word.clue) { _, _ in headingFocus = true }
            Spacer(minLength: 4)
            if let ring = scene.ring {
                HStack(spacing: 0) {
                    StoryStepButton(spoken: Copy.endgame.word.previous(label: EndgameSentences.clueName(ring.previous))) {
                        actions.move(-1)
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "chevron.left").font(.system(size: 12, weight: .semibold))
                            Text(verbatim: scene.tag(ring.previous))
                        }
                        .padding(.leading, 12).padding(.trailing, 8)
                        .frame(minWidth: 52, minHeight: 44)
                    }
                    Text(verbatim: "\u{00B7}").opacity(0.45).accessibilityHidden(true)
                    StoryStepButton(spoken: Copy.endgame.word.next(label: EndgameSentences.clueName(ring.next))) {
                        actions.move(1)
                    } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: scene.tag(ring.next))
                            Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold))
                        }
                        .padding(.leading, 8).padding(.trailing, 12)
                        .frame(minWidth: 52, minHeight: 44)
                    }
                }
                .font(.system(size: StoryType.control, weight: .semibold).monospacedDigit())
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .fixedSize()
                .modifier(ChromeGlassSurface(cornerRadius: 22))
                .environment(\.colorScheme, scene.ground.isDark ? .dark : .light)
            }
        }
        .padding(.top, 8)
    }

    /// The clue, which is the title, and the word's labelled times under it.
    private var facts: some View {
        VStack(alignment: .leading, spacing: 5) {
            if let text = scene.word.text, !text.isEmpty {
                EndgameClueTitle(text: text, scale: sizes.title, ink: scene.ink, cut: !sizes.stacked)
                    .equatable()
            }
            Text(verbatim: scene.times)
                .font(.system(size: sizes.small, weight: .medium))
                .foregroundStyle(scene.ink.opacity(StoryType.quiet))
        }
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
                .padding(.top, pinned ? 8 : 6)
                .padding(.bottom, 36)
                .frame(width: size.width, alignment: .leading)
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDisabled(turning == true)
            // The pinned head's floor reads clean: rows that scroll under it fade out before
            // they reach the facts line, and none shows an edge there.
            .modifier(PageFade(height: 26 * min(scaled, 2)))
            .onChange(of: current) { _, row in
                guard let row, row != chosen else { return }
                if reduceMotion || scene.detail.underFinger {
                    // Under a thumb the page keeps up at once; it does not trail the tape.
                    proxy.scrollTo(row, anchor: StoryMetrics.follow)
                } else {
                    withAnimation(.easeInOut(duration: 0.28)) {
                        proxy.scrollTo(row, anchor: StoryMetrics.follow)
                    }
                }
            }
            .onAppear { if let current { proxy.scrollTo(current, anchor: StoryMetrics.follow) } }
            // The word's replay takes the lead back from a chosen row; a row's own go does not.
            .onChange(of: scene.followsReplay) { _, follows in if follows { chosen = nil } }
        }
    }

    private func rows(current: Int?) -> some View {
        let sizes = sizes
        let story = scene.story
        let n = CGFloat(max(1, story.cells.count))
        let width = size.width - 2 * margin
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
        actions.tap(row.id, reduceMotion || voiceOver)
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

    // MARK: The glass at the thumb

    /// Back and the tape, led by the react segment where a room is wired (B'): opening it swaps
    /// the two for the five.
    @ViewBuilder
    private func deck(_ stamp: String?) -> some View {
        if let react {
            EndgameStoryReactDeck(
                react: react, ground: scene.ground, bar: StoryMetrics.bar, still: reduceMotion
            ) { controls(stamp) }
        } else {
            controls(stamp)
        }
    }

    private func controls(_ stamp: String?) -> some View {
        HStack(spacing: 8) {
            StoryGlass(ground: scene.ground) {
                Button(action: actions.back) {
                    HStack(spacing: 5) {
                        Image(systemName: "chevron.left").font(.system(size: 14, weight: .semibold))
                        Text(verbatim: Copy.endgame.word.back)
                    }
                    .padding(.leading, 16).padding(.trailing, 18)
                    .frame(height: StoryMetrics.bar)
                    .contentShape(Rectangle())
                }
                .buttonStyle(StoryPress())
            }
            .foregroundStyle(scene.ink)
            HStack(spacing: 0) {
                Button(action: actions.toggle) {
                    StoryPlayGlyph(playing: scene.running, size: 19)
                        .frame(width: 50, height: StoryMetrics.bar)
                        .contentShape(Rectangle())
                }
                .buttonStyle(StoryPress())
                .accessibilityLabel(Text(verbatim: scene.playLabel))
                GeometryReader { proxy in
                    tape(width: proxy.size.width, height: proxy.size.height, stamp: stamp)
                }
                .padding(.trailing, 14)
            }
            .foregroundStyle(scene.ink)
            .frame(height: StoryMetrics.bar)
            .frame(maxWidth: .infinity)
            .modifier(ChromeGlassSurface(cornerRadius: StoryMetrics.bar / 2))
            .environment(\.colorScheme, scene.ground.isDark ? .dark : .light)
        }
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
                    .offset(y: -26)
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
        chosen = nil
        actions.hold(step, at, underFinger)
    }

    /// One go forward or back, for a screen reader's swipe up and down.
    private func nudge(_ direction: Int) {
        let ends = scene.story.goes.map(\.range.upperBound)
        let step = scene.step
        let to = direction > 0 ? (ends.first { $0 > step } ?? scene.count) : (ends.last { $0 < step } ?? 0)
        actions.hold(to, nil, false)
    }

    // MARK: Moving between words

    private var turn: AnyTransition {
        if reduceMotion { return .opacity }
        let d = CGFloat(scene.detail.direction)
        return .asymmetric(
            insertion: .offset(x: 22 * d).combined(with: .opacity),
            removal: .offset(x: -22 * d).combined(with: .opacity))
    }

    /// A sideways drag carries the page with the finger; let go past a quarter of the width, or
    /// with a flick, and the word turns. Up and down belongs to the scroll.
    private var turnGesture: some Gesture {
        DragGesture(minimumDistance: 14)
            .onChanged { value in
                if turning == nil {
                    turning = abs(value.translation.width) > abs(value.translation.height) * 1.4
                }
                if turning == true, !reduceMotion { dragX = value.translation.width }
            }
            .onEnded { value in
                defer { turning = nil }
                guard turning == true else { return }
                let dx = value.translation.width
                let flung = value.predictedEndTranslation.width
                if abs(dx) > size.width * 0.25 || abs(flung) > 240 {
                    actions.move(dx < 0 ? 1 : -1)
                }
                if reduceMotion {
                    dragX = 0
                } else {
                    withAnimation(.spring(response: 0.3, dampingFraction: 1)) { dragX = 0 }
                }
            }
    }
}

extension EndgameStory {
    /// Where Story sits: the record's space, from the board's floor to the bay's, the full width.
    /// It is printed on the room's ground; its glass is what the hand takes hold of.
    static func frame(viewport: CGRect, bay: CGRect) -> CGRect {
        CGRect(
            x: viewport.minX, y: viewport.maxY, width: viewport.width,
            height: max(0, bay.maxY - viewport.maxY))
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

    func storyScene(
        _ detail: WordDetailState, parts: EndgameStoryParts, step: Int, at t: TimeInterval,
        ground: GridGround
    ) -> StoryScene {
        StoryScene(
            word: detail.word, story: parts.story, rows: parts.rows, clock: parts.clock,
            detail: detail, step: step,
            position: detail.position(at: t, clock: parts.clock, count: parts.count),
            ring: EndgameWordRing(order: wordOrder.map(\.clue), at: detail.word.clue),
            pick: picksOf(detail.word).first, people: people, ground: ground)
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
                    let glyph = GridModule.glyphSize(forLength: letter.count) * scale
                    context.draw(
                        Text(verbatim: letter)
                            .font(.system(size: glyph, weight: Font.Weight(cssAxis: ground.glyphWeight)))
                            .foregroundStyle(ink.opacity(cell.ink)),
                        at: CGPoint(x: rect.midX, y: rect.midY))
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

/// The glass the hand takes hold of, lit to the room's ground.
private struct StoryGlass<Content: View>: View {
    let ground: GridGround
    @ViewBuilder let content: () -> Content

    var body: some View {
        HStack(spacing: 0) { content() }
            .font(.system(size: StoryType.control, weight: .semibold))
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .fixedSize()
            .modifier(ChromeGlassSurface(cornerRadius: StoryMetrics.bar / 2))
            .environment(\.colorScheme, ground.isDark ? .dark : .light)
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

private struct StoryPlayGlyph: View {
    let playing: Bool
    let size: CGFloat

    var body: some View {
        Image(systemName: playing ? "pause.fill" : "play.fill")
            .font(.system(size: size, weight: .bold))
            .contentTransition(.symbolEffect(.replace))
            .offset(x: playing ? 0 : size * 0.08)
            .frame(width: size * 1.4, height: size * 1.4)
    }
}

private struct StoryPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.2, dampingFraction: 1), value: configuration.isPressed)
    }
}
