//
//  IslandMark.swift
//  CrossyWidgets
//
//  Crosstopher in the Live Activity (the Quarters direction, owner ruling 2026-12-14): the flat
//  mark, since the island is far below the size where he is a render (docs/design/brand.md:
//  below roughly 64 px he is the tilted ink square in front of the gold cell). The geometry is
//  CrosstopherMark's 32-unit moonlit silhouette (CrossyUI; canonical in
//  docs/design/logo/generate.py): the gold cell, a sliver of bone along his top edge, and his ink
//  face. The extension links no CrossyUI, so the shape is restated here.
//
//  Asleep he has no eyes, as the brand's small marks never do. Awake, for a beat IslandWake
//  decided, two bone eyes open on his face, looking right toward the gold. Eyes only: the body
//  never moves between the two. Under Reduce Motion he stays asleep, as the board's finish wake
//  does. Decorative: hidden from VoiceOver, since the headline says what happened.
//

import SwiftUI

struct IslandMark: View {
    let awake: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let gold = Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x3A / 255)
    private static let bone = Color(red: 0xED / 255, green: 0xEA / 255, blue: 0xE2 / 255)
    /// His face on black glass: the dark ground's ink, a hair lifted so it reads off the island.
    private static let ink = Color(red: 0.065, green: 0.06, blue: 0.085)

    var body: some View {
        GeometryReader { proxy in
            let k = proxy.size.width / 32
            ZStack(alignment: .topLeading) {
                tile(18, 4, Self.gold, k).offset(x: 13.7 * k, y: 6.5 * k)
                tile(23.2, -6.2, Self.bone, k).offset(x: 0.475 * k, y: 4.247 * k)
                RoundedRectangle(cornerRadius: 3.944 * k, style: .circular)
                    .fill(Self.ink)
                    .frame(width: 23.2 * k, height: 23.2 * k)
                    .overlay {
                        HStack(spacing: 1.6 * k) {
                            eye(k)
                            eye(k)
                        }
                        .offset(x: 1.75 * k, y: -2.8 * k)
                        .opacity(awake && !reduceMotion ? 1 : 0)
                    }
                    .rotationEffect(.degrees(-5))
                    .offset(x: 0.6 * k, y: 5.4 * k)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .transaction { if reduceMotion { $0.disablesAnimations = true } }
        .accessibilityHidden(true)
    }

    private func tile(_ side: CGFloat, _ degrees: Double, _ color: Color, _ k: CGFloat) -> some View {
        RoundedRectangle(cornerRadius: side * 0.17 * k, style: .circular)
            .fill(color)
            .frame(width: side * k, height: side * k)
            .rotationEffect(.degrees(degrees))
    }

    private func eye(_ k: CGFloat) -> some View {
        Circle().fill(Self.bone).frame(width: 7.7 * k, height: 7.7 * k)
            .overlay { Circle().fill(.black).frame(width: 4 * k, height: 4 * k).offset(x: 1.2 * k) }
    }
}
