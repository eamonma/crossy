#if DEBUG
// PROTOTYPE, debug builds only. The titles reveal's Anvil on a phone, drawn from TitlesAnvil's
// clock. The timing and the motion are the web prototype's node 1b.1; the type and materials are
// the phone's own: SF Pro, the room's ground, glass for the chrome.
//
// A staging phone (remotely, later alone, solo): the board large, the title landing big over it,
// holding, then settling into the band under the board as the deed's squares replay; the beat;
// the name on the squares in the person's colour, and the owner's own screen washed in it. A
// phone in a room with a TV stays quiet while the TV stages: the board dim, a line saying the
// titles are on the TV, the owner's buzz in the beat and their colour at their name.
//
// Glaze (the default, approved): the deed's squares lift as bisque porcelain tiles, hang through the
// beat, glaze in the person's colour at the name and drop back flush (TitlesGlaze, GlazeTiles).
//
// Only transform and opacity move. The band's title is laid out once; the big pose is that same
// text offset and scaled. Under Reduce Motion the big title is drawn still and crossfades into
// the band: no drop, no overshoot, no flinch.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct TitlesAnvilStage: View {
    let room: TitlesProto.Room
    let scene: TitlesAnvil.Scene
    let viewer: String
    let ground: GridGround
    let reduced: Bool
    let faces: Bool
    /// The deed's squares: Glaze's porcelain tiles (approved, so the default) or Anvil's flat light.
    var tiles: TitlesAnvil.Tiles = .glaze
    /// Hold the clock at this second (for stills); nil runs it from the view's start.
    var frozenAt: Double? = nil
    /// Wall seconds before the clock starts (for recordings on a slow launch).
    var delay: Double = 0

    @State private var start = Date()
    @State private var shift = 0.0

    private var seq: TitlesAnvil.Sequence { TitlesAnvil.sequence(room: room, beat: scene.beat) }

    var body: some View {
        let seq = self.seq
        Group {
            if let frozenAt {
                frame(seq, t: frozenAt)
            } else {
                TimelineView(.animation) { context in
                    let wall = context.date.timeIntervalSince(start) - delay
                    frame(seq, t: max(0, wall) + shift)
                }
            }
        }
        .background(ground.canvasColor.ignoresSafeArea())
        .onAppear { start = Date() }
    }

    private func press(_ seq: TitlesAnvil.Sequence) {
        let t = Date().timeIntervalSince(start) - delay + shift
        shift += TitlesAnvil.next(seq, after: t) - t
    }

    @ViewBuilder private func frame(_ seq: TitlesAnvil.Sequence, t: Double) -> some View {
        let view = TitlesAnvil.view(scene, seq: seq, t: t, owner: viewer)
        GeometryReader { geo in
            let ctx = AnvilCtx(
                room: room, seq: seq, t: t, view: view, ground: ground, reduced: reduced,
                faces: faces, viewer: viewer, size: geo.size, tiles: tiles)
            ZStack(alignment: .topLeading) {
                if scene.quiet {
                    AnvilQuiet(ctx: ctx)
                } else {
                    AnvilSpotlight(ctx: ctx)
                }
                AnvilChrome(ctx: ctx, quiet: scene.quiet, next: { press(seq) })
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .sensoryFeedback(.impact(weight: .heavy, intensity: 0.9), trigger: view.buzz) { _, on in on }
    }
}

/// What every part of a phone's reveal reads at a moment.
struct AnvilCtx {
    let room: TitlesProto.Room
    let seq: TitlesAnvil.Sequence
    let t: Double
    let view: TitlesAnvil.ScreenView
    let ground: GridGround
    let reduced: Bool
    let faces: Bool
    let viewer: String
    let size: CGSize
    let tiles: TitlesAnvil.Tiles

    var pos: TitlesAnvil.Position { view.pos }
    var lines: TitlesAnvil.Lines { TitlesAnvil.lines(seq: seq, pos: pos, t: t, reduced: reduced) }
    var ink: Color { ground.inkColor }
    var canvas: Color { ground.canvasColor }

    func color(_ id: String?) -> Color {
        id.flatMap(room.person).map(ground.color) ?? ink.opacity(0.5)
    }
    func name(_ id: String) -> String { room.person(id)?.name ?? id }

    /// Glaze's tiles now, or none under Anvil's flat light.
    var glazeTiles: [TitlesGlaze.Tile] {
        tiles == .glaze ? TitlesGlaze.tiles(seq: seq, pos: pos, t: t, reduced: reduced) : []
    }

    /// The finish's board sits lower, under its lines, and rises to the stage while the room
    /// waits for the first title: by transform, from the stage's own place.
    var toStage: Double {
        let at = TitlesAnvil.Timing.finale + 0.2
        if reduced { return t >= at ? 1 : 0 }
        return TitlesAnvil.easeInOut((t - at) / 0.9)
    }
    var toRest: Double {
        guard pos.phase == .rest else { return 0 }
        return reduced ? 1 : TitlesAnvil.easeInOut(pos.since / 0.9)
    }
}

// MARK: - The board

/// The finished board under the reveal's lights: a veil that steps a square back, the deed's
/// neutral ink, a person's colour, the finish's gold.
struct AnvilBoard: View {
    let room: TitlesProto.Room
    let ground: GridGround
    let light: (Int) -> TitlesAnvil.Light
    var outlines: [(cells: [Int], color: Color)] = []

    var body: some View {
        Canvas { context, size in
            let side = min(size.width / CGFloat(room.cols), size.height / CGFloat(room.rows))
            let w = side * CGFloat(room.cols)
            let h = side * CGFloat(room.rows)
            let o = CGPoint(x: (size.width - w) / 2, y: (size.height - h) / 2)
            let board = ground.board
            let ink = Color(rgb: ground.tokens.ink)
            let canvas = Color(rgb: ground.tokens.canvas)
            let gold = Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x3A / 255)
            func rect(_ cell: Int) -> CGRect {
                CGRect(
                    x: o.x + CGFloat(cell % room.cols) * side, y: o.y + CGFloat(cell / room.cols) * side,
                    width: side, height: side)
            }
            context.fill(Path(CGRect(x: o.x, y: o.y, width: w, height: h)), with: .color(Color(rgb: board.gridLine)))
            for cell in 0..<(room.rows * room.cols) {
                let r = rect(cell).insetBy(dx: 0.5, dy: 0.5)
                if room.isBlock(cell) {
                    context.fill(Path(r), with: .color(Color(rgb: board.block)))
                    continue
                }
                let p = light(cell)
                context.fill(Path(r), with: .color(Color(rgb: board.cell)))
                if p.gold > 0 { context.fill(Path(r), with: .color(gold.opacity(p.gold))) }
                if p.lit > 0 { context.fill(Path(r), with: .color(ink.opacity(p.lit))) }
                if p.tint > 0, let who = p.who.flatMap(room.person) {
                    context.fill(Path(r), with: .color(ground.color(who).opacity(p.tint)))
                }
                if p.letter, let ch = room.letters[cell], side >= 9 {
                    // The letter turns to the ground's colour as its square fills with ink or a colour.
                    let flip = max(p.lit, min(1, max(0, (p.tint - 0.6) / 0.35)))
                    let at = CGPoint(x: r.midX, y: r.midY + side * 0.04)
                    let glyph = { (c: Color) in
                        Text(verbatim: String(ch)).font(.system(size: side * 0.56, weight: .semibold))
                            .foregroundStyle(c)
                    }
                    if flip < 1 { context.draw(glyph(ink.opacity(1 - flip)), at: at) }
                    if flip > 0 { context.draw(glyph(canvas.opacity(flip)), at: at) }
                }
                if p.veil > 0 { context.fill(Path(rect(cell)), with: .color(canvas.opacity(p.veil))) }
            }
            for line in outlines {
                let set = Set(line.cells)
                var edge = Path()
                for cell in line.cells {
                    let r = rect(cell)
                    let c = cell % room.cols
                    if cell < room.cols || !set.contains(cell - room.cols) {
                        edge.move(to: CGPoint(x: r.minX, y: r.minY)); edge.addLine(to: CGPoint(x: r.maxX, y: r.minY))
                    }
                    if !set.contains(cell + room.cols) {
                        edge.move(to: CGPoint(x: r.minX, y: r.maxY)); edge.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
                    }
                    if c == 0 || !set.contains(cell - 1) {
                        edge.move(to: CGPoint(x: r.minX, y: r.minY)); edge.addLine(to: CGPoint(x: r.minX, y: r.maxY))
                    }
                    if c == room.cols - 1 || !set.contains(cell + 1) {
                        edge.move(to: CGPoint(x: r.maxX, y: r.minY)); edge.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
                    }
                }
                context.stroke(edge, with: .color(line.color), style: StrokeStyle(lineWidth: max(1.5, side * 0.08), lineCap: .square))
            }
        }
        .accessibilityHidden(true)
    }
}

