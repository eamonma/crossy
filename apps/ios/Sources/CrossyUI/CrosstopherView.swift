// Crosstopher, live: one plate image (his room: the grid, the gold, the light) under one Canvas
// that draws his body and his eyes in the same pass, so body and eyes are never a frame apart. His
// body and room are renders from his own Blender scene; his eyes are drawn from the scene's maths
// (CrosstopherRig), so they blink, look at a point and ease between expressions. The SwiftUI twin
// of apps/web/src/crosstopher/stage.ts and draw.ts.
//
// What he is drawn on is a plate set (CrosstopherPlates): `scene-wide`, the Scene across a phone's
// top (him baked into his room, the gold cell beside him), and `tile`, him alone, square on (a
// board's black square). `.flat` is no set: eyes only, over a flat face the caller draws. Decorative: hidden from VoiceOver, which reads the
// screen's own words. Reduce Motion: no blinks and no drift, and an expression changes at once;
// the timeline stands still.

import CrossyDesign
import SwiftUI

public struct CrosstopherView: View {
    public enum Face: Equatable {
        /// A bundled plate set by name.
        case plate(String)
        /// No camera: eyes over a flat face the caller draws, the pupil this ink.
        case flat(ink: CrossyDesign.RGBColor)
    }

    let face: Face
    let expression: CrosstopherExpression
    /// A gaze vector to hold (x right, z up, each -1..1); wins over `lookAt`.
    let gaze: SIMD2<Double>?
    /// A point on the plate (fractions of its width and height) to look at.
    let lookAt: SIMD2<Double>?
    /// Whether he blinks on his own.
    let blinks: Bool
    /// Overrides the system's Reduce Motion (previews and stills).
    let reduceMotionOverride: Bool?

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    @State private var box = RigBox()

    public init(
        face: Face = .plate(WelcomeWake.plateSet),
        expression: CrosstopherExpression = .watching,
        gaze: SIMD2<Double>? = nil,
        lookAt: SIMD2<Double>? = nil,
        blinks: Bool = true,
        reduceMotion: Bool? = nil
    ) {
        self.face = face
        self.expression = expression
        self.gaze = gaze
        self.lookAt = lookAt
        self.blinks = blinks
        self.reduceMotionOverride = reduceMotion
    }

    private var reduce: Bool { reduceMotionOverride ?? systemReduceMotion }
    private var theme: CrosstopherTheme { colorScheme == .dark ? .dark : .light }

    private var set: PlateSet? {
        if case .plate(let name) = face { return CrosstopherPlates.set(name) }
        return nil
    }

    public var body: some View {
        let set = self.set
        GeometryReader { geo in
            let rect = Self.plateRect(set: set, in: geo.size)
            ZStack(alignment: .topLeading) {
                if let set, let plate = set.plate[theme] {
                    Image(decorative: plate, scale: 1)
                        .resizable()
                        .interpolation(.high)
                        .frame(width: rect.width, height: rect.height)
                        .offset(x: rect.minX, y: rect.minY)
                }
                TimelineView(.animation(minimumInterval: nil, paused: reduce)) { timeline in
                    Canvas { context, size in
                        let rect = Self.plateRect(set: set, in: size)
                        let shapes = box.advance(
                            to: timeline.date, expression: expression,
                            gaze: gaze ?? aim(set: set, rect: rect),
                            reduce: reduce, blinks: blinks)
                        draw(&context, set: set, rect: rect, shapes: shapes)
                    }
                }
            }
        }
        // The grout around a room plate; a set with no room (the tile) stands on nothing.
        .background(set?.plate[theme] == nil ? Color.clear : Color(rgb: Self.grout[theme]!))
        .clipped()
        .accessibilityHidden(true)
    }

    // MARK: - Geometry

    /// The plate's rect in a view of `size`, as CSS object-fit: cover places it, at the set's align.
    static func plateRect(set: PlateSet?, in size: CGSize) -> CGRect {
        guard let set else { return CGRect(origin: .zero, size: size) }
        let aspect = set.aspect
        let pw = max(size.width, size.height * aspect)
        let ph = pw / aspect
        return CGRect(
            x: (size.width - pw) * set.align.x, y: (size.height - ph) * set.align.y,
            width: pw, height: ph)
    }

    /// The gaze toward `lookAt`, from between his eyes: his eyes reach their stops 1.6 face widths
    /// away, as on the web.
    private func aim(set: PlateSet?, rect: CGRect) -> SIMD2<Double>? {
        guard let lookAt else { return nil }
        let f = set?.frames ?? CrosstopherCamera.flat
        let dx = (lookAt.x - f.centre.x) * rect.width
        let dy = (lookAt.y - f.centre.y) * rect.height
        return CrosstopherRig.gazeToward(dx: dx, dy: dy, reach: 1.6 * f.span * rect.width)
    }

    // MARK: - Drawing

    struct Look {
        var bone: Color
        var ink: Color
        /// The inlay's pressed rim: its upper left lip in shade, its lower right catching light.
        /// Nil on a flat face, which has no relief.
        var rim: (dark: Color, light: Color)?
    }

    /// The grout each plate was composited on: the box's colour around the plate.
    static let grout: [CrosstopherTheme: CrossyDesign.RGBColor] = [
        .light: CrossyDesign.RGBColor(0xD6D2C8), .dark: CrossyDesign.RGBColor(0x0B0A10),
    ]

