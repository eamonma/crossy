//
//  FixtureSlop.swift
//  Crossy
//
//  A made-up Slop for the offline walk (-i3Fixture -i3SignedIn): a stand-in for the section 12e routes that
//  makes a puzzle by the clock, or stands still at one stage of it. Without `-i3Slop` the account has no Slop.
//  Not in a Release build.
//
//    -i3Slop <stage>       ask       nothing is being made, and an ask runs from its first stage to a game
//                          run       a puzzle is being made already, from its first stage on
//                          ahead, queued, words, grid, clues, checks, stopped, unfinished, noCrossword,
//                          refused   a waiting room that stays at this stage
//    -i3SlopAs friend      somebody else asked
//    -i3SlopSize 15        a full-size puzzle
//    -i3SlopPace <n>       seconds a stage takes (6)
//    -i3SlopHeld           the puzzle is not ready until a square has been picked, and then a stage later
//    -i3SlopWords <kind>   kept (kept from friends), name (kept because they name someone), turned
//    -i3SlopNo <why>       what asking answers: running, closed, dayFull, busy, words, offline
//    -i3SlopLeft <n>       how many more can be asked for
//    -i3SlopOff            the account has no Slop, and is in the waiting room all the same
//    -i3SlopLink <state>   what the link's page says: waiting, on, solved, closed, neverMade, none
//    -i3SlopCrew           the waiting room is a crew's
//    -i3SlopRoom           open the waiting room at launch
//    -i3SlopAsk            open asking at launch
//

import CrossyDesign
import CrossyProtocol
import CrossyStore
import CrossyUI
import Foundation
import SwiftUI

