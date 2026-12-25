// A waiting room as this screen knows it (PROTOCOL.md section 12e, "When to ask"): asked for every two seconds
// while its person is looking, never from behind something else, and no more once there is a game. What this
// person does shows at once, and an answer that was on its way before they did it is dropped. The twin of
// apps/web/src/slop/waitStore.ts, with the patterns and the scenes the screen plays.

import CrossyDesign
import CrossyProtocol
import CrossySlop
import Foundation
import Observation

@MainActor
@Observable
public final class SlopRoomModel {
    public enum State: Equatable {
        case loading
        /// What shows is the last there was, also while the network is away.
        case open
        /// No such waiting room, or not one this person is in.
        case gone
        case failed(SlopFailure)
    }

    public let roomId: String
    let you: String
    public private(set) var state = State.loading
    public private(set) var wait: SlopWait?
    /// The last call came to nothing. The puzzle is made by the server either way.
    private(set) var isOffline = false
    /// A press is out.
    private(set) var isBusy = false
    /// Why the last press came to nothing.
    private(set) var problem: SlopFailure?
    /// The patterns, as the board shows them.
    private(set) var played: PlayedPatterns?
    private(set) var scenes: SlopScenes?
    /// This screen has watched the ask for longer than puzzles usually take. It counts what it saw and
    /// compares no clocks, so it never says so wrongly.
    private(set) var isLong = false

    @ObservationIgnored let port: any SlopPort
    @ObservationIgnored private let lately: SlopLately
    @ObservationIgnored private let onAsked: () -> Void
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private var tag: String?
    /// Counts what this person has done here.
    @ObservationIgnored private var turn = 0
    /// The square picked and not yet kept by the server.
    @ObservationIgnored private var picked: (askId: String, start: Int)?
    @ObservationIgnored private var isSending = false
    @ObservationIgnored private var watched: (askId: String, seconds: Double) = ("", 0)

    static let every = Duration.seconds(2)

