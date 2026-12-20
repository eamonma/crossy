// The titles reveal on a phone (design/post-game/ENDGAME.md section 5.9; ENDGAME-SURFACE.md rules 17
// and 19), drawn from :store's Reveal clock over the endgame's board after the last square.
//
// The board is fired late (owner ruling 2026-12-19, :store's Kiln): the finish turned it to bisque;
// through the reveal each title glazes its own squares at the name, its animal thrown from the deed's
// last tile (:store's Animals); under the closing line the rest glazes in one wave; then the board
// rests on the flat mosaic with the titles' squares kept glazed and each animal on its black square.
// All of the board is one canvas (KilnCanvas).
//
// A staging phone (together remotely, solo): the bisque board stepped back; the title landing big
// over it, holding, then settling into the band under the board as the deed's squares rise; the
// beat; the name on the squares, the tiles glazing in the person's colour and dropping back flush,
// and the owner's own screen washed in it. The log and its controls step away while it plays and come
// back at rest.
//
// A phone in a room with a TV stays quiet while the TV stages (rule 17): its page stays, the board in
// bisque, and only its owner's buzz in the beat and colour at their name are its own. When the TV's
// titles are over its board glazes in one wave and rests.
//
// It plays only at the finish, and there it is a ceremony (owner ruling 2026-12-19, ENDGAME-SURFACE.md
// 2.8 rule 21): on a stage or a quiet phone, no tap moves it, nothing under it takes a touch or a
// scroll, system back does nothing, and a screen reader hears each title as it lands, until it is
// over. A room opened afterwards plays nothing by itself; the Marquee plays one title's moment again
// on request, and a tap or system back steps out of that.
//
// At rest, and on every later visit, the board keeps each earned square glazed and the animals
// standing ([RestKiln]). The sound is silent (Reveal.cue keeps its cue points).

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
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
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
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
import crossy.store.endgame.Animals
import crossy.store.endgame.Kiln
import crossy.store.endgame.Reveal
import crossy.store.endgame.SaidTitle
import crossy.store.endgame.TitleWords
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What the endgame needs to stage a room's titles. */
class TitlesStaging(
    /** The titles as sent; null for a room without them, or while the picks are on their way. */
    val titles: WireTitles?,
    /** How this phone stages them; null for a room opened after its finish, which plays nothing by
     *  itself and only keeps the resting board's glaze and animals. */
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
    /** Whose each square is, where the endgame's own log cannot say (the analysis's owners). */
    val owners: ((Int) -> String?)? = null,
    /** The review lab's stills: once the reveal is over, this title's moment played again, held at
     *  this second. */
    val holdMoment: Pair<Int, Double>? = null,
)

/** The board at rest: each earned square glazed, and each title's animal where it stands. */
internal class RestScene(val tiles: List<Kiln.Tile>, val animals: List<AnimalAt>) {
    val empty: Boolean get() = tiles.isEmpty() && animals.isEmpty()

    companion object {
        val NONE = RestScene(emptyList(), emptyList())

        fun of(said: List<SaidTitle>, members: List<String>, board: Kiln.Board): RestScene {
            val shown = said.take(Reveal.MOST)
            val tiles = Reveal.restTiles(shown).map { Kiln.Tile(it.cell, 1.0, 0.0, 1.0, Kiln.Coat.Worn(it.who), 0.0) }
            val places = Animals.rest(shown.map { it.title.kind to it.title.cells }, board)
            val animals = shown.zip(places).mapNotNull { (t, place) ->
                val spot = when (val p = place ?: return@mapNotNull null) {
                    is Animals.Place.Block -> AnimalSpot.OnSquare(p.cell)
                    is Animals.Place.Shelf -> AnimalSpot.OnShelf(p.index)
                }
                AnimalAt(
                    t.title.kind, spot, frame = null, opacity = 1.0, shadow = 1.0, pour = 1.0,
                    wears = Animals.wears(t.title.kind, t.title.userIds, members),
                    scale = Animals.REST_SCALE, sit = Animals.REST_SIT,
                )
            }
            return RestScene(tiles, animals)
        }
    }
}

