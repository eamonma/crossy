// The pages themselves while they say something in place: nothing on them moves for a message or for its going.
// IN_PLACE_PICTURES names a folder to draw them into, for a person to look at.

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyCrews
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class InPlacePageTests: XCTestCase {
        private let server = CrewsStandIn()
        private let hands = HandClock()

        /// A page in a window on no screen.
        @MainActor private final class Page {
            let host: NSHostingView<AnyView>
            private let window: NSWindow
            private let size: CGSize

            init(_ view: some View, width: CGFloat, ground: GridGround, type: DynamicTypeSize) {
                size = CGSize(width: width, height: 2400)
                host = NSHostingView(
                    rootView: AnyView(
                        view.environment(\.colorScheme, ground.isDark ? .dark : .light)
                            .environment(\._accessibilityReduceMotion, true)
                            .environment(\.dynamicTypeSize, type)
                            .environment(\.scenePhase, .active)
                            .frame(width: width, height: 2400)))
                host.frame = CGRect(origin: .zero, size: size)
                window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.appearance = NSAppearance(named: ground.isDark ? .darkAqua : .aqua)
                window.contentView = host
            }

            func settle(_ frames: Int = 30) async {
                for _ in 0..<frames {
                    try? await Task.sleep(for: .milliseconds(16))
                    host.layoutSubtreeIfNeeded()
                    host.displayIfNeeded()
                }
            }

            /// Where the last thing on the page ends. The window is taller than the page, so all of it is drawn.
            var length: CGFloat {
                let image = picture(scale: 1)
                let page = image.colorAt(x: 2, y: Int(size.height) - 2)
                for y in stride(from: Int(size.height) - 2, to: 0, by: -1) {
                    // The middle of the last card on the left.
                    if image.colorAt(x: Int(size.width) / 4, y: y) != page { return CGFloat(y) }
                }
                return 0
            }

            private func picture(scale: CGFloat) -> NSBitmapImageRep {
                let image = NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale),
                    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
                image.size = size
                host.cacheDisplay(in: host.bounds, to: image)
                return image
            }

            func save(_ name: String) throws {
                guard let folder = ProcessInfo.processInfo.environment["IN_PLACE_PICTURES"] else { return }
                try XCTUnwrap(picture(scale: 2).representation(using: .png, properties: [:]))
                    .write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
            }
        }

        @MainActor private struct Home {
            let page: Page
            let crews: CrewsModel
            let asks: AskHomeModel
            var places: Places { crews.places }
        }

        private static let long = "Wilhelmina Fitzwilliam-Oyelaran\u{2019}s Thursday Night Crossword Club"

        /// The last room has no note, so where it ends says whether anything above it moved.
        private func home(
            width: CGFloat = 402, ground: GridGround = .studio, type: DynamicTypeSize = .large, invited: Int = 0
        ) async -> Home {
            server.crewList = .success([
                Sample.crew("sun"), Sample.crew("long", name: Self.long), Sample.crew("late", name: "Late Shift"),
                Sample.crew("duo", name: "Duo"),
            ])
            server.list = Sample.list(
                waiting: ["p1", "p2", "p3"].prefix(invited).map { id in
                    Sample.waiting(Sample.puzzle(id, crew: Sample.brief(id, name: "Tea for Two")))
                })
            let shelf = CrewsShelfStore(UserDefaults(suiteName: "InPlacePageTests")!)
            let crews = CrewsModel(port: server, sleep: hands.sleep, shelf: shelf)
            crews.stand(at: .home)
            crews.account("maya", features: ["crews"])
            crews.inFront(true)
            let port = AskHomeStandIn()
            let ask = AskSample.ask(36, .down, by: "greg", at: 2).saying("Sharp turn")
            port.answer = .asks(
                Asks(rooms: [
                    AskSample.room("out", inRoom: false, title: "Tuesday Mini", asks: [ask]),
                    AskSample.room("in", asks: [ask]),
                    AskSample.room("in2", asks: [ask, AskSample.ask(6, .across, by: "ana", name: "Ana")]),
                    AskSample.room("last", asks: [ask]),
                ]), tag: nil)
            let asks = AskHomeModel(port: port, places: crews.places)
            asks.account(isSignedIn: true)
            await asks.read()
            let rooms = ["in", "other", "third", "in2", "last", "end"].enumerated().map { i, id in
                RoomCardModel(
                    gameId: id, name: nil,
                    puzzleTitle: ["Loose Change", "Sunday", "Long Division", "Themeless", "Mini", "Small Hours"][i], rows: 3, cols: 3,
                    mask: ["..#", "...", "#.."], memberCount: 1, createdBy: "me", createdAt: "2026-12-2\(7 - i)T10:00:00Z",
                    completedAt: nil, abandonedAt: nil, lastActivityAt: nil,
                    members: [.init(userId: "me", name: "Eleanor", avatarUrl: nil, isHost: true, isSpectator: false)],
                    inviteCode: nil)
            }
            let screen = RoomsScreen(
                loadPage: { _ in .success(RoomsPage(rooms: rooms, nextBefore: nil)) }, onOpenRoom: { _, _ in },
                onJoinWithCode: {}, account: AccountIdentity(userId: "me", displayName: "Eleanor", provider: nil),
                onOpenSettings: {},
                crews: CrewsOnRooms(
                    model: crews, onOpenCrew: { _ in }, onOpenPuzzle: { _, _ in }, onOpenMaking: { _, _ in },
                    onStart: { _ in }), asks: asks)
            let page = Page(screen, width: width, ground: ground, type: type)
            await page.settle(40)
            return Home(page: page, crews: crews, asks: asks)
        }

        // MARK: - Rooms

        func testNothingOnRoomsMovesForAMessageOrItsGoing() async throws {
            let home = await home()
            let was = home.page.length
            XCTAssertGreaterThan(was, 400)
            for note in home.asks.rooms { home.asks.dismiss(note) }
            home.crews.leave(Sample.crew("long", name: Self.long), link: nil)
            await home.page.settle()
            XCTAssertEqual(home.places.said.count, 5)
            XCTAssertEqual(home.page.length, was, accuracy: 0.5)
            try home.page.save("rooms-everything-undone")
            await hands.pass(.seconds(8))
            // The notes keep the app's own time, which is not turned by hand here.
            for room in ["out", "in", "in2", "last"] { home.places.finish(.note(room)) }
            await home.page.settle()
            XCTAssertTrue(home.places.said.isEmpty)
            XCTAssertEqual(home.page.length, was, accuracy: 0.5, "what they had stays until the page is moved")
            try home.page.save("rooms-spent")
            home.places.pageMoved()
            await home.page.settle()
            XCTAssertLessThan(home.page.length, was)
        }

        func testNothingMovesForAnInvitationPutOff_orForWhyOneFailed() async throws {
            for count in [1, 3] {
                let home = await home(invited: count)
                let was = home.page.length
                await home.crews.join(invitation: "p1")
                await home.page.settle()
                XCTAssertEqual(home.places.said[.invitation("p1")]?.isFailure, true)
                XCTAssertEqual(home.page.length, was, accuracy: 0.5)
                try home.page.save("invitation-failed-\(count)")
                let others = ["p2", "p3"].prefix(count - 1)
                server.list = Sample.list(
                    waiting: others.map { Sample.waiting(Sample.puzzle($0, crew: Sample.brief($0, name: "Tea for Two"))) })
                await home.crews.notNow("p1")
                await home.page.settle()
                XCTAssertEqual(home.places.said[.invitation("p1")]?.hasUndo, true)
                try home.page.save("invitation-put-off-\(count)")
                if count == 3 { XCTAssertEqual(home.page.length, was, accuracy: 0.5) }
            }
        }

        func testTheTitleSaysWhatHasNoPlace() async throws {
            let home = await home()
            let was = home.page.length
            home.crews.say(Copy.crews.error.withdrawn, isFailure: true)
            await home.page.settle()
            XCTAssertEqual(home.page.length, was, accuracy: 0.5)
            try home.page.save("rooms-title")
            home.crews.say(Copy.crews.finish.puzzle.joined(puzzle: "Loose Change", crew: Self.long)) {}
            await home.page.settle()
            XCTAssertEqual(home.page.length, was, accuracy: 0.5)
            try home.page.save("rooms-title-undo")
        }

        func testPictures() async throws {
            try XCTSkipUnless(ProcessInfo.processInfo.environment["IN_PLACE_PICTURES"] != nil)
            for (width, ground, type, name) in [
                (CGFloat(402), GridGround.observatory, DynamicTypeSize.large, "dark"), (375, .studio, .large, "se"),
                (402, .studio, .accessibility5, "largest"),
            ] {
                let home = await home(width: width, ground: ground, type: type, invited: 1)
                try home.page.save("\(name)-rooms-before")
                for note in home.asks.rooms.dropLast() { home.asks.dismiss(note) }
                if let last = home.asks.rooms.last { home.places.post(Copy.common.errors.network, at: .note(last.face.gameId), isFailure: true) }
                home.crews.leave(Sample.crew("long", name: Self.long), link: nil)
                await home.crews.notNow("p1")
                home.crews.say(Copy.crews.finish.puzzle.joined(puzzle: "Loose Change", crew: Self.long)) {}
                await home.page.settle()
                try home.page.save("\(name)-rooms")
            }
        }

        // MARK: - A crew's page

        func testNothingMovesOnACrewsPage() async throws {
            let home = await home()
            let games = ["g1", "g2", "g3"].map { id in
                CrewPuzzleSolved(
                    face: Sample.face(id), solve: CrewSolve(seconds: 60, by: ["maya"], others: 0),
                    completedAt: "2026-12-22T19:41:00.000Z", open: true, canRemovePuzzle: true)
            }
            server.page = .success(
                CrewPage(
                    crew: Sample.crew(making: [Sample.making()], lastSolvedAt: "2026-12-22T19:41:00.000Z"),
                    link: CrewLink(address: "https://crossy.party/crew/a"), games: games, nextBefore: "x"))
            let screen = CrewPageScreen(
                crewId: "sun", crews: home.crews, onRoom: { _ in }, onSolved: { _, _ in }, onWait: { _ in },
                onStart: { _ in }, onShare: { _ in }, onHome: {})
            let page = Page(screen, width: 402, ground: .studio, type: .large)
            await page.settle(40)
            try page.save("crew-before")
            home.places.post(Copy.common.errors.network, at: .invitations("sun"), isFailure: true)
            home.places.post(Copy.common.errors.network, at: .older("sun"), isFailure: true)
            home.places.post(Copy.crews.error.neverMade, at: .making("w"), isFailure: true)
            home.places.post(Copy.crews.said.puzzleRemoved(puzzle: "Loose Change"), at: .puzzle("g2"))
            home.crews.say(Copy.crews.said.newLink)
            await page.settle()
            try page.save("crew-says")
        }
    }
