import XCTest

@testable import CrossyUI

// The deck's claim on the system keyboard (apps/ios/DESIGN.md §4, the deck as the
// keyboard). The deck's pixels stay in the room; what the system gets is the deck's
// FRAME, published as the keyboard's through an empty input view on the room's one first
// responder, so Picture in Picture and FaceTime rest above the deck. Two pure pieces
// decide it and are pinned here: what the room wants (`DeckClaim.resolve`) and what the
// host does about it (`DeckClaim.step`). The frame itself is the layout's
// (`SolveLayout.keyboardClaim`).

final class DeckClaimTests: XCTestCase {
    private func room(
        opening: Bool = false, status: RoomStatus = .ongoing, spectating: Bool = false,
        voteCardStanding: Bool = false, sheetPresented: Bool = false,
        voiceOverRunning: Bool = false
    ) -> DeckClaimRoom {
        DeckClaimRoom(
            opening: opening, status: status, spectating: spectating,
            voteCardStanding: voteCardStanding, sheetPresented: sheetPresented,
            voiceOverRunning: voiceOverRunning)
    }

    // MARK: - What the room wants

    func test_seatedOngoingRoom_claimsTheKeyboardAtTheLayoutsHeight() {
        XCTAssertEqual(DeckClaim.resolve(room(), height: 391), .keyboard(height: 391))
    }

    // The withheld birth: no deck is drawn, so nothing is claimed and the room takes no
    // keys. The claim arrives on the settle beat with the deck.
    func test_openingRoom_claimsNothing() {
        XCTAssertEqual(DeckClaim.resolve(room(opening: true), height: 391), .none)
    }

    // A spectator has no deck (EXPERIENCE.md Watching) and types nothing.
    func test_spectator_claimsNothing() {
        XCTAssertEqual(DeckClaim.resolve(room(spectating: true), height: 391), .none)
    }

    // A terminal room retires the deck (RoomTerminal.deckRetired), so the frame goes back
    // to the system; a hardware keyboard still moves the cursor over the finished board.
    func test_terminalRoom_releasesTheKeyboardAndKeepsTheKeys() {
        XCTAssertEqual(DeckClaim.resolve(room(status: .completed), height: 391), .keys)
        XCTAssertEqual(DeckClaim.resolve(room(status: .abandoned), height: 391), .keys)
    }

    // The vote card stands over the deck, which is still on screen under the scrim: the
    // frame stays claimed so a floating window does not jump, and no key reaches the board.
    func test_voteCard_keepsTheKeyboardAndStopsTheKeys() {
        let standing = room(voteCardStanding: true)
        XCTAssertEqual(DeckClaim.resolve(standing, height: 391), .keyboard(height: 391))
        XCTAssertFalse(standing.takesKeys)
        XCTAssertTrue(room().takesKeys)
    }

    // A system sheet owns the screen's input while it stands; a keyboard left up under a
    // sheet would lift it. The claim returns when the sheet leaves.
    func test_sheet_releasesEverything() {
        XCTAssertEqual(DeckClaim.resolve(room(sheetPresented: true), height: 391), .none)
        XCTAssertFalse(room(sheetPresented: true).takesKeys)
    }

    // VoiceOver asks each window what is under a finger, the keyboard's first. The room
    // publishes no frame while it runs, so the keys are what it finds; the keys still
    // take a hardware keyboard, and the deck is still drawn.
    func test_voiceOver_publishesNoFrame_andKeepsTheKeys() {
        let running = room(voiceOverRunning: true)
        XCTAssertEqual(DeckClaim.resolve(running, height: 391), .keys)
        XCTAssertTrue(running.deckStands)
        XCTAssertTrue(running.takesKeys)
        XCTAssertEqual(
            DeckClaim.resolve(room(voteCardStanding: true, voiceOverRunning: true), height: 391),
            .none)
    }

    func test_takesKeys_isTheHardwareKeyboardsOldGate() {
        XCTAssertFalse(room(opening: true).takesKeys)
        XCTAssertFalse(room(spectating: true).takesKeys)
        XCTAssertTrue(room(status: .completed).takesKeys)
    }

    func test_deckStands_onlyForASeatedOngoingSettledRoom() {
        XCTAssertTrue(room().deckStands)
        XCTAssertFalse(room(opening: true).deckStands)
        XCTAssertFalse(room(spectating: true).deckStands)
        XCTAssertFalse(room(status: .completed).deckStands)
        XCTAssertFalse(room(status: .abandoned).deckStands)
        // Covered is not gone.
        XCTAssertTrue(room(voteCardStanding: true).deckStands)
    }

    // MARK: - What the host does

    private func host(
        onScreen: Bool = true, canClaim: Bool = true, isFirstResponder: Bool = false,
        publishedHeight: CGFloat? = nil
    ) -> DeckClaimHost {
        DeckClaimHost(
            onScreen: onScreen, canClaim: canClaim, isFirstResponder: isFirstResponder,
            publishedHeight: publishedHeight)
    }

