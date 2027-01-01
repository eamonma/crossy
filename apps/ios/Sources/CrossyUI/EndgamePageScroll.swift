// The finished page under a finger (design/post-game/ENDGAME-SURFACE.md section 2.4). The log and what
// follows it are one page, and the system's own scroll view moves it: the drag, the throw, the catch, the
// stretch past an end and the way back from it are UIScrollView's, so they feel as they do everywhere else on
// the phone. The view is clear and holds nothing. It says how far down the page is, and that is read as a
// place on the log and, past the log's last row, how far the page is drawn up.
//
// A page let go in the log comes to rest on a row, which is where the system is asked to stop it. After the
// last row it rests anywhere. What moves the page without a finger (a press, a screen reader, play) is a
// spring of its own that a finger takes over.

import CoreGraphics
import Foundation
import Observation
import SwiftUI

/// The page as one length, from the log's first row to the end of what follows its last.
struct EndgamePageTrack: Equatable {
    /// The point of each row the line meets, down the log.
    let centres: [Double]
    let tail: EndgameTail

    private var first: Double { centres.first ?? 0 }
    private var last: CGFloat { CGFloat((centres.last ?? 0) - first) }
    /// How far the page scrolls.
    var length: CGFloat { last + tail.most }

    /// How far down the page is with the log at `y` and the page drawn up by `past`.
    func offset(y: Double, past: CGFloat) -> CGFloat { CGFloat(y - first) + past }

    struct Place: Equatable {
        /// The place on the log. It stops at the last row.
        let y: Double
        /// How far past that row the page is drawn up; nil while the log is short of it.
        let past: CGFloat?
    }

    func place(at offset: CGFloat) -> Place {
        offset < last
            ? Place(y: first + Double(offset), past: nil) : Place(y: centres.last ?? 0, past: offset - last)
    }

    struct Rest: Equatable {
        let offset: CGFloat
        let row: Int
    }

    /// Where a page on its way to `offset` comes to rest: on the nearest row, at home on the last one (on a
    /// tall page, on that row), and after that wherever it was going.
    func rest(near offset: CGFloat) -> Rest {
        let end = max(0, centres.count - 1)
        let row = offset >= last ? end : EndgamePace.rowNearest(centres, first + Double(offset))
        guard row == end else { return Rest(offset: CGFloat(centres[row] - first), row: row) }
        return Rest(offset: min(length, max(last + tail.least, offset)), row: end)
    }
}

/// How far the page is drawn up past the log's last row, now. Only what moves with the page reads it, so
/// nothing on the page is set again while it moves.
@MainActor @Observable
final class EndgamePageScroll {
    private var past: CGFloat = 0
    /// On its way by itself.
    private(set) var spring: EndgameSheetSpring?
    /// A finger or its throw has the page. Nothing is drawn from it.
    @ObservationIgnored private(set) var isHeld = false
    /// What a finger is pressing, after the last row.
    var touched: TailTarget?

    /// Where it is going, or stands.
    var to: CGFloat { spring?.to ?? past }

    func at(_ t: TimeInterval) -> CGFloat { spring?.offset(at: t) ?? past }

    func isDone(at t: TimeInterval) -> Bool { spring?.done(at: t) ?? true }

    /// Go there from wherever it stands, at the speed it has.
    func go(to next: CGFloat, at t: TimeInterval) {
        isHeld = false
        guard next != to else { return }
        let spring = EndgameSheetSpring(from: at(t), to: next, velocity: spring?.velocity(at: t) ?? 0, at: t)
        // A step too small to see has arrived.
        if spring.done(at: t) { stand(at: next) } else { self.spring = spring }
    }

    /// At a place, at once: under a finger, or before the page has been seen.
    func stand(at place: CGFloat) {
        if spring != nil { spring = nil }
        if past != place { past = place }
    }

    func settle() { stand(at: to) }

    func take() { isHeld = true }
    func letGo() { isHeld = false }

    /// The page as it was measured when the finger took it.
    @ObservationIgnored var track = EndgamePageTrack(centres: [], tail: .none)
    /// The finger that has the page has been in the log with it.
    @ObservationIgnored var hasScrubbed = false
}

