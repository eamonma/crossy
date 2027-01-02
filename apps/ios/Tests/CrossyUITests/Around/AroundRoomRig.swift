// A room being solved, whole, in a window of a phone's size, with everyone round its board: the real
// SolveScreen over a synthetic room, what is free answered as a server would. No network and no app.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AroundRoomRig {
        typealias Phone = FinishedRoomRig.Phone
        static let mini = Phone(
            name: "mini", size: CGSize(width: 375, height: 812), safe: SolveSafeArea(top: 94, bottom: 34))
        static let phone15 = Phone(
            name: "15", size: CGSize(width: 393, height: 852), safe: SolveSafeArea(top: 103, bottom: 34))

        private static let names = [
            "Mara", "Ivo", "Sena", "Bartholomew Featherstonehaugh", "Dario", "Lux", "Wen", "Aiko", "Tomasz",
            "Noor", "Jules", "Priya Raghunathan",
        ]
        nonisolated private static let slots = [1, 5, 2, 4, 3, 8, 6, 9, 0, 7, 10, 11]
        static let you = "p0"

        @MainActor final class Line {
            var answers: Bool
            init(_ answers: Bool) { self.answers = answers }
        }
        let line: Line
        let around = AroundModel()
        let store = GameStore()
        private let puzzle: GridPuzzle
        private let window: NSWindow
        private let size: CGSize
        let host: NSView

        /// `here` people in the room and `crew` in its crew, whoever is not here still to come; nil for a room
        /// of no crew. `answers` false holds the answer about free colours back until it is true.
        init(
            _ here: Int, crew many: Int? = nil, on phone: Phone = .se, ground: GridGround = .studio,
            type: DynamicTypeSize = .large, isStill: Bool = false, answers: Bool = true
        ) {
            let fixture = EndgameFixtures.room("five")
            puzzle = fixture.puzzle
            size = phone.size
            let people = (0..<here).map { i in Self.participant(i) }
            store.receive(.welcome(Self.welcome(fixture, people)))
            let crew = many.map { many in
                CrewBrief(
                    crewId: "c", name: "Tuesday crew",
                    people: (0..<many).map {
                        CrewPerson(
                            userId: "p\($0)", name: Self.names[$0], avatarUrl: nil, slot: Self.slots[$0], joinedAt: nil,
                            asked: false)
                    })
            }
            let free = (0..<12).filter { !Self.slots.prefix(max(here, many ?? 0)).contains($0) }
            let line = Line(answers)
            self.line = line
            let colours = RoomColours(
                crew: crew,
                ask: {
                    while await !line.answers { try? await Task.sleep(for: .milliseconds(5)) }
                    return RoomColour(slot: Self.slots[0], free: free)
                }, change: { _ in .failed })
            let room = SolveScreen(
                store: store, puzzle: puzzle, clues: OpeningRoomRig.clues(fixture), roomName: fixture.name
            )
            .around(around)
            .environment(\.aroundRoom, AroundRoom(opensAs: nil, colours: colours))
            .environment(\._accessibilityReduceMotion, isStill)
            .environment(\.dynamicTypeSize, type)
            // A window that is on no screen is behind everything, and a call then shows nothing.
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
        }

        private static func participant(_ i: Int) -> Participant {
            Participant(
                userId: "p\(i)", displayName: names[i], avatarUrl: nil, color: RoomColour.wire(slots[i]),
                role: i == 0 ? .host : .solver, connected: true)
        }

        private static func welcome(_ fixture: EndgameFixture, _ people: [Participant]) -> WelcomeMessage {
            WelcomeMessage(
                protocolVersion: 1, selfIdentity: .init(userId: you, role: .host),
                board: Board(
                    seq: 1, status: .ongoing, firstFillAt: "2026-07-07T19:02:11Z", completedAt: nil, abandonedAt: nil,
                    cells: (0..<fixture.puzzle.cellCount).map { cell in
                        (cell * 37 + (cell % 11) * 5) % 100 < 58 && fixture.letters[cell] != nil
                            ? Cell(v: fixture.letters[cell], by: people[cell % people.count].userId)
                            : Cell(v: nil, by: nil)
                    }, participants: people, cursors: [], recentCommandIds: [], stats: nil))
        }

        /// Somebody of the crew comes in.
        func arrive(_ i: Int) {
            let p = Self.participant(i)
            store.receive(
                .playerConnected(
                    PlayerConnectedMessage(
                        userId: p.userId, displayName: p.displayName, avatarUrl: nil, color: p.color, role: p.role)))
        }

        func frame() async {
            try? await Task.sleep(for: .milliseconds(8))
            host.layoutSubtreeIfNeeded()
            host.displayIfNeeded()
        }

        func until(_ what: String, _ isSo: () -> Bool) async {
            let from = Date()
            while !isSo() {
                guard Date().timeIntervalSince(from) < 30 else { return XCTFail("never: \(what)") }
                await frame()
            }
        }

        /// The room up, and the board stepped back from.
        func away() async {
            await until("the room is measured") { around.isMeasured && !around.people.isEmpty }
            around.toggle()
            await until("the board is away") { around.motion.isAway }
            for _ in 0..<20 { await frame() }
        }

        func picture(scale: CGFloat = 2) -> NSBitmapImageRep {
            let image = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                bytesPerRow: 0, bitsPerPixel: 0)!
            image.size = size
            host.cacheDisplay(in: host.bounds, to: image)
            return image
        }

        func save(_ name: String, scale: CGFloat = 2) throws {
            guard let folder = ProcessInfo.processInfo.environment["AROUND_PICTURES"] else { return }
            let url = URL(fileURLWithPath: folder).appendingPathComponent("\(name).png")
            try picture(scale: scale).representation(using: .png, properties: [:])?.write(to: url)
        }
    }
#endif
