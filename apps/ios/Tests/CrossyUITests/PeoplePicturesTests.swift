// A person's picture on the room cards and on the line that says who is calling (PROTOCOL.md section 4): over
// the initial once it has loaded, inside a rim of their colour, and until then exactly the initial.

#if canImport(AppKit)
    import AppKit
    import CrossyDesign
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class PeoplePicturesTests: XCTestCase {
        /// One flat colour nobody in the roster has.
        private static let picture = pictureURL(NSColor(deviceRed: 1, green: 0, blue: 1, alpha: 1))
        private static let notAPicture = "data:text/plain,none"

        private static func pictureURL(_ color: NSColor) -> String {
            let image = bitmap(CGSize(width: 8, height: 8), scale: 1)
            for x in 0..<8 { for y in 0..<8 { image.setColor(color, atX: x, y: y) } }
            return "data:image/png;base64,"
                + image.representation(using: .png, properties: [:])!.base64EncodedString()
        }

        // MARK: - Room cards

        /// Every kind of card in the list shows it, so the list hands each one the cache.
        func test_everyCardInTheRoomsListShowsAPersonsPicture_PROTOCOL4() async {
            let old = "2026-07-01T00:00:00.000Z"
            let lists: [(String, [RoomCardModel])] = [
                ("featured", [room("a", avatarUrl: Self.picture)]),
                (
                    "row",
                    [room("a"), room("b"), room("c", avatarUrl: Self.picture, createdAt: "2026-06-01T00:00:00.000Z")]
                ),
                ("solved lately", [room("a", avatarUrl: Self.picture, completedAt: Date.now.ISO8601Format())]),
                ("solved before", [room("a", avatarUrl: Self.picture, completedAt: old)]),
            ]
            for (kind, rooms) in lists {
                let screen = Screen(
                    RoomsScreen(
                        loadPage: { _ in .success(RoomsPage(rooms: rooms, nextBefore: nil)) },
                        onOpenRoom: { _, _ in }, onJoinWithCode: {}))
                let isShown = await screen.until { $0.pictured > 0 }
                XCTAssertTrue(isShown, kind)
            }
        }

        func test_aCardWithNoPictureYetOrEverIsTheCardWithTheInitial_PROTOCOL4() async throws {
            let cache = AvatarImageCache()
            await loaded(Self.picture, in: cache)
            for ground in GridGround.allCases {
                func draw(_ url: String?, _ cache: AvatarImageCache) throws -> NSBitmapImageRep {
                    try render(
                        RoomCard(model: room("a", avatarUrl: url), ground: ground)
                            .environment(\.avatarImageCache, cache).frame(width: 361))
                }
                let initial = try draw(nil, cache)
                XCTAssertTrue(try draw(Self.picture, AvatarImageCache()).looks(like: initial), "\(ground)")
                XCTAssertTrue(try draw(Self.notAPicture, cache).looks(like: initial), "\(ground)")
                let pictured = try draw(Self.picture, cache)
                XCTAssertGreaterThan(pictured.pictured, 0, "\(ground)")
                XCTAssertEqual(pictured.size, initial.size, "\(ground)")
            }
        }

        // MARK: - The line

        func test_theLineShowsThePictureTheRosterHasForWhoeverCalls_PROTOCOL4_F11() async {
            let roster = AskRoomRig.roster().map { one in
                Participant(
                    userId: one.userId, displayName: one.displayName,
                    avatarUrl: one.userId == "ana" ? Self.picture : nil, color: one.color, role: one.role,
                    connected: one.connected)
            }
            let rig = await AskRoomRig(roster: roster).settled()
            // The room's own bar is not drawn in this window, so the line is the only place it can be.
            XCTAssertEqual(rig.pixels().pictured, 0)
            rig.store.receive(
                .flare(FlareNotice(userId: "ana", cell: rig.clues.across[3].cells[0], direction: .across)))
            // The line stands for five seconds.
            let from = Date()
            var isShown = false
            while !isShown, Date().timeIntervalSince(from) < 5 {
                await rig.frame()
                isShown = rig.pixels().pictured > 0
            }
            XCTAssertTrue(isShown)
        }

        func test_aCallerWithNoPictureYetOrEverIsTheirInitial_PROTOCOL4_F11() async throws {
            let cache = AvatarImageCache()
            await loaded(Self.picture, in: cache)
            for ground in GridGround.allCases {
                func draw(_ url: String?, _ cache: AvatarImageCache) throws -> NSBitmapImageRep {
                    try render(
                        FlareLineView(
                            line: line(avatarUrl: url), ground: ground, slotType: .large, labelColumn: 36,
                            size: CGSize(width: 360, height: 60), onAction: {}, onDismiss: {}
                        )
                        .environment(\.avatarImageCache, cache))
                }
                let initial = try draw(nil, cache)
                XCTAssertTrue(try draw(Self.picture, AvatarImageCache()).looks(like: initial), "\(ground)")
                XCTAssertTrue(try draw(Self.notAPicture, cache).looks(like: initial), "\(ground)")
                let pictured = try draw(Self.picture, cache)
                XCTAssertGreaterThan(pictured.pictured, 0, "\(ground)")
                XCTAssertEqual(pictured.size, initial.size, "\(ground)")
            }
        }

        // MARK: - Set out

        private func room(
            _ id: String, avatarUrl: String? = nil, createdAt: String = "2026-07-01T00:00:00.000Z",
            completedAt: String? = nil
        ) -> RoomCardModel {
            RoomCardModel(
                gameId: id, name: nil, puzzleTitle: "Loose Change", rows: 3, cols: 3, mask: ["..#", "...", "#.."],
                memberCount: 2, createdBy: "me", createdAt: createdAt, completedAt: completedAt, abandonedAt: nil,
                lastActivityAt: nil,
                members: [
                    .init(userId: "me", name: "Eleanor", avatarUrl: nil, isHost: true, isSpectator: false),
                    .init(userId: "ana", name: "Ana", avatarUrl: avatarUrl, isHost: false, isSpectator: false),
                ], inviteCode: nil)
        }

        private func line(avatarUrl: String?) -> FlareLine {
            var book = FlareBook()
            let clue = ClueEntry(number: 1, text: "Opening pair", cells: [0, 1], isAcross: true)
            let clues = ClueBook(across: [clue], down: [])
            _ = book.receive(
                userId: "ana", cell: 0, isAcross: true,
                context: FlareContext(
                    selfUserId: "me", puzzle: GridPuzzle(rows: 2, cols: 2, blocks: []), clues: clues,
                    members: ["ana": FlareMember(name: "Ana", wireColor: "#3BC7B4", avatarUrl: avatarUrl)],
                    boardOnScreen: true, ongoing: true), at: 0)
            return FlareLine.make(book.showing!, action: .none, clues: clues)
        }

        private func loaded(_ url: String, in cache: AvatarImageCache) async {
            cache.load(url)
            cache.load(Self.notAPicture)
            let from = Date()
            while cache.resolvedPlatformImage(for: url) == nil {
                guard Date().timeIntervalSince(from) < 10 else { return XCTFail("the picture never loaded") }
                try? await Task.sleep(for: .milliseconds(5))
            }
        }

        private func render(_ view: some View) throws -> NSBitmapImageRep {
            let renderer = ImageRenderer(content: view)
            renderer.scale = 2
            return NSBitmapImageRep(cgImage: try XCTUnwrap(renderer.cgImage))
        }
    }

    /// A view in a window of its own, so that its tasks run.
    @MainActor
    private final class Screen {
        private let host: NSView
        private let window: NSWindow

        init(_ view: some View) {
            let size = CGSize(width: 402, height: 874)
            host = NSHostingView(rootView: view.frame(width: size.width, height: size.height))
            host.frame = CGRect(origin: .zero, size: size)
            window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.contentView = host
        }

        func until(_ isSo: (NSBitmapImageRep) -> Bool) async -> Bool {
            let from = Date()
            while Date().timeIntervalSince(from) < 5 {
                try? await Task.sleep(for: .milliseconds(16))
                host.layoutSubtreeIfNeeded()
                host.displayIfNeeded()
                let image = bitmap(host.bounds.size, scale: 2)
                host.cacheDisplay(in: host.bounds, to: image)
                if isSo(image) { return true }
            }
            return false
        }
    }

    private func bitmap(_ size: CGSize, scale: CGFloat) -> NSBitmapImageRep {
        let image = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale),
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        image.size = size
        return image
    }

    extension NSBitmapImageRep {
        /// The same to one level of a channel, which is how far two renders of one view can differ.
        fileprivate func looks(like other: NSBitmapImageRep) -> Bool {
            guard let mine = bitmapData, let theirs = other.bitmapData, bytesPerRow == other.bytesPerRow,
                pixelsHigh == other.pixelsHigh
            else { return false }
            return (0..<bytesPerRow * pixelsHigh).allSatisfy { abs(Int(mine[$0]) - Int(theirs[$0])) <= 1 }
        }

        /// How many of its pixels are the picture's.
        fileprivate var pictured: Int {
            guard let data = bitmapData else { return 0 }
            var count = 0
            let step = bitsPerPixel / 8
            for y in 0..<pixelsHigh {
                for x in 0..<pixelsWide {
                    let p = data + y * bytesPerRow + x * step
                    if p[0] > 200, p[1] < 70, p[2] > 200 { count += 1 }
                }
            }
            return count
        }
    }
#endif
