// PROTOTYPE, debug builds only. The titles reveal's Anvil on a phone, drawn from Anvil's clock. The
// timing and the motion are the web prototype's node 1b.1; the type and materials are Android's own:
// the system sans, the room's ground, tonal surfaces for the chrome. The twin of the iOS lab's
// TitlesAnvilStage.swift.
//
// A staging phone (remotely, later alone, solo): the board large, the title landing big over it,
// holding, then settling into the band under the board as the deed's squares replay; the beat; the
// name on the squares in the person's colour, and the owner's own screen washed in it. A phone in a
// room with a TV stays quiet while the TV stages: the board dim, a line saying the titles are on the
// TV, the owner's buzz in the beat and their colour at their name.
//
// Glaze (the default, approved): the deed's squares lift as bisque porcelain tiles, hang through the
// beat, glaze in the person's colour at the name and drop back flush (Glaze, GlazeTiles).
//
// Only transform and opacity move (graphicsLayer). The band's title is laid out once; the big pose
// is that same text translated and scaled. Under Reduce Motion the big title is drawn still and
// crossfades into the band: no drop, no overshoot, no flinch.

package crossy.app.titles

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

private val GOLD = Color(0xFFD9A43A)

/** What every part of a phone's reveal reads at a moment. */
class AnvilCtx(
    val room: TitledRoom,
    val seq: Anvil.Sequence,
    val t: Double,
    val view: Anvil.ScreenView,
    val p: Palette,
    val reduced: Boolean,
    val faces: Boolean,
    val viewer: String,
    val w: Dp,
    val h: Dp,
    /** The deed's squares: Glaze's porcelain tiles (approved, so the default) or Anvil's flat light. */
    val tiles: Anvil.Tiles = Anvil.Tiles.GLAZE,
) {
    val pos get() = view.pos
    val lines = Anvil.lines(seq, view.pos, t, reduced)
    fun color(id: String?): Color = id?.let { room.person(it) }?.let { p.of(it) } ?: p.ink.copy(alpha = 0.5f)
    fun name(id: String) = room.person(id)?.name ?: id

    /** Glaze's tiles now, or none under Anvil's flat light. */
    val glazeTiles: List<Glaze.Tile> get() =
        if (tiles == Anvil.Tiles.GLAZE) Glaze.tiles(seq, pos, t, reduced) else emptyList()

    /** The finish's board sits lower and rises to the stage while the room waits for the first title. */
    val toStage: Double get() {
        val at = Anvil.FINALE + 0.2
        return if (reduced) (if (t >= at) 1.0 else 0.0) else Anvil.easeInOut((t - at) / 0.9)
    }
    val toRest: Double get() =
        if (pos.phase != Anvil.Phase.REST) 0.0 else if (reduced) 1.0 else Anvil.easeInOut(pos.since / 0.9)
}

@Composable
fun AnvilStage(
    room: TitledRoom,
    scene: Anvil.Scene,
    viewer: String,
    p: Palette,
    reduced: Boolean,
    faces: Boolean,
    frozenAt: Double?,
    delay: Double = 0.0,
    tiles: Anvil.Tiles = Anvil.Tiles.GLAZE,
) {
    val seq = remember(room, scene) { Anvil.sequence(room, scene.beat) }
    var wall by remember { mutableDoubleStateOf(frozenAt ?: 0.0) }
    var shift by remember { mutableDoubleStateOf(0.0) }
    var begin by remember { mutableLongStateOf(0L) }
    LaunchedEffect(frozenAt) {
        if (frozenAt != null) return@LaunchedEffect
        begin = withFrameNanos { it }
        while (true) withFrameNanos { wall = max(0.0, (it - begin) / 1e9 - delay) }
    }
    val t = if (frozenAt != null) frozenAt else wall + shift
    val view = Anvil.view(scene, seq, t, viewer)
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(view.buzz) { if (view.buzz) haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val ctx = AnvilCtx(room, seq, t, view, p, reduced, faces, viewer, maxWidth, maxHeight, tiles)
        if (scene.quiet) AnvilQuiet(ctx) else AnvilSpotlight(ctx)
        AnvilChrome(ctx, quiet = scene.quiet) { shift += Anvil.next(seq, t) - t }
    }
}

// The board

