import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// A wide window's places as the room's layout (Wide/). The layout here is made up: what is tested is that the room
// does as it is told, at every window an iPad gives it, and that with nobody to tell it, it is the phone's room.

final class WideLayoutTests: XCTestCase {
    private static let windows: [CGSize] = [
        CGSize(width: 1210, height: 834), CGSize(width: 834, height: 1210), CGSize(width: 1376, height: 1032),
        CGSize(width: 1032, height: 1376), CGSize(width: 951, height: 669), CGSize(width: 605, height: 834),
    ]
    private static let safe = SolveSafeArea(top: 74, bottom: 20)

    private func window(
        _ screen: CGSize, size: Int = 15, holds: WideWindow.Holds = .keys, text: SlotTextSize = .large
    ) -> WideWindow {
        WideWindow(screen: screen, safeArea: Self.safe, textSize: text, rows: size, cols: size, holds: holds)
    }

    /// The board at the left, everything else in a column beside it, and the keys along the foot.
    private func places(in window: WideWindow) -> WidePlaces {
        let (w, h) = (window.screen.width, window.screen.height)
        let foot = h - window.safeArea.bottom - 8
        let letters = WidePlaces.Letters(x: 40, y: foot - 168, width: w - 80, keyHeight: 52, rowPitch: 58)
        let floor = window.holds == .keys ? letters.y - 10 : foot
        let board = CGRect(x: 20, y: 80, width: min(floor - 80, w - 320), height: floor - 80)
        let x = board.maxX + 24
        let column = CGRect(x: x, y: 80, width: w - 20 - x, height: floor - 80)
        return WidePlaces(
            board: board, clue: CGRect(x: x, y: 80, width: column.width, height: 90), clueSetter: .layout,
            typeSteps: 3, letters: window.holds == .keys ? letters : nil,
            verbs: CGRect(x: x, y: floor - 52, width: column.width, height: 52),
            words: CGRect(x: x, y: floor - 150, width: column.width, height: 90), story: column)
    }

    private func layout(_ window: WideWindow) -> SolveLayout { SolveLayout(places(in: window), in: window) }

    private func each(_ holds: WideWindow.Holds = .keys, _ check: (WideWindow, WidePlaces, SolveLayout) -> Void) {
        for screen in Self.windows {
            for size in [5, 15, 21, 25] {
                let window = window(screen, size: size, holds: holds)
                check(window, places(in: window), layout(window))
            }
        }
    }

    // MARK: - The room does as it is told

    func test_everythingStandsWhereTheLayoutPutIt() {
        each { window, places, layout in
            XCTAssertEqual(layout.screen, window.screen)
            XCTAssertEqual(layout.clueSlot, places.clue)
            XCTAssertEqual(layout.words, places.words)
            XCTAssertEqual(layout.verbRow, places.verbs)
            XCTAssertEqual(layout.letterRows, (0..<3).compactMap { places.letters?.row($0) })
            XCTAssertEqual(layout.deck, layout.letterDeck, "the verbs may stand anywhere")
            XCTAssertEqual(layout.metrics.keyHeight, 52)
            XCTAssertEqual(layout.metrics.rowPitch, 58)
            XCTAssertEqual(EndgameSurface.page(in: layout).frame, places.story)
            XCTAssertEqual(EndgameSurface.page(in: layout).safeBottom, 20)
            XCTAssertEqual(EndgameSurface.bay(in: layout), places.story)
        }
    }

