// A board may stand up between the bar's buttons (Wide/WaysPlaces.swift), and the system's bar takes every touch across
// the top of the window, on its buttons or not. This gives the room the touches that are on none of them. SwiftUI has
// no word for it, so the one bar over this room is given a subclass that answers a touch only for a button, and has its
// own class back when the room leaves. Public API throughout: it is how key-value observing watches an object. Should a
// system one day refuse, the bar is as it was, and only the squares beside its buttons cannot be pressed.

import SwiftUI

#if canImport(UIKit)
    import ObjectiveC
    import UIKit
#endif

struct RoomBarGap: View {
    var body: some View {
        #if canImport(UIKit)
            BarFinder().frame(width: 1, height: 1).allowsHitTesting(false).accessibilityHidden(true)
        #else
            EmptyView()
        #endif
    }
}

#if canImport(UIKit)
    private struct BarFinder: UIViewControllerRepresentable {
        func makeUIViewController(context: Context) -> Finder { Finder() }
        func updateUIViewController(_ finder: Finder, context: Context) {}

        final class Finder: UIViewController {
            private weak var bar: UINavigationBar?
            private var own: AnyClass?

            override func viewDidAppear(_ animated: Bool) {
                super.viewDidAppear(animated)
                guard bar == nil, let found = navigationController?.navigationBar, let was = object_getClass(found),
                    let open = BarGapClass.of(was)
                else { return }
                (bar, own) = (found, was)
                object_setClass(found, open)
            }

            override func viewDidDisappear(_ animated: Bool) {
                super.viewDidDisappear(animated)
                close()
            }

            override func didMove(toParent parent: UIViewController?) {
                super.didMove(toParent: parent)
                if parent == nil { close() }
            }

            private func close() {
                if let bar, let own { object_setClass(bar, own) }
                (bar, own) = (nil, nil)
            }
        }
    }

    private enum BarGapClass {
        private static let suffix = "_RoomBarGap"

        /// The bar's own class, answering for its buttons alone. Nil where there is nothing to do or no way to.
        static func of(_ own: AnyClass) -> AnyClass? {
            let name = NSStringFromClass(own)
            guard !name.hasSuffix(suffix) else { return nil }
            if let made = objc_getClass(name + suffix) as? AnyClass { return made }
            let hitTest = #selector(UIView.hitTest(_:with:))
            guard let method = class_getInstanceMethod(own, hitTest),
                let made = objc_allocateClassPair(own, name + suffix, 0)
            else { return nil }
            typealias HitTest = @convention(c) (UIView, Selector, CGPoint, UIEvent?) -> UIView?
            let system = unsafeBitCast(method_getImplementation(method), to: HitTest.self)
            let block: @convention(block) (UIView, CGPoint, UIEvent?) -> UIView? = { bar, point, event in
                let hit = system(bar, hitTest, point, event)
                return isButton(hit, in: bar) ? hit : nil
            }
            class_addMethod(made, hitTest, imp_implementationWithBlock(block), method_getTypeEncoding(method))
            objc_registerClassPair(made)
            return made
        }

        /// The bar and what it lays its buttons out in are as wide as the window, and no button is half that.
        private static func isButton(_ hit: UIView?, in bar: UIView) -> Bool {
            guard let hit, hit !== bar else { return false }
            return hit.bounds.width < bar.bounds.width / 2
        }
    }
#endif
