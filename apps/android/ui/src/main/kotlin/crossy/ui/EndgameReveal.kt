// The titles reveal on a phone (design/post-game/ENDGAME.md section 5.9; ENDGAME-SURFACE.md rules 17
// and 19), drawn from :store's Reveal clock over the endgame's board after the last square.
//
// A staging phone (together remotely, solo): the board where it stood, plain and stepped back; the
// title landing big over it, holding, then settling into the band under the board as the deed's
// squares rise as bisque porcelain; the beat; the name on the squares, the tiles glazing in the
// person's colour and dropping back flush, and the owner's own screen washed in it. The log and its
// controls step away while it plays and come back at rest.
//
// A phone in a room with a TV stays quiet while the TV stages (rule 17): its page stays, the board
// plain, and only its owner's buzz in the beat and colour at their name are its own.
//
// It plays only at the finish, and there it is a ceremony (owner ruling 2026-12-19, ENDGAME-SURFACE.md
// 2.8 rule 21): on a stage or a quiet phone, no tap moves it, nothing under it takes a touch or a
// scroll, system back does nothing, and a screen reader hears each title as it lands, until it is
// over. A room opened afterwards plays nothing by itself.
//
// At rest, and on every later visit, the board keeps each earned square glazed ([RestGlaze]).
//
// The porcelain is four stills of one tile rendered in Blender, shared with the web and iOS reveals:
// the bisque, the glazed body's shading, the satin and the shadow. A person's colour is a flat fill
// clipped to the tile, darkened by the shading and lit by the satin laid over it, so no blend mode is
// needed. Only transform and opacity move (graphicsLayer); the board's light is per-square opacity.
// The sound is silent (Reveal.cue keeps its cue points).

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.WireTitles
import crossy.store.endgame.Reveal
import crossy.store.endgame.TitleWords
import kotlin.math.max
import kotlin.math.min

/** What the endgame needs to stage a room's titles. */
class TitlesStaging(
    /** The titles as sent; null for a room without them, or while the picks are on their way. */
    val titles: WireTitles?,
    /** How this phone stages them; null for a room opened after its finish, which plays nothing by
     *  itself and only keeps the resting board's glaze. */
    val scene: Reveal.Scene?,
    /** This phone's owner, for their buzz and their colour. */
    val me: String?,
    /** The solve's length, said in rounded prose under the closing line; null leaves it out. */
    val solveSeconds: Double?,
    /** The finish the ceremony runs from, in wall seconds ([Reveal.finishClock]): a phone whose
     *  ceremony is already over by the time its board settles never starts it. Null skips the check. */
    val finishAt: Double? = null,
    /** The review lab's stills: the reveal held at this second instead of running. */
    val holdAt: Double? = null,
)

/** The reveal's clock and what it plays. */
@Stable
internal class TitlesRevealState(
    val seq: Reveal.Sequence?,
    val scene: Reveal.Scene?,
    val me: String?,
    /** The earned squares, glazed, for the resting board. */
    val rest: List<Reveal.RestTile>,
) {
    var t by mutableDoubleStateOf(0.0)
    var started by mutableStateOf(false)
    var over by mutableStateOf(seq == null)

    /** Playing over the page now. */
    val showing: Boolean get() = seq != null && started && !over

    /** The finish's ceremony holds the room now: nothing under it takes a touch or system back. */
    val holding: Boolean get() = showing && holdAt == null

    /** The review lab's stills hold no room. */
    var holdAt: Double? = null
}