    func test_step_claimsWhenWantedAndFree() {
        XCTAssertEqual(DeckClaim.step(wanted: .keyboard(height: 391), host: host()), .claim)
        XCTAssertEqual(DeckClaim.step(wanted: .keys, host: host()), .claim)
    }

    func test_step_holdsOnceTheClaimStands() {
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keyboard(height: 391),
                host: host(isFirstResponder: true, publishedHeight: 391)),
            .hold)
        XCTAssertEqual(
            DeckClaim.step(wanted: .keys, host: host(isFirstResponder: true)), .hold)
        XCTAssertEqual(DeckClaim.step(wanted: .none, host: host()), .hold)
    }

    // The room is leaving (a pop began, programmatic or the edge swipe): the claim goes
    // at once, so the list underneath never lays out against a keyboard.
    func test_step_releasesWhenTheRoomLeavesTheScreen() {
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keyboard(height: 391),
                host: host(onScreen: false, isFirstResponder: true, publishedHeight: 391)),
            .release)
        XCTAssertEqual(
            DeckClaim.step(wanted: .keyboard(height: 391), host: host(onScreen: false)), .hold)
    }

    // A cancelled swipe-back puts the room back on screen: the same step claims again.
    func test_step_reclaimsAfterACancelledPop() {
        XCTAssertEqual(
            DeckClaim.step(wanted: .keyboard(height: 391), host: host(onScreen: true)), .claim)
    }

    func test_step_releasesWhenNothingIsWanted() {
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .none, host: host(isFirstResponder: true, publishedHeight: 391)),
            .release)
    }

    // The window is not key yet (cold launch, a deep link's push) or something is
    // presented over the room: the host waits and never fights for first responder.
    func test_step_waitsWhileItCannotClaim() {
        XCTAssertEqual(
            DeckClaim.step(wanted: .keyboard(height: 391), host: host(canClaim: false)), .hold)
        XCTAssertEqual(DeckClaim.step(wanted: .keys, host: host(canClaim: false)), .hold)
    }

    // Losing the ability to claim never drops a claim that stands: the system resigns it
    // itself when it must (a presentation), and the host re-claims after.
    func test_step_neverReleasesAStandingClaimForCanClaimAlone() {
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keyboard(height: 391),
                host: host(canClaim: false, isFirstResponder: true, publishedHeight: 391)),
            .hold)
    }

    // The deck arriving, leaving or changing height under a first responder that stays
    // (keys to keyboard on a seat change, the text size moving the clue slot): the input
    // views reload, first responder is never dropped in between.
    func test_step_reloadsWhenThePublishedFrameIsStale() {
        XCTAssertEqual(
            DeckClaim.step(wanted: .keyboard(height: 391), host: host(isFirstResponder: true)),
            .reload)
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keyboard(height: 412),
                host: host(isFirstResponder: true, publishedHeight: 391)),
            .reload)
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keys, host: host(isFirstResponder: true, publishedHeight: 391)),
            .reload)
    }

    // Back from a locked screen the system can keep the first responder and not put its
    // input view back up. The host forgets what it published when the app turns active,
    // and the same step hands the frame over again without dropping first responder.
    func test_step_handsTheFrameOverAgainOnceThePublishedFrameIsForgotten() {
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keyboard(height: 391),
                host: host(isFirstResponder: true, publishedHeight: nil)),
            .reload)
        // The keys alone have no frame to hand over.
        XCTAssertEqual(
            DeckClaim.step(
                wanted: .keys, host: host(isFirstResponder: true, publishedHeight: nil)),
            .hold)
    }

    // The fallback when the keyboard's window will not pass touches to the deck: the frame
    // goes, the keys stay, and typing is never what gives.
    func test_withoutFrame_keepsTheKeysAndDropsTheKeyboard() {
        XCTAssertEqual(DeckClaim.keyboard(height: 391).withoutFrame, .keys)
        XCTAssertEqual(DeckClaim.keys.withoutFrame, .keys)
        XCTAssertEqual(DeckClaim.none.withoutFrame, .none)
    }

    func test_height_isTheKeyboardsOnly() {
        XCTAssertEqual(DeckClaim.keyboard(height: 391).height, 391)
        XCTAssertNil(DeckClaim.keys.height)
        XCTAssertNil(DeckClaim.none.height)
    }
}

// The fail-safe: if the keyboard's window will not stand clear of the deck (a future system
// reshapes it), the frame is dropped and the room is the room it was before the claim, a
// deck that takes its own touches. Typing is never what gives.
final class DeckClaimGuardTests: XCTestCase {
    func test_clearReadings_grantTheFrame() {
        var guardian = DeckClaimGuard()
        for _ in 0..<10 { XCTAssertFalse(guardian.observe(standsClear: true)) }
        XCTAssertFalse(guardian.refused)
        XCTAssertEqual(guardian.grant(.keyboard(height: 391)), .keyboard(height: 391))
    }