/** The reveal's clock and what it plays. */
@Stable
internal class TitlesRevealState(
    val seq: Reveal.Sequence?,
    val scene: Reveal.Scene?,
    val me: String?,
    /** The titles as said, in the order they played: the Marquee's credits and moments. */
    val said: List<SaidTitle>,
    /** The board at rest: the earned squares glazed and the animals. */
    val rest: RestScene,
    /** The room's people, in the roster's order. */
    val members: List<String>,
    private val solo: Boolean,
) {
    var t by mutableDoubleStateOf(0.0)
    var over by mutableStateOf(seq == null)
    /** A phone that caught up once the ceremony was over: it never starts. */
    var missed by mutableStateOf(false)
    var settled by mutableStateOf(false)

    /** Playing over the page now. */
    val showing: Boolean get() = seq != null && settled && !missed && !over

    /** The finish's ceremony holds the room now: nothing under it takes a touch or system back. */
    val holding: Boolean get() = showing && holdAt == null

    /** The review lab's stills hold no room. */
    var holdAt: Double? = null

    /** When this phone's own part of the reveal is over: a quiet phone glazes its board after the
     *  TV's titles. */
    fun done(t: Double): Boolean {
        val s = seq ?: return true
        return if (scene?.quiet == true) t >= Kiln.quietEnd(s) - 1e-9 else Reveal.done(s, t)
    }

    /** One title's moment, played again alone from the Marquee; null while none plays. */
    var moment by mutableStateOf<Reveal.Sequence?>(null)
        private set
    var momentT by mutableDoubleStateOf(0.0)

    /** The review lab's stills: a moment held at this second. */
    var momentHold: Double? = null

    /** Play the title at [index] (in the order they played) again, alone on this phone's stage. */
    fun play(index: Int) {
        val title = said.getOrNull(index) ?: return
        if (showing) return
        momentT = 0.0
        moment = Reveal.moment(title, members, solo)
    }

    /** Step out of a moment played again. */
    fun stepOut() {
        moment = null
    }
}