#if DEBUG || SLOP_FRAMES
    final class FixtureSlop: SlopPort, @unchecked Sendable {
        static let roomId = "fixture-waiting-room"
        static let gameId = "fixture-slop-game"
        static let token = "AbCdEfGhIjKlMnOpQrSt_-"
        static var stage: String? { LaunchFacts.value("i3Slop") }
        static var features: [String] {
            stage == nil || LaunchFacts.flag("i3SlopOff") ? [] : [AccountFeature.slop]
        }
        static var opensRoom: Bool { stage != nil && LaunchFacts.flag("i3SlopRoom") }
        static var opensAsking: Bool { stage != nil && LaunchFacts.flag("i3SlopAsk") }
        private static let you = "fixture-user-01"
        static var isYours: Bool { LaunchFacts.value("i3SlopAs") != "friend" }
        static var puzzle: FixtureSlopPuzzle { LaunchFacts.value("i3SlopSize") == "15" ? .large : .small }

        private let lock = NSLock()
        /// When the ask began, and which it is. Nil: there is no waiting room yet.
        private var began: Date?
        private var asks = 1
        private var words = FixtureSlop.puzzle.about
        private var level = SlopLevel.medium
        private var keepsWords = ["kept", "name"].contains(LaunchFacts.value("i3SlopWords"))
        /// The crew that was asked with it.
        private var crewId = LaunchFacts.flag("i3SlopCrew") ? "sun" : nil
        private var isStopped = false
        private var start: Int?
        private var pickedAt: Date?

        init() { if Self.stage != nil, Self.stage != "ask" { began = Date() } }

        // MARK: The room, by the clock

        private static let stages: [SlopState] = [.queued, .words, .grid, .clues, .checks, .ready]
        private func wait() -> SlopWait? {
            guard let began else { return nil }
            let pace = LaunchFacts.value("i3SlopPace").flatMap(Double.init) ?? 6
            let gone = Date().timeIntervalSince(began)
            var state = Self.stages[min(Self.stages.count - 1, Int(gone / pace))]
            if state == .ready, LaunchFacts.flag("i3SlopHeld"), pickedAt.map({ Date().timeIntervalSince($0) < pace }) ?? true {
                state = .checks
            }
            var (why, ahead): (SlopWhyFailed?, Int) = (nil, 0)
            switch Self.stage {
            case "ahead" where asks == 1: (state, ahead) = (.queued, 2)
            case "queued" where asks == 1: state = .queued
            case "words" where asks == 1: state = .words
            case "grid" where asks == 1: state = .grid
            case "clues" where asks == 1: state = .clues
            case "checks" where asks == 1: state = .checks
            case "stopped" where asks == 1: state = .stopped
            case "unfinished" where asks == 1: (state, why) = (.failed, .unfinished)
            case "noCrossword" where asks == 1: (state, why) = (.failed, .noCrossword)
            // A friend reads a failure like any other (vectors/slop/wait.json, `ask`).
            case "refused" where asks == 1: (state, why) = Self.isYours ? (.refused, nil) : (.failed, .unfinished)
            default: break
            }
            if isStopped { state = .stopped }
            let puzzle = Self.puzzle
            let order = Self.stages.firstIndex(of: state) ?? 0
            var ask = SlopAsk(askId: "ask-\(asks)", size: puzzle.mask.count, level: level, usuallySeconds: 180, state: state)
            (ask.why, ask.ahead, ask.wordsPrivate) = (why, ahead, keepsWords)
            // The same three rules as the server's: whose words are read, and by whom.
            if Self.isYours || (!keepsWords && Self.stage != "refused") { ask.words = words }
            ask.namesSomeone = Self.isYours && LaunchFacts.value("i3SlopWords") == "name"
            if order >= 2 {
                (ask.title, ask.idea) = (puzzle.title, puzzle.idea)
                if LaunchFacts.value("i3SlopWords") == "turned" { ask.turned = "a hotel with a very loud manager" }
                let tried = puzzle.mask.count == 15 ? FixtureSlopPuzzle.tried15 : FixtureSlopPuzzle.tried9
                let within = min(tried.count, 1 + Int(gone / 2.2) % (tried.count + 1))
                ask.tries = tried.prefix(state == .grid ? within : tried.count).enumerated().map {
                    SlopTry(n: $0.offset + 1, mask: $0.element)
                }
            }
            if order >= 3 { (ask.mask, ask.entries) = (puzzle.mask, puzzle.across.count + puzzle.down.count) }
            let ada = SlopPerson(userId: Self.you, name: "Ada Lovelace", start: start)
            let maya = SlopPerson(userId: "maya", name: "Maya Lindqvist", start: order >= 3 ? puzzle.mask.count * 2 : nil)
            let theo = SlopPerson(userId: "theo", name: "Theo Adeyemi", here: false)
            return SlopWait(
                waitingRoomId: Self.roomId, link: "https://crossy.party/slop/\(Self.token)",
                host: Self.isYours ? Self.you : "maya",
                people: Self.isYours ? [ada, maya, theo] : [maya, ada, theo], ask: ask,
                gameId: state == .ready ? Self.gameId : nil, crew: crewId.map(Self.crew))
        }
        private static func crew(_ crewId: String) -> CrewBrief {
            let people = [("maya", "Maya Lindqvist", 0), (you, "Ada Lovelace", 6), ("theo", "Theo Adeyemi", 1), ("priya", "Priya Raman", 2)]
            return CrewBrief(
                crewId: crewId, name: "Sunday crew",
                people: people.map {
                    CrewPerson(
                        userId: $0.0, name: $0.1, avatarUrl: nil, slot: $0.2, joinedAt: "2026-06-01T12:00:00Z", asked: false)
                })
        }
        private func begin(_ request: AskSlopRequest) -> SlopWait? {
            if began != nil { asks += 1 }
            (began, isStopped, start, pickedAt) = (Date(), false, nil, nil)
            (words, level, keepsWords) = (request.words, request.level, request.keepsWords)
            // The room's crew is for good.
            if asks == 1 { crewId = request.crewId }
            return wait()
        }
        private func answer<T>(_ body: () -> T?) -> SlopAnswer<T> {
            lock.withLock { body() }.map(Result.success) ?? .failure(SlopFailure(.code(.slopNotFound)))
        }

        // MARK: The routes

        private static var no: String? { LaunchFacts.value("i3SlopNo") }
        private static var nextAt: String { Date(timeIntervalSinceNow: 9 * 3600).ISO8601Format() }

        func asking() async -> SlopAnswer<SlopAsking> {
            let left = LaunchFacts.value("i3SlopLeft").flatMap(Int.init)
            switch Self.no {
            case "offline": return .failure(SlopFailure(.offline))
            case "dayFull": return .success(SlopAsking(can: false, why: "dayFull", nextAt: Self.nextAt, left: 0))
            case let why? where ["running", "closed", "busy"].contains(why):
                return .success(SlopAsking(can: false, why: why, left: left))
            default: return .success(SlopAsking(can: true, left: left))
            }
        }
        func ask(_ request: AskSlopRequest, in roomId: String?) async -> SlopAnswer<SlopWait> {
            try? await Task.sleep(for: .milliseconds(400))
            switch Self.no {
            case "offline": return .failure(SlopFailure(.offline))
            case "closed": return .failure(SlopFailure(.code(.slopClosed)))
            case "busy": return .failure(SlopFailure(.code(.slopBusy)))
            case "words": return .failure(SlopFailure(.code(.slopWords), no: "characters"))
            case "dayFull": return .failure(SlopFailure(.code(.slopDayFull), nextAt: Self.nextAt))
            case "running":
                lock.withLock { if began == nil { began = Date() } }
                return .failure(SlopFailure(.code(.slopRunning), waitingRoomId: Self.roomId))
            default: return answer { begin(request) }
            }
        }
        func wait(_ roomId: String, tag: String?) async -> SlopAnswer<SlopWaitAnswer> {
            answer { wait().map { .wait($0, tag: nil) } }
        }
        func start(at cell: Int, in roomId: String) async -> SlopAnswer<Void> { answer { (start, pickedAt) = (cell, Date()) } }
        func stop(in roomId: String) async -> SlopAnswer<SlopWait> {
            answer {
                isStopped = true
                return wait()
            }
        }
        func keepWords(_ on: Bool, of askId: String) async -> SlopAnswer<Void> { answer { keepsWords = on } }
        func linkView(_ token: SlopToken) async -> SlopAnswer<SlopLinkView> {
            let asked = LaunchFacts.value("i3SlopLink") ?? "waiting"
            guard let state = SlopLinkView.State(rawValue: asked) else {
                return .failure(SlopFailure(.code(.slopLinkNotFound)))
            }
            return .success(
                SlopLinkView(
                    state: state, host: "Maya Lindqvist", people: ["Maya Lindqvist", "Theo Adeyemi"], title: state == .waiting ? nil : Self.puzzle.title,
                    words: keepsWords ? nil : words, wordsPrivate: keepsWords))
        }
        func join(_ token: SlopToken) async -> SlopAnswer<JoinedSlop> {
            lock.withLock { if began == nil { began = Date() } }
            return .success(.waitingRoom(Self.roomId))
        }
        func startGame(puzzleId: String) async -> SlopAnswer<String> { .success(Self.gameId) }
    }

    /// The offline game the waiting room becomes: the real solving screen over a room that echoes.
    struct FixtureSlopRoom: View {
        let landing: SlopLanding?
        let onBack: () -> Void
        @State private var solving = Solving()

        var body: some View {
            SolveScreen(
                store: solving.store, puzzle: solving.puzzle, clues: solving.clues, roomName: Solving.made.title,
                puzzleTitle: Solving.made.title, puzzleAuthor: "Slop", inviteCode: "HKXKHXNK",
                shareUrl: ShareInvite.url(gameId: FixtureSlop.gameId, code: "HKXKHXNK"), model: solving.selection,
                chrome: solving.chrome, opening: landing?.holdsBack == true, onBack: onBack
            )
            .task {
                if let start = landing?.start { solving.selection.jump(to: start) }
                landing?.arrived(failed: false)
                await solving.run()
            }
        }

        @MainActor private final class Solving {
            static var made: FixtureSlopPuzzle { FixtureSlop.puzzle }
            let store = GameStore()
            let puzzle: GridPuzzle
            let clues: ClueBook
            let selection: SelectionModel
            let chrome = RoomChromeModel()
            private let transport: LoopbackTransport

            init() {
                let made = Self.made
                let size = made.mask.count
                let isOpen = made.mask.flatMap { $0.map { $0 == "." } }
                var numbers: [Int: Int] = [:]
                var words: [Bool: [ClueEntry]] = [true: [], false: []]
                let texts = [true: Dictionary(uniqueKeysWithValues: made.across), false: Dictionary(uniqueKeysWithValues: made.down)]
                func run(_ cell: Int, across: Bool) -> [Int] {
                    let step = across ? 1 : size
                    let isEdge = across ? cell % size == 0 : cell < size
                    guard isOpen[cell], isEdge || !isOpen[cell - step] else { return [] }
                    var cells = [cell]
                    while let next = cells.last.map({ $0 + step }), next < size * size, !across || next % size != 0, isOpen[next] {
                        cells.append(next)
                    }
                    return cells.count > 1 ? cells : []
                }
                var number = 0
                for cell in 0..<size * size {
                    let runs = [true, false].map { ($0, run(cell, across: $0)) }.filter { !$0.1.isEmpty }
                    guard !runs.isEmpty else { continue }
                    number += 1
                    numbers[cell] = number
                    for (across, cells) in runs {
                        words[across]!.append(
                            ClueEntry(number: number, text: texts[across]?[number] ?? "", cells: cells, isAcross: across))
                    }
                }
                puzzle = GridPuzzle(
                    rows: size, cols: size, blocks: Set((0..<size * size).filter { !isOpen[$0] }), numbers: numbers)
                clues = ClueBook(across: words[true]!, down: words[false]!)
                let order = FixtureSlop.isYours ? ["fixture-user-01", "maya", "theo"] : ["maya", "fixture-user-01", "theo"]
                let slots = RoomSlots.assign(inOrder: order)
                let people = [("fixture-user-01", "Ada Lovelace"), ("maya", "Maya Lindqvist")].map {
                    Participant(
                        userId: $0.0, displayName: $0.1, color: String(format: "#%06X", slots[$0.0] ?? 0),
                        role: ($0.0 == "maya") != FixtureSlop.isYours ? .host : .solver, connected: true)
                }
                transport = LoopbackTransport(
                    welcome: WelcomeMessage(
                        protocolVersion: 1, selfIdentity: .init(userId: "fixture-user-01", role: .solver),
                        board: Board(
                            seq: 0, status: .ongoing, firstFillAt: nil, completedAt: nil, abandonedAt: nil,
                            cells: (0..<size * size).map { _ in Cell(v: nil, by: nil) }, participants: people,
                            cursors: [], recentCommandIds: [], stats: nil)))
                selection = SelectionModel(store: store, puzzle: puzzle)
                store.seedRoster(people)
                chrome.seeded = true
            }
            func run() async {
                try? await transport.connect()
                await store.run(transport)
            }
        }
    }
#else
    /// A Release build has no made-up Slop: nothing offers it, and every route is out of reach.
    struct FixtureSlop: SlopPort {
        static let features: [String] = []
        private func none<T>() -> SlopAnswer<T> { .failure(SlopFailure(.offline)) }
        func asking() async -> SlopAnswer<SlopAsking> { none() }
        func ask(_ request: AskSlopRequest, in roomId: String?) async -> SlopAnswer<SlopWait> { none() }
        func wait(_ roomId: String, tag: String?) async -> SlopAnswer<SlopWaitAnswer> { none() }
        func start(at cell: Int, in roomId: String) async -> SlopAnswer<Void> { none() }
        func stop(in roomId: String) async -> SlopAnswer<SlopWait> { none() }
        func keepWords(_ on: Bool, of askId: String) async -> SlopAnswer<Void> { none() }
        func linkView(_ token: SlopToken) async -> SlopAnswer<SlopLinkView> { none() }
        func join(_ token: SlopToken) async -> SlopAnswer<JoinedSlop> { none() }
        func startGame(puzzleId: String) async -> SlopAnswer<String> { none() }
    }
#endif
