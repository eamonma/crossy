// The titles reveal on a phone, drawn from EndgameTitlesReveal's clock over the endgame
// (design/post-game/ENDGAME.md section 5.9).
//
// A staging phone (together remotely, solo, Play again) takes the whole room for the reveal: the
// finished board in its own frame, plain, stepped back under a veil, and the page under it cleared
// for a band. Each title lands big over the board, holds, and settles into the band as the deed's
// squares lift as bisque porcelain; the neutral beat; then the name, when the squares glaze in the
// person's colour and drop flush, the names come up in their colours, and the named person's own
// screen takes their colour at its edges. The closing line names everyone. Then the overlay steps
// away and the endgame is as it was, its earned squares glazed (EndgameTitlesRest).
//
// A phone in a room with a TV stays quiet while the TV stages (ENDGAME-SURFACE.md rule 17): the
// endgame stays as it is, but for its owner's buzz in the beat and, at their name, their colour and
// their title.
//
// At the finish the reveal is a ceremony (ENDGAME-SURFACE.md 2.8 rule 21): no tap steps it on, and
// until it has stepped away nothing under it takes a touch, on a stage or a quiet phone alike. Play
// again is a person rewatching: a tap steps it on.
//
// Only transform and opacity move. The band's title is laid out once; the big pose is that same text
// offset and scaled. The porcelain is four stills rendered once in Blender (Resources/Kiln): the
// bisque, the glaze's shading, its sheen and the shadow. The colour is a flat fill clipped to the
// tile under the shading and the sheen, so no blend mode is needed.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import ImageIO
import SwiftUI

/// One reveal under way: what it says, where it plays, and when its clock started.
struct EndgameTitlesRun: Equatable {
    let said: [EndgameTitleSaid]
    let seq: EndgameTitlesReveal.Sequence
    let scene: EndgameTitlesReveal.Scene
    /// This phone's owner, when the room says who that is.
    let owner: String?
    /// Everyone who solved, in the roster's order: the room's moment and the closing line name them.
    let cast: [String]
    /// The wall time the clock reads 0 at; a tap moves it back to skip ahead (Play again only).
    var origin: Double
}

/// Rigs only: `-endgameTitlesAt <seconds>` holds the reveal's clock at that second, for stills.
enum EndgameTitlesRig {
    static var frozenAt: Double? {
        #if DEBUG
            let d = UserDefaults.standard
            return d.object(forKey: "endgameTitlesAt") != nil ? d.double(forKey: "endgameTitlesAt") : nil
        #else
            return nil
        #endif
    }
}

/// The board's own frame, shared by the reveal and the resting tiles.
struct EndgameTitlesFrame {
    let puzzle: GridPuzzle
    let viewport: CGRect
    let occlusion: GridOcclusion

    var camera: GridCamera {
        GridCamera.initial(
            viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion
        ).clamped(viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion)
    }

    /// The board's squares together, in the viewport's own points.
    var board: CGRect {
        let c = camera
        let side = GridModule.unit * c.scale
        return CGRect(
            x: c.offset.x, y: c.offset.y, width: side * CGFloat(puzzle.cols),
            height: side * CGFloat(puzzle.rows))
    }
}

// MARK: - The overlay

struct EndgameTitlesOverlay: View {
    let run: EndgameTitlesRun
    let model: EndgameModel
    let ground: GridGround
    let frame: EndgameTitlesFrame
    let page: EndgamePageFrame
    let reduced: Bool
    /// Hold the clock at this second (rigs only); nil runs it.
    var frozenAt: Double? = nil
    /// A tap: the next step, the next card or the rest. Nil for the finish's ceremony, which a tap
    /// never moves.
    let next: (() -> Void)?
    /// The reveal is at rest: the earned squares take over.
    let rested: () -> Void
    /// The overlay has stepped away.
    let gone: () -> Void

    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: frozenAt != nil)) { context in
            let t = frozenAt ?? (context.date.timeIntervalSinceReferenceDate - run.origin)
            let view = EndgameTitlesReveal.view(run.scene, seq: run.seq, t: t, owner: run.owner)
            GeometryReader { geo in
                let ctx = EndgameTitlesContext(
                    run: run, model: model, ground: ground, frame: frame, page: page,
                    reduced: reduced, t: t, view: view, size: geo.size)
                ZStack(alignment: .topLeading) {
                    if run.scene.quiet {
                        // The ceremony holds the quiet phone too: the room under it takes no touch.
                        if run.scene.ceremony {
                            Color.clear
                                .contentShape(Rectangle())
                                .accessibilityHidden(true)
                        }
                        EndgameTitlesQuiet(ctx: ctx)
                    } else {
                        EndgameTitlesSpotlight(ctx: ctx, next: next)
                    }
                }
                .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            }
            .sensoryFeedback(.impact(weight: .heavy, intensity: 0.9), trigger: view.buzz) { _, on in on }
            .onChange(of: t >= run.seq.restAt) { _, rest in if rest { rested() } }
            .onChange(of: t >= run.seq.restAt + EndgameTitlesReveal.Timing.toRest) { _, over in
                if over { gone() }
            }
            .onChange(of: EndgameTitlesSpeech.key(view.pos)) { _, _ in
                if let line = EndgameTitlesSpeech.line(view.pos, run: run, model: model) { announce(line) }
            }
        }
    }
}

