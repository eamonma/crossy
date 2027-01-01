// When a solved puzzle's ending is shown on this phone, and what the finish waits for (PROTOCOL.md section 12,
// "Showing an ending"). One of these to a room. It asks once, when the game is over, and never before (INV-6):
//
//   saw the last letter   the finish waits. The letters settle, the ending plays once, and the finish goes on. No
//                         ending, and it goes on at once. What is not ready `late` after the letter is not waited for,
//                         and the finish goes on without it.
//   opened afterwards     nothing by itself, and no picture is fetched.
//   replay                once more from its first moment, over the finished board, which then comes back.
//
// Less motion: the last moment alone, held a while. Plain grid: nothing is shown. The twin of
// apps/web/src/art/ending/show.ts. Nothing is drawn here: EndingStage does.

import CoreGraphics
import CrossyBoards
import CrossyCopy
import CrossyProtocol
import CrossyStage
import Foundation
import Observation

@MainActor
@Observable
public final class PuzzleEnding {
    /// How it reads the room.
    public struct Source: Sendable {
        /// `GET /games/{id}/ending`: nil where the room says there is none, and an error where it did not say.
        let ask: @Sendable () async throws -> Data?
        /// `GET /games/{id}/pictures/{hash}`.
        let read: BoardPictures.Read

        public init(ask: @escaping @Sendable () async throws -> Data?, read: @escaping BoardPictures.Read) {
            self.ask = ask
            self.read = read
        }
    }

    /// In ms.
    struct Timing: Sendable {
        /// The last letter is seen before anything moves.
        var settle = 450.0
        /// How long after the last letter it may take before the finish goes on without it.
        var late = 1500.0
        var retry = 700.0
        /// One that is asked for again is drawn once, unseen, before it begins. The first time it is while it settles.
        var drawn = 90.0
        /// A question that takes longer than this is not answered.
        var giveUp = 20_000.0
        static let tries = 3
    }

    /// It is on the board.
    struct Play: Equatable {
        /// On the reference clock.
        let startedAt: TimeInterval
        /// Somebody asked for it again.
        let again: Bool
        /// Its last moment and nothing before it, for somebody who asked for less motion.
        let isStill: Bool
    }

    /// It was told that the game is completed.
    private(set) var hasBegun = false
    private(set) var play: Play?
    /// When the finish went on, on the reference clock, or nil while it waits.
    private(set) var over: TimeInterval?
    /// How long after the last letter, in ms, the whole ending is over on a screen that skips nothing: 0 for none, nil
    /// until it is known.
    private(set) var span: Double?
    /// It can be asked for again.
    var replays: Bool { isKnown && !isPlain && !(isOpened && parts.isEmpty) }
    /// All that plays, the lowest first. None until it was fetched.
    private(set) var parts: [any EndingPart] = []
    /// The same where it is a show.
    var show: StageShow? { (parts.first as? ShowPart)?.show }
    /// Counts up as each play of it is made ready, which is a little before it begins.
    private(set) var turn = 0
    /// Its first moment can be drawn, and it has not begun. Whatever a screen takes long over the first time it does now.
    private(set) var isReady = false
    private var isKnown = false
    private var isOpened = false
    private var isPlain = false
    private var landedAt: TimeInterval?

    /// The finish waits now, for the ending or to be told that there is none.
    var holds: Bool { landedAt != nil && over == nil }

    @ObservationIgnored private var lessMotion = false
    @ObservationIgnored private var ground = GridGround.studio
    @ObservationIgnored private var withTV = false
    @ObservationIgnored private var isAsked = false
    @ObservationIgnored private var board: (puzzle: GridPuzzle, letters: [Int: String], points: CGFloat)?
    @ObservationIgnored private var answer = EndingAnswer.none
    @ObservationIgnored private var opening: Task<Void, Never>?
    /// What ends the play that is on.
    @ObservationIgnored private var ends: Task<Void, Never>?
    @ObservationIgnored private let source: Source
    @ObservationIgnored private let timing: Timing

    public convenience init(source: Source) { self.init(source: source, timing: Timing()) }
    init(source: Source, timing: Timing) {
        self.source = source
        self.timing = timing
    }

    private static var now: TimeInterval { Date().timeIntervalSinceReferenceDate }

    /// The game is completed. `landedAt` is when this phone saw the last letter land, or nil for one that did not.
    /// `withTV`: a TV in the room plays the ending too. `points` are the screen's own to a square.
    func begin(
        landedAt: TimeInterval?, withTV: Bool, puzzle: GridPuzzle, letters: [Int: String], points: CGFloat
    ) {
        guard !hasBegun else { return }
        hasBegun = true
        (self.landedAt, self.withTV, board) = (landedAt, withTV, (puzzle, letters, points))
        if landedAt != nil {
            if isPlain { release(at: landedAt) }
            after(timing.late) { $0.play == nil ? $0.release() : () }
        }
        Task {
            answer = await ask()
            if answer.isNone { return none() }
            isKnown = true
            if landedAt != nil { await load() }
        }
    }

    /// What this person asked for.
    func want(plain: Bool, lessMotion: Bool, on ground: GridGround) {
        self.ground = ground
        let was = (isPlain, self.lessMotion)
        if isPlain != plain { isPlain = plain }
        self.lessMotion = lessMotion
        if plain, !was.0 {
            stop()
            release()
        } else if lessMotion != was.1, play != nil {
            skip()
        }
    }

    /// To the finish, or out of a replay.
    func skip() {
        guard play != nil else { return }
        stop()
        release()
    }

    func replay() {
        guard replays, play == nil, !isAsked else { return }
        isAsked = true
        Task {
            await open()
            await ready()
            try? await Task.sleep(for: .milliseconds(timing.drawn))
            isAsked = false
            if replays, play == nil { start(again: true) } else { isReady = false }
        }
    }

