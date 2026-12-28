// The ways anything on the floor moves toward where it is going. Pure.

import Foundation

/// A spring, stepped: `hz` how quick, `damp` how much of the swing is taken out.
func spring(_ x: inout Float, _ v: inout Float, to: Float, hz: Float, damp: Float, _ dt: Float) {
    let w = hz * 2 * .pi
    v = (v + w * w * (to - x) * dt) / (1 + 2 * damp * w * dt + w * w * dt * dt)
    x += v * dt
}
func spring(_ x: inout SIMD2<Float>, _ v: inout SIMD2<Float>, to: SIMD2<Float>, hz: Float, damp: Float, _ dt: Float) {
    spring(&x.x, &v.x, to: to.x, hz: hz, damp: damp, dt)
    spring(&x.y, &v.y, to: to.y, hz: hz, damp: damp, dt)
}
/// Toward `to`, and never past it.
func ease(_ v: Float, to: Float, rate: Float, _ dt: Float) -> Float { v + (to - v) * (1 - exp(-dt * rate)) }
/// From nought to one, at rest at both ends.
func swept(_ t: Float) -> Float { t * t * t * (10 - 15 * t + 6 * t * t) }
func clamp(_ v: Float, _ least: Float, _ most: Float) -> Float { min(most, max(least, v)) }
func mix(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
func smooth(_ a: Float, _ b: Float, _ v: Float) -> Float {
    let t = clamp((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
}
/// The same small number from -0.5 to 0.5 for one place, always.
func lot(_ p: SIMD2<Float>, _ k: Float) -> Float {
    let v = sin(p.x * 12.9898 + p.y * 37.719 + k * 78.233) * 43758.5453
    return v - v.rounded(.down) - 0.5
}
