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

// The frame the claim publishes (SolveLayout.keyboardClaim), which is two things kept
// apart on purpose.
//
// DESIGNED: where a Picture in Picture window should rest. The owner's rulings, both
// 2026-12-14: "the pip should sit over the clues", and, with its bottom edge on the Q
// row's top, "the video is too close to the keyboard". So the rest line is the clue
// slot's bottom edge: the window covers exactly the clue, and the deck keeps the air it
// already had above it. It is read off the layout and adds no number
// (SolveLayout.pictureInPictureRestLine).
//
// MEASURED: how far above a keyboard's published top iOS rests the window's bottom edge
// (SystemPictureInPicture). 68 pt, from two screenshots of one phone. Apple documents no
// such number.
//
// The published top is the one plus the other, and nothing else.
final class KeyboardClaimFrameTests: XCTestCase {
    /// Every device class the layout knows, at a real screen of that class.
    private let screens: [(SolveDeviceClass, CGSize, SolveSafeArea)] = [
        (.compact, CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
        (.standard, CGSize(width: 390, height: 844), SolveSafeArea(top: 101, bottom: 34)),
        (.standard, CGSize(width: 402, height: 874), SolveSafeArea(top: 116, bottom: 34)),
        (.large, CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    /// Every screen at every text size, the accessibility sizes included.
    private func everyLayout(_ body: (SolveLayout, String) -> Void) {
        for (deviceClass, screen, safeArea) in screens {
            for textSize in SlotTextSize.allCases {
                let layout = SolveLayout.make(
                    screen: screen, safeArea: safeArea, textSize: textSize)
                XCTAssertEqual(layout.deviceClass, deviceClass)
                body(layout, "\(Int(screen.width))x\(Int(screen.height)) \(textSize)")
            }
        }
    }

    // MARK: - Designed

    // The window covers exactly the clue: its bottom edge is the slot's bottom edge.
    func test_restLine_isTheClueSlotsBottomEdge() {
        everyLayout { layout, name in
            XCTAssertEqual(layout.pictureInPictureRestLine, layout.clueSlot.maxY, name)
        }
    }

    // The deck keeps the air it already had: the class's gap between the slot and the
    // keys, no new number.
    func test_restLine_leavesTheDeckItsOwnGap() {
        everyLayout { layout, name in
            XCTAssertEqual(
                layout.deck.minY - layout.pictureInPictureRestLine,
                layout.metrics.gapClueToDeck, accuracy: 0.001, name)
        }
    }

    // A larger text size grows the slot upward from a bottom edge that rides the deck, so
    // the rest line keeps its place against the keys at every size. (The deck itself can
    // shift by the full-width snap, 8 pt at most, and the line goes with it.)
    func test_restLine_keepsItsPlaceAgainstTheKeysAtEveryTextSize() {
        for (_, screen, safeArea) in screens {
            let large = SolveLayout.make(screen: screen, safeArea: safeArea, textSize: .large)
            for textSize in SlotTextSize.allCases {
                let layout = SolveLayout.make(
                    screen: screen, safeArea: safeArea, textSize: textSize)
                XCTAssertEqual(
                    layout.pictureInPictureRestLine - layout.letterRows[0].minY,
                    large.pictureInPictureRestLine - large.letterRows[0].minY,
                    accuracy: 0.001, "\(screen) \(textSize)")
                XCTAssertLessThanOrEqual(
                    abs(layout.pictureInPictureRestLine - large.pictureInPictureRestLine),
                    SolveLayout.fullWidthSnapLimit, "\(screen) \(textSize)")
            }
        }
    }

    // MARK: - Measured

    // The two device readings (2026-12-14, iOS 27, a 440x956 phone, the large class), each
    // good to about 0.4 pt: with the published top at the board's floor, 562 pt, the
    // window's bottom edge rested at 493.8; with it at 726, at 657.6.
    func test_systemMargin_isWhatTheDeviceShowed() {
        let margin = SystemPictureInPicture.restMargin(for: .large)
        XCTAssertEqual(margin, 562 - 493.8, accuracy: 0.5)
        XCTAssertEqual(margin, 726 - 657.6, accuracy: 0.5)
        XCTAssertTrue(SystemPictureInPicture.isMeasured(.large))
    }

    // Only the large class has been measured. The others borrow its number and say so,
    // so a device pass on another phone knows what it is checking.
    func test_systemMargin_unmeasuredClassesBorrowTheMeasuredOne() {
        for deviceClass in [SolveDeviceClass.compact, .standard] {
            XCTAssertFalse(SystemPictureInPicture.isMeasured(deviceClass))
            XCTAssertEqual(
                SystemPictureInPicture.restMargin(for: deviceClass),
                SystemPictureInPicture.restMargin(for: .large))
        }
    }

    // MARK: - Derived

    // The published top is the rest line plus the system's margin, at every class and
    // every text size: never a number of its own.
    func test_claim_isDerivedFromTheRestLineAndTheSystemsMargin() {
        everyLayout { layout, name in
            XCTAssertEqual(
                layout.keyboardClaim.minY,
                layout.pictureInPictureRestLine
                    + SystemPictureInPicture.restMargin(for: layout.deviceClass),
                accuracy: 0.001, name)
        }
    }

    // On the phone it was measured on: the window should come to rest at 648 pt, the
    // slot's bottom, 10 pt clear of the Q row at 658.
    func test_claim_onTheMeasuredPhone() {
        let layout = SolveLayout.make(
            screen: CGSize(width: 440, height: 956),
            safeArea: SolveSafeArea(top: 116, bottom: 34))
        XCTAssertEqual(layout.pictureInPictureRestLine, 648, accuracy: 0.001)
        XCTAssertEqual(layout.letterRows[0].minY, 658, accuracy: 0.001)
        XCTAssertEqual(layout.keyboardClaim.minY, 716, accuracy: 0.001)
    }

    // The frame never holds the clue slot or the board, and its top lies inside the deck.
    func test_claim_staysOffTheSlotAndTheBoard_withItsTopInsideTheDeck() {
        everyLayout { layout, name in
            let claim = layout.keyboardClaim
            XCTAssertFalse(claim.intersects(layout.clueSlot), name)
            XCTAssertFalse(claim.intersects(layout.boardBand), name)
            XCTAssertGreaterThan(claim.minY, layout.deck.minY, name)
            XCTAssertLessThan(claim.minY, layout.deck.maxY, name)
        }
    }

    // Still a keyboard's frame: edge to edge and down to the screen's bottom, with height.
    func test_claim_runsEdgeToEdgeAndToTheScreensBottom() {
        everyLayout { layout, name in
            let claim = layout.keyboardClaim
            XCTAssertEqual(claim.minX, 0, name)
            XCTAssertEqual(claim.width, layout.screen.width, name)
            XCTAssertEqual(claim.maxY, layout.screen.height, name)
            XCTAssertGreaterThan(claim.height, 100, name)
        }
    }
}

// The rest line's debug switch (PictureInPictureRestLineSwitch): a hairline where the
// window's bottom edge should land, so a device pass is one glance. Debug builds only,
// reached the way this app's other hidden switch is, by a link.
final class PictureInPictureRestLineSwitchTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "PictureInPictureRestLineSwitchTests"

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    func test_offByDefault() {
        XCTAssertFalse(PictureInPictureRestLineSwitch.isOn(defaults))
    }

    func test_aLinkTurnsItOnAndOff() {
        PictureInPictureRestLineSwitch.apply(
            URL(string: "crossy://debug?pipRestLine=1")!, to: defaults)
        XCTAssertTrue(PictureInPictureRestLineSwitch.isOn(defaults))
        PictureInPictureRestLineSwitch.apply(
            URL(string: "crossy://debug?pipRestLine=0")!, to: defaults)
        XCTAssertFalse(PictureInPictureRestLineSwitch.isOn(defaults))
    }

    func test_otherLinksLeaveItAlone() {
        defaults.set(true, forKey: PictureInPictureRestLineSwitch.key)
        for link in ["crossy://game?code=ABCD2345", "crossy://debug", "crossy://debug?pipRestLine=maybe"] {
            PictureInPictureRestLineSwitch.apply(URL(string: link)!, to: defaults)
            XCTAssertTrue(PictureInPictureRestLineSwitch.isOn(defaults), link)
        }
        XCTAssertNil(
            PictureInPictureRestLineSwitch.request(for: URL(string: "crossy://debug")!))
        XCTAssertEqual(
            PictureInPictureRestLineSwitch.request(
                for: URL(string: "crossy://debug?pipRestLine=1")!),
            true)
    }

    // The link names no room and no account: the router does nothing else with it.
    func test_theDebugLinkRoutesNowhere() {
        XCTAssertEqual(
            DeepLinkRouter.route(URL(string: "crossy://debug?pipRestLine=1")!), .ignore)
    }
}