@Composable
fun AnvilBoard(room: TitledRoom, p: Palette, light: (Int) -> Anvil.Light, modifier: Modifier = Modifier, outlines: List<Pair<List<Int>, Color>> = emptyList()) {
    val measurer = rememberTextMeasurer()
    Canvas(modifier) {
        val side = min(size.width / room.cols, size.height / room.rows)
        val w = side * room.cols
        val h = side * room.rows
        val ox = (size.width - w) / 2
        val oy = (size.height - h) / 2
        fun tl(cell: Int) = Offset(ox + (cell % room.cols) * side, oy + (cell / room.cols) * side)
        val inset = 0.75f
        val cs = Size(side - 2 * inset, side - 2 * inset)
        drawRect(p.line, Offset(ox, oy), Size(w, h))
        for (cell in 0 until room.rows * room.cols) {
            val o = tl(cell) + Offset(inset, inset)
            if (room.isBlock(cell)) { drawRect(p.block, o, cs); continue }
            val l = light(cell)
            drawRect(p.cell, o, cs)
            if (l.gold > 0) drawRect(GOLD.copy(alpha = l.gold.toFloat()), o, cs)
            if (l.lit > 0) drawRect(p.ink.copy(alpha = l.lit.toFloat()), o, cs)
            val who = l.who?.let { room.person(it) }
            if (l.tint > 0 && who != null) drawRect(p.of(who).copy(alpha = l.tint.toFloat()), o, cs)
            val ch = room.letters.getOrNull(cell)
            if (l.letter && ch != null && side > 14) {
                // The letter turns to the ground's colour as its square fills with ink or a colour.
                val flip = max(l.lit, min(1.0, max(0.0, (l.tint - 0.6) / 0.35))).toFloat()
                val size = (side * 0.52f / density).sp
                for ((c, a) in listOf(p.ink to 1 - flip, p.canvas to flip)) {
                    if (a <= 0f) continue
                    val m = measurer.measure(ch.toString(), TextStyle(color = c.copy(alpha = a), fontSize = size, fontWeight = FontWeight.SemiBold))
                    drawText(m, topLeft = Offset(tl(cell).x + (side - m.size.width) / 2, tl(cell).y + (side - m.size.height) / 2))
                }
            }
            if (l.veil > 0) drawRect(p.canvas.copy(alpha = l.veil.toFloat()), tl(cell), Size(side, side))
        }
        for ((cells, color) in outlines) {
            val set = cells.toSet()
            val sw = max(3f, side * 0.08f)
            for (cell in cells) {
                val o = tl(cell)
                val c = cell % room.cols
                if (cell - room.cols !in set) drawLine(color, o, Offset(o.x + side, o.y), sw)
                if (cell + room.cols !in set) drawLine(color, Offset(o.x, o.y + side), Offset(o.x + side, o.y + side), sw)
                if (c == 0 || cell - 1 !in set) drawLine(color, o, Offset(o.x, o.y + side), sw)
                if (c == room.cols - 1 || cell + 1 !in set) drawLine(color, Offset(o.x + side, o.y), Offset(o.x + side, o.y + side), sw)
            }
        }
    }
}

// Spotlight, with the title landing as an anvil

private const val BAND_FONT = 30f
private const val BIG_FONT = 58f
private val TITLE = TextStyle(fontSize = BAND_FONT.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp, lineHeight = 34.sp, textAlign = TextAlign.Center)