    /// Bone and ink as each plate renders them (sampled from the renders, as on the web).
    static func look(_ theme: CrosstopherTheme) -> Look {
        switch theme {
        case .light:
            Look(
                bone: Color(rgb: CrossyDesign.RGBColor(0xE1DCCE)),
                ink: Color(rgb: CrossyDesign.RGBColor(0x060305)),
                rim: (
                    Color(red: 70 / 255, green: 58 / 255, blue: 30 / 255).opacity(0.30),
                    Color(red: 1, green: 253 / 255, blue: 244 / 255).opacity(0.85)
                ))
        case .dark:
            Look(
                bone: Color(rgb: CrossyDesign.RGBColor(0xEFE8DD)),
                ink: Color(rgb: CrossyDesign.RGBColor(0x040102)),
                rim: (
                    Color(red: 70 / 255, green: 58 / 255, blue: 30 / 255).opacity(0.22),
                    Color(red: 1, green: 1, blue: 250 / 255).opacity(0.7)
                ))
        }
    }

    private func draw(
        _ context: inout GraphicsContext, set: PlateSet?, rect: CGRect,
        shapes: [CrosstopherSide: EyeShape]
    ) {
        let look: Look
        let frames: EyeFrames
        if let set {
            // Never eyes floating on nothing: no body picture, no eyes.
            guard set.hasBody(theme) else { return }
            // His own layer where the set has one; else he is baked into the plate behind.
            if let him = set.him[theme] {
                let m = set.manifest
                let b = m.him ?? [0, 0, m.size[0], m.size[1]]
                context.draw(
                    Image(decorative: him, scale: 1),
                    in: CGRect(
                        x: rect.minX + b[0] / m.size[0] * rect.width,
                        y: rect.minY + b[1] / m.size[1] * rect.height,
                        width: b[2] / m.size[0] * rect.width,
                        height: b[3] / m.size[1] * rect.height))
            }
            look = Self.look(theme)
            frames = set.frames
        } else {
            guard case .flat(let ink) = face else { return }
            look = Look(
                bone: Color(rgb: CrossyDesign.RGBColor(0xEDEAE2)), ink: Color(rgb: ink), rim: nil)
            frames = CrosstopherCamera.flat
        }
        for side in CrosstopherSide.allCases {
            guard let g = shapes[side] else { continue }
            Self.drawEye(&context, g, frame: frames[side], rect: rect, look: look)
        }
    }

    static func drawEye(
        _ context: inout GraphicsContext, _ g: EyeShape, frame F: EyeFrame, rect: CGRect,
        look: Look
    ) {
        var eye = context
        eye.concatenate(
            CGAffineTransform(
                a: F.ex.x * rect.width, b: F.ex.y * rect.height,
                c: F.ez.x * rect.width, d: F.ez.y * rect.height,
                tx: rect.minX + F.o.x * rect.width, ty: rect.minY + F.o.y * rect.height))
        if g.inlay {
            var inlay = eye
            // The lids are two half planes, as in eye_fields: z - x * slope < zTop, z > zBot.
            var lids = Path()
            lids.move(to: CGPoint(x: -1, y: g.zTop - g.slope))
            lids.addLine(to: CGPoint(x: 1, y: g.zTop + g.slope))
            lids.addLine(to: CGPoint(x: 1, y: g.zBot))
            lids.addLine(to: CGPoint(x: -1, y: g.zBot))
            lids.closeSubpath()
            inlay.clip(to: lids)
            let outline = Path(
                roundedRect: CGRect(x: -g.hw, y: -g.hh, width: 2 * g.hw, height: 2 * g.hh),
                cornerRadius: min(g.hw, g.hh), style: .circular)
            inlay.fill(outline, with: .color(look.bone))
            inlay.clip(to: outline)
            if let rim = look.rim {
                inlay.stroke(
                    outline,
                    with: .linearGradient(
                        Gradient(stops: [
                            .init(color: rim.dark, location: 0),
                            .init(color: .clear, location: 0.42),
                            .init(color: .clear, location: 0.62),
                            .init(color: rim.light, location: 1),
                        ]),
                        startPoint: CGPoint(x: -g.hw, y: g.hh),
                        endPoint: CGPoint(x: g.hw, y: -g.hh)),
                    lineWidth: g.r * 0.085)
            }
            inlay.fill(circle(g.pupil.x, g.pupil.z, g.pupil.r), with: .color(look.ink))
            for c in g.catchlights where c.alpha > 0.01 {
                var light = inlay
                light.opacity = c.alpha
                light.fill(circle(c.x, c.z, c.r), with: .color(look.bone))
            }
        }
        let c = g.closed
        if c.alpha > 0.004 {
            var stroke = eye
            stroke.opacity = c.alpha
            var path = Path()
            for (i, p) in CrosstopherRig.closedPoints(c).enumerated() {
                let point = CGPoint(x: p.x, y: p.y)
                if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
            }
            stroke.stroke(
                path, with: .color(look.bone),
                style: StrokeStyle(lineWidth: c.stroke * 2, lineCap: .round, lineJoin: .round))
        }
    }

    private static func circle(_ x: Double, _ z: Double, _ r: Double) -> Path {
        Path(ellipseIn: CGRect(x: x - r, y: z - r, width: 2 * r, height: 2 * r))
    }
}

/// The rig behind one view: created on its first frame, stepped by the timeline's clock.
final class RigBox {
    private var rig: EyeRig?
    private var last: Date?

    func advance(
        to now: Date, expression: CrosstopherExpression, gaze: SIMD2<Double>?, reduce: Bool,
        blinks: Bool
    ) -> [CrosstopherSide: EyeShape] {
        let rig = self.rig ?? EyeRig(expression: expression, reduce: reduce)
        self.rig = rig
        rig.reduce = reduce
        rig.blinkEvery = blinks ? 4.2 : 0
        rig.setExpression(expression)
        rig.look(gaze)
        let dt = last.map { min(0.05, max(0, now.timeIntervalSince($0))) } ?? 1 / 60
        last = now
        rig.step(dt)
        return rig.shapes()
    }
}