#endif

#if canImport(AppKit)
    /// A room's clue bar while the room says something in it.
    @MainActor
    final class InPlaceRoomTests: XCTestCase {
        private func save(_ rig: AskRoomRig, _ name: String) throws {
            guard let folder = ProcessInfo.processInfo.environment["IN_PLACE_PICTURES"] else { return }
            try XCTUnwrap(rig.pixels().representation(using: .png, properties: [:]))
                .write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        func testTheClueBarSaysIt_andTheNextKeyGivesTheClueBack() async throws {
            let rig = await AskRoomRig().settled()
            let before = rig.pixels().tiffRepresentation
            rig.notice.post(.askDismissed(label: "36 Down"), undo: {}, gone: {})
            _ = await rig.settled()
            XCTAssertNotEqual(rig.pixels().tiffRepresentation, before)
            try save(rig, "room-dismissed")
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            _ = await rig.settled()
            XCTAssertNotNil(rig.notice.said, "Undo is small, and still there")
            try save(rig, "room-dismissed-typing")
            rig.notice.post(.linkCopied)
            _ = await rig.settled()
            rig.chrome.scriptDeckTouch(.letter("K"), down: false)
            rig.chrome.scriptDeckTouch(.letter("L"), down: true)
            await rig.until("a key ends words with nothing to press") { rig.notice.said == nil }
        }

        /// Somebody's ask is small at the end of the bar, and waits there while a message has all of the bar.
        func testAnAskAtTheEndOfTheBar_isOutOfTheWayOfAMessage() async throws {
            func said(asked: Bool) async -> NSBitmapImageRep {
                let rig = await AskRoomRig().settled()
                if asked {
                    let clue = rig.clues.across[4]
                    rig.store.receive(.asked(AskedNotice(by: "greg", clue: clue.ref, askedAt: AskSample.time(9))))
                    await rig.until("the line is up") { rig.asks.line.showing != nil }
                    rig.chrome.scriptDeckTouch(.letter("K"), down: true)
                    rig.ahead.seconds = 60
                    await rig.until("and small") { !rig.asks.line.isWhole }
                }
                rig.notice.post(.askDismissed(label: "36 Down"), undo: {}, gone: {})
                _ = await rig.settled()
                try? save(rig, "room-dismissed-asked-\(asked)")
                return rig.pixels(scale: 1)
            }
            let slot = AskRoomRig().layout.clueSlot
            let (one, two) = (await said(asked: false), await said(asked: true))
            for x in stride(from: Int(slot.midX), to: Int(slot.maxX) - 12, by: 5) {
                XCTAssertEqual(
                    one.colorAt(x: x, y: Int(slot.midY))?.redComponent ?? 0,
                    two.colorAt(x: x, y: Int(slot.midY))?.redComponent ?? 1, accuracy: 0.03, "\(x)")
            }
        }

        func testPictures() async throws {
            try XCTSkipUnless(ProcessInfo.processInfo.environment["IN_PLACE_PICTURES"] != nil)
            for (phone, ground, type, name) in [
                (AskRoomRig.Phone.proMax, GridGround.observatory, DynamicTypeSize.large, "dark"), (.se, .studio, .large, "se"),
                (.proMax, .studio, .accessibility5, "largest"),
            ] {
                let rig = await AskRoomRig(on: phone, ground: ground, type: type).settled()
                let away = [AskSample.member("leon", "Leon Fischer", slot: 1), AskSample.member("ana", "Ana", slot: 3)]
                rig.notice.post(
                    .roomCalled(label: "36 Down", clue: ClueName(number: 36, direction: .down), away: away))
                _ = await rig.settled()
                try save(rig, "\(name)-room-called")
                rig.notice.post(.askDismissed(label: "36 Down"), undo: {}, gone: {})
                _ = await rig.settled()
                try save(rig, "\(name)-room-dismissed")
                rig.notice.post(.endGameFailed)
                _ = await rig.settled()
                try save(rig, "\(name)-room-failed")
            }
            let finished = await AskRoomRig(status: .completed).settled()
            finished.notice.post(.shareCardFailed)
            _ = await finished.settled()
            try save(finished, "finished-room")
            let watching = await AskRoomRig(role: .spectator).settled()
            watching.notice.post(.joinInFailed(.offline))
            _ = await watching.settled()
            try save(watching, "watching-room")
        }
    }
#endif