// MARK: - Spotlight, with the title landing as an anvil

struct AnvilSpotlight: View {
    let ctx: AnvilCtx

    /// The band title's size and the big pose's, in points; the big pose may not be wider than
    /// the screen less its margins.
    static let bandFont: CGFloat = 30
    static let bigFont: CGFloat = 58
    static let margin: CGFloat = 14

    @State private var titleSize: CGSize = .zero

    var body: some View {
        let W = ctx.size.width
        let H = ctx.size.height
        let side = W - 24
        let boardH = side * CGFloat(ctx.room.rows) / CGFloat(ctx.room.cols)
        let boardTop: CGFloat = 58
        let bandTop = boardTop + boardH + 22
        let lines = ctx.lines
        let pos = ctx.pos
        let card = pos.card
        let reveal = card?.kind == .reveal ? card : nil
        let pose: TitlesAnvil.Pose = {
            guard let reveal, let title = reveal.step(.title) else { return .band }
            return TitlesAnvil.pose(
                since: ctx.t - reveal.start, titleAt: title.start - reveal.start,
                settle: TitlesAnvil.settleAt(reveal, solo: ctx.seq.solo), reduced: ctx.reduced)
        }()
        let bigNow = reveal == nil ? 0 : ctx.reduced ? 1 - pose.cross : pose.big
        // The finish's board sits lower and rises to the stage; at rest it shrinks to make room
        // for the place cards. Both by transform.
        let lead = (1 - ctx.toStage) * 64
        let restScale = 1 - 0.22 * ctx.toRest
        let flinch = pose.flinch * H

        ZStack(alignment: .topLeading) {
            MineWash(ctx: ctx)
            ZStack(alignment: .topLeading) {
                AnvilBoard(
                    room: ctx.room, ground: ctx.ground,
                    light: TitlesAnvil.light(
                        seq: ctx.seq, room: ctx.room, pos: pos, t: ctx.t, reduced: ctx.reduced, dim: 0.84,
                        tiles: ctx.tiles),
                    outlines: restOutlines)
                    .frame(width: side, height: boardH)
                GlazeTiles(
                    tiles: ctx.glazeTiles, room: ctx.room, cell: side / CGFloat(ctx.room.cols),
                    color: { ctx.color($0) })
                if let reveal, !ctx.seq.solo, !reveal.cells.isEmpty {
                    NameTag(ctx: ctx, card: reveal, side: side / CGFloat(ctx.room.cols))
                        .opacity(lines.name)
                }
            }
            .frame(width: side, height: boardH)
            .scaleEffect(restScale, anchor: .top)
            .offset(x: 12, y: boardTop + lead + flinch)

            if bigNow > 0 {
                // The board steps further back under the big title.
                ctx.canvas.opacity(0.55 * bigNow * lines.title).ignoresSafeArea()
                    .allowsHitTesting(false)
            }
            if pos.phase == .lead { FinishLines(ctx: ctx, y: boardTop - 8) }
            if pos.phase == .rest {
                PlaceList(ctx: ctx, top: boardTop + boardH * restScale + 18)
            }
            if let card {
                band(card: card, pose: pose, top: bandTop, boardCentre: boardTop + boardH / 2 + flinch)
            }
            if ctx.faces {
                FacesStrip(ctx: ctx)
                    .frame(width: W)
                    .offset(y: H - 150)
            }
        }
    }

