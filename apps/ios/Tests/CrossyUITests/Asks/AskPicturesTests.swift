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
                rig.notice.places.hold(.room("rig"), true, by: .finger)
                _ = await rig.settled()
                try save(rig, "called-with-faces-\(light)")
                rig.notice.post(.asked(name: "Leon Fischer", label: clue.spokenName))
                try await Task.sleep(for: .milliseconds(400))
                _ = rig.pixels()
                try save(rig, "asked-line-\(light)")
            }
        }

        // MARK: - A25, A26

        /// The line whole and small, with one asker, two, and long names over several clues, and what comes of
        /// dismissing one.
        func test_dismiss() async throws {
            try XCTSkipUnless(isAsked)
            for phone in [AskRoomRig.Phone.proMax, .se] {
                for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                    let rig = await AskRoomRig(on: phone, ground: ground).settled()
                    let name = "-\(phone.name)-\(light)"
                    let filled = Set((0..<rig.puzzle.cellCount).filter { rig.store.renderValue($0) != nil })
                    let across = rig.clues.across
                    let open = across.filter { !ClueBrowserList.isFilled($0, filled: filled) }.suffix(3)
                    let (one, other) = (open.first!, open.last!)
                    rig.selection.jump(to: GridSelection(cell: across[4].cells[0], isAcross: true))
                    func ask(_ clue: ClueEntry, _ by: String, at second: Int) async {
                        rig.store.receive(.asked(AskedNotice(by: by, clue: clue.ref, askedAt: AskSample.time(second))))
                        await rig.until("asked") { rig.asks.book.asks.contains { $0.time == AskSample.time(second) } }
                    }
                    func type() async throws {
                        rig.chrome.scriptDeckTouch(.letter("E"), down: true)
                        await rig.until("small") { !rig.asks.line.isWhole }
                        _ = await rig.settled()
                    }
                    await ask(one, "leon", at: 1)
                    _ = await rig.settled()
                    try save(rig, "1-whole\(name)")
                    try await type()
                    try save(rig, "2-small\(name)")
                    await ask(one, "ana", at: 2)
                    _ = await rig.settled()
                    try save(rig, "3-two-askers-whole\(name)")
                    try await type()
                    try save(rig, "4-two-askers-small\(name)")
                    await ask(other, "greg", at: 3)
                    await ask(other, "mara", at: 4)
                    _ = await rig.settled()
                    try save(rig, "5-long-names-whole\(name)")
                    try await type()
                    try save(rig, "6-long-names-small-two-clues\(name)")
                    rig.asks.dismiss(other.ref)
                    try await Task.sleep(for: .milliseconds(400))
                    _ = await rig.settled()
                    try save(rig, "7-dismissed-with-undo\(name)")
                    rig.selection.jump(to: GridSelection(cell: across[across.count - 1].cells[0], isAcross: true))
                    rig.chrome.meltProgress = 1
                    _ = await rig.settled()
                    try save(rig, "8-list\(name)")
                }
            }
        }

        // MARK: - A27

        /// A call and an ask whole, and what is left of them once their reader goes on solving.
        func test_clueFirst() async throws {
            try XCTSkipUnless(isAsked)
            for (name, phone, ground, type, wide) in [
                ("phone", AskRoomRig.Phone.proMax, GridGround.studio, DynamicTypeSize.large, WideLayout?.none),
                ("small", .se, .observatory, .large, nil), ("largest", .proMax, .studio, .accessibility5, nil),
                ("pad", .pad, .studio, .large, .lists),
            ] {
                let rig = await AskRoomRig(on: phone, ground: ground, type: type, wide: wide).settled()
                let clues = rig.clues.across
                func call(_ clue: ClueEntry) async {
                    rig.store.receive(.flare(FlareNotice(userId: "ana", cell: clue.cells[0], direction: .across)))
                    for _ in 0..<20 { await rig.frame() }
                }
                func press(_ letter: Character) async {
                    rig.chrome.scriptDeckTouch(.letter(letter), down: true)
                    for _ in 0..<20 { await rig.frame() }
                    rig.chrome.scriptDeckTouch(.letter(letter), down: false)
                }
                await call(clues[9])
                try save(rig, "clue-first-1-call-\(name)")
                await press("K")
                try save(rig, "clue-first-2-call-small-\(name)")
                rig.chrome.scriptRoom(.flareGo)
                for _ in 0..<20 { await rig.frame() }
                try save(rig, "clue-first-3-went-\(name)")
                rig.chrome.scriptRoom(.flareBack)
                rig.store.receive(.asked(AskedNotice(by: "leon", clue: clues[12].ref, askedAt: AskSample.time(9))))
                await rig.until("asked") { rig.asks.line.showing != nil }
                for _ in 0..<20 { await rig.frame() }
                try save(rig, "clue-first-4-ask-\(name)")
                rig.store.receive(.asked(AskedNotice(by: "greg", clue: clues[14].ref, askedAt: AskSample.time(10))))
                for _ in 0..<20 { await rig.frame() }
                await press("L")
                rig.asks.dismiss(clues[14].ref)
                _ = await rig.settled()
                try save(rig, "clue-first-5-ask-small-undo-\(name)")
            }
        }

        // MARK: - Home

        func test_home() async throws {
            try XCTSkipUnless(isAsked)
            for width in [CGFloat(440), 375] {
                for (ground, light) in [(GridGround.studio, "light"), (.observatory, "dark")] {
                    try await home(width: width, ground: ground, name: "home-\(width == 375 ? "se" : "17-pro-max")-\(light)")
                }
            }
        }

        private func home(width: CGFloat, ground: GridGround, name: String) async throws {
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
            .frame(width: width, height: 1100)
            let host = NSHostingView(rootView: screen)
            host.frame = CGRect(x: 0, y: 0, width: width, height: 1100)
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
                bitmapDataPlanes: nil, pixelsWide: Int(width) * 2, pixelsHigh: 2200, bitsPerSample: 8, samplesPerPixel: 4,
                hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
            image.size = host.bounds.size
            host.cacheDisplay(in: host.bounds, to: image)
            let png = try XCTUnwrap(image.representation(using: .png, properties: [:]))
            try png.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        func test_switch() async throws {
            try XCTSkipUnless(isAsked)
            guard let folder = ProcessInfo.processInfo.environment["ASK_PICTURES"] else { return }
            let sheet = RoomFactsSheet(
                ground: .studio, content: RoomFactsContent(label: "Tuesday", detail: "Loose Change"),
                operations: FactsOperations(check: .init(emptyCells: 40), canEndGame: true), solveTimeSeconds: nil,
                firstFillAt: "2026-12-27T19:02:11Z", completedAt: "2026-12-27T19:22:11Z", onCheckPuzzle: {}, onEndGame: {},
                muted: .constant(false)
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
