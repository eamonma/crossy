// The list (design/post-game/ENDGAME-SURFACE.md section 3): the picks as a plain list, printed on
// Paper. Two cases read it. Reduce Motion, where nothing advances by itself and nothing travels:
// the list stands in place of the log, the previous and next steps in place of play, a chosen pick
// sets the board to its moment with a short cross-fade, and a word opens from the board into Story
// at rest. A person without the keystrokes: the same list on the finished board in its solvers'
// colours, whose squares a chosen pick lights; the board does not change, no word opens, and a
// line at the foot says the replay is for the people who were in the room when it was solved.
//
// It is Paper without the clock: the board's column line carried down the page as the margin,
// times hung in it, each pick's sentence set past it at the page's step as a headline over its
// deck, a running line at the top, and the room's one bar near the thumb (EndgameDock), in the
// same frames as the play's: its transport holds the steps, and Story's play and tape while a
// word is open, changing with a cross-fade and no travel. The list is the record, so it scrolls;
// a chosen row comes into sight at once, never on a glide.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct EndgameListForm: View {
    let model: EndgameModel
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let place: EndgamePageFrame
    /// Reduce Motion: nothing travels. False for a person without the keystrokes, whose list may
    /// scroll on an ease.
    let still: Bool
    let command: EndgameCommand?
    /// The room's reaction key: the circle leading the bar, as in the play, dividing the
    /// transport into the five without motion where nothing travels. Nil where no room is wired.
    var reactions: EndgameReactionKey? = nil
    /// The remote (Room/RoomFollower.swift): with a TV paired the steps drive the room, and the
    /// list follows it by pick. Nil, or hidden with no TV: the list is the person's alone.
    var remote: RoomFollower? = nil
    /// What everyone was like, then this puzzle and the next, after the last moment and scrolling with the moments
    /// (EndgameTail).
    var personalities: PersonalitiesRoom? = nil
    var next: [any FinishRow] = []
    /// Whose squares are lit on the finished board, and what puts them out as it leaves its rest.
    var light: PersonalityLight? = nil
    var release: () -> Void = {}
    /// Stepping back from the finished board to everyone round it (Around/). Nil where there is no way to.
    var around: AroundBoard? = nil

    private let numbers = EndgamePaperNumbers.ios

    @State private var chosen: Int?
    /// The open word, and the square a tap opened it from: it goes when the word closes.
    @State private var detail: WordDetailState?
    @State private var awake = false
    @State private var awakeToken = 0
    @State private var press: (at: TimeInterval, origin: CGPoint)?
    @State private var repeatTask: Task<Void, Never>?
    /// The word a screen reader is on, reading the board one word at a time.
    @State private var boardWord = 0
    /// The list following the unseen player while a remote moves it.
    @State private var unfollow: (@MainActor () -> Void)?
    /// Where the parts of the sentence stand.
    @State private var wordTargets: [PersonalityTarget.Kind: CGRect] = [:]
    /// How far the list has scrolled.
    @State private var scrolled: CGFloat = 0
    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1
    /// The quiet phone's page while the TV says the names: no one's colour (ruling 52).
    @Environment(\.endgamePlainBoard) private var plain

    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }
    /// The people as the page under the board draws them: plain on a quiet phone mid-reveal.
    private var people: EndgamePeople { plain ? model.people.plain : model.people }
    private var list: EndgameListModel { model.list }
    private var ink: Color { Color(rgb: ground.tokens.ink) }

    private var camera: GridCamera {
        GridCamera.initial(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion
        ).clamped(
            viewport: viewport.size, rows: model.puzzle.rows, cols: model.puzzle.cols,
            occlusion: occlusion)
    }

    /// The room's bar: the play's frames, whatever the text size.
    private var dock: EndgameDock { EndgameDock(page: place, numbers: numbers) }

    private var page: EndgamePaperPage {
        EndgamePaperPage.measured(
            numbers: numbers, viewport: viewport, camera: camera, place: place, textScale: scaled,
            words: model.words)
    }

    var body: some View {
        let p = page
        // Read here so a choice re-renders the timeline's content even while it is paused.
        let chosenNow = chosen ?? list.end
        let detailNow = detail
        // One person's squares, on the finished board; a moment chosen or a word takes them off it.
        let light =
            chosenNow == list.end && detailNow == nil ? light : nil
        TimelineView(.animation(minimumInterval: nil, paused: !awake && detailNow?.running != true)) {
            timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let parts = detailNow.flatMap { model.story($0.word) }
            let (pos, snapshot) = frame(at: t, chosen: chosenNow, detail: detailNow, parts: parts, light: light)
            ZStack(alignment: .topLeading) {
                StageBoard(
                    puzzle: model.puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
                    snapshot: snapshot, label: boardLabel(model, pos: pos),
                    reading: model.boardReading(
                        boardWord, snapshot: snapshot,
                        adjust: { boardWord = model.reading.adjusted(boardWord, by: $0) },
                        open: { word in detail?.word.clue == word.clue ? () : show(word, cell: nil) }),
                    around: around
                )
                .contentShape(Rectangle())
                .gesture(boardTap)
                .modifier(StageStepsBack(around: around, camera: camera, puzzle: model.puzzle))
                .offset(x: viewport.minX, y: viewport.minY)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.board))

                pageView(p, chosen: chosenNow, pos: pos)
                    .frame(width: p.width, height: p.height, alignment: .topLeading)
                    .offset(x: place.frame.minX, y: place.frame.minY)
                    .opacity(detailNow == nil ? 1 : 0)
                    .allowsHitTesting(detailNow == nil)
                    .accessibilityHidden(detailNow != nil)

                // Story at rest: every row shown, nothing replays by itself, the tape scrubs under
                // a thumb, and moving between words fades without travel. It stops above the bar.
                let scene = detailNow.flatMap { d in
                    parts.map {
                        model.storyScene(
                            d, parts: $0, step: d.step(at: t, clock: $0.clock, count: $0.count),
                            at: t, ground: ground, people: people)
                    }
                }
                if let scene, let parts {
                    let frame = EndgameStory.frame(viewport: viewport, dock: dock, page: place)
                    EndgameStory(
                        scene: scene, size: frame.size, actions: storyActions(parts), still: true,
                        remote: remote.flatMap { $0.face == .hidden ? nil : $0 }
                    )
                    .offset(x: frame.minX, y: frame.minY)
                    .transition(.opacity)
                    .accessibilitySortPriority(EndgameReadingOrder.priority(.head))
                }

                // The room's bar, in the play's frames. While the open word is up on the TV the
                // bar is the room's play key alone (RoomFollower.folds, EndgameFoldBar).
                Group {
                    if folded {
                        EndgameFoldBar(dock: dock, ground: ground) { playFromFold() }
                            .transition(.opacity)
                    } else {
                        dockView(scene: scene, parts: parts)
                            .transition(.opacity)
                    }
                }
                .animation(.easeOut(duration: 0.15), value: folded)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.transport))

                // A word up on the TV: its line floats over the bar while the list is up.
                ZStack {
                    if let remote, remote.face != .hidden, detailNow == nil, let shown = remote.shown {
                        RoomShownLine(shown: shown, people: people, ground: ground) {
                            if let word = model.words.first(where: { $0.clue == shown.clue }) {
                                show(word, cell: nil)
                            }
                        }
                        .frame(maxWidth: dock.bar.width)
                        .position(
                            x: dock.bar.midX,
                            y: dock.bar.minY - RoomShownLine.gap - RoomShownLine.height / 2)
                        .transition(.opacity)
                    }
                }
                .animation(.easeOut(duration: 0.15), value: detailNow == nil ? remote?.shown?.take : nil)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.transport))

                // The square a reaction will land on, ringed while the fan is open.
                if let key = reactions, key.fan.wrappedValue.isOpen {
                    EndgameReactRing(
                        frame: camera.frame(of: reactTarget(key), cols: model.puzzle.cols)
                            .offsetBy(dx: viewport.minX, dy: viewport.minY),
                        ground: ground)
                }
            }
            // The room reads in one order: the board, the head (or Story), the list, the bar.
            .accessibilityElement(children: .contain)
            .onChange(of: detailNow.flatMap { d in parts.map { d.done(at: t, clock: $0.clock) } } ?? false) {
                _, done in
                if done, let parts, var d = detail {
                    d.settle(count: parts.count)
                    detail = d
                    wake()
                }
            }
        }
        // The room's clue list opens on the word open here (EndgameRoomClock.swift).
        .preference(key: EndgameOpenWordKey.self, value: detail?.word.clue)
        // The finished board at rest, where the titles' earned squares stand glazed.
        .preference(key: EndgameBoardAtRestKey.self, value: detail == nil && (chosen ?? list.end) == list.end)
        .modifier(EndgameScripted(
            command: command, isAtRest: !awake && detail?.running != true, hasNext: !next.isEmpty,
            run: { action in
                run(action)
                // A scripted finger is the log's. The list scrolls by the system's own.
                switch action {
                case .touchPage, .dragPage: return false
                default: return true
                }
            }))
        // A word opening or closing closes the fan: the transport's faces change and the square
        // it lands on with them.
        .onChange(of: detail == nil) { _, _ in
            if let key = reactions { reactDriver(key).close() }
        }
        .onDisappear {
            repeatTask?.cancel()
            unfollow?()
            unfollow = nil
        }
        .onAppear { followPlayer() }
        .onChange(of: remote == nil) { _, _ in followPlayer() }
        .onChange(of: light) { _, _ in wake() }
        // Two fingers took the board: the one that landed first opens nothing.
        .onChange(of: around?.model.isShown == true) { _, back in
            if back {
                press = nil
                if let key = reactions { reactDriver(key).close() }
            }
        }
        .onChange(of: chosenNow == list.end && detailNow == nil) { _, rests in
            if !rests { release() }
        }
        .onChange(of: folded) { _, now in
            guard now, var d = detail, d.running, let parts = model.story(d.word) else { return }
            d.rest(count: parts.count)
            detail = d
            wake()
        }
    }

    /// The open word is up on the room's TV: Story keeps the word's controls alone
    /// (RoomFollower.folds).
    private var folded: Bool {
        guard let d = detail, let remote, remote.face != .hidden else { return false }
        return remote.folds(d.word.clue)
    }

    /// While a remote moves the unseen player (by pick, under Reduce Motion), the list chooses the
    /// moment it lands on. Alone, only the list moves the player, so nothing listens.
    private func followPlayer() {
        unfollow?()
        unfollow = nil
        guard remote != nil, let handle = model.player?.handle else { return }
        unfollow = handle.subscribe { event in
            guard case .moved(let row, _) = event, row != chosen,
                list.items.contains(where: { $0.id == row })
            else { return }
            chosen = row
            wake()
        }
    }

    // MARK: - The page

    private func pageView(_ p: EndgamePaperPage, chosen: Int, pos: Double) -> some View {
        ZStack(alignment: .topLeading) {
            // The board's column line, carried on down the page.
            Rectangle().fill(Color(rgb: ground.board.gridLine))
                .frame(width: 1, height: p.height)
                .offset(x: p.margin - 0.5)
                .modifier(PageFoot(page: p))
                .accessibilityHidden(true)

            listView(p, chosen: chosen)
                .padding(.top, numbers.runningLine)
                // A short list, and it ends on the finished board and what follows: before the controls.
                .accessibilitySortPriority(EndgameReadingOrder.priority(.finish))

            head(p, chosen: chosen, pos: pos)
                .accessibilitySortPriority(EndgameReadingOrder.priority(.head))
        }
        .frame(width: p.width, height: p.height, alignment: .topLeading)
    }

    /// The running line: the chosen moment's clock, and where there are keystrokes the squares in
    /// place then. No "plays in": nothing plays here.
    private func head(_ p: EndgamePaperPage, chosen: Int, pos: Double) -> some View {
        let item = list.items.first { $0.id == chosen }
        return HStack(alignment: .firstTextBaseline, spacing: 12 * p.type) {
            Text(verbatim: EndgameSentences.clockDigits(item?.t ?? 0))
                .font(.system(size: EndgameType.control * p.small, weight: .semibold).monospacedDigit())
                .foregroundStyle(ink)
            Spacer(minLength: 0)
            if let placed = placed(pos) {
                Text(verbatim: placed)
                    .foregroundStyle(ink.opacity(EndgameType.quiet))
            }
        }
        .font(.system(size: EndgameType.time * p.small, weight: .medium).monospacedDigit())
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .padding(.leading, p.textX)
        .padding(.trailing, numbers.trailing)
        .frame(width: p.width, height: numbers.runningLine)
        .offset(y: 4)
        .accessibilityElement(children: .combine)
    }

    private func listView(_ p: EndgamePaperPage, chosen: Int) -> some View {
        let sentence = EndgameType.step(atMost: numbers.sentence) * p.type
        let glass = p.height - p.glassTop
        let height = max(0, p.height - numbers.runningLine)
        let hasMore = personalities != nil || !next.isEmpty
        return ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(list.items) { item in
                        listRow(item, p: p, sentence: sentence, chosen: item.id == chosen)
                            .id(item.id)
                    }
                    VStack(alignment: .leading, spacing: EndgameTail.gap * p.type) {
                        if let personalities {
                            words(personalities, p: p)
                        }
                        ForEach(next, id: \.place) { row in
                            FinishRowView(row: row, ground: ground, scale: p.type)
                                .padding(.leading, p.textX)
                                .padding(.trailing, numbers.trailing)
                        }
                        if let foot = list.foot {
                            Text(verbatim: foot)
                                .font(.system(size: EndgameType.time * p.small, weight: .medium))
                                .foregroundStyle(ink.opacity(EndgameType.quiet))
                                .fixedSize(horizontal: false, vertical: true)
                                .frame(width: p.column, alignment: .leading)
                                .padding(.leading, p.textX)
                        }
                    }
                    .padding(.top, hasMore ? 0 : sentence * 0.6)
                    // Tall enough for Finished board to stand one row down from the top, whatever is said.
                    .frame(minHeight: hasMore ? max(0, height - glass - 3 * p.pitch) : nil, alignment: .topLeading)
                    .id(Self.footID)
                }
                .padding(.top, 4)
                .frame(width: p.width, alignment: .leading)
                // What has gone under the bar, or into the fade over the bar, takes no press. It goes with
                // the list, so a drag from there still scrolls.
                .overlay(alignment: .top) {
                    Color.clear.contentShape(Rectangle())
                        .frame(height: glass + EndgamePaperPage.footFade)
                        .onTapGesture {}
                        .accessibilityHidden(true)
                        .offset(y: scrolled + p.floor - numbers.runningLine)
                }
            }
            // The glass is the page's floor: a row brought into sight stops above it, and the
            // last row can scroll clear of it.
            .safeAreaPadding(.bottom, glass + EndgamePaperPage.footFade)
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize)
            .modifier(PageFade(height: 24, bottom: EndgamePaperPage.footFade, floor: glass, onScroll: { scrolled = $0 }))
            .frame(width: p.width, height: height)
            .onAppear { sight(chosen, proxy, p, height: height) }
            .onChange(of: hasMore) { _, more in
                if more, chosen == list.end { sight(chosen, proxy, p, height: height) }
            }
            // Whoever is pressed, with the line about them, out from under the bar.
            .onChange(of: light?.userId) { _, lit in
                guard let lit, personalities?.isOpen == true else { return }
                let row = PersonalityWordsView.rowID(lit)
                if still { proxy.scrollTo(row) } else { withAnimation(EndgameSheetSpring.layout) { proxy.scrollTo(row) } }
            }
            .onChange(of: chosen) { _, next in
                // Into sight at once under Reduce Motion; on an ease otherwise.
                if still {
                    sight(next, proxy, p, height: height)
                } else {
                    withAnimation(.easeInOut(duration: 0.28)) { sight(next, proxy, p, height: height) }
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.endgame.moments.name))
    }

    /// The foot's place in the list: no row's id, which are never negative.
    private static let footID = -1

    /// Bring a chosen row into sight. A row already there stays where it is, so nothing is centred. The
    /// finished board stands one row down from the top, with what follows it under it; with nothing to
    /// follow, whatever is at the foot comes clear of the bar.
    private func sight(_ id: Int, _ proxy: ScrollViewProxy, _ p: EndgamePaperPage, height: CGFloat) {
        guard id == list.end else { return proxy.scrollTo(id) }
        guard personalities != nil || !next.isEmpty else {
            return proxy.scrollTo(list.foot == nil ? id : Self.footID, anchor: .bottom)
        }
        proxy.scrollTo(id, anchor: UnitPoint(x: 0, y: Self.oneRowDown(p, height: height)))
    }

    /// Where Finished board's row lines up with the list to stand one row down from its top, as the anchor
    /// that asks for it: the same share of the way down the row and down the list.
    static func oneRowDown(_ p: EndgamePaperPage, height: CGFloat) -> CGFloat {
        let seen = height - (p.height - p.floor)
        return min(0.5, p.pitch / max(1, seen - p.pitch))
    }

    /// The sentence. A tap reads the part it lands on.
    private func words(_ room: PersonalitiesRoom, p: EndgamePaperPage) -> some View {
        PersonalityWordsView(
            told: room.told, open: room.press.isOpen, lit: light?.userId, people: people, ground: ground,
            page: p, press: pressWords, onTargets: { wordTargets = $0 }
        )
        .padding(.leading, p.textX)
        .padding(.trailing, numbers.trailing)
        .contentShape(Rectangle())
        .coordinateSpace(.named(TailSpace.name))
        .onTapGesture(coordinateSpace: .local) { point in
            if let target = PersonalityTarget.hit(point, in: wordTargets) { pressWords(target) }
        }
    }

    private func pressWords(_ target: PersonalityTarget.Kind) {
        guard let personalities else { return }
        // A person's squares are the finished board's.
        if case .person = target {
            if chosen != nil, chosen != list.end {
                chosen = list.end
                model.player?.browse(to: list.end, at: now, travel: false)
            }
            SolveHaptics.shared.play(.travelTick)
        }
        var said: String?
        withAnimation(still ? nil : EndgameSheetSpring.layout) {
            said = personalities.pressed(target, nameOf: people.name)
        }
        if let said { announce(said) }
        wake()
    }

    /// One pick: its time hung in the margin, its sentence past it as a headline over its deck,
    /// in full ink when chosen and quiet otherwise.
    private func listRow(
        _ item: EndgameListModel.Item, p: EndgamePaperPage, sentence: CGFloat, chosen: Bool
    ) -> some View {
        Button {
            choose(item.id)
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                Text(verbatim: EndgameSentences.clockDigits(item.t))
                    .font(.system(size: EndgameType.time * p.small, weight: .medium).monospacedDigit())
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .frame(width: p.timeWidth, alignment: .trailing)
                    .padding(.trailing, numbers.timeInset + numbers.gutter)
                Group {
                    if let pick = item.pick {
                        EndgameSentenceView(
                            pick: pick, people: people, size: sentence, ink: ink,
                            deckSize: EndgameType.deck(of: sentence / p.type) * p.type)
                    } else {
                        Text(verbatim: Copy.endgame.log.finished)
                            .font(.system(size: sentence, weight: .semibold))
                            .tracking(EndgameType.tracking(sentence))
                    }
                }
                .frame(width: p.column, alignment: .leading)
            }
            .padding(.vertical, sentence * 0.45)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
            .foregroundStyle(ink)
            .opacity(chosen ? 1 : numbers.quiet)
            .animation(.easeOut(duration: 0.14), value: chosen)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: item.spoken))
        .accessibilityAddTraits(chosen ? .isSelected : [])
        .accessibilityActions {
            ForEach(item.actions, id: \.clue) { action in
                Button {
                    openClue(action.clue)
                } label: {
                    Text(verbatim: action.name)
                }
            }
        }
    }

    // MARK: - The transport

    /// The room's bar: the react circle, and the transport holding the steps in place of play,
    /// or Story's play and tape while a word is open. A held step repeats. It keeps its size at
    /// any text size and offers the large content viewer.
    private func dockView(scene: StoryScene?, parts: EndgameStoryParts?) -> some View {
        let d = dock
        let faces = EndgameDock.faces(wordOpen: scene != nil, closing: false, steps: true)
        let remote = remote.flatMap { $0.face == .hidden ? nil : $0 }
        return EndgameDockView(
            dock: d, react: reactions.map { glassHandle($0) }, ground: ground, still: still,
            faces: faces, divided: faces != .story && remote?.face == .out
        ) {
            if faces == .story, let scene, let parts {
                StoryTransport(
                    scene: scene, actions: storyActions(parts),
                    faces: EndgameDock.StoryFaces(width: d.transport.width, height: d.bar.height))
                    .transition(.opacity)
            } else if let remote {
                RoomRemoteTransport(
                    remote: remote, ground: ground, people: people, size: d.transport.size,
                    still: true,
                    pressAt: { point in
                        let f = remoteSteps(width: d.transport.width)
                        if f.previous.contains(point) { step(-1) } else if f.next.contains(point) { step(1) }
                    }
                ) {
                    remoteStepsView(remote, width: d.transport.width)
                }
                .transition(.opacity)
            } else {
                steps(width: d.transport.width).transition(.opacity)
            }
        }
    }

    /// With a TV paired the TV's slot leads, where Paper's speed sits, and the steps share the
    /// rest.
    private func remoteSteps(width: CGFloat) -> (tv: CGRect, rule: CGFloat, previous: CGRect, next: CGRect) {
        let paper = EndgameDock.PaperFaces(width: width, height: numbers.transport)
        let rest = EndgameDock.StepFaces(width: max(0, width - paper.rule - 1), height: numbers.transport)
        let x = paper.rule + 1
        return (paper.speed, paper.rule, rest.previous.offsetBy(dx: x, dy: 0), rest.next.offsetBy(dx: x, dy: 0))
    }

    private func remoteStepsView(_ remote: RoomFollower, width: CGFloat) -> some View {
        let f = remoteSteps(width: width)
        return ZStack(alignment: .topLeading) {
            Color.clear
            RoomTVSlot(remote: remote, ink: ink)
                .frame(width: f.tv.width, height: f.tv.height)
                .position(x: f.tv.midX, y: f.tv.midY)
            Rectangle().fill(ink.opacity(0.14)).frame(width: 1, height: 22)
                .position(x: f.rule + 0.5, y: f.tv.midY)
                .accessibilityHidden(true)
            stepButton(-1, frame: f.previous)
            stepButton(1, frame: f.next)
        }
        .foregroundStyle(ink)
    }

    private func steps(width: CGFloat) -> some View {
        let f = EndgameDock.StepFaces(width: width, height: numbers.transport)
        return ZStack(alignment: .topLeading) {
            Color.clear
            stepButton(-1, frame: f.previous)
            Rectangle().fill(ink.opacity(0.14)).frame(width: 1, height: 22)
                .position(x: f.rule, y: f.previous.midY)
                .accessibilityHidden(true)
            stepButton(1, frame: f.next)
        }
        .foregroundStyle(ink)
    }

    // MARK: - Reactions (EndgameReactions.swift)

    /// The square a reaction lands on now: the open word, the chosen moment's squares, the
    /// moment's word, the room's cursor. Nothing plays here, so no press opens the fan.
    private func reactTarget(_ key: EndgameReactionKey) -> Int {
        let line = chosen ?? list.end
        let picked = list.items.first { $0.id == line }?.pick?.pick.cells ?? []
        let moment = model.log == nil ? [] : EndgameReactionTarget.momentWord(model.rows, line: line)
        return EndgameReactionTarget.cell(
            pressed: nil, storyWord: detail?.word.cells, storyFrom: detail?.cell, lit: picked,
            moment: moment, cursor: key.cursor)
    }

    private func reactDriver(_ key: EndgameReactionKey) -> EndgameReactDriver {
        EndgameReactDriver(key: key, still: still, cols: model.puzzle.cols) { reactTarget(key) }
    }

    private func glassHandle(_ key: EndgameReactionKey) -> EndgameReactHandle {
        let driver = reactDriver(key)
        return driver.handle(open: driver.fan.isOpen)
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

    // MARK: - Frames

    /// The log's place for a list row: its row's moment, or the end where there is no log.
    private func index(for id: Int) -> Int {
        guard let log = model.log, let player = model.player else { return 0 }
        guard player.rows.indices.contains(id) else { return log.count }
        return log.indexAt(player.positions[id])
    }

    private func frame(
        at t: TimeInterval, chosen: Int, detail: WordDetailState?, parts: EndgameStoryParts?,
        light: PersonalityLight?
    ) -> (Double, StageSnapshot) {
        let index = index(for: chosen)
        if let detail, let parts {
            let step = detail.step(at: t, clock: parts.clock, count: parts.count)
            let frame = model.wordFrame(detail, parts: parts, step: step, now: t)
            return (Double(index), model.memory.take(frame))
        }
        let lit = list.items.first { $0.id == chosen }?.pick?.pick.cells ?? []
        let snapshot = model.memory.take(
            StageFrame(
                paints: model.board(atIndex: index), lit: lit, strong: false,
                dots: chosen == list.end ? model.dots : [], instant: false, flashes: [], now: t,
                light: light))
        return (Double(index), snapshot)
    }

    private func placed(_ pos: Double) -> String? {
        guard let log = model.log else { return nil }
        return Copy.endgame.play.placed(placed: log.placed[log.indexAt(pos)], total: model.placedTotal)
    }

    // MARK: - Intents

    private func run(_ action: EndgameCommand.Action) {
        switch action {
        case .step(let d): step(d)
        case .land(let row): choose(row)
        // As the matching tap would.
        case .openWord(let cell): openWord(cell: cell)
        case .closeWord: close()
        // The room's clue list (18.5.4): the word a clue names.
        case .openClue(let clue): openClue(clue)
        // Nothing travels here: a held swipe or pull moves nothing.
        case .toggle, .hold, .freeze, .touchPage, .dragPage, .swipeWord, .pullWord, .letGoWord: break
        case .closeStory: close()
        // The key held in the glass, the finger over a slot. No press opens a fan here.
        case .react(let cell, let slot):
            guard cell == nil, let key = reactions else { return }
            reactDriver(key).began()
            reactDriver(key).moved(slot)
        case .holdWord(let step):
            guard var d = detail else { return }
            d.hold(step)
            detail = d
            wake()
        // The list is the Reduce Motion form: the tap lands on the go's end.
        case .tapRow(let row): tapRow(row, instant: true)
        case .toggleWord: toggleWord()
        // The remote's switch: the surface's (EndgameSurface).
        case .watching, .playTitles, .playMoment: break
        case .showOnTV: if let d = detail { remote?.show(d.word.clue) }
        case .closeOnTV: remote?.closeShown()
        }
    }

    private func wake() {
        awake = true
        awakeToken += 1
        let token = awakeToken
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(320))
            if token == awakeToken { awake = false }
        }
    }

    /// A moment chosen: a row tapped (`stepped` false) or a step. With the keystrokes the list's
    /// ids are the log's rows, and the player, unseen here, stands on the one chosen so its handle
    /// says where the person is.
    private func choose(_ id: Int, stepped: Bool = false) {
        chosen = id
        if let player = model.player {
            if stepped {
                player.step(to: id, at: now, travel: false)
            } else {
                player.browse(to: id, at: now, travel: false)
            }
        }
        wake()
        // Said politely, as a step is in the play.
        if let item = list.items.first(where: { $0.id == id }) { announce(item.spoken) }
    }

    private func step(_ direction: Int) {
        guard let next = list.step(from: chosen, by: direction) else { return }
        choose(next, stepped: true)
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

    /// A clear tap on the board opens a word (section 2.7); a press does nothing.
    private var boardTap: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                // The other finger has come down, and the two of them have the board.
                if around?.model.isShown == true { return }
                if press?.origin != value.startLocation {
                    press = (now, value.startLocation)
                    // A standing fan yields to a touch on the board, which still lands.
                    if let key = reactions { reactDriver(key).tapAway() }
                }
            }
            .onEnded { value in
                defer { press = nil }
                guard let press else { return }
                let travel = hypot(value.translation.width, value.translation.height)
                guard EndgameTouch.isTap(distance: travel, duration: now - press.at) else { return }
                guard
                    let cell = camera.cell(
                        at: value.location, rows: model.puzzle.rows, cols: model.puzzle.cols)
                else { return }
                openWord(cell: cell)
            }
    }

    /// A word opens from the board where there are keystrokes, by the board-tap rule with the
    /// chosen moment as the line, at rest on its last step. A person without the keystrokes has
    /// no word view.
    private func openWord(cell: Int) {
        let rows = model.rows
        guard model.log != nil,
            let word = model.word(
                at: cell, line: chosen.flatMap { rows.indices.contains($0) ? rows[$0] : nil },
                open: detail)
        else { return }
        show(word, cell: cell)
    }

    /// A word by its clue: a screen reader's named action on a row, or the room's clue list. A
    /// person without the keystrokes has no word view.
    private func openClue(_ clue: EndgameClue) {
        guard model.log != nil, let word = EndgameClueList.word(clue, in: model.words) else { return }
        show(word, cell: nil)
    }

    private func show(_ word: EndgameWord, cell: Int?, direction: Int = 1) {
        guard let parts = model.story(word) else { return }
        var d = WordDetailState(
            opening: word, resumePlay: false, cell: cell, at: now, direction: direction)
        d.rest(count: parts.count)
        // Another word taking the view is no new peek.
        if detail == nil { model.player?.peek(open: true) }
        detail = d
        wake()
    }

    private func storyActions(_ parts: EndgameStoryParts) -> StoryActions {
        StoryActions(
            back: { close() },
            toggle: toggleWord,
            hold: { step, head, underFinger in
                guard var d = detail else { return }
                d.hold(step, head: head, underFinger: underFinger)
                detail = d
                wake()
            },
            tap: { row, instant in tapRow(row, instant: instant) },
            move: { delta in
                guard let d = detail, let word = model.word(after: d.word, by: delta) else { return }
                // Up on the TV, the new word goes up in this one's place (RoomFollower.turned).
                if let remote, remote.face != .hidden { remote.turned(from: d.word.clue, to: word.clue) }
                SolveHaptics.shared.play(.travelTick)
                withAnimation(.easeOut(duration: 0.22)) { show(word, cell: nil, direction: delta) }
            })
    }

    /// Story's play button: pause where the replay stands, or play on from the playhead.
    private func toggleWord() {
        guard var d = detail, let parts = model.story(d.word) else { return }
        if d.running {
            d.hold(d.step(at: now, clock: parts.clock, count: parts.count))
        } else {
            d.play(
                count: parts.count, at: now, rate: model.player?.chosenSpeed ?? EndgameSpeed.standard)
            model.memory.detailStep = d.run?.from ?? 0
        }
        detail = d
        wake()
    }

    /// A row tapped in Story: Story here is still, so this lands on the go's end.
    private func tapRow(_ row: Int, instant: Bool) {
        guard var d = detail, let parts = model.story(d.word), parts.rows.rows.indices.contains(row)
        else { return }
        let go = EndgameRowReplay(row: parts.rows.rows[row], clock: parts.clock)
        let rate = model.player?.chosenSpeed ?? EndgameSpeed.standard
        if d.tap(go, instant: instant, at: now, rate: rate) == .play { model.memory.detailStep = go.from }
        detail = d
        wake()
    }

    /// The fold's play key: the room plays on from where it rests, which takes the word down; the
    /// word closes here and the list follows the room.
    private func playFromFold() {
        close()
        guard let player = model.player else { return }
        if player.isPlaying { player.pause(at: now) }
        player.toggle(at: now)
        wake()
    }

    /// Back: the word closes and its square goes with it, so tap, Back, tap opens it again.
    private func close() {
        if detail != nil { model.player?.peek(open: false) }
        detail = nil
        wake()
    }
}