    private var restOutlines: [(cells: [Int], color: Color)] {
        // Under Glaze the earned squares are glazed tiles: the glaze is their outline.
        guard ctx.pos.phase == .rest, ctx.tiles == .flat else { return [] }
        return ctx.seq.cards.filter { $0.kind == .reveal }.map {
            (cells: $0.cells, color: ctx.color($0.userIds.first).opacity(ctx.toRest))
        }
    }

    @ViewBuilder
    private func band(card: TitlesAnvil.Card, pose: TitlesAnvil.Pose, top: CGFloat, boardCentre: CGFloat)
        -> some View
    {
        let W = ctx.size.width
        let lines = ctx.lines
        let bandW = W - 40
        VStack(spacing: 8) {
            if card.kind == .bows {
                Text(verbatim: TitlesAnvilText.bows)
                    .font(.system(size: 15, weight: .semibold)).textCase(.uppercase).tracking(1.2)
                    .foregroundStyle(ctx.ink.opacity(0.6))
                    .opacity(lines.title)
            }
            if let title = card.title {
                if card.kind == .reveal {
                    arriving(title, pose: pose, bandW: bandW, bandTop: top, boardCentre: boardCentre)
                } else {
                    Text(verbatim: title).font(Self.titleFont(Self.bandFont))
                        .multilineTextAlignment(.center)
                        .opacity(lines.title)
                }
            }
            if let deed = card.deed ?? (card.kind == .closing ? clock(ctx.room.finishSeconds) : nil) {
                Text(verbatim: deed)
                    .font(.system(size: 18, weight: .regular))
                    .foregroundStyle(ctx.ink.opacity(0.66))
                    .multilineTextAlignment(.center)
                    .opacity(lines.deed)
            }
            if card.kind == .bows || (card.kind == .closing && !ctx.seq.solo) {
                Names(ctx: ctx, ids: card.userIds, size: 20).opacity(lines.name)
            }
        }
        .foregroundStyle(ctx.ink)
        .frame(width: bandW)
        .offset(x: 20, y: top)
    }

