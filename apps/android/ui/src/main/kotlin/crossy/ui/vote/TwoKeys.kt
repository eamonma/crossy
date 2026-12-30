// The two keys, drawn (VoteLayer.kt): one word each on the letters' own surface, the reader's own face, and everybody
// else. The twin of iOS TwoKeys.

package crossy.ui.vote

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateOffsetAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import crossy.ui.CheckGlyph
import crossy.ui.GridGround
import crossy.ui.PencilGlyph
import crossy.ui.RosterAvatars
import crossy.ui.RosterMember
import crossy.ui.asks.AskFace
import crossy.ui.copy.Copy
import crossy.ui.crews.isLargeText
import crossy.ui.fittedStyle
import crossy.ui.fixedSp
import crossy.ui.inplace.FittedWords
import crossy.ui.keySurface
import crossy.ui.layoutFrame
import crossy.ui.puckIdentity
import crossy.ui.toColor

/** People may go a little past their place (iOS Motion.Springs.celebration). */
internal fun <T> settling(reduceMotion: Boolean): AnimationSpec<T> = if (reduceMotion) tween(180) else spring(0.78f, 195f)

/** How deep the reader's colour is under a face that has only landed, and once the answer is given. */
private const val LOOSE = 0.17f
private const val GIVEN = 0.30f

/** The two keys and everybody at them, in the keyboard's own frame. It knows nothing of a room. */
@Composable
internal fun TwoKeys(
    people: List<Voter>,
    face: VoteFace,
    ground: GridGround,
    avatars: RosterAvatars,
    question: String,
    size: Size,
    showsSides: Boolean,
    reduceMotion: Boolean,
    /** Which vote this is. A finger that came down for the last one has nothing of the next. */
    vote: Int?,
    /** The keys take a finger now. */
    isLive: () -> Boolean,
    /** The way back to the letters. Null for somebody who still has an answer to give. */
    onLetters: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val isLarge = isLargeText()
    val layout = remember(people, size, isLarge, showsSides, onLetters != null) { VoteKeysLayout(people, size, isLarge, showsSides, hasLetters = onLetters != null) }
    val ink = ground.tokens.ink.toColor()
    val me = people.firstOrNull { it.isMe }
    val color = me?.let { ground.rosterColor(puckIdentity(it.id, it.member.wireColor)).toColor() }
    SideEffect { face.stand(layout.seats, isStill = reduceMotion) }
    Box(modifier.size(size.width.dp, size.height.dp)) {
        val sides = VoteWords.sides(people, showsSides)
        AnimatedContent(
            question, Modifier.layoutFrame(layout.words), transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(180)) }, label = "",
        ) { text ->
            Box(
                Modifier.fillMaxSize().semantics(mergeDescendants = true) {
                    heading()
                    sides?.let { stateDescription = it }
                },
                contentAlignment = Alignment.CenterStart,
            ) {
                FittedWords(text, TextStyle(fontSize = fixedSp(if (isLarge) 30f else 21f), lineHeight = 1.18.em, fontWeight = FontWeight.Bold), ink)
            }
        }
        if (onLetters != null) {
            Box(
                Modifier.layoutFrame(Rect(size.width - 52, 0f, size.width, 48f)).clip(CircleShape)
                    .clickable(role = Role.Button, onClick = onLetters).semantics { contentDescription = Copy.check.vote.letters },
                contentAlignment = Alignment.Center,
            ) { KeyboardGlyph(ink, Modifier.size(24.dp, 17.dp)) }
        }
        if (me != null) Socket(layout, ink)
        VoteKey(isCheck = false, layout, face, ground, color, isLarge, isGiven = me?.ballot == ElectorBallot.REJECTED)
        VoteKey(isCheck = true, layout, face, ground, color, isLarge, isGiven = me?.ballot == ElectorBallot.APPROVED)
        for (one in people) {
            val spot = layout.faces[one.id] ?: continue
            key(one.id) { Other(one.member, spot, ground, avatars, reduceMotion) }
        }
        if (me != null) {
            OwnFace(me.member, face, ground, avatars, layout.seats.radius)
            Box(Modifier.layoutFrame(Rect(0f, layout.keep.top, size.width, size.height)).voteTouch(face, vote, layout.keep.top, isLive))
        }
    }
}