    /// The board has gone from its finish, so a replay over it is over.
    func aside() {
        if play?.again == true { skip() }
    }

    /// The room is left.
    func close() {
        stop()
        release()
        parts.forEach { $0.close() }
    }

    /// When the titles of a finish that fired at `firedAt` count from. On a phone alone they follow what it played, or
    /// skipped. In a room with a TV every phone counts from when the whole ending is over there, so none says a title
    /// before the TV does.
    func titlesCount(from firedAt: TimeInterval) -> TimeInterval {
        guard withTV, let landedAt, let span else { return firedAt }
        return landedAt + span / 1000
    }

    /// What is said of it, once, to whoever cannot see it.
    var words: String {
        var said: [String] = []
        for one in parts.flatMap(\.words) {
            let words = one ?? Copy.solve.ending.picture
            if !said.contains(words) { said.append(words) }
        }
        return said.joined(separator: " ")
    }

    // MARK: - The finish

    private func release(at: TimeInterval? = nil) {
        if holds { over = at ?? Self.now }
    }
    private func none() {
        span = 0
        // As if it had never waited: everything that counts from the last letter still does.
        release(at: landedAt)
    }

    // MARK: - Asked for

    private func ask() async -> EndingAnswer {
        for turn in 1...Timing.tries {
            if let body = await Self.inTime(timing.giveUp, { [source] in try await source.ask() }) {
                // It says so once and for all: the game was completed before anybody was told that it was.
                return body.map(EndingAnswer.init) ?? .none
            }
            if turn < Timing.tries { try? await Task.sleep(for: .milliseconds(timing.retry)) }
        }
        return .none
    }

    /// What comes of it, or nil once it failed or has taken too long.
    nonisolated private static func inTime<Value: Sendable>(
        _ ms: Double, _ body: @escaping @Sendable () async throws -> Value
    ) async -> Value? {
        await withTaskGroup(of: Value?.self) { group in
            group.addTask { try? await body() }
            group.addTask {
                try? await Task.sleep(for: .milliseconds(ms))
                return nil
            }
            defer { group.cancelAll() }
            return await group.next() ?? nil
        }
    }

    /// What the finish of a phone that saw the last letter waits for.
    private func load() async {
        if isPlain {
            release()
            guard withTV else { return span = 0 }
        }
        await open()
        guard waits, !parts.isEmpty else { return }
        await ready()
        let early = (landedAt ?? 0) + timing.settle / 1000 - Self.now
        if early > 0 { try? await Task.sleep(for: .seconds(early)) }
        if waits { start(again: false) } else if play == nil { isReady = false }
    }
    private var waits: Bool { holds && !isPlain && !isAsked }

    /// What it is made of, fetched once.
    private func open() async {
        if opening == nil {
            opening = Task {
                guard let board else { return }
                let (answer, read) = (answer, source.read)
                let parts = await Self.open(
                    answer, on: board.puzzle, letters: board.letters, points: board.points, read: read)
                self.parts = parts
                isOpened = true
                if parts.isEmpty { return none() }
                span = timing.late + length + tail(moves: length > 0, again: false)
            }
        }
        await opening?.value
    }

    nonisolated private static func open(
        _ answer: EndingAnswer, on puzzle: GridPuzzle, letters: [Int: String], points: CGFloat,
        read: @escaping BoardPictures.Read
    ) async -> [any EndingPart] {
        if let strip = answer.strip {
            // Its shapes came with the answer. A maker's own picture on one of its boards is fetched, and stands still.
            var pictures: [String: CGImage] = [:]
            for thing in strip.things {
                guard let hash = thing.picture, let data = await read(hash) else { continue }
                let frames = strip.boards.compactMap { $0.things[thing.id]?.frame }
                let size = CGSize(
                    width: (frames.map(\.w).max() ?? 1) * points, height: (frames.map(\.h).max() ?? 1) * points)
                pictures[thing.id] = PictureFile.source(data).flatMap { PictureFile.open($0, 0, size: size) }
            }
            return [StripPart(strip, pictures: pictures, letters: letters, on: puzzle, points: points)]
        }
        if let show = answer.show { return [ShowPart(show, letters: letters, on: puzzle)] }
        var parts: [any EndingPart] = []
        for picture in answer.pictures {
            guard let data = await read(picture.layer.picture), let part = PicturePart(picture, data, on: puzzle, points: points)
            else { continue }
            parts.append(part)
        }
        return parts
    }

    // MARK: - Played

    private var length: Double { parts.map(\.length).max() ?? 0 }
    private func tail(moves: Bool, again: Bool) -> Double {
        // What does not move is only looked at.
        moves ? parts.map { $0.tail(again: again) }.max() ?? 0 : PicturePart.still
    }

    private func ready() async {
        let (still, ground) = (lessMotion, ground)
        turn += 1
        for part in parts { await part.rewind(toLast: still, on: ground) }
        isReady = true
    }

    private func start(again: Bool) {
        stop()
        let moves = !lessMotion && length > 0
        let now = Self.now
        let whole = (moves ? length : 0) + tail(moves: moves, again: again)
        play = Play(startedAt: now, again: again, isStill: lessMotion)
        if !again, let landedAt { span = (now - landedAt) * 1000 + whole }
        ends = after(whole) { $0.skip() }
    }

    private func stop() {
        ends?.cancel()
        ends = nil
        if play != nil { play = nil }
        if isReady { isReady = false }
    }

    @discardableResult
    private func after(_ ms: Double, _ run: @escaping @MainActor (PuzzleEnding) -> Void) -> Task<Void, Never> {
        Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(ms))
            if !Task.isCancelled, let self { run(self) }
        }
    }
}
