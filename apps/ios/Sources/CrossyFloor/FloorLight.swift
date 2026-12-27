// The one light over everything, as numbers: a sun or a moon, the sky, what it is reflected from, and the lamp
// in the crystal. Colours are squared: how much light there is, and not how bright that looks.

import simd

public struct FloorLight: Sendable {
    /// Which way the sun is.
    public let sun: SIMD3<Float>
    public let sunColour: SIMD3<Float>
    public let sky: SIMD3<Float>
    public let earth: SIMD3<Float>
    public let lampAt: SIMD3<Float>
    public let lampReach: Float
    public let lampColour: SIMD3<Float>
    /// How much the colours shine by themselves in the dark.
    public let shine: Float

    init(isDark: Bool, sun: SIMD3<Float>, lampAt: SIMD3<Float>, lampReach: Float, lamp: SIMD3<Float>, reach: Float) {
        (self.sun, self.lampAt, self.lampReach) = (sun, lampAt, lampReach)
        if isDark {
            sunColour = SIMD3(0.17, 0.2, 0.29)
            sky = SIMD3(0.115, 0.13, 0.19)
            earth = SIMD3(0.05, 0.055, 0.08)
            shine = 0.24
            lampColour = lamp * mix(2.5, 1.7, reach)
        } else {
            sunColour = SIMD3(1.3, 1.23, 1.1)
            sky = SIMD3(0.4, 0.42, 0.465)
            earth = SIMD3(0.36, 0.35, 0.34)
            shine = 0
            lampColour = lamp * mix(0.42, 0.34, reach)
        }
    }
}
