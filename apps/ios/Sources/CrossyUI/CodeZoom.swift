// The camera sheet's zoom and tap to focus, as numbers (CodeSheet, CodeSheetModel). The code a
// phone reads is often on a TV or a projector across the room, small in the frame, so the window
// zooms and focuses where it is told:
//
//   pinch        follows the fingers, from 1x to the lesser of the camera's reach and 8x
//   double-tap   1x to 2x, and anywhere past 1x back to 1x
//   a reader     steps 1x, 2x, 4x, 8x within the reach (VoiceOver's adjustable action)
//   tap          focus and meter there at once; the lens frees itself after a few seconds
//
// No buttons over the picture (owner ruling 2026-12-19): while two fingers pinch, a small readout
// says the factor and fades a beat after they lift; a tap leaves a small mark that is gone within
// a second. 1x is the wide lens's own picture: the app target maps it onto whichever lens the
// phone has (CameraScan), so 2x is the telephoto where there is one.
//
// Twin of Android's CodeZoom.kt.

import CoreGraphics

public struct CodeZoom: Equatable, Sendable {
    /// Past this a phone's zoom is digital mush, however far the camera says it goes.
    public static let ceiling: Double = 8
    /// How long the readout outlasts the fingers.
    public static let readoutLinger: Duration = .milliseconds(700)
    /// A screen reader's steps, before the reach caps them.
    static let steps: [Double] = [1, 2, 4, 8]
    /// Within this of 1x is 1x, so a pinch that lands a hair over still double-taps to 2x.
    private static let slack = 0.05

    /// The most this camera zooms, capped at the ceiling. 1x until the camera has said.
    public private(set) var reach: Double = 1
    public private(set) var factor: Double = 1
    /// Whether the camera eases to the factor (a double-tap or a reader's step) or takes it at
    /// once (a pinch, which the lens follows frame by frame).
    public private(set) var ramps = false
    public private(set) var pinching = false
    /// The factor the pinch started from: the fingers scale it.
    private var anchor: Double = 1

    public init() {}

    /// The camera says how far it zooms, in the wide lens's factors.
    mutating func reached(_ most: Double) {
        reach = min(Self.ceiling, max(1, most))
        factor = clamped(factor)
    }

    mutating func pinchBegan() {
        anchor = factor
        pinching = true
        ramps = false
    }

    /// The fingers' spread against where they began.
    mutating func pinched(_ scale: Double) {
        if !pinching { pinchBegan() }
        factor = clamped(anchor * scale)
        ramps = false
    }

    mutating func pinchEnded() {
        pinching = false
    }

    mutating func doubleTapped() {
        factor = factor <= 1 + Self.slack ? min(2, reach) : 1
        ramps = true
    }

    /// One step in, to the next of 1x, 2x, 4x, 8x the camera reaches, or to the reach itself.
    mutating func stepIn() {
        let next = ladder.first { $0 > factor + Self.slack }
        factor = next ?? factor
        ramps = true
    }

    mutating func stepOut() {
        let next = ladder.last { $0 < factor - Self.slack }
        factor = next ?? 1
        ramps = true
    }

    /// The factor to a tenth, a whole one without its decimal: "1", "2.6", "8". ASCII digits.
    public var readout: String {
        let tenths = Int((factor * 10).rounded())
        let whole = tenths / 10
        let tenth = tenths % 10
        return tenth == 0 ? String(whole) : String(whole) + "." + String(tenth)
    }

    private var ladder: [Double] {
        Self.steps.filter { $0 < reach } + [reach]
    }

    private func clamped(_ value: Double) -> Double {
        min(reach, max(1, value))
    }
}

/// Where a tap asked the camera to focus and meter: a point of the picture from its top left, 0
/// to 1 each way. Each tap is its own, even at the same place, so the camera sees every one.
public struct CodeFocus: Equatable, Sendable {
    public let x: Double
    public let y: Double
    let serial: Int

    /// How long the mark stays where the tap landed.
    public static let markLinger: Duration = .milliseconds(900)
    /// How long the tapped focus and exposure hold before the lens goes back to finding them by
    /// itself. Long enough to read a bright TV in a dim room, the reason to tap at all.
    public static let hold: Duration = .seconds(5)

    /// The tap's place in the picture, held to its edges; nil for a picture with no size.
    static func point(at location: CGPoint, in size: CGSize) -> (x: Double, y: Double)? {
        guard size.width > 0, size.height > 0 else { return nil }
        let x = min(1, max(0, Double(location.x / size.width)))
        let y = min(1, max(0, Double(location.y / size.height)))
        return (x, y)
    }
}