@Composable
internal fun rememberTitlesReveal(staging: TitlesStaging?, members: List<String>, settled: Boolean): TitlesRevealState {
    val said = remember(staging?.titles) { TitleWords.sayAll(staging?.titles, EndgameTitleCatalog) }
    val scene = staging?.scene
    val solveSeconds = staging?.solveSeconds
    val seq = remember(said, scene, members, solveSeconds) {
        if (scene == null) {
            null
        } else {
            val solo = scene == Reveal.Scene.SOLO
            Reveal.sequence(
                said, members, solo, Reveal.BEAT,
                closing = EndgameTitleCatalog.closing(solo),
                closingLine = solveSeconds?.let { TitleWords.duration(it, EndgameTitleCatalog) },
            )
        }
    }
    val state = remember(seq, said) { TitlesRevealState(seq, scene, staging?.me, Reveal.restTiles(said)) }
    val finishAt = rememberUpdatedState(staging?.finishAt)
    val holdAt = staging?.holdAt
    state.holdAt = holdAt
    LaunchedEffect(state, settled, holdAt) {
        val s = state.seq ?: return@LaunchedEffect
        if (!settled) return@LaunchedEffect
        if (holdAt != null) {
            state.t = holdAt
            state.started = true
            state.over = Reveal.done(s, holdAt)
            return@LaunchedEffect
        }
        if (state.over) return@LaunchedEffect
        if (!state.started) {
            // A phone that caught up once the ceremony was over never starts it.
            val finish = finishAt.value
            if (finish != null && Reveal.missed(s, System.currentTimeMillis() / 1000.0 - finish)) {
                state.over = true
                return@LaunchedEffect
            }
            state.started = true
        }
        val begin = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            state.t = (now - begin) / 1e9
            if (Reveal.done(s, state.t)) {
                state.over = true
                break
            }
        }
    }
    return state
}

/** The band's sizes: the title as it sits in the band, and the most it grows to when it lands. */
private const val BAND_FONT = 30f
private const val BIG_FONT = 58f
private val TITLE = TextStyle(fontSize = BAND_FONT.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp, lineHeight = 34.sp, textAlign = TextAlign.Center)
private val DEED = TextStyle(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center)
private val NAMES = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
/** The quiet phone's board steps back this far while the TV stages. */
private const val QUIET_VEIL = 0.35

/**
 * The reveal over the endgame: [frame] places the board and the bay as the endgame does. [owners]
 * says whose each square is, for the closing line's colours; null where it is not known.
 */
