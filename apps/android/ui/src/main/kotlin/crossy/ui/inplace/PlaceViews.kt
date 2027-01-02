// In place, drawn (apps/ios/DESIGN.md section 4): what was pressed turns over and says what came of the press, at its
// own size and in its own spot, and nothing on the page moves for it. The words are the size of the words they stand in
// for, and Undo is the size of the message, as Dismiss is of a note. The twin of iOS PlaceViews.

package crossy.ui.inplace

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.GridGround
import crossy.ui.RoomNoticeModel
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.crews.CrewColors
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor

/** What each place's words are set in, which is what the words they stand in for are set in. */
internal object PlaceType {
    /** A note's own line, and its Dismiss (AskedNote). A crew's name under its picture is the same. */
    val note = TextStyle(fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold)

    /** A sentence of the page's own. */
    val page = TextStyle(fontSize = 14.sp, lineHeight = 19.sp)
}

/** The words over themselves as they change: the old go up and the new come from below, in one place. */
@Composable
internal fun <T> placeTurn(): AnimatedContentTransitionScope<T>.() -> ContentTransform {
    val still = rememberReduceMotion()
    val far = with(LocalDensity.current) { 12.dp.roundToPx() }
    return remember(still, far) {
        {
            if (still) {
                ContentTransform(fadeIn(tween(150)), fadeOut(tween(150)), sizeTransform = null)
            } else {
                val rise = spring(1f, 438.6f, IntOffset.VisibilityThreshold)
                ContentTransform(
                    fadeIn(spring(1f, 438.6f)) + slideInVertically(rise) { far }, fadeOut(spring(1f, 438.6f)) + slideOutVertically(rise) { -far }, sizeTransform = null,
                )
            }
        }
    }
}

/** What the button is called there. */
internal fun PlaceMessage.button(place: Place): String? = when {
    way != null -> way
    !hasUndo -> null
    place is Place.Note || place is Place.Room -> Copy.asking.dismiss.undo
    else -> Copy.crews.said.undo
}

/** The button beside a message, in the message's own size and weight: what it takes from being a button is 48 dp to
 *  press and no more. */
@Composable
internal fun PlaceUndo(places: Places, place: Place, said: PlaceMessage, style: TextStyle, modifier: Modifier = Modifier) {
    val label = said.button(place) ?: return
    PlaceButton(
        label, style, enabled = !said.isTooLate,
        // Several messages can stand at once, so each button says which it is of.
        spoken = "$label. ${said.text}", modifier = modifier.standsWhileFocused(places, place),
    ) { places.press(place) }
}

/** The focus on a message's button stops its time. */
@Composable
internal fun Modifier.standsWhileFocused(places: Places, place: Place): Modifier {
    DisposableEffect(places, place) { onDispose { places.hold(place, false, Places.Hold.FOCUS) } }
    return onFocusChanged { places.hold(place, it.isFocused, Places.Hold.FOCUS) }
}

@Composable
internal fun PlaceButton(
    label: String, style: TextStyle, modifier: Modifier = Modifier, enabled: Boolean = true, spoken: String? = null, onClick: () -> Unit,
) {
    Box(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .then(if (spoken == null) Modifier else Modifier.semantics { contentDescription = spoken })
            .heightIn(min = 48.dp).widthIn(min = 48.dp)
            .alpha(if (enabled) 1f else 0.4f)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(label, color = CrewColors.quiet(currentGround()), style = style, maxLines = if (isLargeText()) 2 else 1, textAlign = TextAlign.Center) }
}

/** What a thing that has turned over lies on, which is what a note lies on. */
internal val GridGround.turnedPaper: Color get() = tokens.ink.toColor().copy(alpha = if (isDark) 0.14f else 0.07f)

/** The words with their button beside them, or under them where there is no width for both. */
@Composable
private fun PlaceWords(places: Places, place: Place, said: PlaceMessage, style: TextStyle, stands: Boolean, modifier: Modifier) {
    val ink = currentGround().tokens.ink.toColor()
    if (stands && said.hasButton) {
        Column(modifier, verticalArrangement = Arrangement.Center) {
            Text(said.text, color = ink, style = style)
            PlaceUndo(places, place, said, style, Modifier.offset(x = (-14).dp))
        }
    } else {
        Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(said.text, Modifier.weight(1f), color = ink, style = style)
            PlaceUndo(places, place, said, style)
        }
    }
}

// MARK: - A thing that has turned over

/** How tall things are on a page, for what they turn into where they say something. */
@Stable
internal class PlaceHeights {
    private val px = mutableStateMapOf<Place, Int>()