/// What every part of the reveal reads at a moment.
struct EndgameTitlesContext {
    let run: EndgameTitlesRun
    let model: EndgameModel
    let ground: GridGround
    let frame: EndgameTitlesFrame
    let page: EndgamePageFrame
    let reduced: Bool
    let t: Double
    let view: EndgameTitlesReveal.ScreenView
    let size: CGSize

    var seq: EndgameTitlesReveal.Sequence { run.seq }
    var pos: EndgameTitlesReveal.Position { view.pos }
    var lines: EndgameTitlesReveal.Lines {
        EndgameTitlesReveal.lines(seq: seq, pos: pos, t: t, reduced: reduced)
    }
    var cover: Double { EndgameTitlesReveal.cover(seq: seq, pos: pos, reduced: reduced) }
    var ink: Color { Color(rgb: ground.tokens.ink) }
    var canvas: Color { Color(rgb: ground.tokens.canvas) }

    func color(_ id: String) -> Color { Color(rgb: model.people.color(id)) }
    func name(_ id: String) -> String { model.people.name(id) ?? "" }
}

/// The screen reader hears each step as it lands: the title, the deed, then who.
enum EndgameTitlesSpeech {
    static func key(_ pos: EndgameTitlesReveal.Position) -> String {
        "\(pos.index):\(String(describing: pos.step)):\(pos.phase == .card)"
    }

    @MainActor
    static func line(
        _ pos: EndgameTitlesReveal.Position, run: EndgameTitlesRun, model: EndgameModel
    ) -> String? {
        guard pos.phase == .card, let card = pos.card else { return nil }
        let names = EndgameTitlesReveal.named(card, cast: run.cast).compactMap(model.people.name)
            .joined(separator: ", ")
        switch (card.kind, pos.step) {
        case (.closing, _):
            return run.seq.solo ? card.title : [card.title ?? "", names].joined(separator: " ")
        case (.reveal, .title?): return card.title
        case (.reveal, .deed?): return card.deed
        case (.reveal, .name?): return names
        default: return nil
        }
    }
}

// MARK: - A staging phone

/// A screen reader's action that steps the reveal on, where a tap does (Play again).
private struct StepOn: ViewModifier {
    let next: (() -> Void)?

    func body(content: Content) -> some View {
        if let next {
            content.accessibilityAction { next() }
        } else {
            content
        }
    }
}

private struct EndgameTitlesSpotlight: View {
    let ctx: EndgameTitlesContext
    /// Nil for the finish's ceremony: no tap moves it.
    let next: (() -> Void)?

    /// The band title's size and the big pose's, in points; the big pose is never wider than the
    /// screen less its margins.
    static let bandFont: CGFloat = EndgameType.first
    static let bigFont: CGFloat = 62
    static let margin: CGFloat = 16
    /// The board under the reveal, stepped back; a square whose tile is up, further.
    static let dim = 0.84
    static let socket = 0.92

    @State private var titleSize: CGSize = .zero

