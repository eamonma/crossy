// The Crossy mark: Crosstopher asleep, flat (docs/design/brand.md: below 64 px he is a flat
// mark, the tilted ink square in front of the gold cell). The SwiftUI twin of the web's
// AsleepMark (apps/web/src/ui/primitives.tsx), same geometry on the same 32-unit box; canonical
// geometry lives in docs/design/logo/generate.py. The gold is the icon's rendered #D9A43A.
//
// The gold cell is the room's lamp (CrosstopherLamp.swift): grey while a room this screen has seen
// live is reconnecting, lit when it is back, never on the first connect, with the web's grace.
// He stays asleep. Decorative: hidden from VoiceOver.
//
// iOS has no header mark in the room today (the room bar is back, time, share and players), so
// this view and RoomLampModel are built and held to the vectors, and wait for the owner to place
// them.

import CrossyStore
import Foundation
import Observation
import SwiftUI

public struct CrosstopherMark: View {
    let lamp: RoomLampState
    @Environment(\.colorScheme) private var colorScheme

    public init(lamp: RoomLampState = .lit) {
        self.lamp = lamp
    }

    static let gold = Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x3A / 255)
    /// The lamp out: the web's sand-8 on each ground.
    static func dimmed(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0x62 / 255, green: 0x60 / 255, blue: 0x5B / 255)
            : Color(red: 0xBC / 255, green: 0xBB / 255, blue: 0xB5 / 255)
    }

    public var body: some View {
        let dark = colorScheme == .dark
        let lampColor = lamp == .out ? Self.dimmed(colorScheme) : Self.gold
        Canvas { context, size in
            let k = min(size.width, size.height) / 32
            context.scaleBy(x: k, y: k)
            Self.square(
                &context, x: 13.7, y: 6.5, side: 18, radius: 3.06, degrees: 4,
                about: CGPoint(x: 22.7, y: 15.5), fill: lampColor)
            if dark {
                // Moonlight: a lit copy of him behind, raised and turned a hair, so one sliver of
                // bone shows along his top edge.
                Self.square(
                    &context, x: 0.4747, y: 4.2468, side: 23.2, radius: 3.944, degrees: -6.2,
                    about: CGPoint(x: 12.0747, y: 15.8468),
                    fill: Color(red: 0xED / 255, green: 0xEA / 255, blue: 0xE2 / 255))
            }
            Self.square(
                &context, x: 0.6, y: 5.4, side: 23.2, radius: 3.944, degrees: -5,
                about: CGPoint(x: 12.2, y: 17),
                fill: dark
                    ? Color(red: 0x0C / 255, green: 0x0B / 255, blue: 0x10 / 255)
                    : Color(red: 0x17 / 255, green: 0x16 / 255, blue: 0x1A / 255))
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }

    private static func square(
        _ context: inout GraphicsContext, x: CGFloat, y: CGFloat, side: CGFloat, radius: CGFloat,
        degrees: CGFloat, about c: CGPoint, fill: Color
    ) {
        let turn = CGAffineTransform(translationX: c.x, y: c.y)
            .rotated(by: degrees * .pi / 180)
            .translatedBy(x: -c.x, y: -c.y)
        let path = Path(
            roundedRect: CGRect(x: x, y: y, width: side, height: side), cornerRadius: radius,
            style: .circular
        ).applying(turn)
        context.fill(path, with: .color(fill))
    }
}

/// The room's lamp over time, for a view to read: RoomLamp's fold, fed the store's sync state,
/// with one scheduled redraw when the grace runs out.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class RoomLampModel {
    public private(set) var state: RoomLampState = .lit
    @ObservationIgnored private var fold = RoomLamp()
    @ObservationIgnored private var timer: Task<Void, Never>?

    public init() {}

    /// The room's sync state, every time it changes.
    public func feed(_ sync: SyncState, now: Date = .now) {
        fold.feed(sync, now: now)
        refresh(now)
    }

    /// The room is gone: lit, and the next room starts from its own first connect.
    public func leave() {
        fold.leave()
        refresh(.now)
    }

    private func refresh(_ now: Date) {
        state = fold.state(at: now)
        timer?.cancel()
        guard let next = fold.nextChange(after: now) else { return }
        timer = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(max(0, next.timeIntervalSinceNow)))
            guard !Task.isCancelled, let self else { return }
            self.state = self.fold.state(at: .now)
        }
    }
}