    static func titleFont(_ size: CGFloat) -> Font { .system(size: size, weight: .bold) }

    /// The title, laid out in the band; the big pose is the same text moved and scaled.
    @ViewBuilder
    private func arriving(
        _ title: String, pose: TitlesAnvil.Pose, bandW: CGFloat, bandTop: CGFloat, boardCentre: CGFloat
    ) -> some View {
        let W = ctx.size.width
        let H = ctx.size.height
        let opacity = ctx.lines.title
        let k = titleSize.width > 0
            ? min(Self.bigFont / Self.bandFont, (W - 2 * Self.margin) / titleSize.width) : Self.bigFont / Self.bandFont
        // From the band's place to the board's centre.
        let dy = boardCentre - (bandTop + titleSize.height / 2)
        let text = Text(verbatim: title).font(Self.titleFont(Self.bandFont)).tracking(-0.6)
            .multilineTextAlignment(.center)
        let bigAt = { (b: Double, p: TitlesAnvil.Pose) -> (CGFloat, CGFloat, CGFloat) in
            (1 + (k - 1) * b, dy * b + p.drop * H, 0)
        }
        if ctx.reduced, pose.cross > 0, pose.cross < 1 {
            ZStack {
                text.opacity(opacity * pose.cross)
                let (s, y, _) = bigAt(1, pose)
                text.scaleEffect(s).offset(y: y).opacity(opacity * (1 - pose.cross))
            }
            .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
        } else {
            let b = ctx.reduced ? (pose.cross >= 1 ? 0 : 1) : pose.big
            let (s, y, _) = bigAt(b, pose)
            text
                .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
                .scaleEffect(x: s * pose.sx, y: s * pose.sy)
                .offset(y: y)
                .opacity(opacity * pose.opacity)
        }
    }
}

private func clock(_ s: Double) -> String { EndgameSentences.clockDigits(s) }

