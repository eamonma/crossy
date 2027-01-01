// The arithmetic that every player does alike: how a movement goes, and what is between two colors.

import CrossyProtocol
import Foundation

func clamp(_ value: Double, _ low: Double = 0, _ high: Double = 1) -> Double { min(high, max(low, value)) }
func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }

private func cubed(_ u: Double) -> Double { u * u * u }

public enum BoardEasing {
    public static func gentle(_ u: Double) -> Double { u < 0.5 ? 4 * cubed(u) : 1 - 4 * cubed(1 - u) }
    static func settle(_ u: Double) -> Double { 1 - cubed(1 - u) }
}

extension BoardEase {
    func at(_ u: Double) -> Double {
        switch self {
        case .even: u
        case .gentle: BoardEasing.gentle(u)
        case .settle: BoardEasing.settle(u)
        case .past: 1 - 2.4 * cubed(1 - u) + 1.4 * (1 - u) * (1 - u)
        }
    }
}

extension BoardPart {
    /// How far along a part of the whole is. A part with no length has happened from its moment on.
    func along(_ at: Double) -> Double {
        to <= from ? (at >= from ? 1 : 0) : clamp((at - from) / (to - from))
    }
}

/// To the nearest, and a half goes up, as every reader of a drawing has it.
func rounded(_ value: Double, to places: Double = 1) -> Double {
    let whole = (value * places + 0.5).rounded(.down) / places
    // A zero has no sign.
    return whole == 0 ? 0 : whole
}

/// `#rrggbb` as its three parts.
public func channels(of hex: String) -> [Int] {
    guard let value = Int(hex.dropFirst(), radix: 16) else { return [0, 0, 0] }
    return [value >> 16 & 255, value >> 8 & 255, value & 255]
}

func mixed(_ a: String, _ b: String, _ t: Double) -> String {
    if t <= 0 || a == b { return a }
    if t >= 1 { return b }
    let parts = zip(channels(of: a), channels(of: b)).map { Int(rounded(lerp(Double($0), Double($1), t))) }
    let digits = String(parts[0] << 16 | parts[1] << 8 | parts[2], radix: 16)
    return "#" + String(repeating: "0", count: 6 - digits.count) + digits
}

/// A color that one of the two does not have is the other's.
func mixed(_ a: BoardColors?, _ b: BoardColors?, _ t: Double) -> BoardColors? {
    guard let a, let b, t > 0, t < 1 else { return t >= 1 ? b ?? a : a ?? b }
    func all(_ x: [String], _ y: [String]) -> [String] {
        (0..<max(x.count, y.count)).map { i in
            mixed(i < x.count ? x[i] : y[i], i < y.count ? y[i] : x[i], t)
        }
    }
    return BoardColors(day: all(a.day, b.day), night: all(a.night, b.night))
}
