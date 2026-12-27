// Pictures for a person to look at, drawn only where ASK_PICTURES names a folder.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AskPicturesTests: XCTestCase {
        private func save(_ rig: AskRoomRig, _ name: String) throws {
            guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { return }
            let png = try XCTUnwrap(rig.pixels().representation(using: .png, properties: [:]))
            try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        private var isAsked: Bool { ProcessInfo.processInfo.environment["ASK_PICTURES"] != nil }

        private let crews = [
            AskSample.crew("c", ["me", "Ivo Hartmann", "Sena Okafor", "Bea"].map { AskSample.person($0) })
        ]

        private func open(_ rig: AskRoomRig, clue: Int = 3) async {
            rig.hold(rig.clues.across[clue])
            await rig.until("the menu is up") { !rig.menu.frames.isEmpty }
            _ = await rig.settled()
        }

        func test_menu() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                for phone in [FinishedRoomRig.Phone.proMax, .se] {
                    let rig = await AskRoomRig(on: phone, ground: ground, crews: crews).settled()
                    await open(rig)
                    try save(rig, "menu-\(phone.name)-\(light)")
                }
            }
            let rig = await AskRoomRig(crews: crews).settled()
            await open(rig, clue: 4)
            try save(rig, "menu-long-clue")
            _ = rig.menu.choose(.crews, of: AskPeople(everyone: false, room: [], crews: []))
            _ = await rig.settled()
            try save(rig, "menu-crews")
        }

        /// The clue on its way to being the menu, with motion on.
        func test_menuOpening() async throws {
            try XCTSkipUnless(isAsked)
            let rig = await AskRoomRig(crews: crews, isStill: false).settled()
            rig.hold(rig.clues.across[3])
            for step in 1...3 {
                for _ in 0..<(step == 1 ? 2 : 3) { await rig.frame() }
                try save(rig, "menu-opening-\(step)")
            }
        }

        func test_menuSizes() async throws {
            try XCTSkipUnless(isAsked)
            let two = AskRoomRig.roster().filter { ["me", "leon"].contains($0.userId) }
            let pair = await AskRoomRig(roster: two).settled()
            await open(pair)
            try save(pair, "menu-one-person")
            let big = await AskRoomRig(type: .accessibility2, crews: crews).settled()
            await open(big)
            try save(big, "menu-largest-text")
            let many = (0..<14).map { i in
                Participant(
                    userId: "p\(i)", displayName: ["Leon", "Mara Lindqvist", "Greg Olsen", "Ana"][i % 4], avatarUrl: nil,
                    color: IdentityRoster.wire(slot: i % 12), role: .solver, connected: i % 3 == 0)
            }
            let full = await AskRoomRig(on: .se, roster: AskRoomRig.roster().prefix(1) + many, crews: crews).settled()
            await open(full)
            try save(full, "menu-fifteen-people-se")
        }

        func test_asked() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let first = AskRoomRig().clues
                let waits = [
                    AskSample.ask(first.across[0].number, .across, by: "leon", at: 1),
                    AskSample.ask(first.across[4].number, .across, by: "greg", at: 2),
                    AskSample.ask(first.across[4].number, .across, by: "mara", at: 1),
                ]
                let rig = AskRoomRig(ground: ground, waits: waits)
                _ = await rig.settled()
                rig.selection.jump(to: GridSelection(cell: first.across[0].cells[0], isAcross: true))
                _ = await rig.settled()
                try save(rig, "mark-on-the-clue-bar-\(light)")
                rig.chrome.meltProgress = 1
                _ = await rig.settled()
                try save(rig, "marks-in-the-list-\(light)")
                rig.chrome.meltProgress = 0
                rig.store.receive(
                    .asked(
                        AskedNotice(by: "greg", clue: first.across[4].ref, askedAt: AskSample.time(9))))
                await rig.until("the line is up") { rig.asks.line.showing != nil }
                for _ in 0..<20 { await rig.until("") { true }; try await Task.sleep(for: .milliseconds(20)) }
                try save(rig, "line-asked-\(light)")
            }
        }

        func test_called() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let rig = await AskRoomRig(ground: ground).settled()
                let roster = AskRoomRig.people.filter { ["leon", "greg", "mara"].contains($0.id) }
                let away = roster.map { AskSample.member($0.id, $0.name, slot: $0.slot) }
                let clue = rig.clues.across[3]
                rig.notice.post(.roomCalled(label: clue.spokenName, clue: clue.ref, away: away))
                rig.notice.hold(true)
                _ = await rig.settled()
                try save(rig, "called-with-faces-\(light)")
                rig.notice.post(.asked(name: "Leon Fischer", label: clue.spokenName))
                try await Task.sleep(for: .milliseconds(400))
                _ = rig.pixels()
                try save(rig, "asked-line-\(light)")
            }
        }

        // MARK: - Home

        func test_home() async throws {
            try XCTSkipUnless(isAsked)
            for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                let port = AskHomeStandIn()
                let two = [AskSample.ask(36, .down, by: "greg", at: 2), AskSample.ask(6, .across, by: "ana", name: "Ana")]
                port.answer = .asks(
                    Asks(rooms: [
                        AskSample.room("out", inRoom: false, title: "Tuesday Mini", asks: [two[0].saying("Sharp turn")]),
                        AskSample.room("in", asks: [two[0].saying("Sharp turn")]), AskSample.room("in2", asks: two),
                    ]), tag: nil)
                let asks = AskHomeModel(port: port)
                asks.account(isSignedIn: true)
                await asks.read()
                let rooms = ["in", "other", "third", "in2", "last"].enumerated().map { i, id in
                    RoomCardModel(
                        gameId: id, name: nil, puzzleTitle: ["Loose Change", "Sunday", "Long Division", "Themeless", "Mini"][i],
                        rows: 3, cols: 3, mask: ["..#", "...", "#.."], memberCount: 1, createdBy: "me",
                        createdAt: "2026-12-2\(7 - i)T10:00:00Z", completedAt: nil, abandonedAt: nil, lastActivityAt: nil,
                        members: [.init(userId: "me", name: "Eleanor", avatarUrl: nil, isHost: true, isSpectator: false)],
                        inviteCode: nil)
                }
                let screen = RoomsScreen(
                    loadPage: { _ in .success(RoomsPage(rooms: rooms, nextBefore: nil)) }, onOpenRoom: { _, _ in },
                    onJoinWithCode: {}, asks: asks
                )
                .environment(\.colorScheme, ground.isDark ? .dark : .light)
                .environment(\._accessibilityReduceMotion, true)
                .frame(width: 402, height: 874)
                let host = NSHostingView(rootView: screen)
                host.frame = CGRect(x: 0, y: 0, width: 402, height: 874)
                let window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.appearance = NSAppearance(named: ground.isDark ? .darkAqua : .aqua)
                window.contentView = host
                for _ in 0..<40 {
                    try await Task.sleep(for: .milliseconds(16))
                    host.layoutSubtreeIfNeeded()
                    host.displayIfNeeded()
                }
                guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { return }
                let image = NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: 804, pixelsHigh: 1748, bitsPerSample: 8, samplesPerPixel: 4,
                    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
                image.size = host.bounds.size
                host.cacheDisplay(in: host.bounds, to: image)
                let png = try XCTUnwrap(image.representation(using: .png, properties: [:]))
                try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("home-\(light).png"))
            }
        }

        func test_switch() async throws {
            try XCTSkipUnless(isAsked)
            guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { return }
            let sheet = RoomFactsSheet(
                ground: .studio, content: RoomFactsContent(label: "Tuesday", detail: "Loose Change"),
                operations: FactsOperations(check: .init(emptyCells: 40), canEndGame: true), solveTimeSeconds: nil,
                firstFillAt: "2026-12-27T19:02:11Z", completedAt: "2026-12-27T19:22:11Z", onCheckPuzzle: {}, onEndGame: {},
                notifies: .constant(true)
            )
            .frame(width: 402, height: 420)
            .environment(\.colorScheme, .light)
            let renderer = ImageRenderer(content: sheet)
            renderer.scale = 2
            let image = try XCTUnwrap(renderer.nsImage?.tiffRepresentation.flatMap(NSBitmapImageRep.init(data:)))
            let png = try XCTUnwrap(image.representation(using: .png, properties: [:]))
            try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("room-switch.png"))
        }
    }
#endif