    fun measured(place: Place): Modifier = Modifier.onSizeChanged { px[place] = it.height }

    @Composable
    fun of(place: Place, usual: Dp): Dp = px[place]?.let { with(LocalDensity.current) { it.toDp() } } ?: usual
}

/** A note, a card or a row that said something and may be gone, turned over: the same paper at the same [height]. Once
 *  its time is over the paper goes and the room it had stays, until the page moves. */
@Composable
internal fun PlaceTurned(
    places: Places,
    place: Place,
    height: Dp,
    modifier: Modifier = Modifier,
    /** How much of it lies under something else at its top. */
    under: Dp = 0.dp,
    shape: Shape = RoundedCornerShape(14.dp),
    /** False where the thing lies on paper with others, which stays. */
    hasPaper: Boolean = true,
    /** Undo stands under the words where there is no width for both. */
    isNarrow: Boolean = false,
) {
    val ground = currentGround()
    PlaceTurning(places, place, modifier.fillMaxWidth().heightIn(min = height)) { said ->
        val stands = isNarrow || isLargeText()
        HeldMessage(places, place, said, Modifier.fillMaxWidth().then(if (hasPaper) Modifier.clip(shape).background(ground.turnedPaper) else Modifier)) {
            PlaceWords(
                places, place, said, PlaceType.note, stands,
                Modifier.heightIn(min = height).padding(start = 12.dp, end = 4.dp, top = under + if (stands) 6.dp else 0.dp),
            )
        }
    }
}

/** A crew's picture on Rooms: the same cell, the picture stepped back to its paper, and Undo where the name was. */
@Composable
internal fun PlacePicture(places: Places, place: Place, height: Dp, modifier: Modifier = Modifier) {
    val ground = currentGround()
    PlaceTurning(places, place, modifier.fillMaxWidth().height(height)) { said ->
        HeldMessage(places, place, said, Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(18.dp)).background(ground.turnedPaper)) {
            // As far as the crew's own name grows.
            CappedText(1.5f) {
                Column(Modifier.fillMaxWidth().height(height), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.weight(1f).padding(horizontal = 8.dp).padding(top = 10.dp, bottom = if (said.hasButton) 0.dp else 10.dp), contentAlignment = Alignment.Center) {
                        FittedWords(said.text, PlaceType.note.copy(textAlign = TextAlign.Center), ground.tokens.ink.toColor())
                    }
                    PlaceUndo(places, place, said, PlaceType.note)
                }
            }
        }
    }
}

/** A control as wide as its place, which is still there, says what its press came to, and is itself again after it, or at a press. */
@Composable
internal fun Says(places: Places?, place: Place, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    if (places == null) return Box(modifier) { content() }
    val isSaying = place in places.said
    Box(modifier) {
        Box(if (isSaying) Modifier.alpha(0f).clearAndSetSemantics {} else Modifier) { content() }
        // Nothing under the words takes a press meant for them.
        if (isSaying) Box(Modifier.matchParentSize().pointerInput(Unit) { detectTapGestures {} })
        PlaceTurning(places, place, Modifier.fillMaxWidth()) { said ->
            HeldMessage(places, place, said, Modifier.fillMaxWidth().align(Alignment.CenterStart)) {
                PlaceWords(
                    places, place, said, PlaceType.note, stands = false,
                    // A press on words alone takes them away.
                    Modifier.heightIn(min = 48.dp).padding(start = 12.dp, end = 4.dp)
                        .then(if (said.hasButton) Modifier else Modifier.clickable(interactionSource = null, indication = null) { places.finish(place) }),
                )
            }
        }
    }
}

/** What stands in a place, turning over as it changes. Nothing where nothing is said. */
@Composable
internal fun PlaceTurning(places: Places, place: Place, modifier: Modifier, content: @Composable BoxScope.(PlaceMessage) -> Unit) {
    AnimatedContent(
        places.said[place], modifier, transitionSpec = placeTurn(), contentAlignment = Alignment.CenterStart, contentKey = { it?.id }, label = "",
    ) { said -> Box { if (said != null) content(said) } }
}

// MARK: - The heading of a page

/** Where a page's title is on the screen now, null while it is not there. */
@Stable
internal class PageTitleFrame {
    var frame by mutableStateOf<Rect?>(null)
}

private val LocalPageTitle = staticCompositionLocalOf<PageTitleFrame?> { null }

/** This is the page's title, and what the page has to say stands here. It says where the person is, and is not there
 *  while something else is said in its place. */