    var body: some View {
        let W = ctx.size.width
        let H = ctx.size.height
        let cover = ctx.cover
        let lines = ctx.lines
        let pos = ctx.pos
        let card = pos.card
        let reveal = card?.kind == .reveal ? card : nil
        let pose: EndgameTitlesReveal.Pose = {
            guard let reveal, let title = reveal.step(.title) else { return .band }
            return EndgameTitlesReveal.pose(
                since: ctx.t - reveal.start, titleAt: title.start - reveal.start,
                settle: EndgameTitlesReveal.settleAt(reveal, solo: ctx.seq.solo), reduced: ctx.reduced)
        }()
        let big = reveal == nil ? 0 : ctx.reduced ? 1 - pose.cross : pose.big
        let flinch = pose.flinch * H
        let viewport = ctx.frame.viewport
        let bandTop = ctx.page.frame.minY + 26

        ZStack(alignment: .topLeading) {
            // The page under the board, cleared for the band.
            ctx.canvas
                .frame(width: W, height: max(0, H - ctx.page.frame.minY))
                .offset(y: ctx.page.frame.minY)
                .opacity(cover)

            MineWash(ctx: ctx)

            // The finished board, plain: nothing on it says who until the name.
            ZStack(alignment: .topLeading) {
                EndgameRestBoard(
                    puzzle: ctx.model.puzzle, letters: ctx.model.letters, ground: ctx.ground,
                    viewport: CGRect(origin: .zero, size: viewport.size), occlusion: ctx.frame.occlusion)
                Veil(ctx: ctx, dim: Self.dim, socket: Self.socket)
                EndgameGlazeTiles(
                    tiles: EndgameTitlesReveal.tiles(
                        seq: ctx.seq, pos: pos, t: ctx.t, reduced: ctx.reduced),
                    frame: ctx.frame, letters: ctx.model.letters, ground: ctx.ground,
                    color: ctx.color)
            }
            .frame(width: viewport.width, height: viewport.height, alignment: .topLeading)
            .clipped()
            .offset(x: viewport.minX, y: viewport.minY + flinch)
            .opacity(cover)

            if big > 0 {
                // The board steps further back under the big title.
                ctx.canvas.opacity(0.55 * big * lines.title)
                    .frame(width: W, height: H)
                    .allowsHitTesting(false)
            }

            if let card {
                band(card, pose: pose, top: bandTop, boardCentre: viewport.minY + ctx.frame.board.midY + flinch)
            }
        }
        .frame(width: W, height: H, alignment: .topLeading)
        .contentShape(Rectangle())
        .onTapGesture { next?() }
        // The ceremony takes every touch until it has stepped away; Play again lets the room have
        // them back at rest.
        .allowsHitTesting(pos.phase != .rest || next == nil)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: spoken))
        .modifier(StepOn(next: next))
    }

    /// What the screen reader finds on the reveal now.
    private var spoken: String {
        guard let card = ctx.pos.card else { return "" }
        let names = EndgameTitlesReveal.named(card, cast: ctx.run.cast).map(ctx.name)
            .joined(separator: ", ")
        let shown = [card.title, card.deed, ctx.lines.name > 0 ? names : nil]
        return shown.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ". ")
    }

    @ViewBuilder
    private func band(
        _ card: EndgameTitlesReveal.Card, pose: EndgameTitlesReveal.Pose, top: CGFloat,
        boardCentre: CGFloat
    ) -> some View {
        let W = ctx.size.width
        let lines = ctx.lines
        VStack(spacing: 12) {
            if let title = card.title {
                if card.kind == .reveal {
                    arriving(title, pose: pose, bandTop: top, boardCentre: boardCentre)
                } else {
                    Text(verbatim: title).font(Self.titleFont(Self.bandFont))
                        .multilineTextAlignment(.center)
                        .opacity(lines.title)
                }
            }
            if let deed = card.deed {
                Text(verbatim: EndgameType.unwidowed(deed))
                    .font(.system(size: EndgameType.third))
                    .foregroundStyle(ctx.ink.opacity(EndgameType.quiet))
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .opacity(lines.deed)
            }
            if !(ctx.seq.solo && card.kind == .closing), !(ctx.seq.solo && card.kind == .reveal) {
                Names(ctx: ctx, ids: EndgameTitlesReveal.named(card, cast: ctx.run.cast))
                    .scaleEffect(0.94 + 0.06 * lines.name)
                    .opacity(lines.name)
            }
        }
        .foregroundStyle(ctx.ink)
        .frame(width: W - 40)
        .offset(x: 20, y: top)
    }

    static func titleFont(_ size: CGFloat) -> Font { .system(size: size, weight: .semibold) }

    /// The title, laid out in the band; the big pose is the same text moved and scaled.
    @ViewBuilder
    private func arriving(
        _ title: String, pose: EndgameTitlesReveal.Pose, bandTop: CGFloat, boardCentre: CGFloat
    ) -> some View {
        let W = ctx.size.width
        let H = ctx.size.height
        let opacity = ctx.lines.title
        let k =
            titleSize.width > 0
            ? min(Self.bigFont / Self.bandFont, (W - 2 * Self.margin) / titleSize.width)
            : Self.bigFont / Self.bandFont
        // From the band's place to the board's centre.
        let dy = boardCentre - (bandTop + titleSize.height / 2)
        let text = Text(verbatim: title).font(Self.titleFont(Self.bandFont))
            .tracking(EndgameType.tracking(Self.bandFont))
            .multilineTextAlignment(.center)
        if ctx.reduced, pose.cross > 0, pose.cross < 1 {
            ZStack {
                text.opacity(opacity * pose.cross)
                text.scaleEffect(k).offset(y: dy).opacity(opacity * (1 - pose.cross))
            }
            .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
        } else {
            let b = ctx.reduced ? (pose.cross >= 1 ? 0 : 1) : pose.big
            let s = 1 + (k - 1) * CGFloat(b)
            text
                .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
                .scaleEffect(x: s * pose.sx, y: s * pose.sy)
                .offset(y: dy * CGFloat(b) + CGFloat(pose.drop) * H)
                .opacity(opacity * pose.opacity)
        }
    }
}

