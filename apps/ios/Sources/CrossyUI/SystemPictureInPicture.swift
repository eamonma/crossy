// What iOS does with a Picture in Picture or FaceTime window near a keyboard, and the
// debug line that shows where the room means the window to rest.
//
// Two things are kept apart here on purpose (apps/ios/DESIGN.md §4, the deck as the
// keyboard). Where the window SHOULD rest is design, and lives in the layout:
// SolveLayout.pictureInPictureRestLine. How far above a keyboard iOS actually rests it is
// the system's behaviour, which Apple does not document, so it is a measurement, and it
// lives in this file with where it came from. The frame the room publishes as the
// keyboard's is the one plus the other (SolveLayout.keyboardClaim).
//
// RECALIBRATING. If a device shows the window's bottom edge off the rest line:
//
//   1. Turn the rest line on (PictureInPictureRestLineSwitch, below), open a room, park a
//      Picture in Picture window in a bottom corner and take a screenshot.
//   2. In the screenshot, measure in pixels from the window's bottom edge to the line and
//      divide by the screenshot's pixels per point (its width over the screen's width in
//      points). The line's caption states the numbers the build is using.
//   3. Window above the line by g points: the system's margin on that phone is larger than
//      the number here by g. Below the line by g: smaller by g.
//   4. Change the one entry for that device class in `measuredRestMargin`, say in its
//      comment which phone, which iOS and when, and update the readings in
//      KeyboardClaimFrameTests. Nothing else moves by hand.

import CoreGraphics
import Foundation

/// iOS's own behaviour around a floating video window. Measured, never designed.
public enum SystemPictureInPicture {
    /// How far above the keyboard's published top edge iOS rests the bottom edge of a
    /// Picture in Picture window parked low, per device class, where it has been measured.
    ///
    /// `.large`: 68 pt. The owner's phone, 440x956, iOS 27, 2026-12-14, two screenshots.
    /// With the published top at 562 pt the window's bottom edge rested at 493.8 pt
    /// (68.2); with it at 726 pt, at 657.6 pt (68.4). Each reading is good to one
    /// screenshot pixel, about 0.4 pt. The window was at its full width both times.
    ///
    /// It is more than the window's own edge padding (about 10 pt off the screen's side
    /// edge in the same screenshots), and nothing public explains the rest. Whether it
    /// changes with the device class, the window's size or the iOS version is not known,
    /// which is why this is a table and why the rest line can be drawn on a device.
    public static let measuredRestMargin: [SolveDeviceClass: CGFloat] = [
        .large: 68
    ]

    /// The class whose measurement an unmeasured class borrows.
    public static let referenceClass: SolveDeviceClass = .large

    /// The margin the room builds its keyboard frame with for a device class: that
    /// class's measurement, or the reference class's until someone measures it.
    public static func restMargin(for deviceClass: SolveDeviceClass) -> CGFloat {
        measuredRestMargin[deviceClass] ?? measuredRestMargin[referenceClass] ?? 0
    }

    /// Whether the margin for a class was measured on a phone of that class.
    public static func isMeasured(_ deviceClass: SolveDeviceClass) -> Bool {
        measuredRestMargin[deviceClass] != nil
    }
}

/// The rest line's switch (Debug builds only; the app target applies it and the room draws
/// it under `#if DEBUG`). On, the room draws a hairline where a Picture in Picture window's
/// bottom edge should land, so a device pass on any phone is one glance: the window sits
/// on the line or it does not.
///
/// Reached the way this app's other hidden switch is (EndgameOptOut), by a link: open
/// `crossy://debug?pipRestLine=1` on the phone to turn it on and `crossy://debug?pipRestLine=0`
/// to turn it off. The launch argument `-debug.pipRestLine YES` sets it for one run.
public enum PictureInPictureRestLineSwitch {
    /// The UserDefaults key, which is also the launch argument's name.
    public static let key = "debug.pipRestLine"
    /// The query parameter a link carries.
    public static let parameter = "pipRestLine"

    /// What a link asks of the switch: on, off, or nothing (nil).
    public static func request(for url: URL) -> Bool? {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return nil }
        switch items.last(where: { $0.name == parameter })?.value {
        case "1": return true
        case "0": return false
        default: return nil
        }
    }

    /// Store what a link asks for, if it asks.
    public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
        switch request(for: url) {
        case true?: defaults.set(true, forKey: key)
        case false?: defaults.removeObject(forKey: key)
        case nil: break
        }
    }

    public static func isOn(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.bool(forKey: key)
    }
}
