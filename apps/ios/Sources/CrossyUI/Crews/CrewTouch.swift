// Two touches the crews screens listen for: a card swiped off to the side, and a hand on the page of
// rooms, under which no card may move it. Both stand beside the page's own scrolling and never take it.

import SwiftUI

#if os(iOS)
    import UIKit

    /// A sideways pan that only begins when the finger goes more across than down.
    private struct SidewaysPan: UIGestureRecognizerRepresentable {
        /// A finger came down, or it went, or the page's own scrolling took it.
        let onHeld: (Bool) -> Void
        let onChange: (CGFloat) -> Void
        let onEnd: (_ x: CGFloat, _ velocity: CGFloat) -> Void

        final class Pan: UIPanGestureRecognizer {
            var onHeld: (Bool) -> Void = { _ in }
            override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
                super.touchesBegan(touches, with: event)
                onHeld(true)
            }
            override func reset() {
                super.reset()
                onHeld(false)
            }
        }

        final class Coordinator: NSObject, UIGestureRecognizerDelegate {
            func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
                guard let pan = recognizer as? UIPanGestureRecognizer else { return false }
                let way = pan.velocity(in: pan.view)
                return abs(way.x) > abs(way.y) * 1.5
            }
        }

        func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

        func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
            let pan = Pan()
            pan.onHeld = onHeld
            pan.delegate = context.coordinator
            return pan
        }

        func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
            let x = pan.translation(in: pan.view).x
            switch pan.state {
            case .changed: onChange(x)
            case .ended: onEnd(x, pan.velocity(in: pan.view).x)
            case .cancelled, .failed: onEnd(0, 0)
            default: break
            }
        }
    }

    private struct SwipeAway: ViewModifier {
        let onHeld: (Bool) -> Void
        let away: () -> Void
        @State private var x: CGFloat = 0

        func body(content: Content) -> some View {
            content.crewSwiped(x).modifier(SwipeOff(x: $x, onHeld: onHeld, away: away))
        }
    }

    /// The finger's half of it, for what moves something else than the view it is on.
    private struct SwipeOff: ViewModifier {
        @Binding var x: CGFloat
        let onHeld: (Bool) -> Void
        let away: () -> Void
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        func body(content: Content) -> some View {
            content
                .gesture(
                    SidewaysPan(onHeld: onHeld, onChange: { x = $0 }) { end, velocity in
                        // Where the finger was going, not only where it stopped.
                        let goes = end + velocity * 0.15
                        guard abs(goes) > 140 else {
                            withAnimation(CrewMotion.settle(reduceMotion)) { x = 0 }
                            return
                        }
                        withAnimation(.easeOut(duration: 0.2)) {
                            x = goes > 0 ? 500 : -500
                        } completion: {
                            away()
                        }
                    })
        }
    }

    /// Hears that a finger came down, and never becomes a gesture.
    private struct TouchDown: UIGestureRecognizerRepresentable {
        let onTouch: () -> Void

        final class Listener: UIGestureRecognizer {
            var onTouch: () -> Void = {}
            override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
                onTouch()
                state = .failed
            }
        }

        func makeUIGestureRecognizer(context: Context) -> Listener {
            let listener = Listener()
            listener.onTouch = onTouch
            listener.cancelsTouchesInView = false
            return listener
        }
    }
#endif

extension View {
    /// As far to the side as a finger has it.
    func crewSwiped(_ x: CGFloat) -> some View { offset(x: x).opacity(1 - min(0.6, abs(x) / 400)) }

    /// A finger on this view moves `x`, and past enough of it is `away`.
    @ViewBuilder func crewSwipeOff(_ x: Binding<CGFloat>, _ away: @escaping () -> Void) -> some View {
        #if os(iOS)
            modifier(SwipeOff(x: x, onHeld: { _ in }, away: away))
        #else
            self
        #endif
    }

    /// `onHeld`: a finger rests on the card, or has gone from it.
    @ViewBuilder func crewSwipeAway(
        onHeld: @escaping (Bool) -> Void = { _ in }, _ away: @escaping () -> Void
    ) -> some View {
        #if os(iOS)
            modifier(SwipeAway(onHeld: onHeld, away: away))
        #else
            self
        #endif
    }

    @ViewBuilder func crewTouchDown(_ onTouch: @escaping () -> Void) -> some View {
        #if os(iOS)
            gesture(TouchDown(onTouch: onTouch))
        #else
            self
        #endif
    }
}