/// The board stepped back: a veil over it, and deeper where a tile has lifted out.
private struct Veil: View {
    let ctx: EndgameTitlesContext
    let dim: Double
    let socket: Double

    var body: some View {
        let pos = ctx.pos
        let card = pos.card
        let lifted: Set<Int> = {
            guard pos.phase == .card, let card, card.kind == .reveal, let deed = card.step(.deed),
                ctx.t >= deed.start
            else { return [] }
            return Set(card.cells)
        }()
        let camera = ctx.frame.camera
        let cols = ctx.frame.puzzle.cols
        let board = ctx.frame.board
        let canvas = ctx.canvas
        Canvas { context, _ in
            context.fill(Path(board), with: .color(canvas.opacity(dim)))
            let deeper = (socket - dim) / (1 - dim)
            for cell in lifted {
                context.fill(Path(camera.frame(of: cell, cols: cols)), with: .color(canvas.opacity(deeper)))
            }
        }
        .allowsHitTesting(false)
    }
}

/// The names a card lands on, each in their colour.
private struct Names: View {
    let ctx: EndgameTitlesContext
    let ids: [String]

    var body: some View {
        // Each name in its own colour, set apart by space alone.
        HStack(spacing: 16) {
            ForEach(Array(ids.enumerated()), id: \.offset) { _, id in
                Text(verbatim: ctx.name(id)).foregroundStyle(ctx.color(id))
            }
        }
        .font(.system(size: EndgameType.sentence, weight: .semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.55)
    }
}

/// This screen's owner, named: the screen takes their colour at its edges.
private struct MineWash: View {
    let ctx: EndgameTitlesContext

    var body: some View {
        if ctx.view.mine, let owner = ctx.run.owner {
            let c = ctx.color(owner)
            ZStack {
                RadialGradient(
                    colors: [c.opacity(0), c.opacity(0.10), c.opacity(0.34)],
                    center: UnitPoint(x: 0.5, y: 0.45), startRadius: ctx.size.width * 0.3,
                    endRadius: ctx.size.height * 0.75)
                RoundedRectangle(cornerRadius: 52, style: .continuous).strokeBorder(c, lineWidth: 6)
            }
            .frame(width: ctx.size.width, height: ctx.size.height)
            .ignoresSafeArea()
            .opacity(ctx.lines.name)
            .allowsHitTesting(false)
        }
    }
}

// MARK: - A quiet phone, in a room with a TV

private struct EndgameTitlesQuiet: View {
    let ctx: EndgameTitlesContext

