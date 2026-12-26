//
//  FloorPopHold.swift
//  Crossy
//
//  A crew's floor has every gesture on its screen: a crystal drawn from the left edge must not take the page
//  away. While the floor is the page on top, this turns off the navigation controller's own swipes back, the one
//  from the edge and iOS 26's from anywhere, and turns them on again when another page is. The back button is
//  the way out.
//
//  App target on purpose (AD-2): a UIKit seam, as InteractivePopEnabler is.
//

import SwiftUI
import UIKit

struct FloorPopHold: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> FloorPopHoldProbe { FloorPopHoldProbe() }
    func updateUIViewController(_ probe: FloorPopHoldProbe, context: Context) {}
}

final class FloorPopHoldProbe: UIViewController {
    private var heartbeat: Timer?
    private var stilled: [UIGestureRecognizer] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isUserInteractionEnabled = false
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        still()
        // SwiftUI can turn the recognizers on again off its own schedule.
        heartbeat?.invalidate()
        heartbeat = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in self.still() }
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        heartbeat?.invalidate()
        heartbeat = nil
        for recognizer in stilled { recognizer.isEnabled = true }
        stilled = []
    }

    private func still() {
        guard heartbeat != nil || view.window != nil, let nav = navigationController else { return }
        var swipes = [nav.interactivePopGestureRecognizer].compactMap { $0 }
        if #available(iOS 26.0, *), let anywhere = nav.interactiveContentPopGestureRecognizer { swipes.append(anywhere) }
        for swipe in swipes where swipe.isEnabled {
            swipe.isEnabled = false
            if !stilled.contains(where: { $0 === swipe }) { stilled.append(swipe) }
        }
    }
}