@Composable
internal fun rememberTitlesReveal(staging: TitlesStaging?, members: List<String>, settled: Boolean, board: Kiln.Board): TitlesRevealState {
    val said = remember(staging?.titles) { TitleWords.sayAll(staging?.titles, EndgameTitleCatalog) }
    val scene = staging?.scene
    val solveSeconds = staging?.solveSeconds
    val solo = scene == Reveal.Scene.SOLO || members.size <= 1
    val seq = remember(said, scene, members, solveSeconds) {
        if (scene == null) {
            null
        } else {
            val alone = scene == Reveal.Scene.SOLO
            Reveal.sequence(
                said, members, alone, Reveal.BEAT,
                closing = EndgameTitleCatalog.closing(alone),
                closingLine = solveSeconds?.let { TitleWords.duration(it, EndgameTitleCatalog) },
            )
        }
    }
    val rest = remember(said, members, board) { RestScene.of(said, members, board) }
    val state = remember(seq, said, rest) { TitlesRevealState(seq, scene, staging?.me, said, rest, members, solo) }
    val holdAt = staging?.holdAt
    state.holdAt = holdAt
    // Decided as the board settles, in the same frame, so the page under never shows between.
    if (settled && !state.settled) {
        val s = state.seq
        val finish = staging?.finishAt
        if (s != null && holdAt == null && finish != null && Reveal.missed(s, System.currentTimeMillis() / 1000.0 - finish)) {
            state.missed = true
            state.over = true
        }
        state.settled = true
    }
    LaunchedEffect(state, settled, holdAt) {
        val s = state.seq ?: return@LaunchedEffect
        if (!settled || state.missed) return@LaunchedEffect
        if (holdAt != null) {
            state.t = holdAt
            state.over = state.done(holdAt)
            return@LaunchedEffect
        }
        if (state.over) return@LaunchedEffect
        val begin = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            state.t = (now - begin) / 1e9
            if (state.done(state.t)) {
                state.over = true
                break
            }
        }
    }
    // The lab's held moment, once the reveal is over.
    val heldMoment = staging?.holdMoment
    LaunchedEffect(state, heldMoment, state.over) {
        if (heldMoment == null || !state.over) return@LaunchedEffect
        state.momentHold = heldMoment.second
        state.play(heldMoment.first)
    }
    // A moment played again runs its own clock, and gives the page back when it is over.
    val moment = state.moment
    LaunchedEffect(moment) {
        val m = moment ?: return@LaunchedEffect
        state.momentHold?.let {
            state.momentT = it
            return@LaunchedEffect
        }
        val begin = withFrameNanos { it }
        while (state.moment === m) {
            val now = withFrameNanos { it }
            state.momentT = (now - begin) / 1e9
            if (Reveal.done(m, state.momentT)) {
                state.stepOut()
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
/** A squareless title's spare tile in the band: its side. */
private val SPARE = 40.dp

/**
 * The reveal over the endgame: [frame] places the board and the bay as the endgame does. [owners]
 * says whose each square is, for the closing wave's glaze; null where it is not known.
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
    val moment = state.moment
    if (!state.showing && moment != null) {
        // A title's moment played again: staged on this phone whatever else is in the room, no buzz,
        // and a person rewatching, so a tap or system back steps out of it.
        val scene = if (moment.solo) Reveal.Scene.SOLO else Reveal.Scene.REMOTE
        val t = state.momentT
        val view = Reveal.ScreenView(Reveal.position(moment, t), buzz = false, mine = false)
        val ctx = RevealCtx(moment, view.pos, t, reduceMotion, ground, people, view, null, geometry, owners, state.rest)
        BackHandler { state.stepOut() }
        Box(Modifier.fillMaxSize().pointerInput(moment) { detectTapGestures { state.stepOut() } }) {
            StagedReveal(ctx, scene, frame, width, letters)
        }
        return
    }
    val seq = state.seq ?: return
    val scene = state.scene ?: return
    if (!state.showing) return
    val t = state.t
    val view = Reveal.view(scene, seq, t, state.me)
    val haptics = LocalHapticFeedback.current
    // The owner's private buzz in the beat of their own title: no colour, nothing anyone else sees.
    LaunchedEffect(view.buzz) { if (view.buzz) haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
    val ctx = RevealCtx(seq, view.pos, t, reduceMotion, ground, people, view, state.me, geometry, owners, state.rest)
    // The ceremony holds the room: system back does nothing, and no touch reaches what is under it.
    BackHandler(enabled = state.holding) {}
    Box(Modifier.fillMaxSize().then(if (state.holding) Modifier.swallowTouches() else Modifier)) {
        if (scene.quiet) QuietReveal(ctx, frame, width, letters)
        else StagedReveal(ctx, scene, frame, width, letters)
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
    val geometry: GridGeometry,
    val owners: (Int) -> String?,
    /** The board at rest, for the animals' places as the reveal ends. */
    val rest: RestScene = RestScene.NONE,
) {
    val lines = Reveal.lines(seq, pos, t, reduced)
    val ink: Color = ground.tokens.ink.toColor()
    val canvas: Color = ground.tokens.canvas.toColor()
    val board = Kiln.Board(geometry.cols, geometry.rows, geometry.blocks)
    fun color(id: String?): Color = people.colorOf(id).toColor()
    fun name(id: String): String = people.nameOf(id) ?: crossy.ui.copy.Copy.analysis.unknownSolver
}

/** The animals the reveal draws at [t]: the card on screen's, thrown and glazed; and at rest, each on
 *  its black square, coming up as the board settles. */
private fun animalsAt(ctx: RevealCtx, restSince: Double?, bandTop: Dp, density: androidx.compose.ui.unit.Density): List<AnimalAt> {
    val out = mutableListOf<AnimalAt>()
    if (restSince != null) {
        val up = if (ctx.reduced) 1.0 else Reveal.easeOut(restSince / Animals.REST_UP)
        if (up > 0) ctx.rest.animals.forEach { out += it.copy(opacity = up, shadow = up) }
        return out
    }
    val card = ctx.pos.card ?: return out
    val a = Animals.arrival(ctx.seq, card, ctx.t, ctx.seq.members, ctx.reduced) ?: return out
    val kind = card.titleKind ?: return out
    val spot = a.cell?.let { AnimalSpot.OnSquare(it) } ?: spareSpot(bandTop, density)
    out += AnimalAt(kind, spot, a.frame, a.opacity, a.shadow, a.pour, a.wears, a.sx, a.sy)
    return out
}

/** Where a squareless title's spare tile stands: at the band's left, beside the title, the band's top
 *  at [bandTop]. */
private fun spareSpot(bandTop: Dp, density: androidx.compose.ui.unit.Density): AnimalSpot.InBand = with(density) {
    AnimalSpot.InBand((20.dp + SPARE * 0.75f).toPx(), (bandTop + 17.dp).toPx(), SPARE.toPx())
}

/** The band's top under the board. */
private fun bandUnder(frame: EndgameFrame): Dp = frame.bayY + 18.dp

@Composable
private fun StagedReveal(
    ctx: RevealCtx,
    scene: Reveal.Scene,
    frame: EndgameFrame,
    width: Dp,
    letters: Map<Int, String>,
) {
    val density = LocalDensity.current
    val seq = ctx.seq
    val pos = ctx.pos
    val card = pos.card
    val cover = Reveal.cover(scene, seq, ctx.t, ctx.reduced).toFloat()
    // At the finish the board was already fired to bisque, so the stage's board is there at once; a
    // moment played again comes up over the resting board.
    val boardCover = if (!seq.moment && ctx.t < seq.restAt) 1f else cover
    val title = card?.takeIf { it.kind == Reveal.CardKind.TITLE }
    val pose = title?.step(Reveal.Step.TITLE)?.let { step ->
        Reveal.pose(ctx.t - title.start, step.start - title.start, Reveal.settleAt(title, seq.solo), ctx.reduced)
    } ?: Reveal.Pose.BAND
    val bigNow = if (title == null) 0.0 else if (ctx.reduced) 1 - pose.cross else pose.big
    val heightPx = with(density) { (frame.bayY + frame.bayH).toPx() }
    val flinchPx = (pose.flinch * heightPx).toFloat()
    val geometry = ctx.geometry
    val cell = frame.boardW / geometry.cols
    val cellPx = with(density) { cell.toPx() }
    // Under the board, unless the names stack past the bay's foot: then the band rises over the veiled
    // board until it fits, and the big title's flight lands from the band's new place.
    var bandHeight by remember { mutableStateOf(0.dp) }
    // A tag too tall for the room over its squares (many long names stacked on a small phone) gives its
    // names to the band, as a title whose squares leave the board no room does.
    var spilled by remember(card) { mutableStateOf(false) }
    val bandTop = TitlesBand.top(
        under = bandUnder(frame).value,
        height = bandHeight.value,
        floor = (frame.bayY + frame.bayH).value - TitlesBand.FOOT,
        ceiling = TitlesBand.FOOT,
    ).dp

    Box(Modifier.fillMaxSize()) {
        // The log steps away under the band while the titles play.
        Box(
            Modifier.offset(y = frame.bayY - 4.dp).size(width, frame.bayH + 4.dp)
                .graphicsLayer { alpha = cover }.background(ctx.canvas),
        )
        MineWash(ctx)
        // The endgame's own board steps out under the stage's, so the flinch never shows it, and so do
        // the resting animals' shadows past its edge.
        Box(
            Modifier.offset(frame.boardX - cell, frame.boardY - cell).size(frame.boardW + cell * 2, frame.boardH + cell * 2)
                .graphicsLayer { alpha = boardCover }.background(ctx.canvas),
        )
        val coats = remember(seq, ctx.owners, geometry) { coatsOf(seq, ctx.owners, geometry.cols * geometry.rows) }
        val kinds = remember(seq) { seq.cards.mapNotNull { c -> c.titleKind?.let { it to Animals.wears(it, c.userIds, seq.members) } } }
        val restSince = if (pos.phase == Reveal.Phase.REST) pos.since else null
        KilnCanvas(
            geometry, ctx.ground, ctx.people, letters,
            boardX = with(density) { frame.boardX.toPx() }, boardY = with(density) { frame.boardY.toPx() }, cellPx = cellPx,
            coats = coats, kinds = kinds,
            modifier = Modifier.fillMaxSize().graphicsLayer { alpha = if (seq.moment) cover else 1f },
        ) {
            val kiln = Kiln.stage(ctx.board, seq, ctx.t, ctx.owners, ctx.reduced)
            val light = Reveal.light(seq, pos, ctx.t, ctx.reduced) { null }
            // The deed's last tile is the animal's clay: it goes as the animal comes.
            val made = title?.cells?.lastOrNull()
            val left = if (title != null) Animals.clayLeft(title, ctx.t, ctx.reduced) else 1.0
            val over = if (made == null || left >= 1.0) kiln.over else kiln.over.map {
                if (it.cell == made) it.copy(opacity = it.opacity * left, glaze = 0.0) else it
            }
            val spare = title?.takeIf { it.cells.isEmpty() }?.let { c ->
                val s = Animals.spare(c, ctx.t, ctx.reduced)
                val at = spareSpot(bandTop, density)
                SpareAt(at.x, at.y, at.side, s.opacity, s.lift)
            }
            KilnPicture(
                Kiln.Frame(kiln.under, over),
                // By day the blocks keep their full weight; by night their ink porcelain steps back with
                // the rest, so it never reads lighter than the squares around it.
                veil = { c -> if (c in geometry.blocks && !ctx.ground.isDark) 0.0 else light(c).veil * boardCover },
                boardAlpha = boardCover,
                animals = animalsAt(ctx, restSince, bandTop, density),
                spare = spare,
                flinch = flinchPx,
            )
        }
        Box(
            Modifier.offset(frame.boardX, frame.boardY).size(frame.boardW, frame.boardH)
                .graphicsLayer { translationY = flinchPx },
        ) {
            val tag = title?.let { Reveal.nameTag(it.cells, geometry.cols, geometry.rows) }
            if (title != null && !seq.solo && tag != null && !spilled) {
                NameTag(ctx, title, tag, geometry, cell, ceiling = -frame.boardY, floor = bandUnder(frame) - frame.boardY) { spilled = true }
            }
        }
        // The room steps back further while the title stands big.
        if (bigNow > 0) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = (0.55 * bigNow * ctx.lines.title).toFloat() }.background(ctx.canvas))
        }
        if (card != null) Band(ctx, card, pose, width, frame, geometry, flinchPx, bandTop, spilled) { bandHeight = it }
    }
}

