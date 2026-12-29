// Everyone round the board while it is stepped back. Each person is a seat seen from above in their colour with their
// face in it, turned to the board; somebody away has moved back from it, somebody watching has an outline,
// somebody of the crew who has not come has one with no face in it, and a free colour is a smaller place with nobody in
// it. They stand under the board, so they come out from its edges and go back there. The words
// for the furniture never appear on a screen: the drawing says it.

package crossy.ui.around

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityRoster
import crossy.protocol.DisplayName
import crossy.ui.GridCamera
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.RosterList
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.crews.CrewChair
import crossy.ui.crews.CrewChairPicture
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewFace
import crossy.ui.toColor
import kotlin.math.abs
import kotlin.math.floor

/** Where each of them is on the page this frame: what is drawn, and what a finger lands on. In dp of the space under
 *  the room's bar. */
internal class AroundPicture(
    val motion: AroundMotion,
    /** The board as it is drawn now. */
    val board: Rect,
    val back: AroundBack,
    /** Where the free colours stand, and how they come. */
    private val colours: List<AroundPlaces.Colour> = emptyList(),
) {
    private fun smooth(a: Double, b: Double, x: Double): Float {
        val t = ((x - a) / (b - a)).coerceIn(0.0, 1.0)
        return (t * t * (3 - 2 * t)).toFloat()
    }

    /** How much of everybody shows, and of their names, which come last and go first. */
    val people: Float get() = (1 - smooth(0.3, AroundMotion.HIDDEN, motion.depth)) * motion.opacity.toFloat()
    val names: Float get() = (1 - smooth(0.0, 0.4, motion.depth)) * motion.opacity.toFloat()

    /** How far the board has come off the page. */
    val lift: Float get() = ((1 - motion.depth).coerceIn(0.0, 1.0) * motion.opacity).toFloat()

    /** Under the edge of the board, on the way there and back. */
    private val tuck: Float get() = motion.depth.coerceIn(0.0, 1.0).toFloat() * 1.05f * back.place

    private fun at(walk: Double, out: Float): AroundPlaces.Spot {
        val spot = AroundPlaces.spot(walk, board.size, out = out - tuck)
        return AroundPlaces.Spot(board.center.x + spot.x, board.center.y + spot.y, spot.turn)
    }

    /** Where a person is. A free colour's place is [spot] with how far it has come. */
    fun spot(one: AroundOne): AroundPlaces.Spot? {
        if (one.stands == AroundOne.Stands.Free) return null
        return at(motion.walk(one.id) ?: return null, out = one.stands.out * back.place)
    }

    /** A free colour on its way. It slides out from under the board, a little away from the reader, along its own edge
     *  and never round a corner, where it would show too soon. */
    fun spot(free: Int, fan: AroundFan): AroundPlaces.Spot? {
        val colour = colours.getOrNull(free) ?: return null
        val walk = motion.walk(AroundOne.free(free).id) ?: return null
        val left = 1 - fan.way(colour)
        val edge = floor(walk)
        val leans = (walk - colour.side * AroundFan.LEAN * left).coerceIn(edge, maxOf(edge + AroundPlaces.SHARE, walk))
        return at(leans, out = (AroundOne.Stands.Free.out - AroundFan.UNDER * left) * back.free)
    }

    /** How much of a free colour shows. */
    fun shows(free: Int, fan: AroundFan): Float = people * (colours.getOrNull(free)?.let(fan::shows) ?: 0f)

    /** Whoever's place is under a finger: the nearest, within a finger's reach of its middle. The free colours are
     *  there to press only while they are offered, which is while there is a [fan]. */
    fun hit(point: Offset, all: List<AroundOne>, fan: AroundFan? = null): String? {
        var free = 0
        return all.mapNotNull { one ->
            val isFree = one.stands == AroundOne.Stands.Free
            val spot = if (isFree) free++.let { i -> fan?.takeIf { shows(i, it) > 0 }?.let { spot(i, it) } } else spot(one)
            val far = spot?.let { (Offset(it.x, it.y) - point).getDistance() } ?: return@mapNotNull null
            (one.id to far).takeIf { far <= maxOf(AroundPlaces.TOUCH, if (isFree) back.free else back.place) / 2 + 3 }
        }.minByOrNull { it.second }?.first
    }

    companion object {
        /** [camera] has the board in a frame whose corner is [at]. */
        fun of(
            motion: AroundMotion, back: AroundBack, colours: List<AroundPlaces.Colour>, camera: GridCamera, at: Offset, rows: Int, cols: Int,
        ): AroundPicture {
            val layer = AroundLayer.of(camera, at, back, motion.depth.toFloat(), cols)
            val scale = camera.scale * layer.scale * GridModule.UNIT
            val corner = at + Offset(layer.x + camera.offsetX * layer.scale, layer.y + camera.offsetY * layer.scale)
            return AroundPicture(motion, Rect(corner, Size(cols * scale, rows * scale)), back, colours)
        }
    }
}