/// The name on the squares that earned it, in the person's colour: above them, or under them
/// near the top edge. For the room's moment, the whole cast.
private struct NameTag: View {
    let ctx: AnvilCtx
    let card: TitlesAnvil.Card
    let side: CGFloat

    var body: some View {
        let cols = ctx.room.cols
        let rows = card.cells.map { $0 / cols }
        let xs = card.cells.map { CGFloat($0 % cols) + 0.5 }
        let cx = xs.reduce(0, +) / CGFloat(max(1, xs.count)) * side
        let top = CGFloat(rows.min() ?? 0)
        let below = top < 2.5
        let y = below ? CGFloat((rows.max() ?? 0) + 1) * side + 22 : top * side - 22
        let boardW = side * CGFloat(cols)
        // The room's moment names nobody: the whole cast stands, in no one colour's ring, on a tag
        // wide enough that it keeps clear of the board's edges.
        let named = TitlesAnvil.named(card, members: ctx.room.people.map(\.userId))
        let inset: CGFloat = named.count > 3 ? 150 : 70
        Names(ctx: ctx, ids: named, size: 19)
            .padding(.horizontal, 14).padding(.vertical, 7)
            .background(ctx.canvas, in: Capsule())
            .overlay(Capsule().stroke(ctx.color(card.userIds.first), lineWidth: 2))
            .shadow(color: .black.opacity(0.25), radius: 10, y: 3)
            .scaleEffect(0.92 + 0.08 * ctx.lines.name)
            .fixedSize()
            .position(x: min(max(cx, inset), boardW - inset), y: y)
    }
}

private struct Names: View {
    let ctx: AnvilCtx
    let ids: [String]
    var size: CGFloat = 17

    var body: some View {
        HStack(spacing: 6) {
            ForEach(Array(ids.enumerated()), id: \.offset) { i, id in
                if i > 0 { Text(verbatim: "·").foregroundStyle(ctx.ink.opacity(0.4)) }
                Text(verbatim: ctx.name(id)).foregroundStyle(ctx.color(id))
            }
        }
        .font(.system(size: size, weight: .semibold))
        .lineLimit(1).minimumScaleFactor(0.6)
    }
}

/// This screen's owner, named: the ground takes their colour.
private struct MineWash: View {
    let ctx: AnvilCtx
    var body: some View {
        if ctx.view.mine {
            let c = ctx.color(ctx.viewer)
            ZStack {
                RadialGradient(
                    colors: [c.opacity(0.42), c.opacity(0.14)], center: UnitPoint(x: 0.5, y: 0.6),
                    startRadius: 0, endRadius: ctx.size.height * 0.6)
                RoundedRectangle(cornerRadius: 48, style: .continuous).strokeBorder(c, lineWidth: 6)
            }
            .ignoresSafeArea()
            .opacity(ctx.lines.name)
            .allowsHitTesting(false)
        }
    }
}

/// The finish's own lines: who solved it, and in what time.
private struct FinishLines: View {
    let ctx: AnvilCtx
    let y: CGFloat
    var body: some View {
        VStack(spacing: 2) {
            Text(verbatim: Copy.completion.solved(company: ctx.seq.solo ? "solo" : "together"))
                .font(.system(size: 26, weight: .bold))
            Text(verbatim: clock(ctx.room.finishSeconds))
                .font(.system(size: 17, weight: .medium).monospacedDigit())
                .foregroundStyle(ctx.ink.opacity(0.62))
        }
        .foregroundStyle(ctx.ink)
        .frame(width: ctx.size.width)
        .offset(y: y)
        .opacity(ctx.lines.finish)
    }
}

