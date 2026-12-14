// The rest line, drawn (Debug builds only; PictureInPictureRestLineSwitch turns it on).
// A hairline across the room where a Picture in Picture window's bottom edge should land
// (SolveLayout.pictureInPictureRestLine), so a device pass on any phone is one glance:
// with a window parked low, the line shows as a thread directly under its bottom edge. If
// there is a band of room between the window and the line, the system's margin on that
// phone is larger than the build's number; if the window covers the line, it is smaller
// (SystemPictureInPicture, "Recalibrating").
//
// The line is drawn just below the rest line, so a window resting exactly right leaves it
// in sight. A tick at each screen edge stays visible beside the window, which never
// reaches the edges. The caption, in the pad under the verb row where no window rests,
// states the numbers this build is using.
//
// Evidence, not product: it takes no touches, speaks to no screen reader beyond its
// identifier, and its words are not copy.

#if DEBUG
    import SwiftUI

    struct PictureInPictureRestLineView: View {
        static let identifier = "pip-rest-line"

        let layout: SolveLayout
        @Environment(\.displayScale) private var displayScale

        /// Loud on both grounds on purpose: nothing else in the room is this colour.
        private static let ink = Color(red: 1.0, green: 0.16, blue: 0.47)

        var body: some View {
            let y = layout.pictureInPictureRestLine
            let width = layout.screen.width
            let hairline = 1 / max(displayScale, 1)
            let pad = layout.screen.height - max(0, layout.safeArea.bottom) - layout.verbRow.maxY
            ZStack(alignment: .topLeading) {
                Color.clear
                // The thread, its top edge on the rest line.
                Rectangle()
                    .fill(Self.ink)
                    .frame(width: width, height: hairline)
                    .offset(x: 0, y: y)
                    .accessibilityElement()
                    .accessibilityIdentifier(Self.identifier)
                // The ticks, clear of a window's sides.
                Rectangle().fill(Self.ink).frame(width: 7, height: 3).offset(x: 0, y: y)
                Rectangle().fill(Self.ink).frame(width: 7, height: 3).offset(x: width - 7, y: y)
                Text(verbatim: caption)
                    .font(.system(size: 9, weight: .semibold, design: .monospaced))
                    .foregroundStyle(Self.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .frame(width: width - 16, height: max(10, pad))
                    .offset(x: 8, y: layout.verbRow.maxY)
                    .accessibilityHidden(true)
            }
            .frame(width: width, height: layout.screen.height, alignment: .topLeading)
            .allowsHitTesting(false)
        }

        /// The numbers this build is using, so a screenshot carries its own calibration.
        private var caption: String {
            let deviceClass = layout.deviceClass
            let margin = SystemPictureInPicture.restMargin(for: deviceClass)
            let source =
                SystemPictureInPicture.isMeasured(deviceClass)
                ? "measured" : "borrowed from \(SystemPictureInPicture.referenceClass)"
            return String(
                format: "PiP rests at %.1f  ·  system margin %.1f (%@, %@)  ·  published top %.1f",
                layout.pictureInPictureRestLine, margin, "\(deviceClass)", source,
                layout.keyboardClaim.minY)
        }
    }
#endif
