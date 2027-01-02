// A room that is solved while this phone watches, whole, in a window of a phone's size: its last letter, its two reads
// and its ending's answer each come when the test says so. No network and no app.

#if canImport(AppKit)
    import AppKit
    import CrossyCrews
    import CrossyFinishSound
    import CrossyParty
    import CrossyProtocol
    import CrossyStage
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class LiveFinishRig {
        /// Something the server says once the test lets it.
        actor Gate {
            private var isOpen = false
            private var waiting: [CheckedContinuation<Void, Never>] = []
            func open() {
                isOpen = true
                waiting.forEach { $0.resume() }
                waiting = []
            }
            func pass() async {
                if !isOpen { await withCheckedContinuation { waiting.append($0) } }
            }
        }

        /// How often the finish's piece has been played.
        private final class Speaker: FinishPlaying {
            var plays = 0
            func ready() {}
            func wake() {}
            func rest() {}
            func play(_ puzzle: FinishGrid, loud: Float, within: Double) { plays += 1 }
            func stop() {}
            func make(_ show: StageShow) {}
            func play(_ show: StageShow, from: TimeInterval, began: @escaping @MainActor @Sendable () -> Void) {}
            func end(rings: Bool) {}
        }
        private let speaker = Speaker()
        /// How often the finish was heard, and how often it was felt.
        var plays: Int { speaker.plays }
        private(set) var thuds = 0

        private final class Link: PartyLink {
            let screens: Int
            init(screens: Int) { self.screens = screens }
            func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void {
                listener(.snapshot(playback: nil, screens: screens))
                return {}
            }
            func send(_ message: MovePlaybackMessage) {}
        }

        let fixture = EndgameFixtures.room("five")
        let store = GameStore()
        private let chrome = RoomChromeModel()
        /// The rows of what the crews are offered stand on the page.
        var hasOffer: Bool { chrome.endgamePage.hasNext }
        let reads = Gate()
        let answer = Gate()
        /// Who was right first, where the room asks for it.
        let analysis = Gate()
        private(set) var readsGiven = 0
        /// When the last letter landed, by the server.
        private var finishedAt: String?
        /// How often each of the finish's answers has been asked for.
        private(set) var asked = (log: 0, picks: 0, analysis: 0, ending: 0)
        /// The titles as the room's clue list would have them, and whether their ceremony holds the room.
        private(set) var credits: EndgameTitlesReveal.Credits?
        private(set) var hasCeremony = false
        private(set) var ceremonies = 0
        /// The bisque that covers the board from the last letter has fired, and has let go of it.
        private(set) var isFired = false
        private let window: NSWindow
        private var host: NSView
        /// The room as somebody comes into it: another screen each time, on the same store.
        private let room: @MainActor () -> NSView

        /// `hasEnding`: the room is asked what its puzzle ends with, as a room of the app is. It ends with nothing.
        /// `hasAnalysis`: it asks who was right first, too.
        /// `crews`: the reader's, and the one the room is of.
        /// `late`: how long its ending is waited for, in ms. `screens`: TVs in the room. `isStill`: less motion.
        /// `hasPage`: it finishes on the finished page, and not on its board alone. `hasLog`: the log is theirs to see.
        /// `hasTitles`: the room earned some, which are given at its finish.
        /// `isSaidToBeOver`: what led into the room said that it is solved, before `welcome`, which says that it is not.
        init(
            hasEnding: Bool, hasAnalysis: Bool = false, crews: (CrewsModel, RoomCrew)? = nil, isSaidToBeOver: Bool = false,
            late: Double = 60_000, screens: Int = 0, isStill: Bool = false, hasPage: Bool = true, hasLog: Bool = true,
            hasTitles: Bool = true, isNight: Bool = false
        ) {
            let phone = FinishedRoomRig.Phone.proMax
            FinishSound.speaker = { [speaker] in speaker }
            let (reads, answer, analysis, store, fixture, chrome) = (reads, answer, analysis, store, fixture, chrome)
            let owners = Dictionary(
                fixture.keystrokes.events.filter(\.first).map { ($0.cell, $0.userId) }, uniquingKeysWith: { a, _ in a })
            let keystrokes = FinishedRoomRig.json(fixture.keystrokes)
            let picks = FinishedRoomRig.json(
                fixture.picks, titles: hasTitles ? fixture.titles : [], people: fixture.personalities)
            var given: @MainActor () -> Void = {}
            var asks: @MainActor (WritableKeyPath<(log: Int, picks: Int, analysis: Int, ending: Int), Int>) -> Void = { _ in }
            if isSaidToBeOver {
                // Everybody's name and colour with it, as the first answer has them.
                store.seedRoster(FinishedRoomRig.welcome(fixture, here: 0).board.participants)
                chrome.me = fixture.members.first?.userId
                store.seed(.completed(at: FinishedRoomRig.completedAt))
            } else {
                store.receive(.welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: false)))
            }
            let box = Box()
            let link = Link(screens: screens)
            room = {
                let room = SolveScreen(
                    store: store, puzzle: fixture.puzzle, clues: OpeningRoomRig.clues(fixture), roomName: fixture.name,
                    chrome: chrome,
                    fetchAnalysis: hasAnalysis
                        ? {
                            await MainActor.run { asks(\.analysis) }
                            await analysis.pass()
                            return RoomAnalysis(owners: owners)
                        } : nil,
                    endgame: !hasPage ? nil : EndgameSource(
                        keystrokes: {
                            await MainActor.run { asks(\.log) }
                            await reads.pass()
                            return hasLog ? .ok(keystrokes) : .forbidden
                        },
                        picks: {
                            await MainActor.run { asks(\.picks) }
                            await reads.pass()
                            await MainActor.run { given() }
                            return .ok(picks)
                        })
                )
                .environment(
                    \.roomEnding,
                    hasEnding
                        ? PuzzleEnding(
                            source: .init(
                                ask: {
                                    await MainActor.run { asks(\.ending) }
                                    await answer.pass()
                                    return nil
                                }, read: { _ in nil }),
                            timing: .init(late: late, giveUp: 60_000))
                        : nil
                )
                .environment(
                    \.crewFinish,
                    crews.map { crews, crew in
                        CrewFinishRoom(
                            crews: crews, gameId: "g", title: "Tuesday Mini", room: CrewRoom(crew: crew), onNext: { _ in },
                            onCrew: { _ in })
                    }
                )
                .environment(\._accessibilityReduceMotion, isStill)
                .environment(\.roomParty, screens > 0 ? RoomParty(link: link, me: fixture.members.first?.userId) : nil)
                .environment(\.scenePhase, .active)
                .environment(\.colorScheme, isNight ? .dark : .light)
                .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: phone.safe.top) }
                .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: phone.safe.bottom) }
                .frame(width: phone.size.width, height: phone.size.height)
                let host = NSHostingView(
                    rootView:
                        room
                        .onPreferenceChange(EndgameTitlesCreditsKey.self) { said in MainActor.assumeIsolated { box.credits(said) } }
                        .onPreferenceChange(RoomCeremonyHoldKey.self) { held in MainActor.assumeIsolated { box.ceremony(held) } }
                        .onPreferenceChange(EndgameKilnReleasedKey.self) { fired in MainActor.assumeIsolated { box.fired(fired) } })
                host.frame = CGRect(origin: .zero, size: phone.size)
                return host
            }
            host = room()
            window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: isNight ? .darkAqua : .aqua)
            window.contentView = host
            given = { [weak self] in self?.readsGiven += 1 }
            asks = { [weak self] in self?.asked[keyPath: $0] += 1 }
            box.credits = { [weak self] in self?.credits = $0 }
            box.ceremony = { [weak self] held in
                if held { self?.ceremonies += 1 }
                self?.hasCeremony = held
            }
            box.fired = { [weak self] in self?.isFired = $0 }
            SolveHaptics.told = { [weak self] in if $0 == .completion { self?.thuds += 1 } }
        }

        @MainActor private final class Box {
            var credits: (EndgameTitlesReveal.Credits?) -> Void = { _ in }
            var ceremony: (Bool) -> Void = { _ in }
            var fired: (Bool) -> Void = { _ in }
        }

        func close() {
            window.contentView = nil
            FinishSound.speaker = { nil }
            SolveHaptics.told = nil
        }

        /// They leave the room, and come back to it.
        func comesBack() {
            window.contentView = nil
            (credits, hasCeremony) = (nil, false)
            host = room()
            window.contentView = host
        }

        /// The socket's first word: the room is being solved, and its last letter is to come.
        func welcome(isFinished: Bool = false) {
            let at = finishedAt ?? FinishedRoomRig.completedAt
            store.receive(.welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: isFinished, at: at)))
        }

        /// The last letter lands, and with it the game is completed.
        func finish() {
            guard let last = fixture.keystrokes.events.last, let letter = fixture.letters[last.cell] else { return }
            let at = Date().ISO8601Format(.init(includingFractionalSeconds: true))
            finishedAt = at
            store.receive(
                .cellSet(
                    CellSetMessage(
                        seq: store.seq + 1, cell: last.cell, value: letter, by: last.userId, commandId: "last", at: at)))
            store.receive(
                .gameCompleted(
                    GameCompletedMessage(
                        seq: store.seq + 1, at: at,
                        stats: Stats(solveTimeSeconds: 60, totalEvents: 1, participantCount: 5, checkCount: 0))))
        }

        /// Two things said so close together that the room hears both before it is drawn again: this thread is busy
        /// while they come, as a phone's is.
        func together(_ one: @escaping @Sendable () async -> Void, and other: @escaping @Sendable () async -> Void) {
            let said = DispatchGroup()
            for say in [one, other] {
                said.enter()
                Task.detached {
                    await say()
                    said.leave()
                }
            }
            said.wait()
            // What waited for them is on its way to this thread, and has nothing else to do.
            Thread.sleep(forTimeInterval: 0.2)
        }

        // MARK: What is on the screen

        private var board: CGRect {
            SolveLayout.make(
                screen: FinishedRoomRig.Phone.proMax.size, safeArea: FinishedRoomRig.Phone.proMax.safe,
                textSize: SlotTextSize(.large)
            ).boardFrame(rows: fixture.puzzle.rows, cols: fixture.puzzle.cols)
        }

        /// The whole screen, `scale` pixels to a point.
        func still(scale: CGFloat = 1) -> NSBitmapImageRep {
            let size = FinishedRoomRig.Phone.proMax.size
            let image = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale), bitsPerSample: 8,
                samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0,
                bitsPerPixel: 0)!
            image.size = size
            host.cacheDisplay(in: host.bounds, to: image)
            return image
        }

        private func picture() -> (_ x: CGFloat, _ y: CGFloat) -> [Int] {
            let image = still()
            return { x, y in
                guard let data = image.bitmapData else { return [0, 0, 0] }
                let at = data + Int(y) * image.bytesPerRow + Int(x) * image.bitsPerPixel / 8
                return (0..<3).map { Int(at[$0]) }
            }
        }

        /// A square as it is on the screen: how much of it is black, how much as light as an eye, and its mean light,
        /// each of 0 to 1.
        struct Square {
            var dark = 0.0
            var light = 0.0
            var mean = 0.0
            /// A black square with its eyes open.
            var hasEyes: Bool { dark > 0.45 && light > 0.04 }
        }

        func square(_ cell: Int) -> Square {
            let (pixel, board) = (picture(), board)
            let side = board.width / CGFloat(fixture.puzzle.cols)
            let area = CGRect(
                x: board.minX + CGFloat(cell % fixture.puzzle.cols) * side,
                y: board.minY + CGFloat(cell / fixture.puzzle.cols) * side, width: side, height: side
            ).insetBy(dx: 3, dy: 3)
            var (found, count) = (Square(), 0.0)
            for y in stride(from: area.minY, to: area.maxY, by: 1) {
                for x in stride(from: area.minX, to: area.maxX, by: 1) {
                    let light = Double(pixel(x, y).reduce(0, +)) / 765
                    found.mean += light
                    if light < 0.2 { found.dark += 1 } else if light > 0.72 { found.light += 1 }
                    count += 1
                }
            }
            return Square(dark: found.dark / count, light: found.light / count, mean: found.mean / count)
        }

        /// The black square beside the last letter.
        var beside: Int? {
            fixture.keystrokes.events.last.flatMap {
                FinishWakeChooser.block(cols: fixture.puzzle.cols, blocks: fixture.puzzle.blocks, beside: $0.cell)
            }
        }

        /// How many squares have a colour under their letter.
        func tinted() -> Int {
            let (pixel, board) = (picture(), board)
            let paper = GridGround.studio.tokens.cell
            let plain = [paper.red, paper.green, paper.blue].map { Int($0) }
            let side = board.width / CGFloat(fixture.puzzle.cols)
            return (0..<fixture.puzzle.cellCount).filter { cell in
                !fixture.puzzle.blocks.contains(cell)
                    && zip(
                        pixel(
                            board.minX + (CGFloat(cell % fixture.puzzle.cols) + 0.9) * side,
                            board.minY + (CGFloat(cell / fixture.puzzle.cols) + 0.5) * side), plain
                    ).contains { abs($0 - $1) > 12 }
            }.count
        }

        /// How much of somebody's colour falls under the board, where nothing else is while it blooms.
        func flecks() -> Int {
            let (pixel, size) = (picture(), FinishedRoomRig.Phone.proMax.size)
            return stride(from: board.maxY + 12, to: size.height - 2, by: 1).reduce(0) { sum, y in
                sum + stride(from: 2, to: size.width - 2, by: 1).filter {
                    let at = pixel($0, y)
                    return (at.max() ?? 0) - (at.min() ?? 0) > 60
                }.count
            }
        }

        func until(_ what: String, _ isSo: () -> Bool) async {
            let from = Date()
            while !isSo() {
                guard Date().timeIntervalSince(from) < 60 else { return XCTFail("never: \(what)") }
                await frame()
            }
        }

        func frame() async {
            try? await Task.sleep(for: .milliseconds(16))
            host.layoutSubtreeIfNeeded()
            host.displayIfNeeded()
        }
    }
#endif