@Composable
internal fun TitlesRevealLayer(
    state: TitlesRevealState,
    frame: EndgameFrame,
    width: Dp,
    geometry: GridGeometry,
    ground: GridGround,
    people: EndgamePeople,
    letters: Map<Int, String>,
    reduceMotion: Boolean,
    owners: (Int) -> String?,
) {
    val seq = state.seq ?: return
    val scene = state.scene ?: return
    if (!state.showing) return
    val t = state.t
    val view = Reveal.view(scene, seq, t, state.me)
    val pos = view.pos
    val haptics = LocalHapticFeedback.current
    // The owner's private buzz in the beat of their own title: no colour, nothing anyone else sees.
    LaunchedEffect(view.buzz) { if (view.buzz) haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
    val ctx = RevealCtx(seq, pos, t, reduceMotion, ground, people, view, state.me)
    // The ceremony holds the room: system back does nothing, and no touch reaches what is under it.
    BackHandler(enabled = state.holding) {}
    Box(Modifier.fillMaxSize().then(if (state.holding) Modifier.swallowTouches() else Modifier)) {
        if (scene.quiet) QuietReveal(ctx, state, frame, width, geometry, letters)
        else StagedReveal(ctx, state, frame, width, geometry, letters, owners)
    }
}

/** Every touch here stops here: a tap, a drag or a scroll never reaches what is under it. */
internal fun Modifier.swallowTouches(): Modifier = pointerInput(Unit) {
    awaitPointerEventScope {
        while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
    }
}

/** What every part of the reveal reads at one moment. */
private class RevealCtx(
    val seq: Reveal.Sequence,
    val pos: Reveal.Position,
    val t: Double,
    val reduced: Boolean,
    val ground: GridGround,
    val people: EndgamePeople,
    val view: Reveal.ScreenView,
    /** This phone's owner. */
    val me: String?,
) {
    val lines = Reveal.lines(seq, pos, t, reduced)
    val ink: Color = ground.tokens.ink.toColor()
    val canvas: Color = ground.tokens.canvas.toColor()
    fun color(id: String?): Color = people.colorOf(id).toColor()
    fun name(id: String): String = people.nameOf(id) ?: crossy.ui.copy.Copy.analysis.unknownSolver
}

@Composable
private fun StagedReveal(
    ctx: RevealCtx,
    state: TitlesRevealState,
    frame: EndgameFrame,
    width: Dp,
    geometry: GridGeometry,
    letters: Map<Int, String>,
    owners: (Int) -> String?,
) {
    val density = LocalDensity.current
    val seq = ctx.seq
    val pos = ctx.pos
    val card = pos.card
    val cover = Reveal.cover(state.scene!!, seq, ctx.t, ctx.reduced).toFloat()
    val title = card?.takeIf { it.kind == Reveal.CardKind.TITLE }
    val pose = title?.step(Reveal.Step.TITLE)?.let { step ->
        Reveal.pose(ctx.t - title.start, step.start - title.start, Reveal.settleAt(title, seq.solo), ctx.reduced)
    } ?: Reveal.Pose.BAND
    val bigNow = if (title == null) 0.0 else if (ctx.reduced) 1 - pose.cross else pose.big
    val heightPx = with(density) { (frame.bayY + frame.bayH).toPx() }
    val flinchPx = (pose.flinch * heightPx).toFloat()
    val cell = frame.boardW / geometry.cols

    Box(Modifier.fillMaxSize()) {
        // The log steps away under the band while the titles play.
        Box(
            Modifier.offset(y = frame.bayY - 4.dp).size(width, frame.bayH + 4.dp)
                .graphicsLayer { alpha = cover }.background(ctx.canvas),
        )
        MineWash(ctx)
        // The endgame's own board steps out under the stage's, so the flinch never shows it.
        Box(
            Modifier.offset(frame.boardX - 2.dp, frame.boardY - 2.dp).size(frame.boardW + 4.dp, frame.boardH + 4.dp)
                .graphicsLayer { alpha = cover }.background(ctx.canvas),
        )
        Box(
            Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH)
                .graphicsLayer { alpha = cover; translationY = flinchPx },
        ) {
            PlainBoard(geometry, ctx, letters, Modifier.fillMaxSize())
            BoardLight(geometry, ctx, Reveal.light(seq, pos, ctx.t, ctx.reduced, owners), Modifier.fillMaxSize())
        }
        // The tiles keep their own light: at rest they stay as the board under them comes back.
        Box(
            Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH)
                .graphicsLayer { translationY = flinchPx },
        ) {
            GlazeTiles(Reveal.tiles(seq, pos, ctx.t, ctx.reduced), geometry, cell, letters, ctx::color, Modifier.fillMaxSize())
            val tag = title?.let { Reveal.nameTag(it.cells, geometry.cols, geometry.rows) }
            if (title != null && !seq.solo && tag != null) NameTag(ctx, title, tag, geometry, cell)
        }
        // The room steps back further while the title stands big.
        if (bigNow > 0) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = (0.55 * bigNow * ctx.lines.title).toFloat() }.background(ctx.canvas))
        }
        if (card != null) Band(ctx, card, pose, width, frame, geometry, flinchPx)
    }
}

/** The quiet phone in a room with a TV: its page stays, the board plain and stepped back a little; its
 *  owner's colour and their title at their name. */