@Composable
internal fun Modifier.pageTitle(places: Places?): Modifier {
    val title = LocalPageTitle.current
    if (places == null || title == null) return this
    DisposableEffect(title) { onDispose { title.frame = null } }
    val isSaying = places.heading(null) != null
    return onGloballyPositioned { title.frame = Rect(it.positionInRoot(), Size(it.size.width.toFloat(), it.size.height.toFloat())) }
        .then(if (isSaying) Modifier.alpha(0f) else Modifier)
}

/** A page and its heading: what has no place of its own on the page is said where its title is. Scrolled out of sight,
 *  the title comes down for it to the top of the page, on paper. [trailing]: what stands at the end of the title's line. */
@Composable
fun PageHeading(places: Places?, modifier: Modifier = Modifier, trailing: Dp = 0.dp, content: @Composable BoxScope.() -> Unit) {
    if (places == null) return Box(modifier, content = content)
    val title = remember { PageTitleFrame() }
    var origin by remember { mutableStateOf(Offset.Zero) }
    // Whatever room was kept on the page closes with it.
    DisposableEffect(places) { onDispose { places.pageMoved() } }
    Box(modifier.onGloballyPositioned { origin = it.positionInRoot() }) {
        CompositionLocalProvider(LocalPageTitle provides title) { content() }
        HeadingWords(places, places.heading(null), title, { origin }, trailing)
    }
}

/** The person moves the page: whatever room was kept on it can close now, under their own movement. */
@Composable
internal fun PageMoves(places: Places?, of: InteractionSource) {
    if (places == null) return
    LaunchedEffect(places, of) { of.interactions.collect { if (it is DragInteraction.Start) places.pageMoved() } }
}

/** The words themselves, over the title or, with no title in sight, on paper at the top. */
@Composable
internal fun HeadingWords(
    places: Places, said: Pair<Place, PlaceMessage>?, title: PageTitleFrame? = null, origin: () -> Offset = { Offset.Zero }, trailing: Dp = 0.dp, modifier: Modifier = Modifier,
) {
    AnimatedContent(said, modifier.fillMaxWidth(), transitionSpec = placeTurn(), contentKey = { it?.second?.id }, label = "") { now ->
        val (place, message) = now ?: return@AnimatedContent Box(Modifier)
        val density = LocalDensity.current
        val stands = isLargeText() && message.hasButton
        val at = title?.frame?.let { Rect(it.topLeft - origin(), it.size) }?.takeIf { it.top >= 0 }
        // More words than the title has room for lie on paper too, from where the title is.
        val isTitle = at != null && message.text.length < FITS && !stands
        val top = if (at == null) 8.dp else with(density) { (at.center.y.toDp() - 24.dp).coerceAtLeast(0.dp) }
        val ground = currentGround()
        Box(Modifier.padding(top = top).padding(horizontal = if (isTitle) 0.dp else 12.dp)) {
            HeldMessage(
                places, place, message,
                Modifier.fillMaxWidth().padding(end = if (isTitle) trailing else 0.dp)
                    // The title itself is out of the way, so there the words need nothing behind them but the page.
                    .then(if (isTitle) Modifier.background(ground.tokens.canvas.toColor()) else Modifier.noticePaper(ground)),
            ) {
                PlaceWords(
                    places, place, message, PlaceType.page, stands,
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 16.dp, end = if (message.hasButton) 2.dp else 16.dp, top = 4.dp, bottom = 4.dp),
                )
            }
        }
    }
}

/** What a room has to say where it has no clue bar to say it in: on paper under its own bar. */
@Composable
fun RoomSays(notices: RoomNoticeModel, modifier: Modifier = Modifier) = HeadingWords(notices.places, notices.places.heading(notices.gameId), modifier = modifier)

/** An invite that waits, on a page with no heading of its own to say it. */
@Composable
fun HeldInviteSays(places: Places, modifier: Modifier = Modifier) = HeadingWords(places, places.said[Place.HeldInvite]?.let { Place.HeldInvite to it }, modifier = modifier)

private const val FITS = 110

/** Solid paper with a hairline and a soft shadow, for a message that is read once over whatever is behind it. */
internal fun Modifier.noticePaper(ground: GridGround): Modifier {
    val shape = RoundedCornerShape(18.dp)
    return shadow(10.dp, shape, clip = false).clip(shape).background(ground.tokens.cell.toColor())
        .border(1.dp, ground.tokens.cell.mixed(ground.tokens.ink, 0.3).toColor(), shape)
}
