// How the board stands while an ending is on it, by the ending's one clock: how solid it is, whether it has stepped
// back so that what passes its grid can be seen, and how it goes as the finish comes. Pure.

import CoreGraphics
import CrossyBoards
import CrossyProtocol
import Foundation
import SwiftUI

struct EndingMotion: Equatable {
    /// The parts of a play that the stage needs to know.
    struct Shape: Equatable {
        /// In ms.
        let length: Double
        /// It passes the grid, so the board steps back.
        let passes: Bool
        /// A whole board goes corner to corner, in the finish's own wave. A picture fades.
        let goesInAWave: Bool
        /// One that is skipped has squares awake on it, so what is left of it is gone before Crosstopher opens his eyes.
        var isShow = false
    }

    let shape: Shape
    let play: PuzzleEnding.Play
    /// When it was over or skipped, on the reference clock.
    var left: TimeInterval?

    private static let comes = 0.32
    private static let wave = (after: 0.18, takes: 2.1)
    private static let away = UnitCurve.bezier(
        startControlPoint: UnitPoint(x: 0.5, y: 0), endControlPoint: UnitPoint(x: 0.16, y: 1))
    private static let back = UnitCurve.bezier(
        startControlPoint: UnitPoint(x: 0.5, y: 0), endControlPoint: UnitPoint(x: 0.2, y: 1))

    /// How far into the play it is, in ms. It stops where it was left.
    func ms(at now: TimeInterval) -> Double { max(0, (min(now, left ?? now) - play.startedAt) * 1000) }

    func opacity(at now: TimeInterval) -> Double {
        let since = now - play.startedAt
        let came =
            play.isStill
            ? BoardStrip.lessMotion(at: since * 1000) : UnitCurve.easeInOut.value(at: min(1, max(0, since / Self.comes)))
        guard let left, !wavesOut else { return came }
        return came * (1 - min(1, max(0, (now - left) / goes)))
    }

    private var wavesOut: Bool { shape.goesInAWave && !play.isStill && !isCut }
    /// A show that did not come to its end.
    private var isCut: Bool {
        guard shape.isShow, !play.isStill, let left else { return false }
        return (left - play.startedAt) * 1000 < shape.length - 1
    }
    /// How long it takes to go, in seconds.
    var goes: Double {
        wavesOut ? Self.wave.after + Self.wave.takes : isCut ? 0.16 : play.isStill ? 0.24 : Self.comes
    }

    /// Along the board's diagonal, 0 at its first square's corner and 1 at its last's: clear up to `from` and whole from
    /// `to` on. Nil while none of it has gone.
    func edge(at now: TimeInterval) -> (from: Double, to: Double)? {
        guard let left, wavesOut else { return nil }
        let u = min(1, max(0, (now - left - Self.wave.after) / Self.wave.takes))
        return (2 * u - 0.485, 2 * u - 0.086)
    }

    /// How far the board has stepped back, 0 at its place.
    func stepped(at now: TimeInterval) -> Double {
        guard shape.passes else { return 0 }
        if play.isStill { return 1 }
        func far(_ ms: Double) -> Double {
            let away = Self.away.value(at: min(1, max(0, ms / 1100)))
            return away * (1 - Self.back.value(at: min(1, max(0, (ms - shape.length) / StripPart.back))))
        }
        let ms = ms(at: now)
        guard let left else { return far(ms) }
        // Skipped on the way, it goes home as the last board goes.
        return far(ms) * (1 - Self.back.value(at: min(1, max(0, (now - left) / 0.32))))
    }

    private static let air: CGFloat = 10

    /// The board with all that passes its grid in the room there is, in the middle as far as that allows, and never
    /// larger than at its place.
    static func steppedBack(from home: GridCamera, _ grid: CGSize, _ reach: BoardReach, in room: CGRect) -> GridCamera {
        let room = room.insetBy(dx: air, dy: air)
        let (width, height) = (grid.width + reach.left + reach.right, grid.height + reach.top + reach.bottom)
        guard room.width > 0, room.height > 0, width > 0, height > 0 else { return home }
        let scale = min(home.scale, room.width / width, room.height / height)
        func place(_ home: CGFloat, _ grid: CGFloat, _ old: CGFloat, _ before: CGFloat, _ after: CGFloat,
            _ from: CGFloat, _ to: CGFloat
        ) -> CGFloat {
            // About the middle it has at its place, and then as far from there as it has to be for both ends to be seen.
            let middle = home + grid * (old - scale) / 2
            return max(from + before * scale, min(to - (grid + after) * scale, middle))
        }
        return GridCamera(
            scale: scale,
            offset: CGPoint(
                x: place(home.offset.x, grid.width, home.scale, reach.left, reach.right, room.minX, room.maxX),
                y: place(home.offset.y, grid.height, home.scale, reach.top, reach.bottom, room.minY, room.maxY)))
    }
}
