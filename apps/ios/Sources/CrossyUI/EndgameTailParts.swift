// What the rows after the log's last one are made of (EndgameTail): the rule between two of them, the quiet
// ground that comes up under a finger, and their buttons, which are the crew pages' own.

import CrossyDesign
import SwiftUI

/// Rules a row off from the one over it: a hairline out of the board's column line, to the page's edge.
struct TailRule: ViewModifier {
    let page: EndgamePaperPage
    let ground: GridGround

    func body(content: Content) -> some View {
        content.overlay(alignment: .topLeading) {
            let numbers = page.numbers
            Rectangle().fill(Color(rgb: ground.board.gridLine))
                .frame(width: page.column + numbers.gutter + numbers.trailing, height: 1)
                .offset(x: -numbers.gutter)
                .accessibilityHidden(true)
        }
    }
}

/// How a press shows. A finger that goes on to scroll has gone before anything shows.
private enum TailPressMotion {
    static func shows(_ isPressed: Bool) -> Animation {
        isPressed ? .easeOut(duration: 0.12).delay(0.06) : .easeOut(duration: 0.14)
    }
}

/// The ground under a row while a finger is on it.
struct TailPressGround: View {
    let target: TailTarget
    let page: EndgamePaperPage
    let ground: GridGround
    let scroll: EndgamePageScroll?

    var body: some View {
        let isPressed = scroll?.touched == target
        Rectangle().fill(Color(rgb: ground.tokens.ink))
            .opacity(isPressed ? 0.07 : 0)
            .padding(.leading, -page.numbers.gutter)
            .padding(.trailing, -page.numbers.trailing)
            .animation(TailPressMotion.shows(isPressed), value: isPressed)
            .accessibilityHidden(true)
    }
}

/// A button after the last row: a capsule a finger tall, filled where it is the main one.
struct TailButton: View {
    /// Which way what it opens goes.
    enum Way { case up, down }

    let title: String
    var isMain = false
    var way: Way? = nil
    let ground: GridGround
    let scale: CGFloat
    var target: TailTarget? = nil
    var scroll: EndgamePageScroll? = nil
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let ink = Color(rgb: ground.tokens.ink)
        let isPressed = target != nil && scroll?.touched == target
        let size = EndgameType.control * scale
        // A capsule on one line, and no rounder on two.
        let shape = RoundedRectangle(cornerRadius: PersonalityTarget.least / 2, style: .circular)
        HStack(spacing: 6 * scale) {
            Text(verbatim: title)
                .font(.system(size: size, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true)
            if let way {
                Image(systemName: way == .up ? "chevron.up" : "chevron.down")
                    .font(.system(size: size * 0.72, weight: .bold))
            }
        }
        .foregroundStyle(isMain ? Color(rgb: ground.tokens.canvas) : ink)
        .padding(.horizontal, 16 * scale)
        .padding(.vertical, 8)
        .frame(minWidth: PersonalityTarget.least, minHeight: PersonalityTarget.least)
        .background(ink.opacity(isMain ? 1 : 0.08), in: shape)
        .scaleEffect(isPressed && !reduceMotion ? 0.97 : 1)
        .opacity(isPressed ? 0.85 : 1)
        .animation(TailPressMotion.shows(isPressed), value: isPressed)
        // The words, the chevron and the ground move as one.
        .geometryGroup()
        .contentShape(Rectangle())
    }
}