/** The quiet phone in a room with a TV: its page stays, the board in bisque, saying no one's colour,
 *  until the TV's titles are over; then it glazes in one wave and rests. Its owner's colour and their
 *  title at their name. */
@Composable
private fun QuietReveal(
    ctx: RevealCtx,
    frame: EndgameFrame,
    width: Dp,
    letters: Map<Int, String>,
) {
    val density = LocalDensity.current
    val seq = ctx.seq
    val pos = ctx.pos
    val geometry = ctx.geometry
    val cellPx = with(density) { (frame.boardW / geometry.cols).toPx() }
    val settled = Kiln.quietSettled(seq)
    val left = Kiln.porcelain(ctx.t - settled, ctx.reduced).toFloat()
    Box(Modifier.fillMaxSize()) {
        MineWash(ctx)
        val coats = remember(seq, ctx.owners, geometry) { coatsOf(seq, ctx.owners, geometry.cols * geometry.rows) }
        val kinds = remember(ctx.rest) { ctx.rest.animals.map { it.kind to it.wears } }
        KilnCanvas(
            geometry, ctx.ground, ctx.people, letters,
            boardX = with(density) { frame.boardX.toPx() }, boardY = with(density) { frame.boardY.toPx() }, cellPx = cellPx,
            coats = coats, kinds = kinds, modifier = Modifier.fillMaxSize(),
        ) {
            KilnPicture(
                Kiln.quiet(ctx.board, seq, ctx.t, ctx.owners, ctx.reduced),
                boardAlpha = left,
                animals = if (ctx.t > settled) animalsAt(ctx, ctx.t - settled, bandUnder(frame), density) else emptyList(),
            )
        }
        val card = pos.card
        val me = ctx.me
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
    top: Dp, spilled: Boolean, onHeight: (Dp) -> Unit,
) {
    val bandW = width - 40.dp
    val density = LocalDensity.current
    val boardCentre = frame.boardY + frame.boardH / 2
    val lines = ctx.lines
    val named = card.kind == Reveal.CardKind.CLOSING || spilled ||
        (!ctx.seq.solo && Reveal.nameTag(card.cells, geometry.cols, geometry.rows) == null)
    val who = if (card.kind == Reveal.CardKind.CLOSING) card.userIds else Reveal.named(card, ctx.seq.members)
    // What a screen reader hears: what the band shows now, the name once it has landed.
    val spoken = buildList {
        if (lines.title > 0.5) add(card.title)
        if (lines.deed > 0.5) card.deed?.let(::add)
        if (lines.name > 0.5) addAll(who.map(ctx::name))
    }.joinToString(" ")
    Column(
        Modifier.offset(x = 20.dp, y = top).width(bandW)
            .onSizeChanged { onHeight(with(density) { it.height.toDp() }) }
            .semantics {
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

/** Names in their colours, each after its dot: a row while it fits, else one to a line, never cut
 *  short or shrunk ([EndgameNameStack]). */
@Composable
private fun Names(ctx: RevealCtx, ids: List<String>, modifier: Modifier = Modifier, style: TextStyle = NAMES) =
    EndgameNameStack(spacing = 14.dp, lineSpacing = 4.dp, modifier = modifier) {
        for (id in ids) {
            Row {
                // Sat on the baseline: about level with the lower-case letters beside it.
                Box(Modifier.alignBy { it.measuredHeight }.size(8.dp).clip(CircleShape).background(ctx.color(id)))
                Spacer(Modifier.width(6.dp))
                Text(ctx.name(id), Modifier.alignBy(FirstBaseline), style = style.copy(textAlign = TextAlign.Center), color = ctx.color(id))
            }
        }
    }

/** The name on the squares that earned it: above them, or under them near the top edge
 *  ([Reveal.nameTag]). For a room's moment, the whole cast, in no one's ring. Never wider than the
 *  board: the names stack one to a line when their row is wider, and the tag stands on its row line
 *  however tall that makes it, slid inside the board's edges. When it is too tall to stand under
 *  [ceiling] (the room's top, from the board's) or hang above [floor] (the band's), [onSpill] gives its
 *  names to the band. */
@Composable
private fun NameTag(
    ctx: RevealCtx, card: Reveal.Card, at: Reveal.NameTag, geometry: GridGeometry, cell: Dp, ceiling: Dp, floor: Dp,
    onSpill: () -> Unit,
) {
    val k = ctx.lines.name.toFloat()
    if (k <= 0f) return
    val named = Reveal.named(card, ctx.seq.members)
    val boardW = cell * geometry.cols
    val ring = if (card.userIds.size == 1) ctx.color(card.userIds[0]) else ctx.ink.copy(alpha = 0.25f)
    // A pill on one line, a rounded card when the names stack.
    val shape = RoundedCornerShape(24.dp)
    Box(
        Modifier.clearAndSetSemantics {}.layout { measurable, constraints ->
            val board = boardW.roundToPx()
            val tag = measurable.measure(Constraints(maxWidth = board))
            val x = NameTagPlace.left((cell * at.x.toFloat()).toPx(), tag.width.toFloat(), board.toFloat())
            val line = (cell * at.row).toPx()
            val fits = NameTagPlace.fits(line, at.below, tag.height.toFloat(), TAG_GAP.toPx(), ceiling.toPx(), floor.toPx())
            val y = NameTagPlace.top(line, at.below, tag.height.toFloat(), TAG_GAP.toPx(), ceiling.toPx())
            layout(constraints.minWidth, constraints.minHeight) {
                if (fits) tag.place(x.roundToInt(), y.roundToInt()) else onSpill()
            }
        },
    ) {
        Box(
            Modifier.graphicsLayer { alpha = k; scaleX = 0.92f + 0.08f * k; scaleY = 0.92f + 0.08f * k }
                .shadow(8.dp, shape).clip(shape).background(ctx.canvas)
                .border(2.dp, ring, shape)
                .padding(horizontal = 14.dp, vertical = 6.dp),
        ) { Names(ctx, named, style = NAMES.copy(fontSize = 17.sp)) }
    }
}

/** The clear space between a name tag and its squares' row line. */
private val TAG_GAP = 6.dp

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

/** The board at rest, on this and every later visit: each earned square glazed, and each title's
 *  animal on its black square (or the shelf), over the endgame's own board. */
@Composable
internal fun RestKiln(rest: RestScene, geometry: GridGeometry, ground: GridGround, people: EndgamePeople, letters: Map<Int, String>, modifier: Modifier) {
    if (rest.empty) return
    BoxWithConstraints(modifier) {
        val cellPx = with(LocalDensity.current) { (maxWidth / geometry.cols).toPx() }
        val kinds = remember(rest) { rest.animals.map { it.kind to it.wears } }
        val coats = remember(rest) { rest.tiles.map { it.coat }.toSet() }
        val picture = remember(rest) { KilnPicture(Kiln.Frame(rest.tiles, emptyList()), boardAlpha = 0f, animals = rest.animals) }
        KilnCanvas(geometry, ground, people, letters, 0f, 0f, cellPx, coats, kinds, Modifier.fillMaxSize()) { picture }
    }
}
