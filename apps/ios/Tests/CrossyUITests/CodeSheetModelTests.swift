import CrossyCopy
import SwiftUI
import XCTest

@testable import CrossyUI

// The camera sheet's model (CodeSheetModel), the one Join a room and Show on a TV share: the
// squares keep only what a code can hold, the last square sends, a scan takes the typed path
// once per code, a refused code stands until the next key, and an accepted one closes the sheet
// by itself after a held beat.

/// What the sheet was asked to send, and what it is told back.
@MainActor
private final class Wire {
    var sent: [String] = []
    var answer: CodeAnswer = .accepted
    var done = 0
    /// The beats the sheet held before closing.
    var held: [Duration] = []
    /// A send in flight parks here until the test lets it land.
    var gate: CheckedContinuation<Void, Never>?
    var gated = false

    func send(_ code: String) async -> CodeAnswer {
        sent.append(code)
        if gated { await withCheckedContinuation { gate = $0 } }
        return answer
    }

    func open() {
        gate?.resume()
        gate = nil
    }
}

@MainActor
final class CodeSheetModelTests: XCTestCase {
    private func sheet(
        _ wire: Wire, rule: CodeRule = .screen, incomplete: String? = "Six characters.",
        standing: CodeSheetModel.Standing? = nil, camera: CodeCamera? = nil,
        other: @escaping @MainActor (CrossyCode) -> String? = { _ in nil }
    ) -> CodeSheetModel {
        CodeSheetModel(
            rule: rule, incomplete: incomplete, standing: standing, camera: camera, other: other,
            doneHold: .milliseconds(700),
            send: { await wire.send($0) },
            onDone: { wire.done += 1 },
            wait: { wire.held.append($0) })
    }

    private func camera(allowed: Bool) -> CodeCamera {
        CodeCamera(authority: { allowed }, view: { _ in AnyView(EmptyView()) })
    }

    // MARK: The squares

    func test_INV1_theSquaresKeepOnlyWhatACodeCanHold() async {
        let wire = Wire()
        let model = sheet(wire)

        model.typed("a")
        XCTAssertEqual(model.code, "A", "ASCII upper case as typed")
        // O and 0 are in no TV code; a space is not a square.
        model.typed("AO0 b")
        XCTAssertEqual(model.code, "AB")
        // A Turkish dotless i is not an I, and I is in no code either (INV-1).
        model.typed("AB\u{0131}i")
        XCTAssertEqual(model.code, "AB")
        XCTAssertEqual(wire.sent, [])
    }

    func test_theLastSquareSends_once() async {
        let wire = Wire()
        let model = sheet(wire)

        model.typed("ABC34")
        XCTAssertEqual(wire.sent, [], "five squares send nothing")
        model.typed("ABC347")
        await model.settle()

        XCTAssertEqual(wire.sent, ["ABC347"])
    }

    func test_aPastedTVLinkFillsTheSquaresAndSends() async {
        let wire = Wire()
        let model = sheet(wire)

        model.typed("https://crossy.ing/tv/abc347")
        await model.settle()

        XCTAssertEqual(model.code, "ABC347")
        XCTAssertEqual(wire.sent, ["ABC347"])
    }

    func test_anInviteCodeIsEightSquaresInTwoFours() async {
        let wire = Wire()
        let model = sheet(wire, rule: .invite)

        XCTAssertEqual(CodeRule.invite.groups, [4, 4])
        XCTAssertEqual(CodeRule.screen.groups, [3, 3])
        model.typed("ab23-cd4")
        XCTAssertEqual(model.code, "AB23CD4")
        XCTAssertEqual(wire.sent, [])
        model.typed("AB23CD45")
        await model.settle()
        XCTAssertEqual(wire.sent, ["AB23CD45"])
    }

    func test_returnOnAShortCodeSaysWhatIsMissing_andSendsNothing() async {
        let wire = Wire()
        let model = sheet(wire)
        model.typed("ABC")

        model.submitted()
        await model.settle()

        XCTAssertEqual(model.phase, .refused("Six characters."))
        XCTAssertEqual(wire.sent, [])
        // The next key takes the sentence down and keeps what was typed.
        model.typed("ABC3")
        XCTAssertEqual(model.phase, .entering)
        XCTAssertEqual(model.code, "ABC3")
    }