@Composable
private fun QuietReveal(
    ctx: RevealCtx,
    state: TitlesRevealState,
    frame: EndgameFrame,
    width: Dp,
    geometry: GridGeometry,
    letters: Map<Int, String>,
) {
    val seq = ctx.seq
    val pos = ctx.pos
    val on = when (pos.phase) {
        Reveal.Phase.LEAD -> if (ctx.reduced) 1.0 else Reveal.easeInOut(pos.progress)
        Reveal.Phase.REST -> if (ctx.reduced) 0.0 else 1 - Reveal.easeInOut(pos.since / Reveal.REST_IN)
        else -> 1.0
    }.toFloat()
    val cell = frame.boardW / geometry.cols
    Box(Modifier.fillMaxSize()) {
        MineWash(ctx)
        Box(Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH).graphicsLayer { alpha = on }) {
            PlainBoard(geometry, ctx, letters, Modifier.fillMaxSize())
            BoardLight(geometry, ctx, { Reveal.Light(veil = QUIET_VEIL) }, Modifier.fillMaxSize())
        }
        if (pos.phase == Reveal.Phase.REST) {
            Box(Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH)) {
                GlazeTiles(Reveal.tiles(seq, pos, ctx.t, ctx.reduced), geometry, cell, letters, ctx::color, Modifier.fillMaxSize())
            }
        }
        val card = pos.card
        val me = state.me
        // A screen reader hears each title as it lands, here as on the TV.
        if (card != null) {
            val lines = ctx.lines
            val who = if (card.kind == Reveal.CardKind.CLOSING) card.userIds else Reveal.named(card, seq.members)
            val spoken = buildList {
                if (lines.title > 0.5) add(card.title)
                if (lines.deed > 0.5) card.deed?.let(::add)
                if (lines.name > 0.5) addAll(who.map(ctx::name))
            }.joinToString(" ")
            Box(
                Modifier.size(1.dp).semantics {
                    liveRegion = LiveRegionMode.Polite
                    contentDescription = spoken
                },
            )
        }
        if (ctx.view.mine && card != null && me != null) {
            val k = ctx.lines.name.toFloat()
            Column(
                Modifier.offset(y = frame.bayY).width(width).graphicsLayer { alpha = k }
                    .background(ctx.canvas.copy(alpha = 0.92f)).padding(horizontal = 20.dp, vertical = 18.dp)
                    .clearAndSetSemantics {},
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(ctx.name(me), style = NAMES.copy(fontSize = 24.sp, fontWeight = FontWeight.Bold), color = ctx.color(me))
                Text(card.title, style = TITLE.copy(color = ctx.ink))
            }
        }
    }
}

/** The band under the board: the title (landing big, then settling here), the deed, and for a card
 *  whose squares cannot carry it, the names. */
@Composable
private fun Band(
    ctx: RevealCtx, card: Reveal.Card, pose: Reveal.Pose, width: Dp, frame: EndgameFrame, geometry: GridGeometry, flinchPx: Float,
) {
    val bandW = width - 40.dp
    val top = frame.bayY + 18.dp
    val boardCentre = frame.boardY + frame.boardH / 2
    val lines = ctx.lines
    val named = card.kind == Reveal.CardKind.CLOSING ||
        (!ctx.seq.solo && Reveal.nameTag(card.cells, geometry.cols, geometry.rows) == null)
    val who = if (card.kind == Reveal.CardKind.CLOSING) card.userIds else Reveal.named(card, ctx.seq.members)
    // What a screen reader hears: what the band shows now, the name once it has landed.
    val spoken = buildList {
        if (lines.title > 0.5) add(card.title)
        if (lines.deed > 0.5) card.deed?.let(::add)
        if (lines.name > 0.5) addAll(who.map(ctx::name))
    }.joinToString(" ")
    Column(
        Modifier.offset(x = 20.dp, y = top).width(bandW).semantics {
            liveRegion = LiveRegionMode.Polite
            contentDescription = spoken
        },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (card.kind == Reveal.CardKind.TITLE) {
            Arriving(ctx, card.title, pose, bandW, width, top, boardCentre, flinchPx)
        } else {
            Text(card.title, Modifier.graphicsLayer { alpha = lines.title.toFloat() }.clearAndSetSemantics {}, style = TITLE.copy(color = ctx.ink))
        }
        card.deed?.let {
            Text(
                it,
                Modifier.graphicsLayer { alpha = lines.deed.toFloat() }.clearAndSetSemantics {},
                style = DEED.copy(color = ctx.ink.copy(alpha = 0.7f)),
            )
        }
        if (named) Names(ctx, who, Modifier.graphicsLayer { alpha = lines.name.toFloat() }.clearAndSetSemantics {})
    }
}

