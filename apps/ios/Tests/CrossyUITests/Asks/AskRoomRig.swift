// A room being solved as the app draws it, whole, in a window of a phone's size, to ask and to be asked in.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AskRoomRig {
        typealias Phone = FinishedRoomRig.Phone

        let phone: Phone
        let layout: SolveLayout
        let store = GameStore()
        let chrome = RoomChromeModel()
        let notice: RoomNoticeModel
        let port = AskStandIn()
        let asks: AskRoomModel
        let selection: SelectionModel
        let puzzle: GridPuzzle
        let clues: ClueBook
        private(set) var said: [String] = []
        /// What a vote, a call, an ask or a reaction did to the hand and said aloud.
        final class Senses {
            var felt: [SolveHaptic] = []
            var heard: [String] = []
        }
        let senses = Senses()
        let vote: RoomVote
        let flare: RoomFlare
        let reactions: RoomReactions
        /// The reader's side of a vote, to answer one as their keys do.
        var voteKeys: VoteKeys { vote.keys }
        /// The welcome the room opened with.
        private(set) var last: WelcomeMessage!
        private let window: NSWindow
        private let host: NSView

        static let people: [(id: String, name: String, slot: Int)] = [
            ("me", "Eleanor Voss", 5), ("leon", "Leon Fischer", 1), ("mara", "Mara Lindqvist-Hughes", 3),
            ("greg", "Greg Olsen", 6), ("ana", "Ana", 2), ("guest", "Guest", 10),
        ]

        init(
            on phone: Phone = .proMax, ground: GridGround = .studio, roster: [Participant]? = nil,
            status: GameStatus = .ongoing, role: Role = .host, type: DynamicTypeSize = .large,
            crews: [Crew] = [], waits: [ClueAsk] = [], landing: ClueName? = nil, isStill: Bool = true,
            finish: CrewFinishRoom? = nil, invite: CrewInviteModel? = nil, wide: WideLayout? = nil,
            five: ReactionSetStore? = nil
        ) {
            self.phone = phone
            let fixture = EndgameFixtures.room("five")
            puzzle = fixture.puzzle
            clues = ClueBook(
                across: Self.entries(fixture.words, .across), down: Self.entries(fixture.words, .down))
            let arrangement = wide.map { wide in WideArrangement(places: wide.places, beside: wide.beside) }
            let opens = WideWindow(
                screen: phone.size, safeArea: phone.safe, textSize: SlotTextSize(type), rows: puzzle.rows,
                cols: puzzle.cols, holds: .noKeys)
            layout =
                arrangement?.layout(in: opens)
                ?? .make(screen: phone.size, safeArea: phone.safe, textSize: SlotTextSize(type))
            selection = SelectionModel(store: store, puzzle: puzzle)
            asks = AskRoomModel(port: port)
            asks.crews = crews
            port.waits = RoomAsks(muted: false, asks: waits)
            if let landing { asks.land(on: landing) }
            let notice = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "rig")
            self.notice = notice
            let asks = asks
            let sensed = RoomSenses(
                feel: { [senses] in senses.felt.append($0) }, say: { [senses] in senses.heard.append($0) })
            asks.senses = sensed
            vote = RoomVote(store: store, senses: sensed)
            flare = RoomFlare(store: store, selection: selection, notice: notice, senses: sensed)
            reactions = RoomReactions(
                store: store, selection: selection, flare: flare, five: five?.slots ?? ReactionPolicy.defaultSet,
                senses: sensed)
            let room = SolveScreen(
                store: store, puzzle: puzzle, clues: clues, roomName: "Tuesday", model: selection, chrome: chrome,
                reactionSets: five, notice: notice
            )
            .voting(vote)
            .calling(flare, reacting: reactions)
            .environment(\.askRoom, asks)
            .environment(\.crewFinish, finish)
            .environment(\.crewInvite, invite)
            .environment(\.wideArrangement, arrangement)
            .roomNotice(notice)
            // Said, not read off the machine, as FinishedRoomRig says it.
            .environment(\._accessibilityReduceMotion, isStill)
            .environment(\.dynamicTypeSize, type)
            // A window that is on no screen is behind everything, and the room then says nothing.
            .environment(\.scenePhase, .active)
            .environment(\.colorScheme, ground.isDark ? .dark : .light)
            .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: phone.safe.top) }
            .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: phone.safe.bottom) }
            .frame(width: phone.size.width, height: phone.size.height)
            let host = NSHostingView(rootView: room)
            host.frame = CGRect(origin: .zero, size: phone.size)
            window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.appearance = NSAppearance(named: ground.isDark ? .darkAqua : .aqua)
            window.contentView = host
            self.host = host
            asks.stand(in: notice)
            asks.say = { [weak self] in
                self?.said.append($0.text)
                notice.post($0)
            }
            welcome(roster ?? Self.roster(as: role), status: status, role: role, letters: fixture.letters)
        }

        static func roster(here: Set<String> = ["me", "ana"], as role: Role = .host) -> [Participant] {
            people.enumerated().map { i, one in
                Participant(
                    userId: one.id, displayName: one.name, avatarUrl: nil, color: IdentityRoster.wire(slot: one.slot),
                    role: i == 0 ? role : one.id == "guest" ? .spectator : .solver, connected: here.contains(one.id))
            }
        }

        /// The board a third filled in, so that it looks like one.
        private func welcome(_ people: [Participant], status: GameStatus, role: Role, letters: [Int: String]) {
            let cells = (0..<puzzle.cellCount).map { cell -> Cell in
                let isIn = status == .completed || (cell / puzzle.cols) % 5 < 2 && cell % 7 != 3
                return isIn && letters[cell] != nil ? Cell(v: letters[cell], by: "ana") : Cell(v: nil, by: nil)
            }
            last = WelcomeMessage(
                protocolVersion: 1, selfIdentity: .init(userId: "me", role: role),
                board: Board(
                    seq: 0, status: status, firstFillAt: "2026-12-27T19:02:11Z", completedAt: nil,
                    abandonedAt: nil, cells: cells, participants: people, cursors: [], recentCommandIds: [],
                    stats: nil))
            store.receive(.welcome(last))
        }

        private static let words = [
            "Sharp turn", "Where the milk goes first, some insist", "Like a cat in a sunbeam", "Tea, in Tours",
            "It may be bent out of shape at the start of a long negotiation, or simply lent", "Long story",
            "Not at home", "Hollow sound", "Word after open or folk", "One who leaves early",
        ]

        private static func entries(_ all: [EndgameWord], _ way: Direction) -> [ClueEntry] {
            all.filter { ($0.clue.direction == .across) == (way == .across) }.enumerated().map { i, word in
                ClueEntry(
                    number: word.clue.number, text: words[(i + (way == .across ? 0 : 3)) % words.count],
                    cells: word.cells, isAcross: way == .across)
            }
        }

        /// The reader goes out of the room.
        func leave() { window.contentView = nil }

        // MARK: - Until, and never for a while

        func until(_ what: String, _ isSo: () -> Bool) async {
            let from = Date()
            while !isSo() {
                guard Date().timeIntervalSince(from) < 60 else { return XCTFail("never: \(what)") }
                await frame()
            }
        }

        /// What was asked for has been drawn, and nothing moves.
        func settled() async -> AskRoomRig {
            await until("the asks have been read") { port.reads > 0 }
            for _ in 0..<4 { await frame() }
            var was: Data?
            await until("the screen is still") {
                let now = pixels(scale: 0.5).tiffRepresentation
                defer { was = now }
                return now == was
            }
            return self
        }

        /// A finger put down on the room, moved or taken off it.
        func finger(_ type: NSEvent.EventType, at point: CGPoint) {
            let event = NSEvent.mouseEvent(
                with: type, location: CGPoint(x: point.x, y: phone.size.height - point.y), modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1)
            guard let event else { return }
            // Behind everything and off every screen: a window that was never put up hears no finger.
            if !window.isVisible {
                window.setFrameOrigin(CGPoint(x: -20_000, y: -20_000))
                window.orderBack(nil)
            }
            window.sendEvent(event)
        }

        func frame() async {
            try? await Task.sleep(for: .milliseconds(16))
            host.layoutSubtreeIfNeeded()
            host.displayIfNeeded()
        }

        /// The first square of a clue held, and an item of its menu pressed.
        func hold(_ clue: ClueEntry, choosing choice: AskMenu.Choice? = nil) {
            chrome.holdSquare(clue.cells[0], choosing: choice)
        }

        /// What is drawn in a part of the room, as a picture to hold against another room's.
        func ink(in rect: CGRect) -> Data? {
            pixels(scale: 1).cgImage?.cropping(to: rect.integral).flatMap {
                NSBitmapImageRep(cgImage: $0).tiffRepresentation
            }
        }

        /// The room as a picture, for whoever asks for them (`ROOM_PICTURES`).
        func save(_ name: String) throws {
            guard let folder = ProcessInfo.processInfo.environment["ROOM_PICTURES"] else { return }
            try XCTUnwrap(pixels().representation(using: .png, properties: [:]))
                .write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        func pixels(scale: CGFloat = 2) -> NSBitmapImageRep {
            let size = phone.size
            let image = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
            image.size = size
            host.cacheDisplay(in: host.bounds, to: image)
            return image
        }
    }
#endif
