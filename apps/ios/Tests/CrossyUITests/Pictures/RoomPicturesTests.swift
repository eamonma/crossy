// The whole solve screen with a puzzle that has a picture (PROTOCOL.md section 12, "A picture on the board"):
// the board does not wait for one, and Plain grid is this person's own.

#if canImport(AppKit)
    import AppKit
    import CrossyProtocol
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class RoomPicturesTests: XCTestCase {
        @MainActor private final class Mark { var isOn = false }

        private var suite: String?

        override func tearDown() async throws {
            if let suite { UserDefaults.standard.removePersistentDomain(forName: suite) }
        }

        private func prefs() throws -> NavigationSettingsStore {
            let name = "RoomPicturesTests.\(UUID().uuidString)"
            suite = name
            return NavigationSettingsStore(defaults: try XCTUnwrap(UserDefaults(suiteName: name)))
        }

        /// Holds a picture back until it is let go.
        private actor Line {
            private var waiting: [CheckedContinuation<Void, Never>] = []
            private var isOpen = false
            func open() {
                isOpen = true
                waiting.forEach { $0.resume() }
                waiting = []
            }
            func read(_ data: Data) async -> Data? {
                if !isOpen { await withCheckedContinuation { waiting.append($0) } }
                return data
            }
        }

        private let layer = ArtLayer(
            picture: String(repeating: "a", count: 64), alt: nil, frame: ArtFrame(x: 0, y: 0, w: 15, h: 15))

        private func wait(line: UInt = #line, until isDone: @MainActor () -> Bool) async throws {
            let end = Date().addingTimeInterval(3)
            while !isDone(), Date() < end { try await Task.sleep(for: .milliseconds(10)) }
            XCTAssertTrue(isDone(), line: line)
        }

        private func mount(
            _ board: SalienceBoard, _ pictures: BoardPictures, _ prefs: NavigationSettingsStore
        ) -> NSWindow {
            let room = SolveScreen(store: board.store, puzzle: board.puzzle)
                .environment(\.roomPictures, RoomPictures(pictures: pictures, prefs: prefs))
            let host = NSHostingView(rootView: room)
            host.frame = CGRect(x: 0, y: 0, width: 393, height: 852)
            let window = NSWindow(
                contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.contentView = host
            host.layoutSubtreeIfNeeded()
            return window
        }

        func test_theBoardIsThereAtOnce_andThePictureComesToIt_thenPlainGridTakesItAway() async throws {
            let board = SalienceBoard(size: 15, friends: [])
            let bytes = MadePicture.flat([MadePicture.night])
            let line = Line()
            let pictures = BoardPictures { _ in await line.read(bytes) }
            let prefs = try prefs()
            let window = mount(board, pictures, prefs)
            // The puzzle's layers come after the screen, as a live room's do.
            pictures.lay([layer], on: board.puzzle)
            try await wait { pictures.isPictured }
            try await Task.sleep(for: .milliseconds(50))
            XCTAssertNil(pictures.art(on: .studio))
            await line.open()
            try await wait { pictures.art(on: .studio) != nil }
            prefs.plainGrid = true
            try await wait { pictures.art(on: .studio) == nil }
            prefs.plainGrid = false
            try await wait { pictures.art(on: .studio) != nil }
            window.contentView = nil
        }

        func test_aFinishedRoomAsksForNone() async throws {
            let done = SalienceBoard(size: 15, friends: [], completed: true)
            let asked = Mark()
            let pictures = BoardPictures { _ in
                await MainActor.run { asked.isOn = true }
                return nil
            }
            pictures.lay([layer], on: done.puzzle)
            let window = mount(done, pictures, try prefs())
            try await Task.sleep(for: .milliseconds(200))
            XCTAssertFalse(asked.isOn)
            window.contentView = nil
        }

        func test_theSwitchIsOnlyInARoomThatIsBeingSolvedAndHasAPicture() throws {
            let puzzle = GridPuzzle(rows: 15, cols: 15, blocks: [])
            let pictures = BoardPictures { _ in nil }
            let room = RoomPictures(pictures: pictures, prefs: try prefs())
            XCTAssertNil(room.plainGrid(in: .ongoing))
            pictures.lay([layer], on: puzzle)
            XCTAssertNil(room.plainGrid(in: .completed))
            let plain = try XCTUnwrap(room.plainGrid(in: .ongoing), "whether or not the picture has come")
            plain.wrappedValue = true
            XCTAssertTrue(room.prefs.plainGrid)
            XCTAssertEqual(room.plainGrid(in: .ongoing)?.wrappedValue, true)
        }
    }
#endif