@Composable
private fun Other(member: RosterMember, spot: VoteKeysLayout.Spot, ground: GridGround, avatars: RosterAvatars, reduceMotion: Boolean) {
    val at by animateOffsetAsState(spot.at, settling(reduceMotion), label = "")
    val size by animateFloatAsState(spot.size, settling(reduceMotion), label = "")
    val shown by animateFloatAsState(if (spot.isPale) 0.4f else 1f, tween(180), label = "")
    AskFace(
        member, FACE.dp, ground, avatars,
        Modifier.graphicsLayer {
            translationX = (at.x - FACE / 2) * density
            translationY = (at.y - FACE / 2) * density
            scaleX = size / FACE
            scaleY = size / FACE
            alpha = shown
        },
    )
}

/** What the others' faces are drawn at, before they are made the size there is room for. */
private const val FACE = 46f

/** Whose the place between the keys is. Part of the ground, so nothing moves when the face goes. */
@Composable
private fun Socket(layout: VoteKeysLayout, ink: Color) {
    val seat = layout.seats
    Box(Modifier.clearAndSetSemantics {}) {
        Box(Modifier.layoutFrame(Rect(seat.socket, seat.radius)).background(ink.copy(alpha = 0.07f), CircleShape))
        if (layout.saysYou) {
            val top = seat.socket.y + seat.radius + 2
            Box(Modifier.layoutFrame(Rect(layout.socket.left, top, layout.socket.right, top + 16)), contentAlignment = Alignment.Center) {
                val words = Copy.room.you
                Text(words, color = ink, style = fittedStyle(listOf(words), TextStyle(fontSize = fixedSp(12f), lineHeight = 1.2.em, fontWeight = FontWeight.Bold), layout.socket.width.dp), maxLines = 1, softWrap = false)
            }
        }
    }
}

/** One key: the word over a seat, neither of which ever moves. All of the key, in its own shape, takes the reader's
 *  colour as their face comes over it, deeper as the answer goes in, with a rim once it is given. */