/** The place in the room's palette a member has, by the room's own word. */
internal val RosterMember.slot: Int get() = IdentityRoster.slotForWireColor(wireColor) ?: IdentityRoster.slot(userId)

/** How long an outline takes to fill. */
private const val FILL_MS = 250

/** What can be done to a person from their place, for a screen reader and for the line. */
internal class AroundActs(
    val press: (String) -> Unit,
    val goTo: (RosterMember) -> (() -> Unit)?,
    val remove: (RosterMember) -> (() -> Unit)?,
)

@Composable
internal fun AroundPeople(
    model: AroundModel,
    /** Everybody there could be a place for, the ones still to come among them ([AroundEveryone]). */
    people: List<RosterMember>,
    selfUserId: String?,
    picture: () -> AroundPicture?,
    /** What the picture may cover, for how long a name beside the board can be. */
    width: Float,
    ground: GridGround,
    acts: AroundActs,
) {
    val back = model.back ?: return
    Box(
        Modifier.fillMaxSize()
            .then(
                if (!model.isOpen) Modifier.clearAndSetSemantics {} else Modifier.semantics {
                    isTraversalGroup = true
                    contentDescription = Copy.room.around.label
                },
            )
            .drawBehind { picture()?.let { drawBoardsShadow(it, ground) } },
    ) {
        Box(
            Modifier.offset(back.frame.left.dp, back.frame.top.dp).size(back.size.width.dp, back.size.height.dp).clearAndSetSemantics {
                contentDescription = Copy.room.around.back
                role = Role.Button
                onClick { model.close(); true }
            },
        )
        // Under everybody, whoever they pass.
        AroundColours(model, picture, back, acts)
        for (person in people) key(person.userId) {
            val one = model.standing.firstOrNull { it.id == person.userId }
            if (one != null) Seat(model, person, one, person.userId == selfUserId, selfUserId, picture, back, width, ground, acts)
        }
        // The squares of a board drawn small have a hair of nothing between them, and nobody under it is to be seen there.
        Box(Modifier.fillMaxSize().drawBehind { picture()?.let { drawBoardsBack(it, ground) } })
    }
}

private fun DrawScope.drawBoardsBack(picture: AroundPicture, ground: GridGround) {
    if (picture.lift <= 0f) return
    val board = picture.board
    drawRect(
        ground.board.cell.toColor(), Offset(board.left, board.top) * density, Size(board.width, board.height) * density,
        alpha = picture.motion.opacity.toFloat(),
    )
}

/** The board lies on the page while it is smaller than itself. */
private fun DrawScope.drawBoardsShadow(picture: AroundPicture, ground: GridGround) {
    if (picture.lift <= 0f) return
    val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    paint.color = ground.board.cell.toColor().copy(alpha = picture.motion.opacity.toFloat()).toArgb()
    paint.setShadowLayer(16.dp.toPx(), 0f, 8.dp.toPx(), Color.Black.copy(alpha = picture.lift * if (ground.isDark) 0.55f else 0.2f).toArgb())
    val board = picture.board
    drawIntoCanvas { it.nativeCanvas.drawRect(board.left * density, board.top * density, board.right * density, board.bottom * density, paint) }
}

/** Where a place [side] wide is this frame, moved in its layer so that nothing is laid out again for it. */
private fun Modifier.stands(side: Float, spot: () -> AroundPlaces.Spot?): Modifier = graphicsLayer {
    val at = spot()
    if (at == null) {
        alpha = 0f
    } else {
        translationX = (at.x - side / 2) * density
        translationY = (at.y - side / 2) * density
    }
}

