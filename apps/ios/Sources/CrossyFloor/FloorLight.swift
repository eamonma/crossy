// The one light over everything, as numbers: a sun or a moon, the sky, what it is reflected from, and the lamp
// in the crystal. Colours are squared: how much light there is, and not how bright that looks.

import simd

public struct FloorLight: Sendable {
    /// Which way the sun is.
    public internal(set) var sun: SIMD3<Float>
    public internal(set) var sunColour: SIMD3<Float>
    public internal(set) var sky: SIMD3<Float>
    public internal(set) var earth: SIMD3<Float>
    public let lampAt: SIMD3<Float>
    public let lampReach: Float
    public internal(set) var lampColour: SIMD3<Float>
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

    /// So much of the way to one large soft lamp nearly straight above, as over a table where a game is played: no long shadow,
    /// and the same at every place. It stands a little to one side, so that things keep their roundness.
    mutating func even(by e: Float, isDark: Bool) {
        let above = simd_normalize(SIMD3<Float>(-0.36, 0.3, 0.95))
        // The day's is no brighter than the floor was, or the glass would have nothing left to be brighter than.
        let (lamp, all, back): (SIMD3<Float>, SIMD3<Float>, SIMD3<Float>) = isDark
            ? (SIMD3(0.2, 0.2, 0.21), SIMD3(0.27, 0.285, 0.33), SIMD3(0.12, 0.125, 0.15))
            : (SIMD3(0.46, 0.45, 0.43), SIMD3(0.53, 0.535, 0.55), SIMD3(0.42, 0.42, 0.42))
        let (more, less): (Float, Float) = (1.35, 0.84)
        sun = simd_normalize(sun + (above - sun) * e)
        sunColour += (lamp * more - sunColour) * e
        sky += (all * less - sky) * e
        earth += (back * less - earth) * e
        lampColour *= 1 - e * (isDark ? 0.84 : 1)
    }
}