    /// The board's own space begins at the screen's top, as on a phone, and at the board's side. Drawn in it, the
    /// board opens inside its place, square and in the middle, and what stands beside it is told exactly where.
    func test_theBoardOpensInItsPlace_L4() {
        each { window, places, layout in
            let what = "\(window.screen) \(window.rows)"
            let viewport = layout.boardDrawing
            XCTAssertEqual(viewport, layout.gridViewport, "nothing is drawn on under the clue")
            XCTAssertFalse(layout.drawsUnderClueBar)
            let drawn = BoardLimits(
                viewport: viewport.size, rows: window.rows, cols: window.cols,
                occlusion: layout.gridOcclusion(rows: window.rows, cols: window.cols, in: viewport), reach: .none
            ).opening.frame(rows: window.rows, cols: window.cols).offsetBy(dx: viewport.minX, dy: viewport.minY)
            let board = layout.restingBoard(rows: window.rows, cols: window.cols)
            XCTAssertTrue(places.board.insetBy(dx: -0.01, dy: -0.01).contains(board), what)
            // A grid too large to read whole goes from side to side of its place, and is moved about in it.
            let square = min(places.board.width, places.board.height) / CGFloat(window.rows)
            guard square >= GridCamera.legibilityFloorScale * GridModule.unit else {
                return XCTAssertTrue(board.width == places.board.width || board.height == places.board.height, what)
            }
            XCTAssertEqual(board.minX, drawn.minX, accuracy: 0.01, what)
            XCTAssertEqual(board.minY, drawn.minY, accuracy: 0.01, what)
            XCTAssertEqual(board.width, drawn.width, accuracy: 0.01, what)
            XCTAssertEqual(board.height, board.width, accuracy: 0.01, what)
            XCTAssertEqual(board.midX, places.board.midX, accuracy: 0.01, what)
        }
    }

    func test_theVerbsInTwoRowsFillTheirBlock_andTheFanStandsInTheirPlaces_A11() {
        for width in [200, 257, 340] as [CGFloat] {
            let block = CGRect(x: 900, y: 500, width: width, height: 110)
            let verbs = VerbBlock(in: block)
            let keys = verbs.keys
            let all = [keys.reaction, keys.pencil, verbs.upper[2], keys.previous, keys.direction, keys.next]
            XCTAssertEqual(all.dropFirst().reduce(all[0]) { $0.union($1) }, block)
            for key in all {
                XCTAssertGreaterThanOrEqual(key.width, 44)
                XCTAssertEqual(key.height, 52)
            }
            let fan = verbs.fan(count: 5, withCall: true)
            XCTAssertEqual(fan.slots.count, 5)
            for slot in fan.slots + [fan.call] {
                XCTAssertGreaterThanOrEqual(slot.width, 44)
                XCTAssertTrue(block.insetBy(dx: -0.01, dy: -0.01).contains(slot))
                XCTAssertFalse(slot.insetBy(dx: 0.5, dy: 0.5).intersects(keys.reaction), "the reaction key stays")
            }
        }
    }

    func test_theTypeIsSomeSizesLarger_andStopsWhereThePhonesDoes_A1() {
        let screen = Self.windows[0]
        XCTAssertEqual(layout(window(screen)).slotType, SlotTypeScale(.xxxLarge))
        XCTAssertEqual(layout(window(screen, text: .xxxLarge)).slotType, SlotTypeScale(SlotTypeScale.clamp))
        XCTAssertEqual(layout(window(screen, text: .accessibility5)).slotType, SlotTypeScale(SlotTypeScale.clamp))
    }

    // MARK: - Keys, or none

    func test_withNoKeysTheLettersWaitUnderTheWindowsFoot() {
        each(.noKeys) { window, _, layout in
            XCTAssertFalse(layout.hasLetters)
            XCTAssertGreaterThanOrEqual(layout.letterRows[0].minY, window.screen.height)
            XCTAssertGreaterThanOrEqual(layout.deckRise, 0)
            XCTAssertEqual(layout.keyboardClaim.height, 0)
        }
        each { _, _, layout in XCTAssertTrue(layout.hasLetters) }
    }

    /// A layout may want no letter keys where there could be some. It has their room, and the rest of the room does
    /// without them as it does when they are away.
    func test_aLayoutMayWantNoKeysAlthoughNoneAreAway() throws {
        let bare = WideLayout(
            id: "bare", name: { "" }, picture: .lists, hasKeys: false, solving: { ListsPlaces.of($0) },
            beside: { _ in fatalError("never drawn") })
        for screen in Self.windows {
            let places = try XCTUnwrap(bare.places(in: window(screen, holds: .keys)))
            XCTAssertNil(places.keysButton, "there is nothing for it to bring back")
            XCTAssertEqual(places.board, WideLayout.lists.places(in: window(screen, holds: .noKeys))?.board)
            let layout = SolveLayout(places, in: window(screen, holds: .keys))
            XCTAssertFalse(layout.hasLetters)
            let room = DeckClaimRoom(
                opening: false, status: .ongoing, spectating: false, hasLetters: layout.hasLetters,
                sheetPresented: false)
            XCTAssertEqual(DeckClaim.resolve(room, height: layout.keyboardClaim.height), .keys)
            XCTAssertEqual(bare.places(in: window(screen, holds: .story)), WideLayout.lists.places(in: window(screen, holds: .story)))
        }
    }