@Composable
private fun Seat(
    model: AroundModel, person: RosterMember, one: AroundOne, isSelf: Boolean, selfUserId: String?,
    picture: () -> AroundPicture?, back: AroundBack, width: Float, ground: GridGround, acts: AroundActs,
) {
    val shown by rememberUpdatedState(picture)
    // They face the board: a turn changes only while they walk to another place.
    val turn by remember(one) { derivedStateOf { shown()?.spot(one)?.turn ?: 0.0 } }
    val edge by remember(one) { derivedStateOf { AroundPlaces.edge(model.motion.walk(one.id) ?: 0.0) } }
    // While one person's squares are lit everybody else steps back. Your own light is a look at the colours, and
    // there everybody has theirs.
    val picked = model.picked
    val isDim = picked != null && picked != person.userId && picked != selfUserId
    val strength by animateFloatAsState(if (isDim) 0.32f else 1f, tween((AroundLight.SECONDS * 1000).toInt()), label = "dim")
    val name = if (isSelf) Copy.room.you else RosterList.displayName(person)
    val slot = person.slot
    val isToCome = one.stands == AroundOne.Stands.ToCome
    val here = if (isToCome) "toCome" else if (person.connected) "here" else "away"
    val spoken = Copy.room.around.person(here = here, name = name, colour = ColourWords.name(slot))
    // An outline fills as its person comes in.
    val fills by animateFloatAsState(if (isToCome) 0f else 1f, tween(FILL_MS), label = "fills")
    val initial = DisplayName.initialOf(person.displayName)
    Box(
        Modifier.stands(back.place) { shown()?.spot(one) }.size(back.place.dp).clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
            selected = picked == person.userId
            onClick { acts.press(one.id); true }
            customActions = listOfNotNull(
                acts.goTo(person)?.let { go -> CustomAccessibilityAction(Copy.room.roster.goTo) { go(); true } },
                acts.remove(person)?.let { remove -> CustomAccessibilityAction(Copy.room.roster.remove.action) { remove(); true } },
            )
        },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.graphicsLayer { alpha = strength * (picture()?.people ?: 0f) }, contentAlignment = Alignment.Center) {
            val stands = when (one.stands) {
                AroundOne.Stands.Watching -> CrewChair.Stands.ASKED
                AroundOne.Stands.Away -> CrewChair.Stands.BACK
                else -> CrewChair.Stands.UP
            }
            if (fills < 1f) {
                val outline = CrewChair(person.userId, "", initial, null, slot, CrewChair.Stands.ASKED)
                CrewChairPicture(outline, back.place.dp, turn, Modifier.graphicsLayer { alpha = 1 - fills })
            }
            if (fills > 0f) Box(Modifier.graphicsLayer { alpha = fills }, contentAlignment = Alignment.Center) {
                CrewChairPicture(CrewChair(person.userId, "", initial, person.avatarUrl, slot, stands), back.place.dp, turn)
                if (one.stands == AroundOne.Stands.Watching) CrewFace(initial, person.avatarUrl, slot, back.place.dp * 0.52f)
            }
        }
        AroundName.room(edge, model.people.size, width, back)?.let { room ->
            // The whole name is in the line at the reader's own size once their place is pressed.
            CappedText(1.15f) {
                Text(
                    name, fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.SemiBold,
                    color = if (isToCome) CrewColors.quiet(ground) else ground.tokens.ink.toColor(),
                    maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
                    modifier = Modifier.requiredWidth(room.most.dp).offset(room.at.x.dp, room.at.y.dp)
                        .graphicsLayer { alpha = (0.45f + 0.55f * (strength - 0.32f) / 0.68f) * (picture()?.names ?: 0f) },
                )
            }
        }
    }
}

/** How long a name at an edge can be, and where its middle is from the middle of the place: under it, over it at the
 *  far edge, and at the sides no wider than there is room for. */
internal data class AroundName(val most: Float, val at: Offset) {
    companion object {
        fun room(edge: Int, people: Int, width: Float, back: AroundBack): AroundName? {
            val margin = (width - back.size.width) / 2
            val down = back.place / 2 + 10
            val beside = AroundPlaces.edges(people)[edge]
            if (beside == 0) return null
            if (edge % 2 == 1) {
                // Three at one side of a small phone stand too near each other for a name between them.
                if (!AroundPlaces.namedAtSides(people, back)) return null
                // A place stands nearer the board than the middle of the space beside it.
                val aside = margin / 2 - back.place * AroundOne.Stands.Here.out
                return AroundName(margin - 4, Offset(if (edge == 1) -aside else aside, down))
            }
            val most = if (beside > 1) back.size.width / beside - 6 else maxOf(120f, back.size.width * 0.6f)
            return AroundName(most, Offset(0f, if (edge == 2) -down else down))
        }
    }
}

/** The colours nobody has, on their way out from under the board or back. They alone read [AroundModel.fan], and only in
 *  their layers, so while they move nothing is composed, laid out or drawn again: each is moved as it is. */
