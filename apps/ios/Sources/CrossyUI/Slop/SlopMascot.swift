// Slop's mascot in his red cap, from the web's own drawing (apps/web/src/slop/poses.ts, kit/Him.tsx): a
// square with eyes on a 120 by 160 field, moving a few frames a second as a drawn thing does. He is a
// picture, and says nothing a screen reader needs.

#if os(iOS)
import SwiftUI

enum SlopPose {
    case stand, point, note, carry, write, flat, bow, back, stuck

    struct Drawing {
        var body: (x: Double, y: Double, turn: Double)
        var legs: [String]
        var stride: [String]?
        var arms: [String]
        var pen: (Double, Double, Double, Double)?
        var holdsSquare = false
        var holdsNote = false
        var desk = false
        var eyes = "open"
    }

    var drawing: Drawing {
        switch self {
        case .stand:
            Drawing(
                body: (60, 58, -4), legs: ["52 84 50 118 48 150", "70 84 71 118 73 150"],
                arms: ["37 62 22 80 25 98", "84 60 101 72 100 92"], pen: (101, 30, 101, 152))
        case .point:
            Drawing(
                body: (58, 84, -2), legs: ["50 110 46 130 44 150", "68 110 70 130 74 150"],
                arms: ["35 86 22 96 28 108", "80 78 92 60 90 46"], pen: (84, 78, 98, 4))
        case .note:
            Drawing(
                body: (60, 66, 4), legs: ["51 92 48 120 46 150", "69 92 71 120 74 150"],
                arms: ["36 72 24 90 40 102", "84 74 97 92 82 102"], holdsNote: true, eyes: "down")
        case .carry:
            Drawing(
                body: (60, 72, 5), legs: ["52 97 34 116 22 138", "70 96 88 114 82 148"],
                stride: ["52 97 66 118 58 150", "70 96 58 118 40 134"],
                arms: ["38 70 22 50 32 30", "82 68 98 48 88 30"], holdsSquare: true)
        case .write:
            Drawing(
                body: (52, 74, 8), legs: ["42 98 32 126 58 134", "62 98 78 118 74 150"],
                arms: ["30 78 26 98 48 106", "76 78 88 92 84 104"], pen: (70, 128, 104, 62), desk: true)
        case .flat:
            Drawing(
                body: (38, 128, -90), legs: ["62 122 88 120 114 124", "62 138 88 142 114 140"],
                arms: ["34 104 48 94 62 98", "30 150 48 152 60 150"], eyes: "shut")
        case .bow:
            Drawing(
                body: (66, 78, 34), legs: ["50 92 48 122 46 150", "62 100 66 126 68 150"],
                arms: ["52 58 28 48 12 36", "82 96 88 112 72 118"])
        case .back:
            Drawing(
                body: (60, 80, 3), legs: ["50 106 30 128 40 150", "72 106 92 128 80 150"],
                arms: ["36 84 24 104 40 116", "84 84 96 104 80 116"], eyes: "none")
        case .stuck:
            Drawing(
                body: (60, 122, 176), legs: ["50 96 40 66 52 38", "70 96 84 68 76 34"],
                arms: ["36 126 18 136 14 150", "84 126 102 136 106 150"], eyes: "wide")
        }
    }
}

struct SlopMascot: View {
    let pose: SlopPose
    var flips = false
    var isStill = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        TimelineView(.periodic(from: .now, by: isStill ? 3600 : 0.16)) { beat in
            let frame = isStill ? 0 : Int(beat.date.timeIntervalSinceReferenceDate / 0.16)
            Canvas(rendersAsynchronously: false) { context, size in
                draw(&context, size: size, frame: frame)
            }
        }
        .aspectRatio(0.75, contentMode: .fit)
        .scaleEffect(x: flips ? -1 : 1)
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private func path(_ points: String) -> Path {
        let n = points.split(separator: " ").compactMap { Double($0) }
        return Path { path in
            path.move(to: CGPoint(x: n[0], y: n[1]))
            for i in stride(from: 2, to: n.count, by: 2) { path.addLine(to: CGPoint(x: n[i], y: n[i + 1])) }
        }
    }

