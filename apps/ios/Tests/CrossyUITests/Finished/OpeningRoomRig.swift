// A room as the app opens it, on a slow line: the real SolveScreen, its board held back until the first answer,
// then the socket's welcome and the finished page's two reads, each when a server would send it. Watched on
// every frame. No network and no app.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class OpeningRoomRig {
        /// What led into the room, by what it knew of the game.
        enum Way: String, CaseIterable {
            /// A card on Rooms: who is in the game, and when it ended.
            case rooms
            /// A row on a crew's page, or a puzzle on its table: when it ended.
            case crew
            /// A link, a code or a notification: nothing but the game's id.
            case link
        }
        /// What the first answer says: whether the game is over and, once it is, who is who.
        enum Says { case everything, onlyTheEnd, nothing }

        /// One frame, as somebody watching would put it.
        struct Seen: Equatable {
            /// White squares with a letter in them.
            var letters = 0
            /// Anything at all under the board: the clue, the keys, the finished page.
            var under = false
        }

        /// How long each answer takes: the first, the two reads and, after the first, the socket.
        static let view = 0.7
        static let log = 0.5
        static let welcome = 1.5

        @Observable @MainActor final class Arrival { var ready = false }

        let phone = FinishedRoomRig.Phone.proMax
        let fixture = EndgameFixtures.room("five")
        let store = GameStore()
        let chrome = RoomChromeModel()
        private let arrival = Arrival()
        private let layout: SolveLayout
        private let window: NSWindow
        private let host: NSView
        private(set) var seen: [Seen] = []
        /// How dark a square's letter is on a frame, and how strong its colour.
        private struct Square { let ink: Double, colour: Double }
        private var squares: [[Int: Square]] = []
        /// When the finished page's reads went out, and when the first answer came.
        private(set) var askedAt: Date?
        private(set) var welcomedAt: Date?
        /// Something was under the board before the welcome.
        private(set) var saidBeforeTheWelcome = false
        /// When a letter was first on the board.
        private(set) var letteredAt: Date?
        /// The welcome changed something on the board or its page.
        private(set) var changedWithTheWelcome = false
        private var stood: Data?
        private let strip: URL?

        init(_ way: Way, finished: Bool = true, later: Bool = false, named strip: String? = nil) {
            layout = SolveLayout.make(screen: phone.size, safeArea: phone.safe, textSize: SlotTextSize(.large))
            self.strip = ProcessInfo.processInfo.environment["OPENS_STRIPS"].flatMap { dir in
                strip.map { URL(fileURLWithPath: dir).appendingPathComponent($0) }
            }
            var asked: @MainActor () -> Void = {}
            let keystrokes = FinishedRoomRig.json(fixture.keystrokes)
            let picks = FinishedRoomRig.json(
                fixture.picks, titles: fixture.titles, people: fixture.personalities)
            let owners = Dictionary(
                fixture.keystrokes.events.filter(\.first).map { ($0.cell, $0.userId) },
                uniquingKeysWith: { a, _ in a })
            let source = EndgameSource(
                keystrokes: {
                    await MainActor.run { asked() }
                    try? await Task.sleep(for: .seconds(Self.log))
                    return later ? .forbidden : .ok(keystrokes)
                },
                picks: {
                    try? await Task.sleep(for: .seconds(Self.log))
                    return .ok(picks)
                })
            chrome.me = fixture.members.first?.userId
            Self.led(way, into: store, finished: finished, fixture: fixture)
            let words = Self.clues(fixture)
            let selection = SelectionModel(store: store, puzzle: fixture.puzzle)
            let room = OpeningRoom(
                arrival: arrival,
                screen: { [store, chrome, fixture] opening in
                    SolveScreen(
                        store: store, puzzle: fixture.puzzle, clues: words, roomName: fixture.name,
                        model: selection, chrome: chrome, opening: opening,
                        fetchAnalysis: {
                            try? await Task.sleep(for: .seconds(Self.log * 1.6))
                            return RoomAnalysis(owners: owners)
                        },
                        endgame: source)
                }
            )
            .environment(\._accessibilityReduceMotion, false)
            .environment(\.dynamicTypeSize, .large)
            .environment(\.colorScheme, .light)
            .safeAreaInset(edge: .top, spacing: 0) { [phone] in Color.clear.frame(height: phone.safe.top) }
            .safeAreaInset(edge: .bottom, spacing: 0) { [phone] in Color.clear.frame(height: phone.safe.bottom) }
            .frame(width: phone.size.width, height: phone.size.height)
            let host = NSHostingView(rootView: room)
            host.frame = CGRect(origin: .zero, size: phone.size)
            window = NSWindow(
                contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: .aqua)
            window.contentView = host
            self.host = host
            asked = { [weak self] in if self?.askedAt == nil { self?.askedAt = Date() } }
        }

        // MARK: - What the app does with what it is told (RealRoom)

        private static func led(_ way: Way, into store: GameStore, finished: Bool, fixture: EndgameFixture) {
            if way == .rooms { store.seedRoster(people(fixture, coloured: false)) }
            guard way != .link, finished else { return }
            store.seed(.completed(at: FinishedRoomRig.completedAt))
        }

        /// The room's people as an answer has them, in the welcome's order.
        private static func people(_ fixture: EndgameFixture, named: Bool = true, coloured: Bool) -> [Participant] {
            fixture.members.enumerated().map { i, m in
                Participant(
                    userId: m.userId, displayName: named ? m.name : "", color: coloured ? m.wireColor : "",
                    role: i == 0 ? .host : .solver, connected: false)
            }
        }

        private func answered(_ says: Says, finished: Bool) {
            let saysWho = says == .everything && finished
            store.seedRoster(Self.people(fixture, named: saysWho, coloured: saysWho))
            let ending: GameEnding =
                switch says {
                case .nothing: .unsaid
                case .everything, .onlyTheEnd: finished ? .completed(at: FinishedRoomRig.completedAt) : .ongoing
                }
            chrome.endingUnsaid = ending == .unsaid
            store.seed(ending)
        }

        // MARK: - The line

        /// Open the room, and watch it until it has come to rest.
        func open(says: Says = .everything, finished: Bool = true, welcome: Double = welcome) async {
            let line = Task { @MainActor in
                try? await Task.sleep(for: .seconds(Self.view))
                answered(says, finished: finished)
                arrival.ready = true
                try? await Task.sleep(for: .seconds(welcome))
                stood = board(picture())
                welcomedAt = Date()
                store.receive(
                    .welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: finished)))
            }
            await watch(for: Self.view + welcome + 1.6)
            _ = await line.value
        }

        /// The room's last letter, and its finish, heard as they land.
        func finish() async {
            let last = fixture.keystrokes.events.last!
            store.receive(
                .cellSet(
                    CellSetMessage(
                        seq: store.seq + 1, cell: last.cell, value: last.value, by: last.userId,
                        commandId: "last", at: FinishedRoomRig.completedAt)))
            store.receive(
                .gameCompleted(
                    GameCompletedMessage(
                        seq: store.seq + 1, at: FinishedRoomRig.completedAt,
                        stats: Stats(
                            solveTimeSeconds: 1800, totalEvents: 1, participantCount: 5, checkCount: 0))))
            seen = []
            squares = []
            await watch(for: 1.2)
        }

        private func watch(for seconds: Double) async {
            let from = Date()
            var next = 0.1
            while Date().timeIntervalSince(from) < seconds {
                try? await Task.sleep(for: .milliseconds(16))
                host.layoutSubtreeIfNeeded()
                host.displayIfNeeded()
                let image = picture()
                let now = look(image)
                if seen.last != now { seen.append(now) }
                if welcomedAt == nil, now.under { saidBeforeTheWelcome = true }
                if welcomedAt != nil, let stood, !changedWithTheWelcome { changedWithTheWelcome = board(image) != stood }
                if letteredAt == nil, now.letters > 0 { letteredAt = Date() }
                let at = Date().timeIntervalSince(from)
                if let strip, at >= next {
                    keep(image, at: Int((next * 1000).rounded()), in: strip)
                    while next <= at { next += 0.25 }
                }
            }
        }

        // MARK: - What is on the screen

        private func picture() -> NSBitmapImageRep {
            let image = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(phone.size.width), pixelsHigh: Int(phone.size.height),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
            image.size = phone.size
            host.cacheDisplay(in: host.bounds, to: image)
            return image
        }

        /// The board and all under it: what the welcome may not change.
        private func board(_ image: NSBitmapImageRep) -> Data? {
            let top = layout.boardFrame(rows: fixture.puzzle.rows, cols: fixture.puzzle.cols).minY
            return image.cgImage?
                .cropping(to: CGRect(x: 0, y: top, width: phone.size.width, height: phone.size.height - top))
                .flatMap { NSBitmapImageRep(cgImage: $0).tiffRepresentation }
        }

        private func keep(_ image: NSBitmapImageRep, at ms: Int, in folder: URL) {
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? image.representation(using: .png, properties: [:])?
                .write(to: folder.appendingPathComponent(String(format: "%04d.png", ms)))
        }

        private func look(_ image: NSBitmapImageRep) -> Seen {
            guard let data = image.bitmapData else { return Seen() }
            var lettered: [Int: Square] = [:]
            defer { if !lettered.isEmpty { squares.append(lettered) } }
            let row = image.bytesPerRow
            let step = image.bitsPerPixel / 8
            func pixel(_ x: Int, _ y: Int) -> (Int, Int, Int) {
                let at = data + y * row + x * step
                return (Int(at[0]), Int(at[1]), Int(at[2]))
            }
            var now = Seen()
            let board = layout.boardFrame(rows: fixture.puzzle.rows, cols: fixture.puzzle.cols)
            let side = board.width / CGFloat(fixture.puzzle.cols)
            for cell in 0..<fixture.puzzle.cellCount where !fixture.puzzle.blocks.contains(cell) {
                let x = board.minX + CGFloat(cell % fixture.puzzle.cols) * side
                let y = board.minY + CGFloat(cell / fixture.puzzle.cols) * side
                let paper = pixel(Int(x + side * 0.9), Int(y + side * 0.5))
                let light = max(paper.0, paper.1, paper.2)
                var ink = 0
                var darkest = 255
                // The middle of the square, under its number: its letter and nothing else.
                for dy in stride(from: side * 0.42, to: side * 0.86, by: 1) {
                    for dx in stride(from: side * 0.25, to: side * 0.75, by: 1)
                    {
                        let p = pixel(Int(x + dx), Int(y + dy))
                        let dark = max(p.0, p.1, p.2)
                        if light - dark > 30 { ink += 1 }
                        darkest = min(darkest, dark)
                    }
                }
                guard ink > 3 else { continue }
                now.letters += 1
                lettered[cell] = Square(
                    ink: Double(light - darkest), colour: Double(light - min(paper.0, paper.1, paper.2)))
            }
            let paper = pixel(4, Int(phone.size.height) - 4)
            var marks = 0
            for y in stride(from: Int(board.maxY) + 12, to: Int(phone.size.height) - 2, by: 3) {
                for x in stride(from: 12, to: Int(phone.size.width) - 12, by: 3) {
                    let p = pixel(x, y)
                    if abs(p.0 - paper.0) + abs(p.1 - paper.1) + abs(p.2 - paper.2) > 60 { marks += 1 }
                }
            }
            now.under = marks > 8
            return now
        }

        /// The most letters on any one frame that stood in plain ink and came to have a colour. A letter fades in
        /// with its colour, so on the way each is as strong as the other. A title's squares glaze later, over the
        /// colour they have.
        func lettersWithoutTheirColour() -> Int {
            guard let last = squares.last else { return 0 }
            return squares.map { frame in
                frame.filter { cell, square in
                    guard let end = last[cell], end.colour > 12, end.ink > 0 else { return false }
                    return square.colour < min(0.5 * end.colour, 12) * min(1, square.ink / end.ink)
                }.count
            }.max() ?? 0
        }

        /// The puzzle's words with something to say, so a clue on the screen is seen there.
        private static func clues(_ room: EndgameFixture) -> ClueBook {
            func list(isAcross: Bool) -> [ClueEntry] {
                room.words.filter { ($0.clue.direction == .across) == isAcross }.map {
                    ClueEntry(
                        number: $0.clue.number, text: "Bread for a Reuben", cells: $0.cells, isAcross: isAcross)
                }
            }
            return ClueBook(across: list(isAcross: true), down: list(isAcross: false))
        }
    }

    private struct OpeningRoom<Screen: View>: View {
        let arrival: OpeningRoomRig.Arrival
        let screen: (_ opening: Bool) -> Screen
        var body: some View { screen(!arrival.ready) }
    }
#endif