/// Moves with the page past the log's last row.
struct PageShift: ViewModifier {
    let scroll: EndgamePageScroll

    func body(content: Content) -> some View {
        TimelineView(.animation(minimumInterval: nil, paused: scroll.spring == nil)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            content
                .offset(y: -scroll.at(t))
                .onChange(of: scroll.isDone(at: t)) { _, done in if done { scroll.settle() } }
        }
    }
}

/// What a finger on the page asks of whoever draws it.
@MainActor
struct EndgamePageHand {
    /// How far down the page stands, with no finger on it.
    let stands: () -> CGFloat
    /// A finger has landed, at a point of the page.
    let touched: (CGPoint) -> Void
    /// It has travelled, so it is no hold and no press.
    let strayed: () -> Void
    /// It has lifted without travelling, or has been taken away (nil).
    let lifted: (CGPoint?) -> Void
    /// It draws the page along, from this far down.
    let took: () -> CGFloat
    /// The page is this far down. False once something else has moved the page.
    let moved: (CGFloat) -> Bool
    /// It has let go of a page on its way to here. Where that comes to rest.
    let threw: (CGFloat) -> CGFloat
    /// The page has come to rest.
    let landed: () -> Void
    /// Across the page: a step on, or back.
    let swiped: (Int) -> Void
}