    func test_returnOnAShortCodeIsNothingWhereTheSheetHasNoWordsForIt() async {
        let wire = Wire()
        let model = sheet(wire, rule: .invite, incomplete: nil)
        model.typed("AB23")

        model.submitted()

        XCTAssertEqual(model.phase, .entering)
    }

    // MARK: Sending

    func test_whileACodeIsOnItsWayTheSquaresAreHeld() async {
        let wire = Wire()
        wire.gated = true
        let model = sheet(wire)

        model.typed("ABC347")
        await Task.yield()
        XCTAssertEqual(model.phase, .sending)
        model.typed("ABC34")
        model.scanned("https://crossy.ing/tv/TVK479")
        model.submitted()
        XCTAssertEqual(model.code, "ABC347", "nothing edits a code in flight")

        wire.open()
        await model.settle()
        XCTAssertEqual(wire.sent, ["ABC347"], "and nothing sends a second one")
    }

    // MARK: Refused

    func test_aRefusedCodeStandsWithItsSentence() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "That code didn't work.", final: false)
        let model = sheet(wire)

        model.typed("ABC347")
        await model.settle()

        XCTAssertEqual(model.phase, .refused("That code didn't work."))
        XCTAssertEqual(model.code, "ABC347", "the code stays to be read against the TV")
        XCTAssertTrue(model.stale)
        XCTAssertEqual(model.refusals, 1)
        XCTAssertEqual(wire.done, 0)
    }

    func test_theNextKeyAfterARefusalStartsOver() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "That code didn't work.", final: false)
        let model = sheet(wire)
        model.typed("ABC347")
        await model.settle()

        // The field holds six characters; a seventh key arrives after them.
        model.typed("ABC347T")

        XCTAssertEqual(model.code, "T")
        XCTAssertEqual(model.phase, .entering)
        XCTAssertFalse(model.stale)
    }

    func test_deleteAfterARefusalEditsTheCodeThatStands() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "That code didn't work.", final: false)
        let model = sheet(wire)
        model.typed("ABC347")
        await model.settle()

        model.typed("ABC34")

        XCTAssertEqual(model.code, "ABC34")
        XCTAssertEqual(model.phase, .entering)
        XCTAssertFalse(model.stale)
        // Finishing it again sends it again.
        wire.answer = .accepted
        model.typed("ABC349")
        await model.settle()
        XCTAssertEqual(wire.sent, ["ABC347", "ABC349"])
    }

    func test_returnSendsARefusedCodeAgain() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "Couldn't reach the TV.", final: false)
        let model = sheet(wire)
        model.typed("ABC347")
        await model.settle()

        wire.answer = .accepted
        model.submitted()
        await model.settle()

        XCTAssertEqual(wire.sent, ["ABC347", "ABC347"])
        XCTAssertEqual(model.phase, .done)
    }

    func test_aFinalRefusalIsNeverAskedAgain_typedOrScanned() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "The host removed you.", final: true)
        let model = sheet(wire, rule: .invite, incomplete: nil)
        model.typed("AB23CD45")
        await model.settle()
        XCTAssertEqual(wire.sent, ["AB23CD45"])

        model.submitted()
        await model.settle()
        model.scanned("https://crossy.ing/AB23CD45")
        await model.settle()
        // Typed afresh, square by square.
        model.typed("AB23CD45A")
        model.typed("AB23CD45")
        await model.settle()

        XCTAssertEqual(wire.sent, ["AB23CD45"], "the same answer costs no second request")
        XCTAssertEqual(model.phase, .refused("The host removed you."))
    }

    // MARK: Scanning

    func test_aScanTakesTheTypedPath_oneTryPerCode() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "That code didn't work.", final: false)
        let model = sheet(wire)

        model.scanned("https://crossy.ing/tv/abc347")
        await model.settle()
        XCTAssertEqual(model.code, "ABC347", "the squares show what the camera read")
        XCTAssertEqual(model.locks, 1)

        // The same code still in front of the lens.
        model.scanned("https://crossy.ing/tv/abc347")
        model.scanned("ABC 347")
        await model.settle()

        XCTAssertEqual(wire.sent, ["ABC347"])
        XCTAssertEqual(model.locks, 1)
    }

    // MARK: A code of Crossy's that is not the one asked for

    func test_eachCrossyCodeIsToldApart() {
        let codes: [String: CrossyCode?] = [
            "https://crossy.ing/AB23CD45": .invite,
            "https://crossy.party/game/g-1?code=AB23CD45": .invite,
            "https://crossy.ing/tv/ABC347": .tv,
            "https://crossy.ing/s/hZ3kP0q": .finished,
            "https://crossy.party/ios": .app,
            "https://example.com/tv/ABC347": nil,
            "https://crossy.party/privacy": nil,
            "WIFI:S:cafe;T:WPA;P:secret;;": nil,
        ]
        for (payload, code) in codes { XCTAssertEqual(CrossyCode.read(payload), code, payload) }
    }

    /// Every code has a sentence in each sheet, but the one that sheet takes.
    func test_eachSheetHasASentenceForEveryCodeItDoesNotTake() {
        for code in CrossyCode.allCases {
            XCTAssertEqual(code.whereJoining == nil, code == .invite, "\(code)")
            XCTAssertEqual(code.whereShowingOnTV == nil, code == .tv, "\(code)")
        }
    }

    func test_anotherCrossyCodeIsSaid_andTheOneAskedForStillWorks() async {
        let wire = Wire()
        let model = sheet(wire, rule: .invite, other: { $0.whereJoining })

        model.scanned("https://crossy.ing/tv/ABC347")
        XCTAssertEqual(model.phase, .refused(Copy.join.scanned.tv))
        XCTAssertEqual(model.code, "", "the squares are for the code that is asked for")
        XCTAssertEqual(model.refusals, 0, "nothing was sent, so nothing shakes")
        model.scanned("https://crossy.ing/s/hZ3kP0q")
        XCTAssertEqual(model.phase, .refused(Copy.join.scanned.finished))
        model.scanned("WIFI:S:cafe;T:WPA;P:secret;;")
        XCTAssertEqual(model.phase, .refused(Copy.join.scanned.finished))

        model.scanned("https://crossy.ing/AB23CD45")
        await model.settle()
        XCTAssertEqual(wire.sent, ["AB23CD45"])
        XCTAssertEqual(model.phase, .done)
    }

    func test_anotherCrossyCodeDoesNotInterruptAHand() {
        let model = sheet(Wire(), other: { $0.whereShowingOnTV })
        model.typed("AB")
        model.scanned("https://crossy.ing/AB23CD45")
        XCTAssertEqual(model.phase, .entering)
        XCTAssertEqual(model.code, "AB")
        // The squares empty again, and the code is still in front of the lens.
        model.typed("")
        model.scanned("https://crossy.ing/AB23CD45")
        XCTAssertEqual(model.phase, .refused(Copy.remote.tv.scanned.invite))
    }

    func test_anotherCrossyCodeTakesTheRefusedOneOffTheSquares() async {
        let wire = Wire()
        wire.answer = .refused(sentence: "No such room.", final: false)
        let model = sheet(wire, rule: .invite, other: { $0.whereJoining })
        model.typed("AB23CD45")
        await model.settle()
        XCTAssertTrue(model.stale)
        model.scanned("https://crossy.party/ios")
        XCTAssertEqual(model.phase, .refused(Copy.join.scanned.app))
        XCTAssertEqual(model.code, "", "so the sentence is not read as being about that code")
        XCTAssertFalse(model.stale)
    }

    func test_whatReadsAsNoCodeIsPassedOver() async {
        let wire = Wire()
        let model = sheet(wire)
        model.typed("AB")

        // A room's invite QR, a menu, a Wi-Fi card.
        model.scanned("https://crossy.ing/AB23CD45")
        model.scanned("WIFI:S:cafe;T:WPA;P:secret;;")
        await model.settle()

        XCTAssertEqual(wire.sent, [])
        XCTAssertEqual(model.code, "AB", "and what was typed is left alone")
        XCTAssertEqual(model.locks, 0)
    }

    // MARK: Accepted

    func test_anAcceptedCodeClosesTheSheetByItself_afterTheHeldBeat() async {
        let wire = Wire()
        wire.gated = true
        let model = sheet(wire)

        model.typed("ABC347")
        await Task.yield()
        XCTAssertEqual(wire.done, 0, "nothing closes while the code is on its way")
        wire.open()
        await model.settle()

        XCTAssertEqual(model.phase, .done)
        XCTAssertEqual(wire.held, [.milliseconds(700)], "the result is shown before it leaves")
        XCTAssertEqual(wire.done, 1, "the sheet is asked to close, once")
    }

    func test_onceDoneNothingSendsAgain() async {
        let wire = Wire()
        let model = sheet(wire)
        model.typed("ABC347")
        await model.settle()

        model.scanned("https://crossy.ing/tv/TVK479")
        model.typed("TVK479")
        model.submitted()
        await model.settle()

        XCTAssertEqual(wire.sent, ["ABC347"])
        XCTAssertEqual(wire.done, 1)
    }

    func test_aSheetClosedByHandDuringTheBeatIsNotClosedAgain() async {
        let wire = Wire()
        var model: CodeSheetModel!
        model = CodeSheetModel(
            rule: .screen, incomplete: nil,
            doneHold: .milliseconds(700),
            send: { await wire.send($0) },
            onDone: { wire.done += 1 },
            // The person swipes the sheet down while the result is showing.
            wait: { _ in model.closed() })

        model.typed("ABC347")
        await model.settle()

        XCTAssertEqual(model.phase, .done)
        XCTAssertEqual(wire.done, 0, "a sheet already gone is not closed a second time")
    }

    // MARK: A code that arrives already refused

    func test_aStandingCodeOpensWithItsSentence_andSendsNothing() async {
        let wire = Wire()
        let model = sheet(
            wire, rule: .invite, incomplete: nil,
            standing: .init(code: "AB23CD45", sentence: "That code doesn't match any room.", final: false))
        await model.settle()

        XCTAssertEqual(model.code, "AB23CD45")
        XCTAssertEqual(model.phase, .refused("That code doesn't match any room."))
        XCTAssertTrue(model.stale)
        XCTAssertEqual(wire.sent, [])
    }

    // MARK: The camera

    func test_withNoCameraTheSheetIsTheSquaresAlone() async {
        let model = sheet(Wire())
        XCTAssertEqual(model.camera, .none)
        await model.lookForCamera()
        XCTAssertEqual(model.camera, .none)
    }

    func test_theCameraIsAskedForWhenTheSheetOpens() async {
        let wire = Wire()
        let allowed = sheet(wire, camera: camera(allowed: true))
        XCTAssertEqual(allowed.camera, .probing, "the window holds its place while iOS asks")
        await allowed.lookForCamera()
        XCTAssertEqual(allowed.camera, .live)

        let refused = sheet(wire, camera: camera(allowed: false))
        await refused.lookForCamera()
        XCTAssertEqual(refused.camera, .denied)
    }

    func test_aStandingCodeNeverAsksForTheCamera() async {
        // A tapped invite link that failed opens the sheet: no camera prompt for a link.
        let model = sheet(
            Wire(), rule: .invite, incomplete: nil,
            standing: .init(code: "AB23CD45", sentence: "No.", final: false),
            camera: camera(allowed: true))
        await model.lookForCamera()
        XCTAssertEqual(model.camera, .none)
    }

    // MARK: Zoom and focus

    func test_theReachComesFromTheCamera() {
        let model = sheet(Wire(), camera: camera(allowed: true))
        model.zoomReached(12)
        XCTAssertEqual(model.zoom.reach, 8)
    }

    func test_theZoomIsBackAt1xEachTimeTheSheetOpens() async {
        let model = sheet(Wire(), camera: camera(allowed: true))
        model.zoomReached(8)
        model.pinchBegan()
        model.pinched(3)
        model.tapped(at: CGPoint(x: 10, y: 10), in: CGSize(width: 100, height: 100))
        XCTAssertEqual(model.zoom.factor, 3)

        model.opened()
        XCTAssertEqual(model.zoom.factor, 1)
        XCTAssertEqual(model.zoom.reach, 8, "the camera's reach is the camera's, not the sheet's")
        XCTAssertFalse(model.zoom.pinching)
        XCTAssertFalse(model.readoutShown)
        XCTAssertNil(model.focus, "a fresh sheet lets the lens focus by itself")
        XCTAssertNil(model.focusMark)
    }

    func test_theReadoutShowsOnlyWhileAPinch_thenLingersABeat() async {
        let wire = Wire()
        let model = sheet(wire, camera: camera(allowed: true))
        model.zoomReached(8)
        XCTAssertFalse(model.readoutShown)
        model.doubleTapped()
        XCTAssertFalse(model.readoutShown, "a double-tap shows no readout")

        model.pinchBegan()
        model.pinched(1.3)
        XCTAssertTrue(model.readoutShown)
        model.pinchEnded()
        XCTAssertTrue(model.readoutShown, "the readout outlasts the fingers by a beat")
        await model.settleCamera()
        XCTAssertFalse(model.readoutShown)
        XCTAssertEqual(wire.held, [CodeZoom.readoutLinger])
    }

    func test_aPinchDuringTheLingerKeepsTheReadout() async {
        var model: CodeSheetModel!
        var pinchedAgain = false
        model = CodeSheetModel(
            rule: .screen, incomplete: nil, camera: camera(allowed: true),
            doneHold: .milliseconds(700), send: { _ in .accepted }, onDone: {},
            wait: { _ in
                // The fingers come back before the first linger is out.
                if !pinchedAgain {
                    pinchedAgain = true
                    model.pinchBegan()
                }
            })
        model.zoomReached(8)
        model.pinchBegan()
        model.pinchEnded()
        await model.settleCamera()
        XCTAssertTrue(model.readoutShown, "an older linger never hides a pinch in progress")
        model.pinchEnded()
        await model.settleCamera()
        XCTAssertFalse(model.readoutShown)
    }

    func test_aTapFocusesThere_marksItForABeat_thenTheLensFocusesByItselfAgain() async throws {
        let wire = Wire()
        let model = sheet(wire, camera: camera(allowed: true))
        let at = CGPoint(x: 30, y: 60)
        model.tapped(at: at, in: CGSize(width: 300, height: 200))

        let focus = try XCTUnwrap(model.focus, "the first tap focuses at once")
        XCTAssertEqual(focus.x, 0.1, accuracy: 1e-9)
        XCTAssertEqual(focus.y, 0.3, accuracy: 1e-9)
        XCTAssertEqual(model.focusMark, at)

        await model.settleCamera()
        XCTAssertNil(model.focusMark)
        XCTAssertNil(model.focus, "after the hold the lens is back to focusing by itself")
        XCTAssertEqual(
            wire.held, [CodeFocus.markLinger, CodeFocus.hold - CodeFocus.markLinger])
    }

    func test_aSecondTapIsANewFocus_andTheFirstTapsBeatClearsNothingOfIt() async throws {
        var model: CodeSheetModel!
        let size = CGSize(width: 100, height: 100)
        let second = CGPoint(x: 80, y: 20)
        var tappedAgain = false
        var marks: [CGPoint?] = []
        model = CodeSheetModel(
            rule: .screen, incomplete: nil, camera: camera(allowed: true),
            doneHold: .milliseconds(700), send: { _ in .accepted }, onDone: {},
            wait: { _ in
                if !tappedAgain {
                    tappedAgain = true
                    model.tapped(at: second, in: size)
                }
                marks.append(model.focusMark)
            })
        model.tapped(at: CGPoint(x: 10, y: 10), in: size)
        let first = try XCTUnwrap(model.focus)

        await model.settleCamera()
        XCTAssertEqual(marks, [second, second, nil], "the first tap's beat left the second's mark")
        XCTAssertNil(model.focus)

        // Two taps at one place are still two focuses: the camera sees each.
        model.tapped(at: CGPoint(x: 10, y: 10), in: size)
        XCTAssertNotEqual(model.focus, first)
    }

    func test_aTapOnAnEmptyPictureFocusesNowhere() {
        let model = sheet(Wire(), camera: camera(allowed: true))
        model.tapped(at: .zero, in: .zero)
        XCTAssertNil(model.focus)
        XCTAssertNil(model.focusMark)
    }

    func test_theModelPassesAScreenReadersStepsAndADoubleTapToTheZoom() {
        let model = sheet(Wire(), camera: camera(allowed: true))
        model.zoomReached(8)
        model.zoomIn()
        model.zoomIn()
        XCTAssertEqual(model.zoom.factor, 4)
        model.zoomOut()
        XCTAssertEqual(model.zoom.factor, 2)
        model.doubleTapped()
        XCTAssertEqual(model.zoom.factor, 1)
    }
}
