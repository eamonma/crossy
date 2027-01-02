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
    /// The last letter on the reveal's clock, for the finish's wave; nil for Play again and a
    /// title played alone, whose board is clay or at rest from the start.
    var finishAt: Double? = nil
    /// Every title the room earned, in the order they played: where the animals rest.
    var all: [EndgameTitleSaid] = []
    /// One title's moment from the Marquee, its index in `all`; nil for the whole reveal.
    var alone: Int? = nil
}

/// Rigs only: `-endgameTitlesAt <seconds>` holds the reveal's clock at that second, and
/// `-endgameKilnAt <seconds>` the kiln's, that long after the last letter, for stills.
enum EndgameTitlesRig {
    static var frozenAt: Double? { held("endgameTitlesAt") }
    static var kilnAt: Double? { held("endgameKilnAt") }

    private static func held(_ key: String) -> Double? {
        #if DEBUG
            let d = UserDefaults.standard
            return d.object(forKey: key) != nil ? d.double(forKey: key) : nil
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
    /// A person's glaze: their colour, the amber guard applied.
    var glazeColor: (String) -> CrossyDesign.RGBColor {
        let people = model.people
        return { KilnColor.guarded(people.color($0)) }
    }

    /// The coats the stage's waves need: each title's people, and each solver's thin glaze.
    @MainActor var warm: [[CrossyDesign.RGBColor]] {
        let titles = (run.all.isEmpty ? run.said : run.all).map(\.title.userIds).filter { !$0.isEmpty }
        let solvers = Set(model.owners.values).sorted().map { [KilnColor.thinned(glazeColor($0))] }
        return [[KilnColor.clear]] + solvers + titles.map { $0.map(glazeColor) }
    }

    /// The kiln board on this frame: its tiles, its light, and the animals.
    @MainActor var kilnScene: EndgameKilnScene {
        let board = EndgameFiring.Board(frame.puzzle)
        let all = run.all.isEmpty ? run.said : run.all
        let resting = EndgameAnimals.resting(all, board: board)
        let light = EndgameFiring.veil(seq: seq, pos: pos, t: t, reduced: reduced)
        var animals: [EndgameAnimalDraw] = []
        let staged = stageAnimal()
        if let staged { animals.append(staged.draw) }
        if let alone = run.alone {
            // One title's moment: the board at rest, its squares lifted out and its animal thrown
            // again, every other animal standing where it rests.
            let rest = EndgameFiring.glazes(all)
            var tiles: [EndgameFiring.Tile] = []
            var lifted: Set<Int> = []
            var up: [EndgameFiring.Tile] = []
            if pos.phase == .card, let card = pos.card, let deed = card.step(.deed), t >= deed.start {
                lifted = Set(card.cells)
                let out = EndgameAnimals.tileOut(card, t: t, reduced: reduced)
                up = EndgameTitlesReveal.tiles(seq: seq, pos: pos, t: t, reduced: reduced).map { tile in
                    let k = tile.cell == out.cell ? out.amount : 1
                    return EndgameFiring.Tile(
                        cell: tile.cell, opacity: tile.opacity * k, lift: tile.lift,
                        glaze: k < 1 ? 0 : tile.glaze, coat: tile.who.isEmpty ? nil : .people(tile.who),
                        turn: tile.turn)
                }
            }
            for (cell, who) in rest.sorted(by: { $0.key < $1.key }) where !lifted.contains(cell) {
                tiles.append(.init(cell: cell, opacity: 1, lift: 0, glaze: 1, coat: .people(who), turn: 0))
            }
            for r in resting {
                var opacity = 1.0
                if r.index == alone, pos.phase != .rest { opacity = 1 - (staged?.pose.opacity ?? 0) }
                if r.index == alone, pos.phase == .card, staged == nil, pos.card?.step(.deed).map({ t >= $0.start }) == true {
                    opacity = 0
                }
                animals.append(r.draw(opacity: opacity))
            }
            return EndgameKilnScene(
                tiles: tiles + up.sorted { $0.lift < $1.lift }, light: light, animals: animals)
        }
        let tiles = EndgameFiring.staging(
            board: board, seq: seq, pos: pos, t: t, finishAt: run.finishAt, owner: model.owners,
            reduced: reduced)
        var wave: String? = pos.phase == .card || pos.phase == .gap ? "titles" : nil
        // Under the closing line each animal comes to rest as the wave passes its spot.
        if let closing = seq.cards.first(where: { $0.kind == .closing }),
            t >= closing.start + EndgameFiring.closingAfter || pos.phase == .rest
        {
            let since = t - closing.start - EndgameFiring.closingAfter
            if since >= 0, since < EndgameFiring.firedLength(EndgameFiring.spread * EndgameFiring.closingSpread) {
                wave = "closing"
            }
            for r in resting {
                let opacity =
                    pos.phase == .rest
                    ? 1
                    : EndgameAnimals.arriving(
                        r.spot, board: board, since: since,
                        spread: EndgameFiring.spread * EndgameFiring.closingSpread, reduced: reduced)
                animals.append(r.draw(opacity: opacity))
            }
        }
        return EndgameKilnScene(tiles: tiles, light: light, animals: animals, wave: wave)
    }

    /// The card's animal on the board, while it is thrown and glazed; nil for a title with no
    /// squares, whose animal is in the band.
    private func stageAnimal() -> (draw: EndgameAnimalDraw, pose: EndgameAnimals.Pose)? {
        guard pos.phase == .card || pos.phase == .gap, let card = pos.card,
            let pose = EndgameAnimals.onStage(card, pos: pos, t: t, reduced: reduced), let cell = pose.cell
        else { return nil }
        return (
            EndgameAnimalDraw(
                kind: pose.kind, place: .cell(cell), glaze: pose.glaze, frame: pose.frame,
                shadow: pose.shadow, opacity: pose.opacity, sx: pose.sx, sy: pose.sy),
            pose
        )
    }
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
    /// The band's height as laid out: the title, the deed and the names, however many lines.
    @State private var bandHeight: CGFloat = 0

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
        // Under the board, unless the names stack past the page's foot: then the band rises over
        // the veiled board until it fits.
        let column = self.column
        let bandTop = EndgameTitlesBand.top(
            under: ctx.page.frame.minY + (isBeside ? ctx.page.frame.height * 0.3 : 26), height: bandHeight,
            floor: ctx.page.frame.maxY - ctx.page.safeBottom - EndgameTitlesBand.foot,
            ceiling: viewport.minY + EndgameTitlesBand.foot)

        ZStack(alignment: .topLeading) {
            // The page under the board, cleared for the band.
            ctx.canvas
                .frame(width: column.width, height: max(0, H - ctx.page.frame.minY))
                .offset(x: column.minX, y: ctx.page.frame.minY)
                .opacity(cover)

            MineWash(ctx: ctx)

            // The finished board as kiln tiles (fired late): clay until each title's name glazes its
            // squares, the rest fired under the closing line, then the flat mosaic under them.
            ZStack(alignment: .topLeading) {
                EndgameMosaicBoard(
                    model: ctx.model, ground: ctx.ground,
                    viewport: CGRect(origin: .zero, size: viewport.size), occlusion: ctx.frame.occlusion)
                EndgameKilnCanvas(
                    scene: ctx.kilnScene, frame: ctx.frame, letters: ctx.model.letters,
                    ground: ctx.ground, colorOf: ctx.glazeColor, warm: ctx.warm)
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

    /// A wide window's page is beside the board, and the band is in it.
    private var isBeside: Bool { ctx.page.isBeside(ctx.frame.viewport) }
    private var column: CGRect { isBeside ? ctx.page.frame : CGRect(origin: .zero, size: ctx.size) }
    /// What the big title is set across, and its middle: the board, where the band is beside it.
    private var stage: (width: CGFloat, midX: CGFloat) {
        let viewport = ctx.frame.viewport
        return isBeside ? (viewport.width, viewport.midX) : (ctx.size.width, ctx.size.width / 2)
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
        let column = self.column
        let lines = ctx.lines
        VStack(spacing: 12) {
            if let title = card.title {
                if card.kind == .reveal {
                    arriving(title, pose: pose, bandTop: top, boardCentre: boardCentre)
                        .overlay(alignment: .leading) { spareTile(card) }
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
        .frame(width: column.width - 40)
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { bandHeight = $0 }
        .offset(x: column.minX + 20, y: top)
    }

    static func titleFont(_ size: CGFloat) -> Font { .system(size: size, weight: .semibold) }

    /// A title with no squares brings its own spare tile to the band, beside its name, and its
    /// animal is thrown from that.
    @ViewBuilder private func spareTile(_ card: EndgameTitlesReveal.Card) -> some View {
        if card.cells.isEmpty, card.titleKind.flatMap({ EndgameAnimals.kinds[$0] }) != nil {
            let side = max(34, min(52, GridModule.unit * ctx.frame.camera.scale))
            EndgameSpareTile(
                card: card, pos: ctx.pos, t: ctx.t, reduced: ctx.reduced, side: side)
            .offset(x: -side * EndgameAnimals.frame * 0.9, y: -side * 0.4)
        }
    }

    /// The title, laid out in the band; the big pose is the same text moved and scaled.
    @ViewBuilder
    private func arriving(
        _ title: String, pose: EndgameTitlesReveal.Pose, bandTop: CGFloat, boardCentre: CGFloat
    ) -> some View {
        let W = stage.width
        let H = ctx.size.height
        let opacity = ctx.lines.title
        let k =
            titleSize.width > 0
            ? min(Self.bigFont / Self.bandFont, (W - 2 * Self.margin) / titleSize.width)
            : Self.bigFont / Self.bandFont
        // From the band's place to the board's centre.
        let dx = stage.midX - column.midX
        let dy = boardCentre - (bandTop + titleSize.height / 2)
        let text = Text(verbatim: title).font(Self.titleFont(Self.bandFont))
            .tracking(EndgameType.tracking(Self.bandFont))
            .multilineTextAlignment(.center)
        if ctx.reduced, pose.cross > 0, pose.cross < 1 {
            ZStack {
                text.opacity(opacity * pose.cross)
                text.scaleEffect(k).offset(x: dx, y: dy).opacity(opacity * (1 - pose.cross))
            }
            .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
        } else {
            let b = ctx.reduced ? (pose.cross >= 1 ? 0 : 1) : pose.big
            let s = 1 + (k - 1) * CGFloat(b)
            text
                .onGeometryChange(for: CGSize.self) { $0.size } action: { titleSize = $0 }
                .scaleEffect(x: s * pose.sx, y: s * pose.sy)
                .offset(x: dx * CGFloat(b), y: dy * CGFloat(b) + CGFloat(pose.drop) * H)
                .opacity(opacity * pose.opacity)
        }
    }
}

/// Where the band stands on the stage.
enum EndgameTitlesBand {
    /// The least clear space kept at the page's foot, and over the board's top, in points.
    static let foot: CGFloat = 16

    /// The band's top: `under` the board, unless a band `height` tall would run past `floor`; then
    /// as high as its foot needs, but never over `ceiling`.
    static func top(under: CGFloat, height: CGFloat, floor: CGFloat, ceiling: CGFloat) -> CGFloat {
        max(ceiling, min(under, floor - height))
    }
}

/// The names a card lands on, each in their colour: a row while it fits, else one to a line.
private struct Names: View {
    let ctx: EndgameTitlesContext
    let ids: [String]

    var body: some View {
        // Each name in its own colour, set apart by space alone.
        EndgameNameStack(alignment: .center, spacing: 16, lineSpacing: 2) {
            ForEach(Array(ids.enumerated()), id: \.offset) { _, id in
                Text(verbatim: ctx.name(id)).foregroundStyle(ctx.color(id))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .font(.system(size: EndgameType.sentence, weight: .semibold))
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

/// The finished board at rest: the earned squares glazed, and each title's animal standing on the
/// black square nearest its deed. Untouchable: the board under them takes every touch as ever.
struct EndgameTitlesRest: View {
    let said: [EndgameTitleSaid]
    let model: EndgameModel
    let ground: GridGround
    let frame: EndgameTitlesFrame
    /// One person's squares, lit on the board under this: the other tiles step away with their squares.
    var light: PersonalityLight? = nil
    /// Everyone round the board: the tiles and the animals go with it as it steps back (Around/).
    var around: AroundBoard? = nil

    var body: some View {
        let board = EndgameFiring.Board(frame.puzzle)
        ZStack(alignment: .topLeading) {
            // Keyed on who is lit, so one person's tiles fade into another's as the board under them
            // does.
            canvas(EndgameKilnScene(tiles: Self.tiles(said, light: light)))
                .id(light?.userId)
                .transition(.opacity)
            canvas(EndgameKilnScene(tiles: [], animals: Self.animals(said, board: board)))
        }
        .animation(.easeOut(duration: PersonalityLight.fade), value: light?.userId)
        .modifier(StepsBackWithBoard(around: around, camera: frame.camera, puzzle: frame.puzzle))
        .offset(x: frame.viewport.minX, y: frame.viewport.minY)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func canvas(_ scene: EndgameKilnScene) -> some View {
        let people = model.people
        return EndgameKilnCanvas(
            scene: scene, frame: frame, letters: model.letters, ground: ground,
            colorOf: { KilnColor.guarded(people.color($0)) })
    }

    /// The titles' squares at rest: glazed, flush.
    static func tiles(_ said: [EndgameTitleSaid], light: PersonalityLight?) -> [EndgameFiring.Tile] {
        PersonalityLight.glazes(EndgameFiring.glazes(said), light: light).sorted { $0.key < $1.key }.map {
            .init(cell: $0.key, opacity: 1, lift: 0, glaze: 1, coat: .people($0.value), turn: 0)
        }
    }

    /// Every animal standing, glazed. They stand on black squares, and stay whoever is lit.
    static func animals(_ said: [EndgameTitleSaid], board: EndgameFiring.Board) -> [EndgameAnimalDraw] {
        EndgameAnimals.resting(said, board: board).map { $0.draw(opacity: 1) }
    }
}

/// Fired late on a board this phone does not stage (EndgameFiring.quiet): from the finish the board
/// in bisque, and once it fires (a quiet phone's reveal at rest, or nothing to say) the rest glazes
/// in one wave and lets go to the flat mosaic, the titles' squares glazed and the animals coming to
/// rest as it passes. Holds still, its clock paused, while the bisque waits.
struct EndgameKilnFinish: View {
    let frame: EndgameTitlesFrame
    let letters: [Int: String]
    let ground: GridGround
    /// The last letter, on the reference clock.
    let finishAt: Double
    /// When it fires, seconds after the last letter; nil while it waits.
    let fireAt: Double?
    /// The endgame has decided whether the reveal plays here.
    let decided: Bool
    let glazes: [Int: [String]]
    let resting: [EndgameAnimals.Resting]
    let owners: [Int: String]
    let colorOf: (String) -> CrossyDesign.RGBColor
    let reduced: Bool
    /// Rigs only: hold the clock this long after the last letter.
    var frozenAt: Double? = nil
    /// Crosstopher's square is his own while he is up, and is as the other black squares are once he settles.
    var wake: FinishWakeModel? = nil
    /// Titles that never arrive: it fires anyway this long after the last letter.
    let fallback: (Double) -> Void
    let over: () -> Void

    /// The coats its fired wave needs: each solver's thin glaze, and each title's.
    private var warm: [[CrossyDesign.RGBColor]] {
        guard fireAt != nil || decided else { return [] }
        let solvers = Set(owners.values).sorted().map { [KilnColor.thinned(colorOf($0))] }
        let titles = Set(glazes.values).sorted { $0.joined() < $1.joined() }.map { $0.map(colorOf) }
        return [[KilnColor.clear]] + solvers + titles
    }

    /// When the board fires with nothing decided: a beat after the first title would have landed.
    static let fallbackAt = EndgameTitlesReveal.Timing.afterFinish + 2

    @State private var still = false

    var body: some View {
        let board = EndgameFiring.Board(frame.puzzle)
        let frame = self.frame
        let waits = still && fireAt == nil && decided && wake?.onThePage == nil
        TimelineView(.animation(minimumInterval: nil, paused: frozenAt != nil || waits)) {
            context in
            let since = frozenAt ?? (context.date.timeIntervalSinceReferenceDate - finishAt)
            let his = wake?.square(at: context.date.timeIntervalSinceReferenceDate)
            let tiles = EndgameFiring.quiet(
                board: board, since: since, fireAt: fireAt, glazes: glazes, owner: owners, reduced: reduced
            ).filter { $0.cell != his }
            let animals: [EndgameAnimalDraw] =
                fireAt.map { f in
                    let at = EndgameFiring.fireTime(f)
                    return resting.map {
                        $0.draw(
                            opacity: since < at
                                ? 0
                                : EndgameAnimals.arriving(
                                    $0.spot, board: board, since: since - at, spread: EndgameFiring.spread,
                                    reduced: reduced))
                    }
                } ?? []
            let wave: String? =
                EndgameFiring.finishing(since: since)
                ? "finish" : fireAt.map { since >= EndgameFiring.fireTime($0) } == true ? "fired" : nil
            EndgameKilnCanvas(
                scene: EndgameKilnScene(tiles: tiles, animals: animals, wave: wave), frame: frame,
                letters: letters, ground: ground, colorOf: colorOf, warm: warm
            )
            .offset(x: frame.viewport.minX, y: frame.viewport.minY)
            .onChange(of: EndgameFiring.over(since: since, fireAt: fireAt, spread: EndgameFiring.spread), initial: true) {
                _, done in
                if done {
                    KilnProbe.shared.flush()
                    over()
                }
            }
            .onChange(of: since >= Self.fallbackAt, initial: true) { _, late in
                if late { fallback(Self.fallbackAt) }
            }
            .onChange(of: EndgameFiring.finishing(since: since), initial: true) { _, moving in still = !moving }
        }
    }
}

/// The finished board as the room's own: each square in its solver's colour, the flat mosaic the
/// kiln lets go to.
struct EndgameMosaicBoard: View {
    let model: EndgameModel
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion

    var body: some View {
        let shown = model.finishedPaints
        StageBoard(
            puzzle: model.puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
            snapshot: StageSnapshot(
                shown: shown, previous: shown,
                changedAt: Array(repeating: -.infinity, count: shown.count), flashes: [:], lit: [],
                litBefore: [], litChangedAt: -.infinity, strong: false, dots: [], now: 0),
            label: Copy.solve.grid.name(cols: model.puzzle.cols, rows: model.puzzle.rows)
        )
        .offset(x: viewport.minX, y: viewport.minY)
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

/// The tile's geometry, as the render's: what EndgameKilnCanvas lays each still out by.
enum EndgameGlazeTiles {
    /// Half a tile's side and its corner, in squares.
    static let half: CGFloat = 0.47
    static let corner: CGFloat = 0.11
    /// The render's frame: 1.6 squares across, centred on the tile.
    static let span: CGFloat = 1.6
    /// Up, a tile grows toward the eye and leans away from the key, at the upper left.
    static let grow: CGFloat = 0.12
    static let lean = (x: CGFloat(-0.03), y: CGFloat(-0.06))
    /// Its shadow lies this far down and right of a tile that is all the way up.
    static let cast: CGFloat = 0.13
}

/// Whether the board shows the finished room at rest (no play, no word open), where the earned
/// squares stand glazed. Each form reports it.
struct EndgameBoardAtRestKey: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}