    func test_twoClosedReadingsRunning_refuseTheFrame() {
        var guardian = DeckClaimGuard()
        XCTAssertFalse(guardian.observe(standsClear: false))
        XCTAssertFalse(guardian.refused)
        XCTAssertTrue(guardian.observe(standsClear: false))
        XCTAssertTrue(guardian.refused)
    }

    // A view crossing the keyboard's window mid-transition reads closed once.
    func test_oneClosedReading_isForgiven() {
        var guardian = DeckClaimGuard()
        XCTAssertFalse(guardian.observe(standsClear: false))
        XCTAssertFalse(guardian.observe(standsClear: true))
        XCTAssertFalse(guardian.observe(standsClear: false))
        XCTAssertFalse(guardian.refused)
    }

    // Refused, the room asks for what main asked for: the keys, no input view.
    func test_refused_theRoomIsTheRoomBeforeTheClaim() {
        var guardian = DeckClaimGuard()
        _ = guardian.observe(standsClear: false)
        _ = guardian.observe(standsClear: false)
        XCTAssertEqual(guardian.grant(.keyboard(height: 391)), .keys)
        XCTAssertEqual(guardian.grant(.keys), .keys)
        XCTAssertEqual(guardian.grant(.none), .none)
        XCTAssertNil(guardian.grant(.keyboard(height: 391)).height)
    }

    // Refusal lasts the room's life: no later reading brings the frame back, and it
    // reports the refusal once.
    func test_refusal_isPermanent() {
        var guardian = DeckClaimGuard()
        _ = guardian.observe(standsClear: false)
        XCTAssertTrue(guardian.observe(standsClear: false))
        XCTAssertFalse(guardian.observe(standsClear: true))
        XCTAssertFalse(guardian.observe(standsClear: false))
        XCTAssertTrue(guardian.refused)
        XCTAssertEqual(guardian.grant(.keyboard(height: 391)), .keys)
    }

    // With the frame refused, the host's step never vends an input view again: a standing
    // frame reloads away and a fresh claim is for the keys alone.
    func test_refused_theHostStepsToTheKeys() {
        var guardian = DeckClaimGuard()
        _ = guardian.observe(standsClear: false)
        _ = guardian.observe(standsClear: false)
        let wanted = guardian.grant(.keyboard(height: 391))
        XCTAssertEqual(
            DeckClaim.step(
                wanted: wanted,
                host: DeckClaimHost(
                    onScreen: true, canClaim: true, isFirstResponder: true,
                    publishedHeight: 391)),
            .reload)
        XCTAssertEqual(
            DeckClaim.step(
                wanted: wanted,
                host: DeckClaimHost(
                    onScreen: true, canClaim: true, isFirstResponder: true,
                    publishedHeight: nil)),
            .hold)
    }
}

// The frame the claim publishes (SolveLayout.keyboardClaim): everything under the board,
// the clue slot included, edge to edge and down to the screen's bottom, where the system
// keyboard's own frame ends.
final class KeyboardClaimFrameTests: XCTestCase {
    private let screens: [(CGSize, SolveSafeArea)] = [
        (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
        (CGSize(width: 390, height: 844), SolveSafeArea(top: 101, bottom: 34)),
        (CGSize(width: 402, height: 874), SolveSafeArea(top: 116, bottom: 34)),
        (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    func test_claim_holdsTheSlotAndTheDeck_andNeverTheBoard() {
        for (screen, safeArea) in screens {
            let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
            let claim = layout.keyboardClaim
            XCTAssertTrue(claim.contains(layout.clueSlot), "\(screen)")
            XCTAssertTrue(claim.contains(layout.deck), "\(screen)")
            XCTAssertEqual(claim.minY, layout.boardBand.maxY, "\(screen)")
            XCTAssertFalse(
                claim.intersects(layout.boardBand.insetBy(dx: 0, dy: 0.5)), "\(screen)")
        }
    }

    func test_claim_runsEdgeToEdgeAndToTheScreensBottom() {
        for (screen, safeArea) in screens {
            let claim = SolveLayout.make(screen: screen, safeArea: safeArea).keyboardClaim
            XCTAssertEqual(claim.minX, 0)
            XCTAssertEqual(claim.width, screen.width)
            XCTAssertEqual(claim.maxY, screen.height)
        }
    }

    // The slot grows with the text size and the board band pays for it, so the claim's
    // top rides the slot's: the class's gap above it, at every size.
    func test_claim_followsTheTextSize() {
        for (screen, safeArea) in screens {
            let large = SolveLayout.make(screen: screen, safeArea: safeArea, textSize: .large)
            let ax1 = SolveLayout.make(
                screen: screen, safeArea: safeArea, textSize: .accessibility1)
            for layout in [large, ax1] {
                XCTAssertEqual(
                    layout.keyboardClaim.minY,
                    layout.clueSlot.minY - layout.metrics.gapBoardToClue, accuracy: 0.001,
                    "\(screen)")
            }
            XCTAssertGreaterThan(
                ax1.keyboardClaim.height, large.keyboardClaim.height, "\(screen)")
        }
    }
}