#if os(iOS)
    import UIKit

    struct EndgamePageScroller: UIViewRepresentable {
        let track: EndgamePageTrack
        let hand: EndgamePageHand

        func makeCoordinator() -> Coordinator { Coordinator(hand) }

        func makeUIView(context: Context) -> PageScrollView {
            let view = PageScrollView()
            view.delegate = context.coordinator
            context.coordinator.listen(on: view)
            return view
        }

        func updateUIView(_ view: PageScrollView, context: Context) {
            context.coordinator.hand = hand
            context.coordinator.track = track
            view.length = track.length
        }

        /// Clear, and as long as the page.
        final class PageScrollView: UIScrollView {
            var length: CGFloat = 0 { didSet { if length != oldValue { setNeedsLayout() } } }

            override init(frame: CGRect) {
                super.init(frame: frame)
                backgroundColor = .clear
                showsVerticalScrollIndicator = false
                showsHorizontalScrollIndicator = false
                alwaysBounceVertical = true
                contentInsetAdjustmentBehavior = .never
                // The status bar belongs to the room, and the top of this page is the start of the solve.
                scrollsToTop = false
                // The page's own rows and buttons are what a screen reader has.
                accessibilityElementsHidden = true
            }

            required init?(coder: NSCoder) { nil }

            override func layoutSubviews() {
                super.layoutSubviews()
                let size = CGSize(width: bounds.width, height: bounds.height + length)
                if contentSize != size { contentSize = size }
            }

            /// A finger going across the page is a step.
            override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
                if recognizer === panGestureRecognizer {
                    let v = panGestureRecognizer.velocity(in: self)
                    guard abs(v.y) >= abs(v.x) else { return false }
                }
                return super.gestureRecognizerShouldBegin(recognizer)
            }
        }

        @MainActor
        final class Coordinator: NSObject, UIScrollViewDelegate, UIGestureRecognizerDelegate {
            var hand: EndgamePageHand
            var track: EndgamePageTrack?
            /// The scroll view has the page: under a finger, thrown, or coming to rest.
            private var hasPage = false
            /// Where the finger landed, until it travels.
            private var still: CGPoint?
            private let touch = UILongPressGestureRecognizer()
            private let across = UIPanGestureRecognizer()

            init(_ hand: EndgamePageHand) { self.hand = hand }

            func listen(on view: UIScrollView) {
                touch.minimumPressDuration = 0
                touch.allowableMovement = .greatestFiniteMagnitude
                touch.cancelsTouchesInView = false
                touch.delegate = self
                touch.addTarget(self, action: #selector(touched))
                across.delegate = self
                across.maximumNumberOfTouches = 1
                across.addTarget(self, action: #selector(swept))
                view.addGestureRecognizer(touch)
                view.addGestureRecognizer(across)
            }

            // MARK: - The page

            func scrollViewWillBeginDragging(_ view: UIScrollView) {
                still = nil
                // Caught in flight it goes on from where it is. Otherwise the page may have been moved since.
                let at = hand.took()
                if !hasPage, abs(view.contentOffset.y - at) > 0.01 { view.contentOffset.y = at }
                hasPage = true
            }

            func scrollViewDidScroll(_ view: UIScrollView) {
                guard hasPage, !hand.moved(view.contentOffset.y) else { return }
                // Play, a step or a word has the page now.
                hasPage = false
                view.setContentOffset(view.contentOffset, animated: false)
            }

            func scrollViewWillEndDragging(
                _ view: UIScrollView, withVelocity velocity: CGPoint,
                targetContentOffset target: UnsafeMutablePointer<CGPoint>
            ) {
                guard hasPage else { return }
                target.pointee.y = hand.threw(target.pointee.y)
            }

            func scrollViewDidEndDragging(_ view: UIScrollView, willDecelerate: Bool) {
                if !willDecelerate { rest(view) }
            }

            func scrollViewDidEndDecelerating(_ view: UIScrollView) { rest(view) }
            func scrollViewDidEndScrollingAnimation(_ view: UIScrollView) { rest(view) }

            /// Nothing moves the page any more. Stopped by a finger between two rows, it goes to the nearest.
            private func rest(_ view: UIScrollView) {
                guard hasPage, !view.isTracking, !view.isDragging, !view.isDecelerating else { return }
                let at = track?.rest(near: view.contentOffset.y).offset ?? view.contentOffset.y
                if abs(at - view.contentOffset.y) > 0.5 {
                    _ = hand.threw(at)
                    view.setContentOffset(CGPoint(x: 0, y: at), animated: true)
                } else {
                    hasPage = false
                    hand.landed()
                }
            }

            // MARK: - A finger that is not drawing the page

            @objc private func touched(_ recognizer: UILongPressGestureRecognizer) {
                guard let view = recognizer.view as? UIScrollView else { return }
                // On the page as it is seen, wherever it has scrolled to.
                let down = recognizer.location(in: view)
                let point = CGPoint(x: down.x - view.bounds.minX, y: down.y - view.bounds.minY)
                switch recognizer.state {
                case .began:
                    // A finger that stops a moving page presses nothing on it.
                    guard !hasPage else { return }
                    still = point
                    hand.touched(point)
                case .changed:
                    guard let from = still,
                        EndgameTouch.isDrag(CGSize(width: point.x - from.x, height: point.y - from.y))
                    else { return }
                    still = nil
                    hand.strayed()
                case .ended:
                    let pressed = still
                    still = nil
                    hand.lifted(pressed)
                    Task { rest(view) }
                case .cancelled, .failed:
                    still = nil
                    hand.lifted(nil)
                    Task { rest(view) }
                default: break
                }
            }

            @objc private func swept(_ recognizer: UIPanGestureRecognizer) {
                guard recognizer.state == .ended else { return }
                let travel = recognizer.translation(in: recognizer.view).x
                let speed = recognizer.velocity(in: recognizer.view).x
                if let step = EndgameTouch.step(across: travel, speed: speed) { hand.swiped(step) }
            }

            func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
                guard recognizer === across else { return true }
                let v = across.velocity(in: across.view)
                return abs(v.x) > abs(v.y)
            }

            /// Before the scroll view hears of the finger, it is put where the page has got to by itself.
            func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive finger: UITouch) -> Bool {
                if recognizer === touch, !hasPage, let view = recognizer.view as? UIScrollView {
                    view.contentOffset.y = hand.stands()
                }
                return true
            }

            func gestureRecognizer(
                _ recognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
            ) -> Bool { recognizer === touch }

            /// A step is the page's before it is the way out of the room, which a swipe anywhere may be...
            func gestureRecognizer(
                _ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
            ) -> Bool {
                recognizer === across && other.view !== recognizer.view && other is UIPanGestureRecognizer
                    && !(other is UIScreenEdgePanGestureRecognizer)
            }

            /// ...but from the edge of the screen it is the way out.
            func gestureRecognizer(
                _ recognizer: UIGestureRecognizer, shouldRequireFailureOf other: UIGestureRecognizer
            ) -> Bool { recognizer === across && other is UIScreenEdgePanGestureRecognizer }
        }
    }
#endif