/** The title, laid out in the band; the big pose is the same text moved and scaled. */
@Composable
private fun Arriving(ctx: RevealCtx, title: String, pose: Reveal.Pose, bandW: Dp, width: Dp, bandTop: Dp, boardCentre: Dp, flinchPx: Float) {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val layout = remember(title, bandW, density) {
        measurer.measure(title, TITLE, constraints = Constraints(maxWidth = with(density) { bandW.roundToPx() }))
    }
    val widest = (0 until layout.lineCount).maxOf { layout.getLineRight(it) - layout.getLineLeft(it) }
    val k = min(BIG_FONT / BAND_FONT, (with(density) { (width - 28.dp).toPx() }) / max(1f, widest))
    val dy = with(density) { boardCentre.toPx() - bandTop.toPx() } - layout.size.height / 2f + flinchPx
    val heightPx = with(density) { (boardCentre * 2).toPx() }
    val opacity = ctx.lines.title.toFloat()
    val modifier = Modifier.clearAndSetSemantics {}
    if (ctx.reduced && pose.cross > 0 && pose.cross < 1) {
        Box(modifier, contentAlignment = Alignment.Center) {
            TitleAt(title, ctx.ink, k, dy, heightPx, 0.0, opacity * pose.cross.toFloat())
            TitleAt(title, ctx.ink, k, dy, heightPx, 1.0, opacity * (1 - pose.cross.toFloat()))
        }
    } else {
        val b = if (ctx.reduced) (if (pose.cross >= 1) 0.0 else 1.0) else pose.big
        Box(modifier) { TitleAt(title, ctx.ink, k, dy, heightPx, b, opacity * pose.opacity.toFloat(), pose.sx, pose.sy, pose.drop) }
    }
}

/** The title [b] of the way to its big pose ([k] times the band's size, [dy] from it), plus the fall. */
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

/** Names in their colours, each after its dot. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Names(ctx: RevealCtx, ids: List<String>, modifier: Modifier = Modifier, style: TextStyle = NAMES) = FlowRow(
    modifier,
    horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally),
    verticalArrangement = Arrangement.spacedBy(4.dp),
) {
    for (id in ids) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(ctx.color(id)))
            Spacer(Modifier.width(6.dp))
            Text(ctx.name(id), style = style, color = ctx.color(id), maxLines = 1)
        }
    }
}

/** The name on the squares that earned it: above them, or under them near the top edge
 *  ([Reveal.nameTag]). For a room's moment, the whole cast, in no one's ring. */
@Composable
private fun NameTag(ctx: RevealCtx, card: Reveal.Card, at: Reveal.NameTag, geometry: GridGeometry, cell: Dp) {
    val k = ctx.lines.name.toFloat()
    if (k <= 0f) return
    val named = Reveal.named(card, ctx.seq.members)
    val boardW = cell * geometry.cols
    val w = min(boardW.value, if (named.size > 2) 320f else 200f).dp
    val x = (cell * at.x.toFloat()).coerceIn(w / 2, boardW - w / 2)
    val y = if (at.below) cell * at.row + 6.dp else cell * at.row - 44.dp
    val ring = if (card.userIds.size == 1) ctx.color(card.userIds[0]) else ctx.ink.copy(alpha = 0.25f)
    Box(Modifier.offset(x = x - w / 2, y = y).width(w).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Box(
            Modifier.graphicsLayer { alpha = k; scaleX = 0.92f + 0.08f * k; scaleY = 0.92f + 0.08f * k }
                .shadow(8.dp, CircleShape).clip(CircleShape).background(ctx.canvas)
                .border(2.dp, ring, CircleShape)
                .padding(horizontal = 14.dp, vertical = 6.dp),
        ) { Names(ctx, named, style = NAMES.copy(fontSize = 17.sp)) }
    }
}