@Composable
private fun AroundColours(model: AroundModel, picture: () -> AroundPicture?, back: AroundBack, acts: AroundActs) {
    val isOut by remember(model) { derivedStateOf { model.offers || !model.fan.isIn } }
    if (!isOut) return
    val touch = remember(model.colours, model.people, back) {
        fun at(walk: Double, out: Float) = AroundPlaces.spot(walk, back.size, out).let { Offset(it.x, it.y) }
        val walks = AroundPlaces.places(model.people.map { it.id })
        AroundPlaces.touch(
            model.colours.map { at(it.walk, AroundOne.Stands.Free.out * back.free) },
            model.people.map { at(walks.getValue(it.id), it.stands.out * back.place) }, back,
        )
    }
    model.free.forEachIndexed { i, slot ->
        key(i) { if (i < touch.size) FreePlace(model, i, slot, touch[i], picture, back, acts) }
    }
}

/** A colour nobody has: an empty place, with a finger's room round it. */
@Composable
private fun FreePlace(model: AroundModel, index: Int, slot: Int, touch: Float, picture: () -> AroundPicture?, back: AroundBack, acts: AroundActs) {
    val one = AroundOne.free(index)
    val shown by rememberUpdatedState(picture)
    // It keeps to its own edge on the way, so it is turned the one way all along.
    val turn by remember(model, one) { derivedStateOf { AroundPlaces.spot(model.motion.walk(one.id) ?: 0.0, Size.Zero, 0f).turn } }
    val label = Copy.room.around.take(colour = ColourWords.name(slot))
    Box(
        Modifier.stands(touch) { shown()?.spot(index, model.fan) }.size(touch.dp).then(
            if (!model.offers) Modifier.clearAndSetSemantics {} else Modifier.clearAndSetSemantics {
                contentDescription = label
                role = Role.Button
                // After everybody.
                traversalIndex = 1f
                onClick { acts.press(one.id); true }
            },
        ),
        contentAlignment = Alignment.Center,
    ) {
        CrewChairPicture(
            CrewChair(one.id, "", "", null, slot, CrewChair.Stands.UP), back.free.dp, turn,
            Modifier.graphicsLayer { alpha = shown()?.shows(index, model.fan) ?: 0f }, showsFace = false,
        )
    }
}

// MARK: - The fingers

/** Two fingers that get closer over the whole board step back from it, exactly as far as they go, and two that part
 *  come back. Away from the board every touch over it is this one's: a press on somebody, or on the board and beside
 *  everybody the way back. It reads a touch before the board does, whose own zoom, pan and tap have the rest. */
internal fun Modifier.stepsBack(
    model: AroundModel,
    /** Whether a touch at this height, in dp, is over the board's band. */
    isOver: (Float) -> Boolean,
    /** The board stands at its whole size. */
    isWhole: () -> Boolean,
    /** The small board's scale over the board's own; null with nowhere to step back to. */
    ratio: () -> Double?,
    press: (Offset) -> Unit,
): Modifier = pointerInput(model) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        if (!isOver(down.position.y / density)) return@awaitEachGesture
        val isAway = model.isOpen
        if (isAway) down.consume()
        var isPress = true
        var taken: Boolean? = null
        var fingers = 0
        var span = 1f
        var scale = 1f
        try {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val pressed = event.changes.count { it.pressed }
                if (pressed > 1) {
                    isPress = false
                    val now = event.spread()
                    // A finger that joins or leaves moves nothing by itself.
                    if (pressed != fingers) span = now / scale
                    if (taken == null && abs(now - span) * 2 > viewConfiguration.touchSlop) {
                        val held = ratio()
                        taken = held != null && model.takesPinch(smaller = now < span, fromWholeBoard = isWhole())
                        if (taken && held != null) {
                            span = now
                            model.hold(held)
                        }
                    }
                    if (taken == true && span > 0f) {
                        scale = now / span
                        model.pinch(scale.toDouble())
                    }
                } else if (taken == true) {
                    model.release()
                }
                fingers = pressed
                event.changes.firstOrNull { it.id == down.id }?.let {
                    if ((it.position - down.position).getDistance() > viewConfiguration.touchSlop) isPress = false
                }
                if (isAway || taken == true) event.changes.forEach { it.consume() }
                if (pressed == 0) break
            }
        } finally {
            if (taken == true) model.release()
        }
        if (isAway && isPress) press(Offset(down.position.x / density, down.position.y / density))
    }
}

/** How far the fingers down stand from the middle of them, on average. */
private fun PointerEvent.spread(): Float {
    val down = changes.filter { it.pressed }.map { it.position }
    val middle = down.fold(Offset.Zero) { sum, at -> sum + at } / down.size.toFloat()
    return down.map { (it - middle).getDistance() }.average().toFloat()
}
