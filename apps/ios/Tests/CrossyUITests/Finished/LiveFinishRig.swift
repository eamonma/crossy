// A room that is solved while this phone watches, whole, in a window of a phone's size: its last letter, its two reads
// and its ending's answer each come when the test says so. No network and no app.

#if canImport(AppKit)
    import AppKit
    import CrossyCrews
    import CrossyFinishSound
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
        var plays: Int { speaker.plays }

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
        /// The bisque that covers the board from the last letter has fired, and has let go of it.
        private(set) var isFired = false
        private let window: NSWindow
        private let host: NSView

        /// `hasEnding`: the room is asked what its puzzle ends with, as a room of the app is. It ends with nothing.
        /// `hasAnalysis`: it asks who was right first, too.
        /// `crews`: the reader's, and the one the room is of.
        /// `isSaidToBeOver`: what led into the room said that it is solved, before `welcome`, which says that it is not.
        init(
            hasEnding: Bool, hasAnalysis: Bool = false, crews: (CrewsModel, RoomCrew)? = nil, isSaidToBeOver: Bool = false
        ) {
            let phone = FinishedRoomRig.Phone.proMax
            FinishSound.speaker = { [speaker] in speaker }
            let (reads, answer, analysis) = (reads, answer, analysis)
            let owners = Dictionary(
                fixture.keystrokes.events.filter(\.first).map { ($0.cell, $0.userId) }, uniquingKeysWith: { a, _ in a })
            let keystrokes = FinishedRoomRig.json(fixture.keystrokes)
            let picks = FinishedRoomRig.json(fixture.picks, titles: fixture.titles, people: fixture.personalities)
            var given: @MainActor () -> Void = {}
            var asks: @MainActor (WritableKeyPath<(log: Int, picks: Int, analysis: Int, ending: Int), Int>) -> Void = { _ in }
            if isSaidToBeOver {
                store.seed(.completed(at: FinishedRoomRig.completedAt))
            } else {
                store.receive(.welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: false)))
            }
            let room = SolveScreen(
                store: store, puzzle: fixture.puzzle, clues: OpeningRoomRig.clues(fixture), roomName: fixture.name,
                chrome: chrome,
                fetchAnalysis: hasAnalysis
                    ? {
                        await MainActor.run { asks(\.analysis) }
                        await analysis.pass()
                        return RoomAnalysis(owners: owners)
                    } : nil,
                endgame: EndgameSource(
                    keystrokes: {
                        await MainActor.run { asks(\.log) }
                        await reads.pass()
                        return .ok(keystrokes)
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
                        timing: .init(late: 60_000, giveUp: 60_000))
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
            .environment(\._accessibilityReduceMotion, false)
            .environment(\.scenePhase, .active)
            .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: phone.safe.top) }
            .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: phone.safe.bottom) }
            .frame(width: phone.size.width, height: phone.size.height)
            let box = Box()
            let host = NSHostingView(
                rootView:
                    room
                    .onPreferenceChange(EndgameTitlesCreditsKey.self) { said in MainActor.assumeIsolated { box.credits(said) } }
                    .onPreferenceChange(RoomCeremonyHoldKey.self) { held in MainActor.assumeIsolated { box.ceremony(held) } }
                    .onPreferenceChange(EndgameKilnReleasedKey.self) { fired in MainActor.assumeIsolated { box.fired(fired) } })
            host.frame = CGRect(origin: .zero, size: phone.size)
            window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.contentView = host
            self.host = host
            given = { [weak self] in self?.readsGiven += 1 }
            asks = { [weak self] in self?.asked[keyPath: $0] += 1 }
            box.credits = { [weak self] in self?.credits = $0 }
            box.ceremony = { [weak self] in self?.hasCeremony = $0 }
            box.fired = { [weak self] in self?.isFired = $0 }
        }

        @MainActor private final class Box {
            var credits: (EndgameTitlesReveal.Credits?) -> Void = { _ in }
            var ceremony: (Bool) -> Void = { _ in }
            var fired: (Bool) -> Void = { _ in }
        }

        func close() {
            window.contentView = nil
            FinishSound.speaker = { nil }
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
