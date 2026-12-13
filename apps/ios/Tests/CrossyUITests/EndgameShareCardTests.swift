import CrossyCopy
import XCTest

@testable import CrossyUI

// The share card in a completed room (ROADMAP 18.5.4, 18.5.6). The Analysis panel that carried
// it in its header is gone on iOS, so the card stands in the room's bar (ENDGAME.md section 9)
// as the share menu's first row, in the endgame room and on the opted-out device's finished
// board alike. The injected prepare runs with the room's ground through ShareCardModel.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameShareCardTests: XCTestCase {
    // MARK: When the row stands

    // Every completed room offers the card in the bar, the endgame's and the opted-out finished
    // board's: no panel carries it anymore. A room still solving (or abandoned) has no card.
    @MainActor
    func test_offered_inEveryCompletedRoom() {
        let model = ShareCardModel()
        let prepare: @MainActor (GridGround) async -> Bool = { _ in true }
        XCTAssertNotNil(
            ShareMenuCard.make(
                surface: .endgame, model: model, ground: .studio, prepare: prepare))
        XCTAssertNotNil(
            ShareMenuCard.make(
                surface: .board, model: model, ground: .studio, prepare: prepare))
        XCTAssertNil(
            ShareMenuCard.make(
                surface: .solving, model: model, ground: .studio, prepare: prepare))
    }

    // A composition with no way to mint (the offline demo, the labs) offers no row, never a
    // dead control.
    @MainActor
    func test_notOffered_withNoWayToMint() {
        XCTAssertNil(
            ShareMenuCard.make(
                surface: .endgame, model: ShareCardModel(), ground: .studio, prepare: nil))
    }

    // MARK: What it is given

    // The row's act runs the prepare with the room's ground, so the server
    // renders the card that matches the room's appearance (ID-3).
    @MainActor
    func test_act_runsThePrepareWithTheRoomsGround() async throws {
        let model = ShareCardModel()
        var asked: [GridGround] = []
        let card = try XCTUnwrap(
            ShareMenuCard.make(
                surface: .endgame, model: model, ground: .observatory,
                prepare: { ground in
                    asked.append(ground)
                    return true
                }))
        card.act()
        XCTAssertEqual(model.phase, .busy)
        await settle(model)
        XCTAssertEqual(asked, [.observatory])
        XCTAssertEqual(model.phase, .idle)
    }

    // The row reads the model's phase, so a failed mint shows on the next open.
    @MainActor
    func test_row_readsTheModelsPhase() async throws {
        let model = ShareCardModel()
        model.share { false }
        await settle(model)
        let card = try XCTUnwrap(
            ShareMenuCard.make(
                surface: .endgame, model: model, ground: .studio, prepare: { _ in false }))
        XCTAssertEqual(card.phase, .failed)
    }

    // MARK: Its words and glyph (ID-5: one lexicon per intent)

    // A menu row speaks its title, so the title is the card's spoken label: the action at
    // rest, the wait while busy, and the whole failure, not a bare "Try again".
    func test_title_isTheButtonsSpokenLabel() {
        XCTAssertEqual(ShareMenuCard.title(.idle), Copy.share.card.action)
        XCTAssertEqual(ShareMenuCard.title(.busy), Copy.share.card.preparing)
        XCTAssertEqual(ShareMenuCard.title(.failed), Copy.share.card.failed)
        XCTAssertEqual(ShareMenuCard.hint, Copy.share.card.hint)
    }

    // The card is an image, so its glyph is a photo, apart from the invite's Share… row; a
    // failure carries a retry arrow.
    func test_symbol_isAPhoto_andTheRetryArrowAfterAFailure() {
        XCTAssertEqual(ShareMenuCard.symbol(.idle), "photo")
        XCTAssertEqual(ShareMenuCard.symbol(.busy), "photo")
        XCTAssertEqual(ShareMenuCard.symbol(.failed), "arrow.clockwise")
        XCTAssertNotEqual(ShareMenuCard.symbol(.idle), ShareMenuList.symbol(.share))
    }

    // A tap while the card is being made does nothing (the model drops it too), so the row
    // stands disabled, and the pill says it is working.
    func test_busy_disablesTheRow_andThePillShowsItsWork() {
        XCTAssertTrue(ShareMenuCard.isEnabled(.idle))
        XCTAssertFalse(ShareMenuCard.isEnabled(.busy))
        XCTAssertTrue(ShareMenuCard.isEnabled(.failed))
        XCTAssertTrue(ShareMenuCard.pillShowsWork(.busy))
        XCTAssertFalse(ShareMenuCard.pillShowsWork(.idle))
        XCTAssertFalse(ShareMenuCard.pillShowsWork(.failed))
    }

    // VoiceOver hears the pill's state while the card is made: the wait as its value.
    func test_pillValue_speaksTheWait() {
        XCTAssertEqual(ShareMenuCard.pillValue(.busy), Copy.share.card.preparing)
        XCTAssertNil(ShareMenuCard.pillValue(.idle))
        XCTAssertNil(ShareMenuCard.pillValue(.failed))
    }

    @MainActor
    private func settle(_ model: ShareCardModel) async {
        for _ in 0..<200 where model.phase == .busy {
            await Task.yield()
        }
    }
}
