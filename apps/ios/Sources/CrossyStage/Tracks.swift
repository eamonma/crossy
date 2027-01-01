// One thing about one actor over time. An event goes from what was there as it begins, so two that overlap run into
// each other.

import CrossyProtocol
import Foundation

extension StageEase {
    func at(_ u: Double) -> Double {
        func cubed(_ u: Double) -> Double { u * u * u }
        switch self {
        case .even: return u
        case .glide: return u < 0.5 ? 4 * cubed(u) : 1 - 4 * cubed(1 - u)
        case .settle: return 1 - cubed(1 - u)
        case .past: return 1 - 2.7 * cubed(1 - u) + 1.7 * (1 - u) * (1 - u)
        case .rush: return cubed(u)
        case .fall:
            let (n, d) = (7.5625, 2.75)
            func bounce(_ middle: Double, _ low: Double) -> Double {
                n * (u - middle / d) * (u - middle / d) + low
            }
            if u < 1 / d { return n * u * u }
            if u < 2 / d { return bounce(1.5, 0.75) }
            if u < 2.5 / d { return bounce(2.25, 0.9375) }
            return bounce(2.625, 0.984375)
        }
    }
}

/// How far on something that takes this long is.
func farOn(_ at: Double, _ takes: Double, _ t: Double) -> Double { takes > 0 ? clamp((t - at) / takes) : 1 }

struct Leg: Sendable {
    /// Where it goes, or how much further than where it is.
    enum Goes: Sendable { case to(Double), by(Double) }

    let at: Double
    let takes: Double
    let ease: StageEase
    let goes: Goes
    /// How high it jumps on the way.
    var hop: Double?
}

extension [Leg] {
    /// In the order of their times.
    func value(at t: Double, before: Double) -> Double {
        var (value, hop) = (before, 0.0)
        for leg in self {
            if t < leg.at { break }
            let u = farOn(leg.at, leg.takes, t)
            let to =
                switch leg.goes {
                case .to(let to): to
                case .by(let more): value + more
                }
            value += (to - value) * leg.ease.at(u)
            if let high = leg.hop, u < 1 { hop += high * sin(.pi * u) }
        }
        return value - hop
    }
}