    init(
        roomId: String, you: String, port: any SlopPort, lately: SlopLately, onAsked: @escaping () -> Void = {},
        sleep: @escaping @MainActor (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    ) {
        self.roomId = roomId
        self.you = you
        self.port = port
        self.lately = lately
        self.onAsked = onAsked
        self.sleep = sleep
    }

    // MARK: What is true

    var isYours: Bool { wait?.host == you }
    var gameId: String? { wait?.gameId }
    /// What `WaitScreen` says, but that the last patterns tried are still being shown for a moment after one
    /// is final.
    var screen: WaitScreen? { wait.map { WaitScreen($0, you: you) } }
    var isSettled: Bool { screen?.stage == .pattern && played?.isSettled == true }
    var line: WaitScreen.Line {
        guard let screen else { return .finding }
        return screen.stage == .pattern && !isSettled && screen.line != .ready ? .placing : screen.line
    }
    /// There is a pattern to show, tried or final.
    var hasBoard: Bool { played?.mask != nil && !(screen?.line.isOver ?? true) }
    /// The pattern the puzzle has, once it stands on this screen.
    var pattern: SlopPattern? { isSettled ? wait?.ask.mask.map(SlopPattern.init(mask:)) : nil }
    /// The words, as far as a joke or a picture may know them: never private ones, not even for whoever typed
    /// them, since theirs may not be the only eyes on the screen, and none once there is no puzzle.
    var wordsForArt: String? {
        guard let ask = wait?.ask, !ask.wordsPrivate, screen?.line.isOver == false else { return nil }
        return ask.words
    }
    /// The colour each person will have in the room.
    var slots: [String: Int] {
        let crew = wait?.crew.map { Dictionary($0.people.map { ($0.userId, $0.slot) }, uniquingKeysWith: { a, _ in a }) } ?? [:]
        return crew.merging(RoomSlots.assign(inOrder: wait?.people.map(\.userId) ?? [], given: crew)) { mine, _ in mine }
    }
    /// The crew's table: a chair for each of its people, filled while they have the waiting room open. An empty
    /// one says only that its person is not here, never why (PROTOCOL.md section 12e).
    var chairs: [CrewChair] {
        guard let wait, let crew = wait.crew else { return [] }
        let here = Set(wait.people.filter(\.here).map(\.userId))
        return CrewChair.of(crew.people, you: you, here: nil).map { chair in
            var chair = chair
            (chair.stands, chair.note) = (here.contains(chair.id) ? .up : .back, nil)
            return chair
        }
    }
    /// The crew's people who have not been here yet.
    var toCome: [CrewPerson] {
        guard let wait, let crew = wait.crew else { return [] }
        let came = Set(wait.people.map(\.userId))
        return crew.people.filter { !came.contains($0.userId) }
    }
    var yourStart: Int? { wait?.people.first { $0.userId == you }?.start }

    // MARK: Asking the server

    /// Asks now and every two seconds, until the task it runs in ends or there is a game.
    public func keepLooking() async {
        while !Task.isCancelled, state != .gone, gameId == nil {
            await look()
            do { try await sleep(Self.every) } catch { return }
        }
    }

    public func look() async {
        guard state != .gone, gameId == nil else { return }
        let turn = turn
        let answer = await port.wait(roomId, tag: tag)
        // Whoever was looking has gone, and what a call that was cut off says means nothing.
        guard !Task.isCancelled, turn == self.turn else { return }
        switch answer {
        case .success(.wait(let wait, let tag)):
            self.tag = tag
            show(wait)
        case .success(.unchanged): isOffline = false
        case .failure(let failure): failed(failure)
        }
    }

    private func failed(_ failure: SlopFailure) {
        if failure.has(.slopNotFound) {
            state = .gone
            lately.forget(roomId, for: you)
        } else if wait == nil {
            state = .failed(failure)
        } else {
            isOffline = true
        }
    }

    private func show(_ answer: SlopWait) {
        var wait = answer
        if let picked, picked.askId == wait.ask.askId, let me = wait.people.firstIndex(where: { $0.userId == you }) {
            let was = wait.people[me]
            wait.people[me] = SlopPerson(
                userId: was.userId, name: was.name, avatarUrl: was.avatarUrl, here: was.here, start: picked.start)
        }
        let isNewAsk = self.wait?.ask.askId != wait.ask.askId
        if isNewAsk {
            played = nil
            scenes = nil
            isLong = false
        }
        self.wait = wait
        state = .open
        isOffline = false
        if played == nil { played = PlayedPatterns(wait.ask) } else { played?.hear(wait.ask) }
        keepSceneInStep()
        if wait.gameId != nil {
            lately.forget(roomId, for: you)
        } else if let token = SlopToken(link: wait.link) {
            lately.remember(SlopLatelyRoom(roomId: roomId, token: token.value, mine: wait.host == you), for: you)
        }
    }

    // MARK: What a person does

    func pick(_ cell: Int) {
        guard let wait, screen?.may.contains(.start) == true, pattern?.isOpen(cell) == true else { return }
        picked = (wait.ask.askId, cell)
        show(wait)
        Task { await sendPicked() }
    }

    /// One at a time, and the last picked is the last sent.
    private func sendPicked() async {
        guard !isSending else { return }
        isSending = true
        while let sent = picked {
            _ = await port.start(at: sent.start, in: roomId)
            if picked?.start == sent.start, picked?.askId == sent.askId { break }
        }
        isSending = false
        picked = nil
        did()
    }

    func keepWords(_ on: Bool) async {
        guard let wait else { return }
        did()
        show(wait, keeping: on)
        let answer = await port.keepWords(on, of: wait.ask.askId)
        did()
        if case .failure(let failure) = answer {
            problem = failure
            if let now = self.wait, now.ask.askId == wait.ask.askId { show(now, keeping: !on) }
        } else {
            problem = nil
        }
    }
    private func show(_ wait: SlopWait, keeping on: Bool) {
        var wait = wait
        wait.ask.wordsPrivate = on
        show(wait)
    }

    /// Stop the puzzle being made. When it was finished first, the answer has its game.
    func stop() async { await press { await self.stopped() } }
    private func stopped() async -> SlopAnswer<SlopWait> { settle(await port.stop(in: roomId)) }

    /// Another try in this waiting room, with the same words or others. The one that is running is left alone
    /// when the person has had their puzzles: stopping it would lose it and get them nothing.
    func askAgain(_ request: AskSlopRequest) async -> SlopFailure? {
        defer { onAsked() }
        if !line.isOver {
            if case .success(let asking) = await port.asking(), let full = SlopWords.full(asking) { return full }
            switch await stopped() {
            case .failure(let failure): return failure
            case .success(let wait): if wait.gameId != nil { return nil }
            }
        }
        if case .failure(let failure) = settle(await port.ask(request, in: roomId)) { return failure }
        return nil
    }

    func trySameWords() async {
        guard let ask = wait?.ask, let words = ask.words else { return }
        let request = AskSlopRequest(words: words, size: ask.size, level: ask.level, keepsWords: ask.wordsPrivate)
        isBusy = true
        problem = await askAgain(request)
        isBusy = false
    }

    private func press(_ call: () async -> SlopAnswer<SlopWait>) async {
        guard !isBusy else { return }
        isBusy = true
        problem = nil
        if case .failure(let failure) = await call() { problem = failure }
        isBusy = false
    }

    private func settle(_ answer: SlopAnswer<SlopWait>) -> SlopAnswer<SlopWait> {
        did()
        if case .success(let wait) = answer { show(wait) }
        return answer
    }

    /// The server has heard. What it says next is asked for whole.
    private func did() {
        turn += 1
        tag = nil
    }

    // MARK: What the screen plays

    /// The next pattern, at the screen's own pace.
    func showNextPattern() {
        guard played?.hasNext == true else { return }
        played?.step()
        keepSceneInStep()
    }
    /// Straight to the pattern that is final.
    func showLastPattern() {
        played?.finish()
        keepSceneInStep()
    }
    /// One more joke.
    func nextScene() {
        guard line != .ready, !line.isOver else { return }
        scenes?.next(SlopSuit(line))
    }
    /// This much more of the wait has been watched.
    func watched(seconds: Double) {
        guard let ask = wait?.ask, let usual = ask.usuallySeconds else { return }
        if watched.askId != ask.askId { watched = (ask.askId, 0) }
        watched.seconds += seconds
        if watched.seconds > usual * 1.25, !line.isOver, line != .ready { isLong = true }
    }

    private func keepSceneInStep() {
        let suit = SlopSuit(line)
        if scenes == nil { scenes = SlopScenes(suit) } else if scenes?.now.step != suit { scenes?.next(suit) }
        if line.isOver || line == .ready { isLong = false }
    }
}
