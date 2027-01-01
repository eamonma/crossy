// The Pencil on the board, by touch: its lines go to the pen, and so does its press. A finger is never heard of here, and
// so a hand that rests on the glass can neither write nor hold the pen up. It is a gesture on the window, over whatever of
// the board is under it.

#if os(iOS)
    import CrossyPen
    import SwiftUI
    import UIKit

    struct PenTouches: UIViewRepresentable {
        let pen: BoardPen
        let camera: GridCamera
        let puzzle: GridPuzzle
        /// What of this view the board is seen in.
        let window: CGRect
        /// Where the letters of a reading stand, whose touches are theirs.
        let row: CGRect?
        /// The board is stepped back from, and its squares are too small to write in: a line brings it back.
        let comeBack: (() -> Void)?

        func makeUIView(context: Context) -> Finder { Finder() }

        func updateUIView(_ view: Finder, context: Context) {
            view.gesture.pen = pen
            view.gesture.comeBack = comeBack
            view.gesture.square = { [camera] in
                let side = camera.scale * GridModule.unit
                return (Double(($0.x - camera.offset.x) / side), Double(($0.y - camera.offset.y) / side))
            }
            let (rows, cols) = (Double(puzzle.rows), Double(puzzle.cols))
            view.gesture.mayBegin = { [window, row] point, square in
                // A letter may begin a little outside the board.
                window.contains(point) && row?.contains(point) != true && square.x > -0.3 && square.y > -0.3
                    && square.x < cols + 0.3 && square.y < rows + 0.3
            }
        }

        static func dismantleUIView(_ view: Finder, coordinator: ()) { view.gesture.leaves() }

        final class Finder: UIView {
            let gesture = PenGesture()

            override init(frame: CGRect) {
                super.init(frame: frame)
                isUserInteractionEnabled = false
                gesture.board = self
            }

            @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

            override func didMoveToWindow() {
                super.didMoveToWindow()
                gesture.leaves()
                window?.addGestureRecognizer(gesture)
            }
        }
    }

    final class PenGesture: UIGestureRecognizer, UIGestureRecognizerDelegate {
        weak var pen: BoardPen?
        weak var board: UIView?
        /// From the board's view to squares from the board's corner.
        var square: (CGPoint) -> (x: Double, y: Double) = { _ in (0, 0) }
        var comeBack: (() -> Void)?
        var mayBegin: (_ point: CGPoint, _ square: (x: Double, y: Double)) -> Bool = { _, _ in false }

        /// A touch that stays this near where it landed is a press, in points.
        private static let still: CGFloat = 3
        private var touch: UITouch?
        private var landed = CGPoint.zero
        /// This touch began on a board that was stepped back from, and writes nothing.
        private var isFar = false
        private var stroke = PenStroke(began: 0, points: [])

        init() {
            super.init(target: nil, action: nil)
            var writes = UITouch.TouchType.pencil
            #if DEBUG
                // A simulator has no Pencil, and a walk has only a finger.
                if ProcessInfo.processInfo.arguments.contains("-penIsFinger") { writes = .direct }
            #endif
            allowedTouchTypes = [NSNumber(value: writes.rawValue)]
            cancelsTouchesInView = true
            delaysTouchesEnded = false
            delegate = self
        }

        /// The board is going, perhaps in the middle of a line.
        func leaves() {
            if touch != nil, !isFar {
                pen?.draw(nil, .cancelled)
                pen?.goesUp(at: ProcessInfo.processInfo.systemUptime, wasPress: false)
            }
            touch = nil
            view?.removeGestureRecognizer(self)
        }

        /// A sheet over the room is another screen in the same window.
        private func isOnThisScreen(_ touch: UITouch) -> Bool {
            var next: UIResponder? = board
            while let one = next, !(one is UIViewController) { next = one.next }
            var screen = next as? UIViewController
            while let parent = screen?.parent { screen = parent }
            guard let view = screen?.view else { return false }
            return touch.view?.isDescendant(of: view) == true
        }

        private func add(_ touch: UITouch, _ event: UIEvent) {
            for one in event.coalescedTouches(for: touch) ?? [touch] {
                let at = square(one.preciseLocation(in: board))
                stroke.points.append(
                    PenPoint(
                        x: at.x, y: at.y, time: one.timestamp - stroke.began,
                        force: one.type == .pencil ? Double(one.force) : 1, altitude: Double(one.altitudeAngle),
                        azimuth: Double(one.azimuthAngle(in: board))))
            }
        }

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
            for one in touches {
                let point = one.location(in: board)
                guard touch == nil, isOnThisScreen(one), mayBegin(point, square(point)) else {
                    ignore(one, for: event)
                    continue
                }
                (touch, landed) = (one, point)
                isFar = comeBack != nil
                guard !isFar else { continue }
                stroke = PenStroke(began: one.timestamp, points: [])
                add(one, event)
                pen?.comesDown(at: one.timestamp)
                pen?.draw(stroke, .drawing)
            }
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            if isFar {
                let point = touch.location(in: board)
                guard hypot(point.x - landed.x, point.y - landed.y) > Self.still else { return }
                self.touch = nil
                comeBack?()
                state = .failed
                return
            }
            add(touch, event)
            if state == .possible {
                let point = touch.location(in: board)
                // From here on it is no tap of anything under it.
                if hypot(point.x - landed.x, point.y - landed.y) > Self.still { state = .began }
            } else {
                state = .changed
            }
            pen?.draw(stroke, .drawing)
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            self.touch = nil
            // A press there is the board's own, and everybody's round it.
            guard !isFar else { return state = .failed }
            add(touch, event)
            let isPress = state == .possible
            if isPress { pen?.pressed(stroke) } else { pen?.draw(stroke, .lifted) }
            pen?.goesUp(at: touch.timestamp, wasPress: isPress)
            state = isPress ? .failed : .ended
        }

        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            self.touch = nil
            guard !isFar else { return state = .cancelled }
            pen?.draw(nil, .cancelled)
            pen?.goesUp(at: touch.timestamp, wasPress: false)
            state = .cancelled
        }

        override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }

        // The screen's own gestures see the touch as well, and a line is none of theirs: the board asks the pen first.
        func gestureRecognizer(_ own: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            true
        }
    }

    /// Over the board while the pen is out. It takes every touch there, and tells a fingertip's press from a hand at rest.
    struct HandRest: UIViewRepresentable {
        /// Where, and when.
        let onFinger: (CGPoint, Double) -> Void

        func makeUIView(context: Context) -> Rest { Rest() }
        func updateUIView(_ view: Rest, context: Context) { view.onFinger = onFinger }

        final class Rest: UIView {
            var onFinger: (CGPoint, Double) -> Void = { _, _ in }
            private var began: (touch: UITouch, at: CGPoint, time: Double)?

            /// A fingertip is about 20 points across here, and the side of a hand much more.
            private static let widest: CGFloat = 34
            private static let longest = 0.35

            override init(frame: CGRect) {
                super.init(frame: frame)
                isMultipleTouchEnabled = true
                isAccessibilityElement = false
            }

            @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

            override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
                let all = event?.touches(for: self)?.filter { $0.type == .direct } ?? []
                // Two at once is a hand, and so is one beside the pen.
                guard all.count == 1, let touch = all.first, touches.contains(touch), touches.count == 1 else {
                    began = nil
                    return
                }
                began = (touch, touch.location(in: self), touch.timestamp)
            }

            override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
                guard let began, touches.contains(began.touch) else { return }
                self.began = nil
                let (touch, to) = (began.touch, began.touch.location(in: self))
                guard hypot(to.x - began.at.x, to.y - began.at.y) < 10, touch.timestamp - began.time < Self.longest,
                    touch.majorRadius <= Self.widest
                else { return }
                onFinger(to, touch.timestamp)
            }

            override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { began = nil }
        }
    }
#endif