/// At rest, Place cards: each title under the board, with whom it names, in their colour.
private struct PlaceList: View {
    let ctx: AnvilCtx
    let top: CGFloat
    var body: some View {
        let reveals = ctx.seq.cards.filter { $0.kind == .reveal }
        let room = ctx.seq.cards.first { $0.kind == .room }
        let show = (ctx.reduced ? (ctx.pos.since >= 0.5 ? 1 : 0) : TitlesAnvil.easeOut((ctx.pos.since - 0.5) / 0.6))
        VStack(alignment: .leading, spacing: 9) {
            if let room, let title = room.title {
                Text(verbatim: title).font(.system(size: 19, weight: .bold))
                    .padding(.bottom, 2)
            }
            ForEach(Array(reveals.enumerated()), id: \.offset) { _, c in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    RoundedRectangle(cornerRadius: 1.5).fill(ctx.color(c.userIds.first))
                        .frame(width: 3, height: 15)
                    Text(verbatim: c.title ?? "").font(.system(size: 16, weight: .semibold))
                        .lineLimit(1)
                    Spacer(minLength: 6)
                    Names(ctx: ctx, ids: c.userIds, size: 14)
                }
            }
        }
        .foregroundStyle(ctx.ink)
        .padding(.horizontal, 24)
        .frame(width: ctx.size.width, alignment: .leading)
        .offset(y: top)
        .opacity(show)
    }
}

/// The picker's Faces: the room's faces under the band, dark and equal through every title, one
/// lit only at its name.
private struct FacesStrip: View {
    let ctx: AnvilCtx
    var body: some View {
        let light = TitlesAnvil.faceLight(seq: ctx.seq, pos: ctx.pos, t: ctx.t, reduced: ctx.reduced)
        let ring = ctx.pos.step == .beat && ctx.pos.card?.kind == .reveal ? (ctx.reduced ? 1 : ctx.pos.progress) : 0
        HStack(spacing: 14) {
            ForEach(ctx.room.people, id: \.userId) { p in
                let k = light(p.userId)
                VStack(spacing: 5) {
                    ZStack {
                        Circle().fill(ctx.ink.opacity(0.12))
                        Circle().fill(ctx.ground.color(p)).opacity(k)
                        Circle().stroke(ctx.ink.opacity(0.35 * ring * (1 - k)), lineWidth: 2)
                        Text(verbatim: String(p.name.prefix(1)))
                            .font(.system(size: 17, weight: .bold))
                            .foregroundStyle(k > 0.5 ? Color.white : ctx.ink.opacity(0.7))
                    }
                    .frame(width: 42, height: 42)
                    .scaleEffect(1 + 0.1 * k)
                    Text(verbatim: p.name).font(.system(size: 11, weight: .medium))
                        .foregroundStyle(k > 0 ? ctx.ground.color(p).opacity(0.4 + 0.6 * k) : ctx.ink.opacity(0.45))
                }
            }
        }
        .opacity(ctx.pos.phase == .rest ? 1 - ctx.toRest : ctx.pos.phase == .lead ? ctx.toStage : 1)
    }
}

// MARK: - The quiet phone, in a room with a TV

struct AnvilQuiet: View {
    let ctx: AnvilCtx

