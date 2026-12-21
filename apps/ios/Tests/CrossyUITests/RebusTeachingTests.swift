import CrossyCopy
import Foundation
import XCTest

@testable import CrossyUI

// Teaching and speaking a rebus entry (design/solve/REBUS.md R25 to R27): the first-time line
// shows on this device until the person has written a rebus square once, and every spoken line is
// one whole catalog message.

@MainActor
final class RebusTeachingTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "crossy.tests.rebus-teaching"

    override func setUp() {
        super.setUp()
        UserDefaults().removePersistentDomain(forName: suite)
        defaults = UserDefaults(suiteName: suite)
    }

    override func tearDown() {
        UserDefaults().removePersistentDomain(forName: suite)
        super.tearDown()
    }

    func test_R25_theLineShowsOnAFreshDevice_andEveryOpeningUntilTheFirstWrite() {
        XCTAssertTrue(RebusHint.shows(defaults))
        XCTAssertTrue(RebusHint.shows(defaults), "opening and closing changes nothing")
        RebusHint.retire(defaults)
        XCTAssertFalse(RebusHint.shows(defaults))
        XCTAssertFalse(UserDefaults(suiteName: suite)!.object(forKey: RebusHint.key) == nil)
    }

    func test_R25_theLineIsTheCatalogsSentence() {
        XCTAssertEqual(ClueSpeech.rebusHint, Copy.solve.rebus.hint)
    }

    func test_R26_openingSpeaksTheEntry_thenTheFirstTimeLineWhenItShows() {
        XCTAssertEqual(
            ClueSpeech.rebusOpening(letters: "", hint: true),
            [Copy.solve.rebus.speech.empty, Copy.solve.rebus.hint])
        XCTAssertEqual(
            ClueSpeech.rebusOpening(letters: "HEART", hint: false),
            [Copy.solve.rebus.speech.value(letters: "HEART")])
    }

    func test_R9_R26_theCapSaysHowManyASquareHolds() {
        XCTAssertEqual(ClueSpeech.rebusFull, Copy.solve.rebus.full(count: RebusEntry.cap))
    }

    func test_R27_theLensIsNamedStart_valuedWithTheEntry_withDoneAsItsAction() {
        XCTAssertEqual(ClueSpeech.rebusLensLabel, Copy.solve.rebus.start)
        XCTAssertEqual(ClueSpeech.rebusValue(buffer: "AB"), Copy.solve.rebus.speech.value(letters: "AB"))
        XCTAssertEqual(ClueSpeech.rebusDoneAction, Copy.solve.rebus.commit)
    }
}