@Composable
fun AnvilSpotlight(ctx: AnvilCtx) {
    val density = LocalDensity.current
    val side = ctx.w - 24.dp
    val boardH = side * (ctx.room.rows.toFloat() / ctx.room.cols)
    val boardTop = 58.dp
    val bandTop = boardTop + boardH + 22.dp
    val pos = ctx.pos
    val card = pos.card
    val reveal = card?.takeIf { it.kind == Anvil.CardKind.REVEAL }
    val pose = reveal?.step(Anvil.Step.TITLE)?.let { title ->
        Anvil.pose(ctx.t - reveal.start, title.start - reveal.start, Anvil.settleAt(reveal, ctx.seq.solo), ctx.reduced)
    } ?: Anvil.Pose.BAND
    val bigNow = if (reveal == null) 0.0 else if (ctx.reduced) 1 - pose.cross else pose.big
    val heightPx = with(density) { ctx.h.toPx() }
    val leadPx = with(density) { 64.dp.toPx() } * (1 - ctx.toStage).toFloat()
    val flinchPx = (pose.flinch * heightPx).toFloat()
    val restScale = (1 - 0.22 * ctx.toRest).toFloat()

    Box(Modifier.fillMaxSize()) {
        MineWash(ctx)
        Box(
            Modifier.offset(x = 12.dp, y = boardTop).size(side, boardH).graphicsLayer {
                translationY = leadPx + flinchPx
                scaleX = restScale
                scaleY = restScale
                transformOrigin = TransformOrigin(0.5f, 0f)
            },
        ) {
            // Under Glaze the earned squares are glazed tiles: the glaze is their outline.
            val outlines = if (pos.phase == Anvil.Phase.REST && ctx.tiles == Anvil.Tiles.FLAT) ctx.seq.cards.filter { it.kind == Anvil.CardKind.REVEAL }
                .map { it.cells to ctx.color(it.userIds.firstOrNull()).copy(alpha = ctx.toRest.toFloat()) } else emptyList()
            AnvilBoard(ctx.room, ctx.p, Anvil.light(ctx.seq, ctx.room, pos, ctx.t, ctx.reduced, 0.84, ctx.tiles), Modifier.fillMaxSize(), outlines)
            GlazeTiles(ctx.glazeTiles, ctx.room, side / ctx.room.cols, { ctx.color(it) }, Modifier.fillMaxSize())
            if (reveal != null && !ctx.seq.solo && reveal.cells.isNotEmpty()) NameTag(ctx, reveal, side / ctx.room.cols)
        }
        if (bigNow > 0) Box(Modifier.fillMaxSize().alpha((0.55 * bigNow * ctx.lines.title).toFloat()).background(ctx.p.canvas))
        if (pos.phase == Anvil.Phase.LEAD) FinishLines(ctx, boardTop - 8.dp)
        if (pos.phase == Anvil.Phase.REST) PlaceList(ctx, boardTop + boardH * restScale + 18.dp)
        if (card != null) Band(ctx, card, pose, bandTop, boardTop + boardH / 2, flinchPx)
        if (ctx.faces) Box(Modifier.fillMaxWidth().offset(y = ctx.h - 150.dp), contentAlignment = Alignment.TopCenter) { FacesStrip(ctx) }
    }
}

@Composable
private fun Band(ctx: AnvilCtx, card: Anvil.Card, pose: Anvil.Pose, top: Dp, boardCentre: Dp, flinchPx: Float) {
    val bandW = ctx.w - 40.dp
    val lines = ctx.lines
    Column(
        Modifier.offset(x = 20.dp, y = top).width(bandW),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (card.kind == Anvil.CardKind.BOWS) {
            Text(Anvil.BOWS_LEAD.uppercase(), Modifier.alpha(lines.title.toFloat()), color = ctx.p.ink.copy(alpha = 0.6f), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.4.sp)
        }
        card.title?.let { title ->
            if (card.kind == Anvil.CardKind.REVEAL) Arriving(ctx, title, pose, bandW, top, boardCentre, flinchPx)
            else Text(title, Modifier.alpha(lines.title.toFloat()), style = TITLE.copy(color = ctx.p.ink))
        }
        val deed = card.deed ?: if (card.kind == Anvil.CardKind.CLOSING) TitleWords.clockDigits(ctx.room.finishSeconds) else null
        deed?.let { Text(it, Modifier.alpha(lines.deed.toFloat()), color = ctx.p.ink.copy(alpha = 0.66f), fontSize = 18.sp, textAlign = TextAlign.Center, lineHeight = 24.sp) }
        if (card.kind == Anvil.CardKind.BOWS || (card.kind == Anvil.CardKind.CLOSING && !ctx.seq.solo)) {
            Names(ctx, card.userIds, 20, Modifier.alpha(lines.name.toFloat()))
        }
    }
}