    /// A floating video stands just over the letters, wherever the clue is.
    func test_aFloatingVideoRestsOverTheLetters() {
        each { window, _, layout in
            XCTAssertLessThan(layout.pictureInPictureRestLine, layout.letterRows[0].minY)
            XCTAssertGreaterThan(layout.keyboardClaim.minY, layout.pictureInPictureRestLine)
            XCTAssertEqual(layout.keyboardClaim.maxY, window.screen.height)
        }
    }

    func test_whatTheWindowHolds() {
        func holds(_ surface: PostGameSurface, _ status: RoomStatus, watching: Bool = false, shown: Bool)
            -> WideWindow.Holds
        {
            .init(surface: surface, status: status, isWatching: watching, areKeysShown: shown)
        }
        XCTAssertEqual(holds(.solving, .ongoing, shown: true), .keys)
        XCTAssertEqual(holds(.solving, .ongoing, shown: false), .noKeys)
        XCTAssertEqual(holds(.solving, .ongoing, watching: true, shown: true), .noKeys, "somebody watching")
        XCTAssertEqual(holds(.solving, .abandoned, shown: true), .noKeys, "a room its host ended")
        XCTAssertEqual(holds(.board, .completed, shown: true), .noKeys, "a finished board with its clues")
        XCTAssertEqual(holds(.endgame, .completed, shown: true), .story)
    }

    // MARK: - A phone

    func test_aWindowNoLayoutTakesIsThePhonesRoom() {
        let phone = window(CGSize(width: 393, height: 852))
        let made = SolveLayout.make(screen: phone.screen, safeArea: phone.safeArea, textSize: phone.textSize)
        XCTAssertNil(made.places)
        XCTAssertTrue(made.hasLetters)
        XCTAssertTrue(made.hasClueBar)
        XCTAssertTrue(made.drawsUnderClueBar)
        XCTAssertEqual(made.words, made.letterDeck)
        XCTAssertEqual(made.deck, made.letterRows[0].union(made.verbRow))
        XCTAssertEqual(made.pictureInPictureRestLine, made.clueSlot.maxY)
        XCTAssertEqual(EndgameSurface.bay(in: made), made.clueSlot.union(made.verbRow))
        XCTAssertEqual(
            EndgameSurface.page(in: made).frame,
            CGRect(x: 0, y: made.boardBand.maxY, width: 393, height: 852 - made.boardBand.maxY))
    }

    // MARK: - Who is on which clue

    func test_everybodyElseWhoPlaysIsOnTheClueTheyAreOn() {
        let across = ClueEntry(number: 1, text: "One", cells: [0, 1, 2], isAcross: true)
        let down = ClueEntry(number: 1, text: "Two", cells: [0, 3, 6], isAcross: false)
        func person(
            _ id: String, at cell: Int? = 0, isAcross: Bool = true, here: Bool = true, watching: Bool = false
        ) -> RosterMember {
            RosterMember(
                userId: id, displayName: id, wireColor: "", avatarUrl: nil, isHost: false, isSpectator: watching,
                connected: here, cursor: cell.map { RosterCursor(cell: $0, isAcross: isAcross) })
        }
        let found = ClueLists.people(
            [
                person("me"), person("ana"), person("ben", isAcross: false), person("cy", at: 2),
                person("gone", here: false), person("watching", watching: true), person("nowhere", at: nil),
                person("elsewhere", at: 8),
            ], me: "me", clues: ClueBook(across: [across], down: [down]))
        XCTAssertEqual(found.mapValues { $0.map(\.userId) }, [across.id: ["ana", "cy"], down.id: ["ben"]])
    }
}
