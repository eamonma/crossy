import CoreGraphics
import CrossyDesign
import XCTest

@testable import CrossyUI

// The endgame's one bar (owner ruling 2026-12-12). The bar belongs to the room, outside Story:
// Paper, Story and the list read the same bar, full width inside 16 pt margins, on Paper's
// baseline, one height. React is a glass circle at its leading edge, in the same frame in every
// view; the transport's glass beside it morphs in place between Paper's faces (speed, previous,
// play, next), Story's (play and the tape) and the list's (previous, next). Story rises between
// the board and the bar and stops above it. The fan opens from the circle: the transport's glass
// divides into the five.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameDockTests: XCTestCase {
    private let phones: [(name: String, screen: CGSize, safeArea: SolveSafeArea)] = [
        ("iPhone 17e", CGSize(width: 390, height: 844), SolveSafeArea(top: 103, bottom: 34)),
        ("iPhone 17 Pro Max", CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]
    /// Default and large Dynamic Type: the bar keeps its size and place at any text size.
    private let sizes: [SlotTextSize] = [.large, .accessibility3]

    private func dock(_ phone: (name: String, screen: CGSize, safeArea: SolveSafeArea), _ size: SlotTextSize)
        -> (EndgameDock, SolveLayout)
    {
        let layout = SolveLayout.make(screen: phone.screen, safeArea: phone.safeArea, textSize: size)
        return (EndgameDock(page: EndgameSurface.page(in: layout)), layout)
    }

    // MARK: The bar

    func test_theBar_isFullWidthInsideSixteenPointMargins_onPapersBaseline() {
        for phone in phones {
            for size in sizes {
                let (d, _) = dock(phone, size)
                let place = "\(phone.name), \(size)"
                // Paper's baseline: two points over the home indicator's band, one bar height.
                let top = phone.screen.height - 34 - 2 - 52
                XCTAssertEqual(d.bar, CGRect(x: 16, y: top, width: phone.screen.width - 32, height: 52), place)
            }
        }
    }

    func test_theBar_measured_onA17eAndAProMax() {
        let (e, _) = dock(phones[0], .large)
        XCTAssertEqual(e.bar, CGRect(x: 16, y: 756, width: 358, height: 52))
        XCTAssertEqual(e.react, CGRect(x: 16, y: 756, width: 52, height: 52))
        XCTAssertEqual(e.transport, CGRect(x: 76, y: 756, width: 298, height: 52))
        XCTAssertEqual(844 - e.bar.maxY, 36, "its bottom 36 pt over the screen's")

        let (max, _) = dock(phones[1], .large)
        XCTAssertEqual(max.bar, CGRect(x: 16, y: 868, width: 408, height: 52))
        XCTAssertEqual(max.react, CGRect(x: 16, y: 868, width: 52, height: 52))
        XCTAssertEqual(max.transport, CGRect(x: 76, y: 868, width: 348, height: 52))
    }

    // React is a circle at the bar's leading edge; the transport takes the rest past one gap.
    func test_theReactCircle_leadsTheBar_andTheTransportTakesTheRest() {
        for phone in phones {
            for size in sizes {
                let (d, _) = dock(phone, size)
                let place = "\(phone.name), \(size)"
                XCTAssertEqual(d.react.width, d.react.height, "a circle: \(place)")
                XCTAssertEqual(d.react.height, d.bar.height, place)
                XCTAssertEqual(d.react.minX, d.bar.minX, place)
                XCTAssertEqual(d.react.minY, d.bar.minY, place)
                XCTAssertEqual(d.transport.minX - d.react.maxX, EndgameDock.gap, place)
                XCTAssertEqual(d.transport.maxX, d.bar.maxX, place)
                XCTAssertEqual(d.transport.minY, d.bar.minY, place)
                XCTAssertEqual(d.transport.height, d.bar.height, place)
                XCTAssertEqual(d.corner, d.bar.height / 2, "capsules: \(place)")
            }
        }
    }

    // The bar's place is the page's alone: no text size moves it, so Paper, Story and the list,
    // at any text size, put react and the transport in the same frames.
    func test_everyViewAndEveryTextSize_readsTheSameBar() {
        for phone in phones {
            let (base, _) = dock(phone, .large)
            for size in SlotTextSize.allCases {
                let (d, _) = dock(phone, size)
                XCTAssertEqual(d, base, "\(phone.name), \(size)")
            }
        }
    }

    // MARK: What the transport holds

    // Closed, Paper's faces; a word open, Story's; the list's steps where nothing plays. The
    // transport keeps Story's form through a pull down until the close commits.
    func test_theTransportsFaces_followTheView_andHoldStorysUntilTheCloseCommits() {
        XCTAssertEqual(EndgameDock.faces(wordOpen: false, closing: false, steps: false), .paper)
        XCTAssertEqual(EndgameDock.faces(wordOpen: true, closing: false, steps: false), .story)
        XCTAssertEqual(EndgameDock.faces(wordOpen: true, closing: true, steps: false), .paper)
        XCTAssertEqual(EndgameDock.faces(wordOpen: false, closing: false, steps: true), .steps)
        XCTAssertEqual(EndgameDock.faces(wordOpen: true, closing: false, steps: true), .story)
        XCTAssertEqual(EndgameDock.faces(wordOpen: true, closing: true, steps: true), .steps)
    }

    // A word up on the TV (WORD-ON-TV.md): the bar is the room's play key alone, a circle the
    // bar's height in the bar's middle, in place of react and the transport.
    func test_aWordUpOnTheTV_theBarIsThePlayKeyAlone_inTheBarsMiddle() {
        for phone in phones {
            for size in sizes {
                let (d, _) = dock(phone, size)
                let place = "\(phone.name), \(size)"
                XCTAssertEqual(d.foldKey.width, d.bar.height, "a circle: \(place)")
                XCTAssertEqual(d.foldKey.height, d.bar.height, place)
                XCTAssertEqual(d.foldKey.midX, d.bar.midX, place)
                XCTAssertEqual(d.foldKey.minY, d.bar.minY, place)
            }
        }
        let (e, _) = dock(phones[0], .large)
        XCTAssertEqual(e.foldKey, CGRect(x: 169, y: 756, width: 52, height: 52))
    }

    // Paper: the speed at the leading end, a hairline, then previous, play and next sharing the
    // rest, each a whole target.
    func test_papersFaces_speedLeads_thenPreviousPlayNextShareTheRest() {
        for phone in phones {
            let (d, _) = dock(phone, .large)
            let f = EndgameDock.PaperFaces(width: d.transport.width, height: d.bar.height)
            XCTAssertEqual(f.speed.minX, EndgameDock.speedLead, phone.name)
            XCTAssertEqual(f.speed.width, EndgameDock.speedWidth, phone.name)
            XCTAssertEqual(f.rule, f.speed.maxX, phone.name)
            XCTAssertEqual(f.previous.minX, f.rule + 1, phone.name)
            XCTAssertEqual(f.play.minX, f.previous.maxX, accuracy: 1e-9)
            XCTAssertEqual(f.next.minX, f.play.maxX, accuracy: 1e-9)
            XCTAssertEqual(f.next.maxX, d.transport.width, accuracy: 1e-9, phone.name)
            XCTAssertEqual(f.previous.width, f.play.width, accuracy: 1e-9)
            XCTAssertEqual(f.play.width, f.next.width, accuracy: 1e-9)
            for frame in [f.speed, f.previous, f.play, f.next] {
                XCTAssertGreaterThanOrEqual(frame.width, 44, phone.name)
                XCTAssertEqual(frame.height, d.bar.height, phone.name)
            }
        }
    }

    // Story: play leads, the tape takes the rest, clear of the capsule's trailing curve.
    func test_storysFaces_playLeads_theTapeTakesTheRest() {
        for phone in phones {
            let (d, _) = dock(phone, .large)
            let f = EndgameDock.StoryFaces(width: d.transport.width, height: d.bar.height)
            XCTAssertEqual(f.play, CGRect(x: 0, y: 0, width: 50, height: 52), phone.name)
            XCTAssertEqual(f.tape.minX, f.play.maxX, phone.name)
            XCTAssertEqual(f.tape.maxX, d.transport.width - 14, phone.name)
            XCTAssertEqual(f.tape.height, 52, phone.name)
        }
    }

    // The list: previous and next, halves either side of a hairline.
    func test_theListsFaces_previousAndNextHalveTheTransport() {
        for phone in phones {
            let (d, _) = dock(phone, .large)
            let f = EndgameDock.StepFaces(width: d.transport.width, height: d.bar.height)
            XCTAssertEqual(f.previous.minX, 0)
            XCTAssertEqual(f.next.maxX, d.transport.width, accuracy: 1e-9)
            XCTAssertEqual(f.rule, d.transport.width / 2, accuracy: 1e-9)
            XCTAssertEqual(f.previous.width, f.next.width, accuracy: 1e-9)
        }
    }

    // Play does not travel (owner, device review 2026-12-13: "animating the play button doesn't
    // make sense"). Paper's play sits in the middle and Story's leads, and as a word opens or
    // closes the faces change in place: one quick cross-fade on the chrome timing, nothing
    // carried across the bar. Under Reduce Motion, a plain short fade.
    func test_facesChangeInPlace_playDoesNotTravel_aCrossFadeOnTheChromeTiming() {
        let (d, _) = dock(phones[0], .large)
        let paper = EndgameDock.PaperFaces(width: d.transport.width, height: 52)
        let story = EndgameDock.StoryFaces(width: d.transport.width, height: 52)
        XCTAssertEqual(paper.play.midX, (paper.previous.minX + paper.next.maxX) / 2, accuracy: 1e-9)
        XCTAssertLessThan(story.play.midX, paper.play.midX)

        let change = EndgameDock.facesChange(reduceMotion: false)
        XCTAssertFalse(change.travels, "no face slides across the bar")
        XCTAssertEqual(change.fade, .chrome)
        XCTAssertEqual(EndgameDock.FacesChange.Fade.chrome.response, Motion.Springs.chromeResponse)

        let still = EndgameDock.facesChange(reduceMotion: true)
        XCTAssertFalse(still.travels)
        XCTAssertEqual(still.fade, .plain(0.15))
    }

    // MARK: Story stops above the bar

    func test_story_risesFromTheBoardsFloor_andStopsAboveTheBar() {
        for phone in phones {
            for size in sizes {
                let (d, layout) = dock(phone, size)
                let story = EndgameStory.frame(viewport: layout.gridViewport, dock: d)
                let place = "\(phone.name), \(size)"
                XCTAssertEqual(story.minY, layout.gridViewport.maxY, place)
                XCTAssertEqual(story.maxY, d.bar.minY - EndgameDock.clear, place)
                XCTAssertEqual(story.minX, 0, place)
                XCTAssertEqual(story.width, phone.screen.width, place)
                XCTAssertFalse(story.intersects(d.bar), "the bar is never part of the sheet: \(place)")
            }
        }
    }

    // MARK: The fan opens from the circle

    func test_closed_theFiveRideInsideTheTransportsGlass() {
        let d = dock(phones[0], .large).0.local
        XCTAssertEqual(d.glass(open: false), d.transport)
        for i in 0..<5 { XCTAssertEqual(d.slotFrame(i, open: false), d.transport) }
    }

    func test_open_theTransportsGlassDividesIntoFiveKeys_onA17eAndAProMax() {
        for phone in phones {
            for size in sizes {
                let d = dock(phone, size).0.local
                let place = "\(phone.name), \(size)"
                let slots = (0..<5).map { d.slotFrame($0, open: true) }
                XCTAssertEqual(slots[0].minX, d.transport.minX, accuracy: 1e-9, place)
                XCTAssertEqual(slots[4].maxX, d.transport.maxX, accuracy: 1e-9, place)
                for i in 0..<5 {
                    XCTAssertGreaterThanOrEqual(slots[i].width, ReactionFanLayout.slotSize, "\(place) key \(i)")
                    XCTAssertEqual(slots[i].height, d.bar.height, place)
                    if i > 0 {
                        XCTAssertEqual(slots[i].minX - slots[i - 1].maxX, EndgameDock.keyGap, accuracy: 1e-9, place)
                    }
                    XCTAssertEqual(d.slot(at: CGPoint(x: slots[i].midX, y: slots[i].midY)), i, "\(place) key \(i)")
                }
                // The transport's own glass gathers into the middle key.
                XCTAssertEqual(d.glass(open: true), slots[2], place)
                // The circle is no key; a finger far above the row is over none.
                XCTAssertNil(d.slot(at: CGPoint(x: d.react.midX, y: d.react.midY)), place)
                XCTAssertNil(d.slot(at: CGPoint(x: slots[2].midX, y: -80)), place)
                // The circle never moves.
                XCTAssertEqual(d.react, CGRect(x: 0, y: 0, width: 52, height: 52), place)
            }
        }
    }

    // A finger sliding off the circle toward the five is over the first once it reaches it,
    // and past the last stays on the last within the fan's slack.
    func test_open_theFingerMapsThroughTheOpenGeometry() {
        let d = dock(phones[0], .large).0.local
        let first = d.slotFrame(0, open: true)
        let last = d.slotFrame(4, open: true)
        XCTAssertEqual(d.slot(at: CGPoint(x: first.minX + 1, y: 26)), 0)
        XCTAssertEqual(d.slot(at: CGPoint(x: last.maxX + 4, y: 26)), 4)
        XCTAssertEqual(d.slot(at: CGPoint(x: first.midX, y: -ReactionFanLayout.holdSlack + 1)), 0)
    }

    // The bar's local geometry is the room's, moved to the bar's origin.
    func test_local_isTheBarAtItsOwnOrigin() {
        let (d, _) = dock(phones[1], .large)
        let l = d.local
        XCTAssertEqual(l.bar, CGRect(origin: .zero, size: d.bar.size))
        XCTAssertEqual(l.react, d.react.offsetBy(dx: -d.bar.minX, dy: -d.bar.minY))
        XCTAssertEqual(l.transport, d.transport.offsetBy(dx: -d.bar.minX, dy: -d.bar.minY))
    }
}
