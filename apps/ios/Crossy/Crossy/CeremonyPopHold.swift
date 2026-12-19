//
//  CeremonyPopHold.swift
//  Crossy
//
//  No swipe takes the room away while the finish's titles ceremony plays (owner ruling
//  2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21). The room reports the hold up
//  (CrossyUI's RoomCeremonyHoldKey); RoomNavBarChrome hands it here. While it holds, the
//  probe turns off the navigation controller's edge pop and the zoom transition's own
//  dismiss recognizers on the pushed room's view (private `_UI` classes, found the way
//  ZoomPinchDismissDisabler finds the pinch), and InteractivePopProbe stops re-enabling
//  the pop. When the ceremony is over it turns back on exactly what it turned off.
//
//  Matching private classes is brittle by nature: a recognizer the runtime no longer
//  vends is simply not found, and the swipe keeps its system default. It degrades to
//  "the swipe still works", never to a crash or a room that cannot be left.
//
//  App target on purpose (AD-2): a UIKit seam. CrossyUI stays UIKit-free.
//

import SwiftUI
import UIKit

struct CeremonyPopHold: UIViewControllerRepresentable {
    let held: Bool

    func makeUIViewController(context: Context) -> CeremonyPopHoldProbe {
        CeremonyPopHoldProbe()
    }

    func updateUIViewController(_ probe: CeremonyPopHoldProbe, context: Context) {
        probe.hold(held)
    }
}

final class CeremonyPopHoldProbe: UIViewController {
    /// Read by InteractivePopProbe: no edge pop, and no re-enabling it, while a ceremony holds.
    static var holding = false

    private var held = false
    private var heartbeat: Timer?
    /// What this probe turned off, to turn back on and nothing else.
    private var stilled: [UIGestureRecognizer] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isUserInteractionEnabled = false
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        hold(false)
    }

    func hold(_ on: Bool) {
        guard on != held else { return }
        held = on
        Self.holding = on
        heartbeat?.invalidate()
        heartbeat = nil
        guard on else {
            for recognizer in stilled { recognizer.isEnabled = true }
            stilled = []
            return
        }
        still()
        // SwiftUI can reinstall the transition's recognizers off its own schedule, so the
        // hold re-asserts at a low cadence while it lasts (the ZoomPinchDismissDisabler pattern).
        heartbeat = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in self.still() }
        }
    }

    private func still() {
        guard held, let nav = navigationController else { return }
        if let pop = nav.interactivePopGestureRecognizer { stop(pop) }
        guard let host = nav.topViewController?.view else { return }
        walk(host) { recognizer in
            if String(describing: type(of: recognizer)).hasPrefix("_UI") { stop(recognizer) }
        }
    }

    private func stop(_ recognizer: UIGestureRecognizer) {
        guard recognizer.isEnabled else { return }
        recognizer.isEnabled = false
        if !stilled.contains(where: { $0 === recognizer }) { stilled.append(recognizer) }
    }

    private func walk(_ view: UIView, _ body: (UIGestureRecognizer) -> Void, depth: Int = 0) {
        for recognizer in view.gestureRecognizers ?? [] { body(recognizer) }
        guard depth < 4 else { return }
        for sub in view.subviews { walk(sub, body, depth: depth + 1) }
    }
}