/** The title, laid out in the band; the big pose is the same text moved and scaled. */
@Composable
private fun Arriving(ctx: AnvilCtx, title: String, pose: Anvil.Pose, bandW: Dp, bandTop: Dp, boardCentre: Dp, flinchPx: Float) {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val layout = remember(title, bandW) {
        measurer.measure(title, TITLE, constraints = Constraints(maxWidth = with(density) { bandW.roundToPx() }))
    }
    val widest = (0 until layout.lineCount).maxOf { layout.getLineRight(it) - layout.getLineLeft(it) }
    val wPx = with(density) { ctx.w.toPx() }
    val k = min(BIG_FONT / BAND_FONT, (wPx - with(density) { 28.dp.toPx() }) / max(1f, widest))
    val textH = layout.size.height.toFloat()
    val dy = with(density) { boardCentre.toPx() - bandTop.toPx() } - textH / 2 + flinchPx
    val heightPx = with(density) { ctx.h.toPx() }
    val opacity = ctx.lines.title.toFloat()
    val color = ctx.p.ink
    if (ctx.reduced && pose.cross > 0 && pose.cross < 1) {
        Box(contentAlignment = Alignment.Center) {
            TitleAt(title, color, k, dy, heightPx, 0.0, opacity * pose.cross.toFloat())
            TitleAt(title, color, k, dy, heightPx, 1.0, opacity * (1 - pose.cross.toFloat()))
        }
    } else {
        val b = if (ctx.reduced) (if (pose.cross >= 1) 0.0 else 1.0) else pose.big
        TitleAt(title, color, k, dy, heightPx, b, opacity * pose.opacity.toFloat(), pose.sx, pose.sy, pose.drop)
    }
}

/** The title at `b` of the way to its big pose (k times the band's size, dy above it), plus the fall. */
@Composable
private fun TitleAt(
    title: String, color: Color, k: Float, dy: Float, heightPx: Float, b: Double, alpha: Float,
    sx: Double = 1.0, sy: Double = 1.0, drop: Double = 0.0,
) = Text(
    title,
    Modifier.graphicsLayer {
        val s = 1 + (k - 1) * b.toFloat()
        translationY = dy * b.toFloat() + (drop * heightPx).toFloat()
        scaleX = s * sx.toFloat()
        scaleY = s * sy.toFloat()
        this.alpha = alpha
    },
    style = TITLE.copy(color = color),
)

/** The name on the squares that earned it: above them, or under them near the top edge. For the
 *  room's moment, the whole cast, in no one colour's ring. */
@Composable
private fun NameTag(ctx: AnvilCtx, card: Anvil.Card, cell: Dp) {
    val named = Anvil.named(card, ctx.room.people.map { it.userId })
    // A whole cast needs a wider line than one or two names.
    val w = if (named.size > 2) 320.dp else 180.dp
    val cols = ctx.room.cols
    val rows = card.cells.map { it / cols }
    val cx = card.cells.map { (it % cols) + 0.5f }.average().toFloat()
    val top = rows.min()
    val below = top < 2.5
    val k = ctx.lines.name.toFloat()
    val boardW = cell * cols
    val x = (cell * cx).coerceIn(w / 2 - 20.dp, boardW - w / 2 + 20.dp)
    val y = if (below) cell * (rows.max() + 1) + 4.dp else cell * top - 40.dp
    Box(Modifier.offset(x = x - w / 2, y = y).width(w), contentAlignment = Alignment.Center) {
        Box(
            Modifier.graphicsLayer { alpha = k; scaleX = 0.92f + 0.08f * k; scaleY = 0.92f + 0.08f * k }
                .shadow(8.dp, CircleShape).clip(CircleShape).background(ctx.p.canvas)
                .border(2.dp, ctx.color(card.userIds.firstOrNull()), CircleShape)
                .padding(horizontal = 14.dp, vertical = 6.dp),
        ) { Names(ctx, named, 18) }
    }
}