    private func draw(_ outer: inout GraphicsContext, size: CGSize, frame: Int) {
        let it = pose.drawing
        let dark = scheme == .dark
        func hex(_ value: Int) -> Color {
            Color(
                red: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255,
                blue: Double(value & 255) / 255)
        }
        let body = hex(dark ? 0x5a9fd0 : 0x6db1e1)
        let limb = hex(dark ? 0x7db6dd : 0x8fc6ec)
        let load = hex(0xb4d9f2)
        let line = hex(0x12405f)
        var g = outer
        // His pointer, his plume and his elbows go past his field, so he is drawn a little inside his frame.
        g.scaleBy(x: size.width / 150, y: size.height / 200)
        g.translateBy(x: 13, y: 36)
        // Each job has a motion of its own.
        let slow = frame / 5
        switch pose {
        case .stand, .point: g.translateBy(x: 60, y: 152); g.rotate(by: .degrees(slow % 2 == 0 ? 0 : 3)); g.translateBy(x: -60, y: -152)
        case .write: g.translateBy(x: 0, y: frame / 2 % 2 == 0 ? 0 : 1.6)
        case .bow: g.translateBy(x: 0, y: [0, -5, -10, -5][frame % 4])
        case .stuck: g.translateBy(x: 60, y: 152); g.rotate(by: .degrees([-3, 4][frame / 2 % 2])); g.translateBy(x: -60, y: -152)
        default: break
        }
        if it.desk {
            var desk = Path()
            desk.addRect(CGRect(x: 58, y: 128, width: 60, height: 5))
            desk.addRect(CGRect(x: 64, y: 133, width: 4, height: 19))
            desk.addRect(CGRect(x: 108, y: 133, width: 4, height: 19))
            g.fill(desk, with: .color(body))
            g.stroke(desk, with: .color(line), lineWidth: 1.2)
        }
        let bones = StrokeStyle(lineWidth: 7, lineCap: .round, lineJoin: .round)
        let isOther = pose == .carry && frame % 2 == 1
        for leg in (isOther ? it.stride : nil) ?? it.legs {
            g.stroke(path(leg), with: .color(limb), style: bones)
            let n = leg.split(separator: " ").compactMap { Double($0) }
            g.fill(
                Path(ellipseIn: CGRect(x: n[n.count - 2] - 5, y: n[n.count - 1] - 4, width: 18, height: 8)),
                with: .color(limb))
        }
        if !it.holdsNote { for arm in it.arms { g.stroke(path(arm), with: .color(limb), style: bones) } }
        if let pen = it.pen {
            var hand = g
            let tap = pose == .write ? [0.0, -7][frame % 2] : pose == .point ? [0.0, -4, -7, -4][frame / 2 % 4] : 0
            hand.translateBy(x: pen.0, y: pen.1)
            hand.rotate(by: .degrees(tap))
            hand.stroke(
                Path { $0.move(to: .zero); $0.addLine(to: CGPoint(x: pen.2 - pen.0, y: pen.3 - pen.1)) },
                with: .color(load), lineWidth: 8)
        }
        if it.holdsSquare {
            let square = Path(CGRect(x: 36, y: frame % 2 == 0 ? 2 : 4, width: 48, height: 28))
            g.fill(square, with: .color(hex(0x1d1b18)))
            g.stroke(square, with: .color(load), lineWidth: 1.5)
        }
        var him = g
        him.translateBy(x: it.body.x, y: it.body.y)
        him.rotate(by: .degrees(it.body.turn))
        if pose == .flat { let b = [0, 1, 2, 1][frame / 5 % 4]; him.scaleBy(x: 1 + Double(b) * 0.02, y: 1 - Double(b) * 0.01) }
        let square = Path(roundedRect: CGRect(x: -26, y: -26, width: 52, height: 52), cornerRadius: 8)
        him.fill(square, with: .color(body))
        him.stroke(square, with: .color(line), lineWidth: 1.5)
        if it.eyes == "shut" {
            var lids = Path()
            for x in [-15.0, 5] {
                lids.move(to: CGPoint(x: x, y: -4))
                lids.addQuadCurve(to: CGPoint(x: x + 12, y: -4), control: CGPoint(x: x + 6, y: 2))
            }
            him.stroke(lids, with: .color(.white), style: StrokeStyle(lineWidth: 3, lineCap: .round))
        } else if it.eyes != "none" {
            let wide = it.eyes == "wide" ? 11.0 : 9
            let down = it.eyes == "down" ? 3.0 : 0
            let glance = pose != .write && slow % 5 == 3 ? -3.0 : 0
            for x in [-9.0, 12] {
                him.fill(Path(ellipseIn: CGRect(x: x - wide, y: -4 - wide, width: wide * 2, height: wide * 2)), with: .color(.white))
                him.fill(Path(ellipseIn: CGRect(x: x - 2 + glance, y: -8 + down, width: 8, height: 8)), with: .color(line))
            }
        }
        // His chain, and his red cap with its plume. Nobody is dressed up when a puzzle did not work.
        if pose != .stuck {
            let rim = hex(0x3a1804)
            var chain = Path()
            chain.move(to: CGPoint(x: -23, y: 12))
            chain.addQuadCurve(to: CGPoint(x: 23, y: 12), control: CGPoint(x: 0, y: 42))
            him.stroke(chain, with: .color(.slopGold1), style: StrokeStyle(lineWidth: 4.5, dash: [3.5, 1.5]))
            let disc = Path(ellipseIn: CGRect(x: -8, y: 21, width: 16, height: 16))
            him.fill(disc, with: .color(.slopGold1))
            him.stroke(disc, with: .color(rim), lineWidth: 1.4)
            var plume = Path()
            plume.move(to: CGPoint(x: 12, y: -32))
            plume.addCurve(to: CGPoint(x: 52, y: -54), control1: CGPoint(x: 16, y: -54), control2: CGPoint(x: 36, y: -62))
            plume.addCurve(to: CGPoint(x: 44, y: -46), control1: CGPoint(x: 44, y: -54), control2: CGPoint(x: 42, y: -50))
            plume.addCurve(to: CGPoint(x: 36, y: -40), control1: CGPoint(x: 38, y: -48), control2: CGPoint(x: 35, y: -44))
            plume.addCurve(to: CGPoint(x: 27, y: -33), control1: CGPoint(x: 30, y: -41), control2: CGPoint(x: 27, y: -37))
            plume.closeSubpath()
            him.fill(plume, with: .color(hex(0xfff8e8)))
            him.stroke(plume, with: .color(rim), lineWidth: 1.4)
            var cap = Path()
            cap.move(to: CGPoint(x: -32, y: -24))
            cap.addCurve(to: CGPoint(x: 0, y: -53), control1: CGPoint(x: -40, y: -38), control2: CGPoint(x: -24, y: -54))
            cap.addCurve(to: CGPoint(x: 33, y: -29), control1: CGPoint(x: 24, y: -53), control2: CGPoint(x: 38, y: -43))
            cap.addCurve(to: CGPoint(x: 19, y: -22), control1: CGPoint(x: 31, y: -22), control2: CGPoint(x: 24, y: -20))
            cap.addCurve(to: CGPoint(x: -32, y: -24), control1: CGPoint(x: 3, y: -28), control2: CGPoint(x: -13, y: -28))
            him.fill(cap, with: .color(hex(0xb3122e)))
            him.stroke(cap, with: .color(rim), lineWidth: 1.4)
            var band = Path()
            band.move(to: CGPoint(x: -31, y: -26))
            band.addQuadCurve(to: CGPoint(x: 27, y: -27), control: CGPoint(x: -1, y: -35))
            band.addLine(to: CGPoint(x: 26, y: -21))
            band.addQuadCurve(to: CGPoint(x: -30, y: -20), control: CGPoint(x: -3, y: -28))
            band.closeSubpath()
            him.fill(band, with: .color(.slopGold1))
            him.stroke(band, with: .color(rim), lineWidth: 1.4)
        }
        if it.holdsNote {
            let note = Path(roundedRect: CGRect(x: 39, y: slow % 2 == 0 ? 80 : 82, width: 44, height: 32), cornerRadius: 1.5)
            g.fill(note, with: .color(load))
            g.stroke(note, with: .color(line), lineWidth: 1.5)
            for arm in it.arms { g.stroke(path(arm), with: .color(limb), style: bones) }
        }
    }
}
#endif