/** This screen's owner, named: the ground takes their colour. */
@Composable
private fun MineWash(ctx: RevealCtx) {
    val me = ctx.me
    if (!ctx.view.mine || me == null) return
    val c = ctx.color(me)
    Box(
        Modifier.fillMaxSize().graphicsLayer { alpha = ctx.lines.name.toFloat() }
            .background(Brush.radialGradient(listOf(c.copy(alpha = 0.36f), c.copy(alpha = 0.1f)))),
    )
}

/** The board as it stands, in ink alone: no one's colour on it. */
@Composable
private fun PlainBoard(geometry: GridGeometry, ctx: RevealCtx, letters: Map<Int, String>, modifier: Modifier) {
    val stage = remember { StageState(null) }
    EndgameBoard(geometry, ctx.ground, null, stage, ctx.people, modifier, letters = letters)
}

/** Each square's light: the ground's veil stepping it back, a person's colour over it. */
@Composable
private fun BoardLight(geometry: GridGeometry, ctx: RevealCtx, light: (Int) -> Reveal.Light, modifier: Modifier) = Canvas(modifier) {
    val cols = geometry.cols
    val side = size.width / cols
    for (c in 0 until cols * geometry.rows) {
        if (c in geometry.blocks) continue
        val l = light(c)
        val o = Offset((c % cols) * side, (c / cols) * side)
        if (l.tint > 0 && l.who != null) drawRect(ctx.color(l.who), o, Size(side, side), alpha = l.tint.toFloat())
        if (l.veil > 0) drawRect(ctx.canvas, o, Size(side, side), alpha = l.veil.toFloat())
    }
}

/** The board at rest: every earned square glazed, while the board shows the finished grid. */
@Composable
internal fun RestGlaze(rest: List<Reveal.RestTile>, geometry: GridGeometry, cell: Dp, letters: Map<Int, String>, people: EndgamePeople, modifier: Modifier) {
    if (rest.isEmpty()) return
    val tiles = remember(rest) { rest.map { Reveal.Tile(it.cell, 1.0, 0.0, 1.0, it.who, 0.0) } }
    GlazeTiles(tiles, geometry, cell, letters, { people.colorOf(it).toColor() }, modifier)
}

// The porcelain

/** Half a tile's side and its corner: the render's own. */
private const val HALF = 0.47f
private const val CORNER = 0.11f
/** The render's frame: 1.6 squares across, centred on the tile. */
private const val FRAME = 1.6f
/** Up, a tile grows toward the eye and leans away from the key light, at the upper left. */
private const val GROW = 0.12f
private const val LEAN_X = -0.03f
private const val LEAN_Y = -0.06f
/** Its shadow lies this far down and right of a tile all the way up. */
private const val CAST = 0.13f
/** The letter on a tile: dark on bisque and on every glaze. */
private val TILE_INK = Color(0xFF17161A)

private class Stills(val bisque: ImageBitmap, val shade: ImageBitmap, val sheen: ImageBitmap, val shadow: ImageBitmap)

@Composable
private fun rememberStills(): Stills {
    val bisque = ImageBitmap.imageResource(R.drawable.kiln_bisque)
    val shade = ImageBitmap.imageResource(R.drawable.kiln_shade)
    val sheen = ImageBitmap.imageResource(R.drawable.kiln_sheen)
    val shadow = ImageBitmap.imageResource(R.drawable.kiln_shadow)
    return remember(bisque, shade, sheen, shadow) { Stills(bisque, shade, sheen, shadow) }
}