@Composable
private fun Names(ctx: AnvilCtx, ids: List<String>, size: Int, modifier: Modifier = Modifier) = Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
    ids.forEachIndexed { i, id ->
        if (i > 0) Text("·", color = ctx.p.ink.copy(alpha = 0.4f), fontSize = size.sp)
        Text(ctx.name(id), color = ctx.color(id), fontSize = size.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

/** This screen's owner, named: the ground takes their colour. */
@Composable
private fun MineWash(ctx: AnvilCtx) {
    if (!ctx.view.mine) return
    val c = ctx.color(ctx.viewer)
    Box(
        Modifier.fillMaxSize().alpha(ctx.lines.name.toFloat())
            .background(Brush.radialGradient(listOf(c.copy(alpha = 0.42f), c.copy(alpha = 0.14f))))
            .border(6.dp, c, RoundedCornerShape(36.dp)),
    )
}

@Composable
private fun FinishLines(ctx: AnvilCtx, y: Dp) = Column(
    Modifier.fillMaxWidth().offset(y = y).alpha(ctx.lines.finish.toFloat()),
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    Text(Copy.completion.solved(if (ctx.seq.solo) "solo" else "together"), color = ctx.p.ink, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    Text(TitleWords.clockDigits(ctx.room.finishSeconds), color = ctx.p.ink.copy(alpha = 0.62f), fontSize = 17.sp, fontWeight = FontWeight.Medium)
}

/** At rest, Place cards: each title under the board, with whom it names, in their colour. */
@Composable
private fun PlaceList(ctx: AnvilCtx, top: Dp) {
    val show = if (ctx.reduced) (if (ctx.pos.since >= 0.5) 1f else 0f) else Anvil.easeOut((ctx.pos.since - 0.5) / 0.6).toFloat()
    Column(
        Modifier.fillMaxWidth().offset(y = top).padding(horizontal = 24.dp).alpha(show),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        ctx.seq.cards.firstOrNull { it.kind == Anvil.CardKind.ROOM }?.title?.let {
            Text(it, color = ctx.p.ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)
        }
        ctx.seq.cards.filter { it.kind == Anvil.CardKind.REVEAL }.forEach { c ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(3.dp).height(15.dp).clip(RoundedCornerShape(1.5.dp)).background(ctx.color(c.userIds.firstOrNull())))
                Spacer(Modifier.width(10.dp))
                Text(c.title.orEmpty(), Modifier.weight(1f), color = ctx.p.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Names(ctx, c.userIds, 14)
            }
        }
    }
}

/** The picker's Faces: dark and equal through every title, one lit only at its name. */
@Composable
private fun FacesStrip(ctx: AnvilCtx) {
    val light = Anvil.faceLight(ctx.seq, ctx.pos, ctx.t, ctx.reduced)
    val ring = if (ctx.pos.step == Anvil.Step.BEAT && ctx.pos.card?.kind == Anvil.CardKind.REVEAL) (if (ctx.reduced) 1.0 else ctx.pos.progress) else 0.0
    val opacity = when (ctx.pos.phase) {
        Anvil.Phase.REST -> 1 - ctx.toRest
        Anvil.Phase.LEAD -> ctx.toStage
        else -> 1.0
    }
    Row(Modifier.alpha(opacity.toFloat()), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        ctx.room.people.forEach { who ->
            val k = light(who.userId).toFloat()
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier.size(42.dp).graphicsLayer { scaleX = 1 + 0.1f * k; scaleY = 1 + 0.1f * k }
                        .clip(CircleShape).background(ctx.p.ink.copy(alpha = 0.12f))
                        .border(2.dp, ctx.p.ink.copy(alpha = (0.35 * ring * (1 - k)).toFloat()), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(Modifier.fillMaxSize().alpha(k).background(ctx.p.of(who)))
                    Text(who.name.take(1), color = if (k > 0.5f) Color.White else ctx.p.ink.copy(alpha = 0.7f), fontSize = 17.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(5.dp))
                Text(who.name, color = if (k > 0) ctx.p.of(who).copy(alpha = 0.4f + 0.6f * k) else ctx.p.ink.copy(alpha = 0.45f), fontSize = 11.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

// The quiet phone, in a room with a TV

@Composable
fun AnvilQuiet(ctx: AnvilCtx) {
    val side = ctx.w - 48.dp
    val boardH = side * (ctx.room.rows.toFloat() / ctx.room.cols)
    val quiet = ctx.pos.phase == Anvil.Phase.CARD || ctx.pos.phase == Anvil.Phase.GAP
    val light: (Int) -> Anvil.Light =
        if (quiet) { _ -> Anvil.Light(veil = 0.45) } else Anvil.light(ctx.seq, ctx.room, ctx.pos, ctx.t, ctx.reduced, 0.45, ctx.tiles)
    val card = ctx.pos.card
    Box(Modifier.fillMaxSize()) {
        MineWash(ctx)
        Box(
            Modifier.offset(x = 24.dp, y = 120.dp).size(side, boardH).graphicsLayer {
                val s = (1 - 0.22 * ctx.toRest).toFloat(); scaleX = s; scaleY = s; transformOrigin = TransformOrigin(0.5f, 0f)
            },
        ) {
            AnvilBoard(ctx.room, ctx.p, light, Modifier.fillMaxSize())
            // The quiet phone leaves the reveal to the TV; at rest it keeps the glazed board too.
            if (ctx.pos.phase == Anvil.Phase.REST) GlazeTiles(ctx.glazeTiles, ctx.room, side / ctx.room.cols, { ctx.color(it) }, Modifier.fillMaxSize())
        }
        if (ctx.pos.phase != Anvil.Phase.REST) {
            Box(Modifier.fillMaxWidth().offset(y = 58.dp), contentAlignment = Alignment.TopCenter) {
                Row(
                    Modifier.clip(CircleShape).background(ctx.p.ink.copy(alpha = 0.08f)).padding(horizontal = 18.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(GOLD))
                    Spacer(Modifier.width(10.dp))
                    Text(ON_TV, color = ctx.p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        if (ctx.view.mine && card != null) {
            Column(
                Modifier.offset(x = 20.dp, y = 120.dp + boardH + 30.dp).width(ctx.w - 40.dp).alpha(ctx.lines.name.toFloat()),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(ctx.name(ctx.viewer), color = ctx.color(ctx.viewer), fontSize = 24.sp, fontWeight = FontWeight.Bold)
                Text(card.title.orEmpty(), style = TITLE.copy(color = ctx.p.ink))
            }
        }
        if (ctx.pos.phase == Anvil.Phase.REST) PlaceList(ctx, 120.dp + boardH * 0.78f + 18.dp)
    }
}

// The chrome: the buzz, the cue, Next

private const val ON_TV = "The titles are on the TV"
private const val BUZZ = "Buzz"
private const val HAPTIC = "stands in for a haptic"
private const val NEXT = "Next"

@Composable
private fun AnvilChrome(ctx: AnvilCtx, quiet: Boolean, next: () -> Unit) = Box(Modifier.fillMaxSize()) {
    val cue = Anvil.cue(ctx.seq, ctx.t, ctx.tiles)
    // Silent: where a sound would play, its cue is named instead.
    Row(
        Modifier.offset(x = 14.dp, y = 10.dp).clip(CircleShape).background(ctx.p.ink.copy(alpha = 0.07f))
            .padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(if (cue == null) ctx.p.ink.copy(alpha = 0.25f) else GOLD))
        Spacer(Modifier.width(7.dp))
        Text(cue ?: Anvil.Cue.SILENT, color = ctx.p.ink.copy(alpha = if (cue == null) 0.45f else 0.9f), fontSize = 12.sp, fontFamily = FontFamily.Monospace)
    }
    if (ctx.view.buzz) {
        val pulse = if (ctx.reduced) 1f else (0.75 + 0.25 * abs(sin(ctx.t * 22))).toFloat()
        // On the quiet phone it sits under the board, where the owner's name will land.
        val under = 144.dp + (ctx.w - 48.dp) * (ctx.room.rows.toFloat() / ctx.room.cols)
        Box(Modifier.fillMaxWidth().offset(y = if (quiet) under else 8.dp), contentAlignment = Alignment.TopCenter) {
            Row(
                Modifier.alpha(pulse).clip(CircleShape).background(ctx.p.ink).padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("((·))", color = ctx.p.canvas, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(8.dp))
                Text(BUZZ, color = ctx.p.canvas, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(8.dp))
                Text(HAPTIC, color = ctx.p.canvas.copy(alpha = 0.7f), fontSize = 13.sp)
            }
        }
    }
    if (ctx.pos.phase == Anvil.Phase.CARD || ctx.pos.phase == Anvil.Phase.GAP) {
        Box(Modifier.fillMaxWidth().offset(y = ctx.h - 72.dp), contentAlignment = Alignment.TopCenter) {
            Text(
                NEXT,
                Modifier.clip(CircleShape).background(ctx.p.ink.copy(alpha = 0.09f)).clickable(onClick = next)
                    .padding(horizontal = 26.dp, vertical = 13.dp).wrapContentSize(),
                color = ctx.p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold,
            )
        }
    }
}
