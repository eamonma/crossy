#if DEBUG
// PROTOTYPE, debug builds only. Glaze's porcelain tiles over the board, drawn from TitlesGlaze's
// clock: each the size of a square, over the square it rose out of.
//
// The porcelain is four stills of one tile rendered in Blender, the web prototype's own
// (apps/web/src/demo/reveal/kiln/, copied into Resources/Kiln): the bisque, the glazed body's
// shading, the satin and the shadow. The person's colour is a flat fill clipped to the tile, darkened
// by the shading still and lit by the satin still laid over it, so no blend mode is needed. Each
// tile moves by scaleEffect, rotationEffect, offset and opacity alone; the shadows are drawn under
// every tile, so a lifted tile never shades its neighbour's face.

import CoreGraphics
import Foundation
import ImageIO
import SwiftUI

enum TitlesGlazeStills {
    enum Still: String, CaseIterable, Sendable { case bisque, shade, sheen, shadow }

    static func url(_ still: Still) -> URL? {
        Bundle.module.url(forResource: still.rawValue, withExtension: "webp", subdirectory: "Kiln")
    }

    /// Decoded once, on first use.
    nonisolated(unsafe) static let all: [Still: CGImage] = {
        var out: [Still: CGImage] = [:]
        for s in Still.allCases {
            guard let url = url(s), let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                let image = CGImageSourceCreateImageAtIndex(
                    source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
            else { continue }
            out[s] = image
        }
        return out
    }()
}

struct GlazeTiles: View {
    let tiles: [TitlesGlaze.Tile]
    let room: TitlesProto.Room
    /// A square's side, in points.
    let cell: CGFloat
    let color: (String) -> Color

    /// Half a tile's side and its corner: the render's own (kiln/tile.py HALF, RC).
    static let half: CGFloat = 0.47
    static let corner: CGFloat = 0.11
    /// The render's frame: 1.6 squares across, centred on the tile.
    static let frame: CGFloat = 1.6
    /// Up, a tile grows toward the eye and leans away from the key, at the upper left.
    static let grow: CGFloat = 0.12
    static let lean = (x: CGFloat(-0.03), y: CGFloat(-0.06))
    /// Its shadow lies this far down and right of a tile that is all the way up (tile.py LIFT).
    static let cast: CGFloat = 0.13
    /// The letter on a tile: the glaze's ink, dark on bisque and on every colour.
    static let ink = Color(red: 0x17 / 255, green: 0x16 / 255, blue: 0x1A / 255)

    var body: some View {
        let f = cell * Self.frame
        ZStack(alignment: .topLeading) {
            ForEach(tiles.filter { $0.lift > 0 && $0.opacity > 0 }, id: \.cell) { tile in
                let off = Self.cast * CGFloat(tile.lift - 1) * cell
                still(.shadow)
                    .frame(width: f, height: f)
                    .offset(x: x(tile.cell) - f / 2 + off, y: y(tile.cell) - f / 2 + off)
                    .opacity(tile.opacity * tile.lift)
            }
            // The highest tiles last, so a lifted tile sits over a flush one.
            ForEach(tiles.filter { $0.opacity > 0 }.sorted { $0.lift < $1.lift }, id: \.cell) { tile in
                let lift = CGFloat(tile.lift)
                face(tile)
                    .frame(width: f, height: f)
                    .scaleEffect(1 + Self.grow * lift)
                    .rotationEffect(.degrees(tile.turn))
                    .offset(
                        x: x(tile.cell) - f / 2 + Self.lean.x * lift * cell,
                        y: y(tile.cell) - f / 2 + Self.lean.y * lift * cell)
                    .opacity(tile.opacity)
            }
        }
        .frame(
            width: cell * CGFloat(room.cols), height: cell * CGFloat(room.rows), alignment: .topLeading
        )
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func x(_ c: Int) -> CGFloat { (CGFloat(c % room.cols) + 0.5) * cell }
    private func y(_ c: Int) -> CGFloat { (CGFloat(c / room.cols) + 0.5) * cell }

    @ViewBuilder private func still(_ s: TitlesGlazeStills.Still) -> some View {
        if let image = TitlesGlazeStills.all[s] {
            Image(decorative: image, scale: 1).resizable().interpolation(.high)
        } else {
            Color.clear
        }
    }

    @ViewBuilder private func face(_ tile: TitlesGlaze.Tile) -> some View {
        let side = Self.half * 2 * cell
        ZStack {
            still(.bisque)
            if tile.glaze > 0, !tile.who.isEmpty {
                ZStack {
                    GlazeBands(colors: tile.who.map(color))
                        .frame(width: side, height: side)
                        .clipShape(RoundedRectangle(cornerRadius: Self.corner * cell, style: .circular))
                    still(.shade).opacity(0.75)
                    still(.sheen)
                }
                .opacity(tile.glaze)
            }
            if room.letters.indices.contains(tile.cell), let ch = room.letters[tile.cell] {
                Text(verbatim: String(ch))
                    .font(.system(size: cell * 0.56, weight: .semibold))
                    .foregroundStyle(Self.ink)
                    .offset(y: cell * 0.04)
            }
        }
    }
}

/// The glaze's colour: one person's flat, or a shared title's people in equal diagonal bands, top
/// left to bottom right.
private struct GlazeBands: View {
    let colors: [Color]

    var body: some View {
        Canvas { context, size in
            let s = size.width
            if colors.count == 1 {
                context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(colors[0]))
                return
            }
            // A band holds the points whose x + y falls in its share of the diagonal's 2s.
            let big = s * 2
            for (band, c) in zip(TitlesGlaze.bands(colors.count), colors) {
                let a = CGFloat(band.from) * 2 * s
                let b = CGFloat(band.to) * 2 * s + s * 0.004
                var p = Path()
                p.move(to: CGPoint(x: a + big, y: -big))
                p.addLine(to: CGPoint(x: b + big, y: -big))
                p.addLine(to: CGPoint(x: b - big, y: big))
                p.addLine(to: CGPoint(x: a - big, y: big))
                p.closeSubpath()
                context.fill(p, with: .color(c))
            }
        }
    }
}
#endif
