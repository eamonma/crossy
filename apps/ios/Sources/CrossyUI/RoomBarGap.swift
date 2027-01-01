// A board may stand up between the bar's buttons (Wide/WaysPlaces.swift), and the system's bar takes every touch across
// the top of the window, on its buttons or not. A tap on the bar itself is heard here and is the board's. The bar is
// left as it is: a recogniser on the navigation controller's own view, which the bar is in, hears what lands on it. A
// drag or a pinch that begins up there is nobody's.

import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

/// As large as the board's own space and behind it, so that a point here is a point there.
struct RoomBarGap: View {
    let tapped: (CGPoint) -> Void

    var body: some View {
        #if canImport(UIKit)
            BarListener(tapped: tapped).allowsHitTesting(false).accessibilityHidden(true)
        #else
            EmptyView()
        #endif
    }
}

#if canImport(UIKit)
    private struct BarListener: UIViewRepresentable {
        let tapped: (CGPoint) -> Void

        func makeUIView(context: Context) -> Listener { Listener() }
        func updateUIView(_ view: Listener, context: Context) { view.tapped = tapped }
        static func dismantleUIView(_ view: Listener, coordinator: ()) { view.leave() }

        final class Listener: UIView, UIGestureRecognizerDelegate {
            var tapped: (CGPoint) -> Void = { _ in }
            private let tap = UITapGestureRecognizer()
            private weak var bar: UINavigationBar?

            init() {
                super.init(frame: .zero)
                tap.addTarget(self, action: #selector(heard))
                tap.cancelsTouchesInView = false
                tap.delegate = self
            }

            required init?(coder: NSCoder) { nil }

            override func didMoveToWindow() {
                super.didMoveToWindow()
                leave()
                guard window != nil, let navigation = navigationController else { return }
                bar = navigation.navigationBar
                navigation.view.addGestureRecognizer(tap)
            }

            func leave() {
                tap.view?.removeGestureRecognizer(tap)
                bar = nil
            }

            private var navigationController: UINavigationController? {
                var next = self.next
                while let here = next {
                    if let found = here as? UINavigationController { return found }
                    if let found = (here as? UIViewController)?.navigationController { return found }
                    next = here.next
                }
                return nil
            }

            @objc private func heard() { tapped(tap.location(in: self)) }

            /// Only a finger on the bar itself, over the board.
            func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
                guard let bar, let touched = touch.view, bounds.contains(touch.location(in: self)) else { return false }
                return Self.isBarItself(touched, in: bar)
            }

            /// The bar, or what it lays its buttons out in, which is as wide as the window. No button is half that.
            private static func isBarItself(_ touched: UIView, in bar: UINavigationBar) -> Bool {
                guard touched.isDescendant(of: bar), touched.bounds.width > bar.bounds.width / 2 else { return false }
                var here: UIView? = touched
                while let view = here, view !== bar {
                    if view is UIControl { return false }
                    here = view.superview
                }
                return true
            }

            func gestureRecognizer(
                _ recognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
            ) -> Bool { true }
        }
    }
#endif