/** Tiles over the board, each the size of a square over the square it rose out of. The shadows go
 *  under every tile, so a lifted tile never shades its neighbour's face; the highest tiles last. */
@Composable
private fun GlazeTiles(
    tiles: List<Reveal.Tile>,
    geometry: GridGeometry,
    cell: Dp,
    letters: Map<Int, String>,
    color: (String) -> Color,
    modifier: Modifier,
) {
    if (tiles.isEmpty()) return
    val stills = rememberStills()
    val cellPx = with(LocalDensity.current) { cell.toPx() }
    val f = cell * FRAME
    fun at(c: Int) = Pair(cell * ((c % geometry.cols) + 0.5f) - f / 2, cell * ((c / geometry.cols) + 0.5f) - f / 2)
    Box(modifier.clearAndSetSemantics {}) {
        for (tile in tiles) {
            if (tile.lift <= 0 || tile.opacity <= 0) continue
            val (x, y) = at(tile.cell)
            val off = CAST * (tile.lift.toFloat() - 1) * cellPx
            key(tile.cell, 0) {
                Image(
                    stills.shadow, null,
                    Modifier.offset(x, y).size(f).graphicsLayer {
                        translationX = off
                        translationY = off
                        alpha = (tile.opacity * tile.lift).toFloat()
                    },
                    contentScale = ContentScale.FillBounds,
                )
            }
        }
        for (tile in tiles.filter { it.opacity > 0 }.sortedBy { it.lift }) {
            val (x, y) = at(tile.cell)
            val lift = tile.lift.toFloat()
            key(tile.cell, 1) {
                Box(
                    Modifier.offset(x, y).size(f).graphicsLayer {
                        val s = 1 + GROW * lift
                        scaleX = s
                        scaleY = s
                        rotationZ = tile.turn.toFloat()
                        translationX = LEAN_X * lift * cellPx
                        translationY = LEAN_Y * lift * cellPx
                        alpha = tile.opacity.toFloat()
                    },
                ) { TileFace(tile, cell, letters[tile.cell], stills, color) }
            }
        }
    }
}

@Composable
private fun TileFace(tile: Reveal.Tile, cell: Dp, letter: String?, stills: Stills, color: (String) -> Color) {
    Image(stills.bisque, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
    if (tile.glaze > 0 && tile.who.isNotEmpty()) {
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = tile.glaze.toFloat() }) {
            GlazeBands(
                tile.who.map(color),
                Modifier.align(Alignment.Center).size(cell * (HALF * 2)).clip(RoundedCornerShape(cell * CORNER)),
            )
            Image(stills.shade, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds, alpha = 0.75f)
            Image(stills.sheen, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
        }
    }
    if (!letter.isNullOrEmpty()) {
        val units = Stage.letterUnits(letter.length) / GridModule.UNIT
        val size = with(LocalDensity.current) { (cell * units).toSp() }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(letter, color = TILE_INK, fontSize = size, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
    }
}

/** The glaze's colour: one person's flat, or a shared title's people in equal diagonal bands, top left
 *  to bottom right. */
@Composable
private fun GlazeBands(colors: List<Color>, modifier: Modifier) = Canvas(modifier) {
    val s = size.width
    if (colors.size == 1) {
        drawRect(colors[0])
        return@Canvas
    }
    // A band holds the points whose x + y falls in its share of the diagonal's 2s.
    val big = s * 2
    for ((band, c) in Reveal.bands(colors.size).zip(colors)) {
        val a = band.from.toFloat() * 2 * s
        val b = band.to.toFloat() * 2 * s + s * 0.004f
        val p = Path().apply {
            moveTo(a + big, -big)
            lineTo(b + big, -big)
            lineTo(b - big, big)
            lineTo(a - big, big)
            close()
        }
        drawPath(p, c)
    }
}