/// A scrolling page's top edge: clean at rest, and once it scrolls its rows fade out on an eased
/// curve before they reach what is pinned above, so no row's edge shows under it. Its bottom
/// fades under the glass.
struct PageFade: ViewModifier {
    /// The top fade's height, and the bottom's.
    let height: CGFloat
    /// A band at the very top that is wholly clear once the page scrolls, so nothing scrolled
    /// shows right under what is pinned there, even half faded.
    var clear: CGFloat = 0
    /// The top fade stays near clear for longer before it comes up, so a scrolled row barely
    /// shows until it is well clear of what is pinned above.
    var steep = false
    var bottom: CGFloat = 30
    /// A band at the very bottom that is wholly clear, the bottom fade coming down to nothing
    /// over it, so whatever the page holds past its floor never shows half cut there (Story's
    /// floor under the tape's stamp, EndgameStoryHead.floorBand).
    var floor: CGFloat = 0
    var onScroll: ((CGFloat) -> Void)? = nil
    @State private var scrolled: CGFloat = 0

    func body(content: Content) -> some View {
        // The app's floor is iOS 18, which reads the scroll; the package's macOS test host may not.
        if #available(iOS 18, macOS 15, *) {
            masked(
                content.onScrollGeometryChange(for: CGFloat.self) { g in
                    g.contentOffset.y + g.contentInsets.top
                } action: { _, y in
                    scrolled = y
                    onScroll?(y)
                })
        } else {
            masked(content)
        }
    }

    private func masked(_ content: some View) -> some View {
        content
            .mask {
                VStack(spacing: 0) {
                    Color.black.opacity(1 - min(1, max(0, scrolled / max(1, clear))))
                        .frame(height: clear)
                    LinearGradient(
                        stops: Self.eased(floor: 1 - min(1, max(0, scrolled / height)), steep: steep),
                        startPoint: .top, endPoint: .bottom
                    )
                    .frame(height: height)
                    Color.black
                    if floor > 0 {
                        LinearGradient(stops: Self.floorStops(), startPoint: .top, endPoint: .bottom)
                            .frame(height: bottom)
                        Color.clear.frame(height: floor)
                    } else {
                        LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom)
                            .frame(height: bottom)
                    }
                }
            }
    }

    /// The fade down to a clear floor: whole at its top to nothing at its foot, eased at both
    /// ends, so near the floor it is already almost clear.
    static func floorOpacity(at x: Double) -> Double {
        let x = min(1, max(0, x))
        return 1 - x * x * (3 - 2 * x)
    }

    static func floorStops() -> [Gradient.Stop] {
        (0...8).map { i in
            let x = Double(i) / 8
            return Gradient.Stop(color: .black.opacity(floorOpacity(at: x)), location: x)
        }
    }

    /// Black from `floor` at the top to whole at the bottom, eased at both ends; `steep` squares
    /// the curve, so it holds near clear for longer.
    static func eased(floor: CGFloat, steep: Bool = false) -> [Gradient.Stop] {
        (0...8).map { i in
            let x = Double(i) / 8
            let s = x * x * (3 - 2 * x)
            let e = steep ? s * s : s
            return Gradient.Stop(color: .black.opacity(Double(floor) + (1 - Double(floor)) * e), location: x)
        }
    }
}