    var body: some View {
        ZStack(alignment: .topLeading) {
            MineWash(ctx: ctx)
            if ctx.view.mine, let owner = ctx.run.owner, let card = ctx.pos.card {
                VStack(spacing: 6) {
                    Text(verbatim: ctx.name(owner))
                        .font(.system(size: EndgameType.sentence, weight: .semibold))
                        .foregroundStyle(ctx.color(owner))
                    Text(verbatim: card.title ?? "")
                        .font(.system(size: EndgameType.first, weight: .semibold))
                        .tracking(EndgameType.tracking(EndgameType.first))
                        .foregroundStyle(ctx.ink)
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, 26).padding(.vertical, 16)
                .background(ctx.canvas, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .strokeBorder(ctx.color(owner), lineWidth: 2)
                )
                .frame(width: ctx.size.width)
                .offset(y: ctx.page.frame.minY + 24)
                .scaleEffect(ctx.reduced ? 1 : 0.96 + 0.04 * ctx.lines.name)
                .opacity(ctx.lines.name)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// MARK: - At rest

/// The earned squares at rest on the finished board, glazed. Untouchable: the board under them takes
/// every touch as ever.
struct EndgameTitlesRest: View {
    let said: [EndgameTitleSaid]
    let model: EndgameModel
    let ground: GridGround
    let frame: EndgameTitlesFrame

    var body: some View {
        EndgameGlazeTiles(
            tiles: EndgameTitlesReveal.resting(said), frame: frame, letters: model.letters,
            ground: ground, color: { Color(rgb: model.people.color($0)) }
        )
        .frame(width: frame.viewport.width, height: frame.viewport.height, alignment: .topLeading)
        .offset(x: frame.viewport.minX, y: frame.viewport.minY)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// MARK: - The porcelain

/// The four stills of one tile, rendered once in Blender (scripts/kiln), decoded once on first use.
enum EndgameKiln {
    enum Still: String, CaseIterable, Sendable { case bisque, shade, sheen, shadow }

    static func url(_ still: Still) -> URL? {
        Bundle.module.url(forResource: still.rawValue, withExtension: "webp", subdirectory: "Kiln")
    }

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

/// The deed's squares as porcelain tiles, each over the square it rose out of.
struct EndgameGlazeTiles: View {
    let tiles: [EndgameTitlesReveal.Tile]
    let frame: EndgameTitlesFrame
    let letters: [Int: String]
    let ground: GridGround
    let color: (String) -> Color

    /// Half a tile's side and its corner, as the render's.
    static let half: CGFloat = 0.47
    static let corner: CGFloat = 0.11
    /// The render's frame: 1.6 squares across, centred on the tile.
    static let span: CGFloat = 1.6
    /// Up, a tile grows toward the eye and leans away from the key, at the upper left.
    static let grow: CGFloat = 0.12
    static let lean = (x: CGFloat(-0.03), y: CGFloat(-0.06))
    /// Its shadow lies this far down and right of a tile that is all the way up.
    static let cast: CGFloat = 0.13
    /// The letter on a tile: the glaze's ink, dark on bisque and on every colour.
    static let ink = Color(red: 0x17 / 255, green: 0x16 / 255, blue: 0x1A / 255)

    var body: some View {
        let camera = frame.camera
        let cols = frame.puzzle.cols
        let cell = GridModule.unit * camera.scale
        let f = cell * Self.span
        func centre(_ c: Int) -> CGPoint {
            let r = camera.frame(of: c, cols: cols)
            return CGPoint(x: r.midX, y: r.midY)
        }
        return ZStack(alignment: .topLeading) {
            ForEach(tiles.filter { $0.lift > 0 && $0.opacity > 0 }, id: \.cell) { tile in
                let off = Self.cast * CGFloat(tile.lift - 1) * cell
                let c = centre(tile.cell)
                still(.shadow)
                    .frame(width: f, height: f)
                    .offset(x: c.x - f / 2 + off, y: c.y - f / 2 + off)
                    .opacity(tile.opacity * tile.lift)
            }
            // The highest tiles last, so a lifted tile sits over a flush one.
            ForEach(tiles.filter { $0.opacity > 0 }.sorted { $0.lift < $1.lift }, id: \.cell) { tile in
                let lift = CGFloat(tile.lift)
                let c = centre(tile.cell)
                face(tile, cell: cell)
                    .frame(width: f, height: f)
                    .scaleEffect(1 + Self.grow * lift)
                    .rotationEffect(.degrees(tile.turn))
                    .offset(
                        x: c.x - f / 2 + Self.lean.x * lift * cell,
                        y: c.y - f / 2 + Self.lean.y * lift * cell)
                    .opacity(tile.opacity)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    @ViewBuilder private func still(_ s: EndgameKiln.Still) -> some View {
        if let image = EndgameKiln.all[s] {
            Image(decorative: image, scale: 1).resizable().interpolation(.high)
        } else {
            Color.clear
        }
    }

    @ViewBuilder private func face(_ tile: EndgameTitlesReveal.Tile, cell: CGFloat) -> some View {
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
            if let letter = letters[tile.cell] {
                Text(verbatim: letter)
                    .font(
                        .system(
                            size: GridModule.glyphFontSize * cell / GridModule.unit
                                * (letter.count > 1 ? 0.6 : 1),
                            weight: Font.Weight(cssAxis: ground.glyphWeight))
                    )
                    .foregroundStyle(Self.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
                    .frame(width: side * 0.9)
                    .offset(y: cell * 0.03)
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
            for (band, c) in zip(EndgameTitlesReveal.bands(colors.count), colors) {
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

/// Whether the board shows the finished room at rest (no play, no word open), where the earned
/// squares stand glazed. Each form reports it.
struct EndgameBoardAtRestKey: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}
