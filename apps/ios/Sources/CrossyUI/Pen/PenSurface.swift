// What the Pencil writes on: a board, or a page. Its touches are heard by the surface they land on and by nothing else of the
// room, and a finger's never are, so nothing has to be known of what stands in front: a button, a menu, a popover or a sheet
// takes the Pencil as it takes a finger.

import CrossyPen

/// Who takes what is written on a surface, in its own measure.
@MainActor
protocol PenTaking: AnyObject {
    func comesDown()
    /// That touch is over, however it ended.
    func goesUp()
    /// One line, as it comes.
    func draw(_ stroke: PenStroke?, _ phase: BoardPen.Phase)
    /// It was no line, but a press.
    func pressed(_ stroke: PenStroke)
    /// Whether a short, quick touch here is a press. In the middle of a letter it is a part of the letter.
    func takesPress(at point: (x: Double, y: Double)) -> Bool
}

#if os(iOS)
    import SwiftUI
    import UIKit

    struct PenSurface: UIGestureRecognizerRepresentable {
        let pen: any PenTaking
        let writes: Bool
        /// From this view's points to the pen's own measure.
        let measure: (CGPoint) -> (x: Double, y: Double)
        /// What is written on is out of reach, as a board that is stepped back from. It writes nothing there.
        var far: ((_ at: CGPoint, _ isPress: Bool) -> Void)?

        func makeUIGestureRecognizer(context: Context) -> PenGesture { PenGesture() }

        func updateUIGestureRecognizer(_ gesture: PenGesture, context: Context) {
            gesture.pen = pen
            (gesture.measure, gesture.far) = (measure, far)
            gesture.local = { [converter = context.converter] in converter.convert(globalPoint: $0) }
            if gesture.isEnabled != writes { gesture.isEnabled = writes }
        }
    }

    /// It begins as the Pencil lands, so that the ink is there from the first point and the surface's gestures for a finger
    /// never have this touch.
    final class PenGesture: UIGestureRecognizer {
        weak var pen: (any PenTaking)?
        var measure: (CGPoint) -> (x: Double, y: Double) = { _ in (0, 0) }
        var local: (CGPoint) -> CGPoint = { $0 }
        var far: ((CGPoint, Bool) -> Void)?

        private var touch: UITouch?
        private var isFar = false
        private var (landed, farthest) = (CGPoint.zero, CGFloat.zero)
        private var stroke = PenStroke(began: 0, points: [])

        init() {
            super.init(target: nil, action: nil)
            var writes = UITouch.TouchType.pencil
            #if DEBUG
                // A simulator has no Pencil, and a walk has only a finger.
                if ProcessInfo.processInfo.arguments.contains("-penIsFinger") { writes = .direct }
            #endif
            allowedTouchTypes = [NSNumber(value: writes.rawValue)]
        }

        private func add(_ touch: UITouch, _ event: UIEvent) {
            for one in event.coalescedTouches(for: touch) ?? [touch] {
                let at = measure(local(one.preciseLocation(in: nil)))
                stroke.points.append(
                    PenPoint(
                        x: at.x, y: at.y, time: one.timestamp - stroke.began,
                        force: one.type == .pencil ? Double(one.force) : 1, altitude: Double(one.altitudeAngle),
                        azimuth: Double(one.azimuthAngle(in: nil))))
            }
            let point = touch.location(in: nil)
            farthest = max(farthest, hypot(point.x - landed.x, point.y - landed.y))
        }

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
            for one in touches {
                guard touch == nil else {
                    ignore(one, for: event)
                    continue
                }
                (touch, landed, farthest, isFar) = (one, one.location(in: nil), 0, far != nil)
                stroke = PenStroke(began: one.timestamp, points: [])
                add(one, event)
                if !isFar {
                    pen?.comesDown()
                    pen?.draw(stroke, .drawing)
                }
                state = .began
            }
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            add(touch, event)
            if !isFar { pen?.draw(stroke, .drawing) }
            state = .changed
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            add(touch, event)
            self.touch = nil
            let at = stroke.points[0]
            let isPress = PenPress.isOne(seconds: touch.timestamp - stroke.began, farthest: farthest)
            if isFar {
                // There is no ink to lose there, and a slow press is one as well.
                far?(local(landed), farthest <= PenPress.farthest)
            } else {
                if isPress, pen?.takesPress(at: (at.x, at.y)) == true { pen?.pressed(stroke) } else { pen?.draw(stroke, .lifted) }
                pen?.goesUp()
            }
            state = .ended
        }

        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
            guard let touch, touches.contains(touch) else { return }
            breaksOff()
            state = .cancelled
        }

        /// UIKit may end a gesture and tell its touches nothing, as it does when one is turned off or its view goes.
        override func reset() {
            super.reset()
            breaksOff()
        }

        private func breaksOff() {
            guard touch != nil else { return }
            touch = nil
            guard !isFar else { return }
            pen?.draw(nil, .cancelled)
            pen?.goesUp()
        }

        /// A finger that was there first does not keep the Pencil from writing.
        override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    }
#endif
