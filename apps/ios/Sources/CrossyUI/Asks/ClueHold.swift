// Holding a clue (design/solve/ASKING.md A1, A2): the platform's own long press on the clue bar and on each
// row of the clue list, and the finger's way on from there. UIKit's recogniser is the one that leaves a
// scroll, a tap and a flick alone: a finger that moves first is theirs, and it lets go of the touch.

import CoreGraphics
import CrossyCopy
import SwiftUI

/// What holding a clue does. The room's, handed down to the clue bar and the list.
@MainActor
struct ClueHold {
    let menu: AskMenuModel
    /// Whether this clue can be asked about now (A4). Where it cannot, a hold does what it always did.
    let isOffered: (ClueEntry) -> Bool
    /// The clue bar, where a menu opened without a finger stands (A5).
    let bar: CGRect
    let onOpen: (_ clue: ClueEntry, _ at: CGPoint, _ height: CGFloat) -> Void
    let onChoose: (AskMenuItem) -> Void

    /// The lift of the finger that held a clue is no tap.
    func unlessHeld(_ tap: () -> Void) {
        if !menu.isHeld { tap() }
    }
}

struct HoldsClue: ViewModifier {
    let clue: ClueEntry?
    let hold: ClueHold?
    /// How tall the thing held is. A row is taken for its first line, which the menu opens out of.
    var height: CGFloat = 40

    func body(content: Content) -> some View {
        if let clue, let hold {
            let isOffered = hold.isOffered(clue)
            content
                .modifier(LongPress(isOn: isOffered, onPhase: { take($0, clue, hold) }))
                .modifier(AskAction(label: isOffered ? Copy.asking.menu.ask(label: clue.spokenName) : nil) {
                    hold.onOpen(clue, hold.bar.origin, hold.bar.height)
                })
        } else {
            content
        }
    }

    private func take(_ phase: LongPress.Phase, _ clue: ClueEntry, _ hold: ClueHold) {
        switch phase {
        case .began(let point, let corner):
            hold.menu.held(at: point)
            hold.onOpen(clue, corner, height)
        case .moved(let point):
            hold.menu.slid(to: point)
        case .ended(let point):
            if let item = hold.menu.letGo(at: point) { hold.onChoose(item) }
        case .lost:
            hold.menu.lift()
        }
    }
}

/// Opening the menu by name, for VoiceOver, Switch Control and Voice Control (A5).
private struct AskAction: ViewModifier {
    let label: String?
    let perform: () -> Void

    func body(content: Content) -> some View {
        // Built in, so that a clue which can no longer be asked about is the same view it was.
        content.accessibilityActions {
            if let label { Button(label, action: perform) }
        }
    }
}

struct LongPress: ViewModifier {
    /// Every point is the room's.
    enum Phase {
        /// `corner` is the top left of what is held.
        case began(CGPoint, corner: CGPoint)
        case moved(CGPoint)
        case ended(CGPoint)
        /// Something else took the finger.
        case lost
    }

    let isOn: Bool
    let onPhase: (Phase) -> Void

    func body(content: Content) -> some View {
        #if os(iOS)
            content.gesture(Recogniser(isOn: isOn, onPhase: onPhase))
        #else
            content
        #endif
    }

    #if os(iOS)
        private struct Recogniser: UIGestureRecognizerRepresentable {
            let isOn: Bool
            let onPhase: (Phase) -> Void

            /// Beside the clue's own tap and flick, which ClueHold keeps quiet under a held finger, so that
            /// neither of them can end the hold by having begun first. A list scrolls or is held, never both.
            final class Coordinator: NSObject, UIGestureRecognizerDelegate {
                func gestureRecognizer(
                    _ press: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
                ) -> Bool {
                    !(other.view is UIScrollView)
                }
            }

            func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

            func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer {
                let press = UILongPressGestureRecognizer()
                press.delegate = context.coordinator
                press.isEnabled = isOn
                return press
            }

            func updateUIGestureRecognizer(_ press: UILongPressGestureRecognizer, context: Context) {
                // A press under way ends by itself: turning it off mid-hold would lose the finger.
                if press.state == .possible || isOn { press.isEnabled = isOn }
            }

            func handleUIGestureRecognizerAction(_ press: UILongPressGestureRecognizer, context: Context) {
                let point = context.converter.location(in: .named(ChromeLayout.roomSpace))
                switch press.state {
                case .began:
                    let own = context.converter.localLocation
                    onPhase(.began(point, corner: CGPoint(x: point.x - own.x, y: point.y - own.y)))
                case .changed: onPhase(.moved(point))
                case .ended: onPhase(.ended(point))
                case .cancelled, .failed: onPhase(.lost)
                default: break
                }
            }
        }
    #endif
}