    var body: some View {
        let W = ctx.size.width
        let side = W - 48
        let card = ctx.pos.card
        let quiet = ctx.pos.phase == .card || ctx.pos.phase == .gap
        let light: (Int) -> TitlesAnvil.Light =
            quiet
            ? { _ in TitlesAnvil.Light(veil: 0.45) }
            : TitlesAnvil.light(
                seq: ctx.seq, room: ctx.room, pos: ctx.pos, t: ctx.t, reduced: ctx.reduced, dim: 0.45,
                tiles: ctx.tiles)
        let boardH = side * CGFloat(ctx.room.rows) / CGFloat(ctx.room.cols)
        ZStack(alignment: .topLeading) {
            MineWash(ctx: ctx)
            ZStack(alignment: .topLeading) {
                AnvilBoard(room: ctx.room, ground: ctx.ground, light: light)
                    .frame(width: side, height: boardH)
                // The quiet phone leaves the reveal to the TV; at rest it keeps the glazed board too.
                if ctx.pos.phase == .rest {
                    GlazeTiles(
                        tiles: ctx.glazeTiles, room: ctx.room, cell: side / CGFloat(ctx.room.cols),
                        color: { ctx.color($0) })
                }
            }
            .frame(width: side, height: boardH)
            .scaleEffect(1 - 0.22 * ctx.toRest, anchor: .top)
            .offset(x: 24, y: 120)
            if ctx.pos.phase != .rest {
                HStack(spacing: 10) {
                    Circle().fill(Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x3A / 255))
                        .frame(width: 8, height: 8)
                    Text(verbatim: TitlesAnvilText.onTV).font(.system(size: 17, weight: .semibold))
                }
                .foregroundStyle(ctx.ink)
                .padding(.horizontal, 18).padding(.vertical, 11)
                .background(.ultraThinMaterial, in: Capsule())
                .frame(width: W)
                .offset(y: 58)
            }
            if ctx.view.mine, let card {
                VStack(spacing: 6) {
                    Text(verbatim: ctx.name(ctx.viewer))
                        .font(.system(size: 24, weight: .bold))
                        .foregroundStyle(ctx.color(ctx.viewer))
                    Text(verbatim: card.title ?? "")
                        .font(.system(size: 30, weight: .bold)).tracking(-0.5)
                        .multilineTextAlignment(.center)
                }
                .foregroundStyle(ctx.ink)
                .frame(width: W - 40)
                .offset(x: 20, y: 120 + boardH + 30)
                .opacity(ctx.lines.name)
            }
            if ctx.pos.phase == .rest {
                PlaceList(ctx: ctx, top: 120 + boardH * 0.78 + 18)
            }
        }
    }
}

// MARK: - The chrome: the buzz, the cue, Next

private struct AnvilChrome: View {
    let ctx: AnvilCtx
    let quiet: Bool
    let next: () -> Void

    var body: some View {
        let W = ctx.size.width
        let H = ctx.size.height
        ZStack(alignment: .topLeading) {
            // Silent: where a sound would play, its cue is named instead.
            HStack(spacing: 7) {
                Circle().fill(cue == nil ? ctx.ink.opacity(0.25) : Color(red: 0xD9 / 255, green: 0xA4 / 255, blue: 0x3A / 255))
                    .frame(width: 7, height: 7)
                Text(verbatim: cue ?? TitlesAnvilText.silent)
                    .font(.system(size: 12, weight: .medium).monospaced())
                    .foregroundStyle(ctx.ink.opacity(cue == nil ? 0.45 : 0.9))
            }
            .padding(.horizontal, 12).padding(.vertical, 7)
            .background(.ultraThinMaterial, in: Capsule())
            .offset(x: 14, y: 10)

            if ctx.view.buzz {
                let pulse = ctx.reduced ? 1 : 0.75 + 0.25 * abs(sin(ctx.t * 22))
                HStack(spacing: 8) {
                    Image(systemName: "iphone.radiowaves.left.and.right")
                        .font(.system(size: 16, weight: .semibold))
                    Text(verbatim: TitlesAnvilText.buzz).font(.system(size: 16, weight: .bold))
                    Text(verbatim: TitlesAnvilText.haptic).font(.system(size: 13, weight: .regular))
                        .opacity(0.7)
                }
                .foregroundStyle(ctx.canvas)
                .padding(.horizontal, 16).padding(.vertical, 9)
                .background(ctx.ink, in: Capsule())
                .opacity(pulse)
                .frame(width: W)
                // On the quiet phone it sits under the board, where the owner's name will land.
                .offset(y: quiet ? 144 + (W - 48) * CGFloat(ctx.room.rows) / CGFloat(ctx.room.cols) : 8)
            }

            if ctx.pos.phase == .card || ctx.pos.phase == .gap {
                Button(action: next) {
                    Text(verbatim: TitlesAnvilText.next)
                        .font(.system(size: 17, weight: .semibold))
                        .padding(.horizontal, 26).padding(.vertical, 13)
                        .background(.ultraThinMaterial, in: Capsule())
                }
                .buttonStyle(.plain)
                .foregroundStyle(ctx.ink)
                .frame(width: W)
                .offset(y: H - 64)
            }
        }
    }

    private var cue: String? { TitlesAnvil.cue(ctx.seq, at: ctx.t, tiles: ctx.tiles) }
}
#endif