@Composable
private fun VoteKey(isCheck: Boolean, layout: VoteKeysLayout, face: VoteFace, ground: GridGround, color: Color?, isLarge: Boolean, isGiven: Boolean) {
    val frame = if (isCheck) layout.check else layout.keep
    val middle = (if (isCheck) layout.checkMiddle else layout.keepMiddle) - frame.left
    val words = if (isCheck) Copy.check.vote.checkIt else Copy.check.vote.keepSolving
    val ink = ground.tokens.ink.toColor()
    val surface = keySurface(ground)
    val seat = layout.seats
    val rest = if (isCheck) VoteFaceHold.Rest.CHECK else VoteFaceHold.Rest.KEEP
    Box(
        Modifier
            .layoutFrame(frame)
            .drawWithCache {
                val shape = voteKeyPath(Rect(Offset.Zero, size), layout.socket.translate(-frame.left, -frame.top).px(density).takeIf { color != null }, VoteKeysLayout.CORNER * density)
                onDrawBehind {
                    drawPath(shape, surface)
                    // The only part that is drawn again as the face moves, under the words, which keep their own ink.
                    val hold = face.hold
                    if (color == null || hold == null) return@onDrawBehind
                    val lit = hold.lit(rest)
                    val sure = hold.sure(rest, face.now)
                    if (lit <= 0f) return@onDrawBehind
                    drawPath(shape, color.copy(alpha = lit * (LOOSE + (GIVEN - LOOSE) * sure)))
                    if (sure > 0f) clipPath(shape) { drawPath(shape, color.copy(alpha = lit * sure * sure), style = Stroke(6.dp.toPx())) }
                }
            }
            .then(
                if (color == null) Modifier.clearAndSetSemantics {} else Modifier.semantics(mergeDescendants = true) {
                    contentDescription = words
                    role = Role.Button
                    selected = isGiven
                    onClick { face.choose(isCheck); true }
                },
            ),
    ) {
        if (color != null) {
            Box(
                Modifier.layoutFrame(Rect(Offset(middle, seat.socket.y - frame.top), seat.radius)).background(ink.copy(alpha = 0.06f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                val quiet = ink.copy(alpha = 0.55f)
                if (isCheck) CheckGlyph(quiet, Modifier.size((seat.radius * 0.8f).dp)) else PencilGlyph(quiet, Modifier.size((seat.radius * 0.95f).dp))
            }
        }
        val half = minOf(middle, frame.width - middle) - 6
        val tall = if (isLarge) 26f else 22f
        val line = if (isLarge) 23f else 21f
        Box(Modifier.layoutFrame(Rect(middle - half, line - tall / 2, middle + half, line + tall / 2)).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
            val style = TextStyle(fontSize = fixedSp(if (isLarge) 21f else 17f), lineHeight = 1.2.em, fontWeight = FontWeight.Bold)
            Text(words, color = ink, style = fittedStyle(listOf(words), style, (half * 2).dp), maxLines = 1, softWrap = false)
        }
    }
}

/** The reader's own face, wherever it is this frame. It stands off the key while it can still be taken away for nothing,
 *  and is down on the key once the answer is given. */
@Composable
private fun OwnFace(member: RosterMember, face: VoteFace, ground: GridGround, avatars: RosterAvatars, radius: Float) {
    AskFace(
        member, (radius * 2).dp, ground, avatars,
        Modifier.graphicsLayer {
            val hold = face.hold
            alpha = if (hold == null) 0f else 1f
            if (hold == null) return@graphicsLayer
            translationX = (hold.at.x - radius) * density
            translationY = (hold.at.y - radius) * density
            val up = if (hold.isHeld) 1.25f else 1 - hold.sure(hold.rest, face.now)
            shadowElevation = (0.5f + 6 * up) * density
            shape = CircleShape
        },
    )
}

/** One finger, anywhere on the two keys. What it is on never moves or changes size, so its points are the finger's
 *  own. [top]: where that is, in the keyboard's dp. */
@Composable
private fun Modifier.voteTouch(face: VoteFace, vote: Int?, top: Float, isLive: () -> Boolean): Modifier {
    val live by rememberUpdatedState(isLive)
    val above by rememberUpdatedState(top)
    return pointerInput(face, vote) {
        fun dp(p: Offset) = Offset(p.x / density, p.y / density + above)
        awaitEachGesture {
            val down = awaitFirstDown()
            down.consume()
            if (!live()) return@awaitEachGesture
            val speed = VelocityTracker().apply { addPosition(down.uptimeMillis, down.position) }
            face.down(dp(down.position))
            var isLifted = false
            try {
                while (!isLifted) {
                    val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                    // The system took the touch away: a lift that has been answered already.
                    if (!change.pressed && change.isConsumed) break
                    speed.addPosition(change.uptimeMillis, change.position)
                    if (change.pressed) {
                        if (change.position != change.previousPosition) face.move(dp(change.position))
                    } else {
                        val thrown = speed.calculateVelocity()
                        isLifted = true
                        face.up(dp(change.position), Offset(thrown.x / density, thrown.y / density))
                    }
                    change.consume()
                }
            } finally {
                if (!isLifted) face.cancel()
            }
        }
    }
}

/** A keyboard, which the core icons have not. */
@Composable
private fun KeyboardGlyph(ink: Color, modifier: Modifier) = Canvas(modifier) {
    val line = 1.8.dp.toPx()
    drawRoundRect(ink, Offset(line / 2, line / 2), Size(size.width - line, size.height - line), CornerRadius(size.height * 0.22f), Stroke(line))
    val dot = size.height * 0.13f
    for (row in 0..1) for (i in 0..3) {
        drawRoundRect(ink, Offset(size.width * (0.2f + 0.2f * i) - dot / 2, size.height * (0.28f + 0.19f * row) - dot / 2), Size(dot, dot), CornerRadius(dot * 0.3f))
    }
    drawRoundRect(ink, Offset(size.width * 0.32f, size.height * 0.68f - dot / 2), Size(size.width * 0.36f, dot), CornerRadius(dot * 0.4f))
}
