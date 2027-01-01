// A wide home has no navigation bar of its own over its two columns, and a room has one. The system slides the bar
// away and back across the window as a page leaves and comes, so the room's back button would cross the table while the
// room grows out of it. This takes the bar away at once, and shows it when the room has arrived.

#if os(iOS)
    import SwiftUI
    import UIKit

    struct QuietBar: UIViewControllerRepresentable {
        func makeUIViewController(context: Context) -> Watch { Watch() }
        func updateUIViewController(_ watch: Watch, context: Context) {}

        final class Watch: UIViewController {
            override func viewWillAppear(_ animated: Bool) {
                super.viewWillAppear(animated)
                guard let navigation = navigationController else { return }
                // The system has begun to slide it by now, and puts its opacity back. A mask it leaves alone.
                navigation.navigationBar.mask = UIView()
                navigation.setNavigationBarHidden(true, animated: false)
            }

            /// A page is coming, or a swipe back to here was let go of half way.
            override func viewWillDisappear(_ animated: Bool) {
                super.viewWillDisappear(animated)
                guard let navigation = navigationController else { return }
                // With no move this is home changing what it draws, or a page put up at once: nothing slides.
                guard let move = transitionCoordinator else {
                    navigation.navigationBar.mask = nil
                    return
                }
                navigation.setNavigationBarHidden(false, animated: false)
                move.animate(alongsideTransition: nil) { [bar = navigation.navigationBar] _ in
                    guard !navigation.isNavigationBarHidden else { return }
                    bar.mask = nil
                    bar.alpha = 0
                    UIView.animate(withDuration: 0.2) { bar.alpha = 1 }
                }
            }
        }
    }
#endif
