// The check vote on the phone, design/check-vote/UX.md U2, U8 and U11: two keys. The room asks whether to check its
// puzzle, and the keyboard turns into the two answers. The board, the clue and everything over them stay as they were.
//
//   The letters come first. Whoever is typing, in the middle of a rebus or in the clue list has a small pair of keys at
//   the end of the clue bar, and the keyboard turns once they rest. A key pressed while the keyboard turns is a letter,
//   and turns it back.
//   Only somebody with an answer to give has their letters taken. Everybody else has the small pair.
//   Your own face sits in the socket between the two keys until you have answered, and falls to Keep solving as the
//   time runs out, which is what saying nothing comes to.
//   Who has answered is seen at once, and how only once you have.
//   What it came to is said by the clue bar, and stays until the person does something in the room.
//
// The twin of iOS VoteLayer. Android's own: the system's back puts the two keys away, as it does a keyboard.

package crossy.ui.vote

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.dp
import crossy.store.VoteView
import crossy.ui.ClueSlotType
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.RosterList
import crossy.ui.RosterMember
import crossy.ui.SolveLayout
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.isLargeText
import crossy.ui.fittedStyle
import crossy.ui.inplace.ClueBarState
import crossy.ui.inplace.clueType
import crossy.ui.inplace.placeTurn
import crossy.ui.layoutFrame
import crossy.ui.rememberTouchExploration
import crossy.ui.toColor
import crossy.ui.withTabularNumerals
import kotlinx.coroutines.delay

/** What the vote was, drawn until the keyboard is back. */
private class Drawn(val people: List<Voter>, val question: String)

/** Over the deck and the clue slot, in the layout's own frames. [isBusy]: half a rebus, the clue list, the fan or the
 *  facts are what the hands are on. [isSomebodyPressed]: a person round the board has the clue's place. [member]: with no name for somebody who has left. [announce]: what a screen reader is told. [onTurn]: the letters are about to go. */
@Composable
internal fun VoteLayer(
    keys: VoteKeys, turn: KeyTurn, bar: ClueBarState, layout: SolveLayout, ground: GridGround, avatars: RosterAvatars, vote: VoteView?, act: CheckVoteAct, me: String?, isBusy: Boolean,
    isSomebodyPressed: Boolean, reduceMotion: Boolean, member: (String) -> RosterMember, announce: (String) -> Unit, onTurn: () -> Unit,
) {
    val hasReader = rememberTouchExploration()
    val answer = keys.answer
    val model = if (vote == null || !keys.isOpen) null else CheckVoteModel.of(vote, me) { id -> member(id).displayName }
    val people = model?.electors.orEmpty().map { one ->
        val isMe = one.userId == me
        val own = if (isMe && answer != null) (if (answer) ElectorBallot.APPROVED else ElectorBallot.REJECTED) else one.ballot
        Voter(member(one.userId), own, isMe, isAsker = one.userId == model?.proposerId)
    }
    val question = model?.let {
        // The reader's own answer is in before the room says it back.
        VoteWords.question(if (answer != null && me != null) it.answered(me) else it, keys.word, answer != null) { id -> RosterList.displayName(member(id)) }
    }.orEmpty()
    val last = remember { arrayOf(Drawn(emptyList(), "")) }
    SideEffect { if (model != null) last[0] = Drawn(people, question) }

    val wants = keys.wantsKeys(isBusy, turn.isRested, hasReader)
    val turns by rememberUpdatedState(onTurn)
    LaunchedEffect(wants, reduceMotion) {
        if (wants) turns()
        turn.go(wants, reduceMotion)
    }
    BackHandler(enabled = wants) { keys.putAway() }
    val showsPair = model != null && !wants
    LaunchedEffect(showsPair) { bar.standPair(if (showsPair) VotePairSize.ROOM else 0.dp) }
    DisposableEffect(bar) { onDispose { bar.standPair(0.dp) } }

    val said by rememberUpdatedState(announce)
    LaunchedEffect(keys.word) { keys.word?.let { said(VoteWords.said(it)) } }
    // Whoever does not see a face fall is told.
    LaunchedEffect(keys.vote?.id, keys.vote?.end) {
        val wait = (keys.vote?.end ?: return@LaunchedEffect) - keys.face.time() - 10
        if (wait <= 0) return@LaunchedEffect
        delay((wait * 1000).toLong())
        if (keys.hasAnswerToGive) said(Copy.check.vote.announce.tenSeconds)
    }

    if (turn.isAway) {
        val now = if (model != null) Drawn(people, question) else last[0]
        TurnedKeys(
            turn, layout, ground, avatars, now, keys.face, keys.vote?.id, showsSides = !keys.isOpen || keys.showsSides, reduceMotion, keys.toLetters.takeIf { keys.isOpen },
            Modifier.layoutFrame(layout.deck),
        )
    }
    val slot = layout.clueSlot
    AnimatedVisibility(
        showsPair,
        Modifier.layoutFrame(Rect(slot.right - 5 - VotePairSize.WIDTH.value, slot.top + 5, slot.right - 5, slot.bottom - 5))
            // Read after the clue, and before the keys.
            .semantics { isTraversalGroup = true; traversalIndex = 1f },
        enter = if (reduceMotion) fadeIn(tween(180)) else fadeIn(tween(180)) + scaleIn(spring(0.85f, 247f), 0.5f),
        exit = if (reduceMotion) fadeOut(tween(180)) else fadeOut(tween(140)) + scaleOut(tween(180), 0.5f),
    ) {
        val drawn = if (model != null) people else last[0].people
        VotePair(
            drawn, ground, avatars, keys.showsSides, reduceMotion, model?.question.orEmpty(), keys::open, if (keys.hasAnswerToGive) keys::give else null, Modifier.fillMaxSize(),
        )
    }
    Result(act, keys.isOpen, isSomebodyPressed, bar, layout, ground, Modifier.layoutFrame(slot))
}

/** The keyboard at whatever point of the turn it is. */
@Composable
private fun TurnedKeys(
    turn: KeyTurn, layout: SolveLayout, ground: GridGround, avatars: RosterAvatars, drawn: Drawn, face: VoteFace, vote: Int?, showsSides: Boolean, reduceMotion: Boolean,
    onLetters: (() -> Unit)?, modifier: Modifier,
) {
    if (drawn.people.isEmpty()) return
    val deck = layout.deck
    val size = Size(deck.width, deck.height)
    val isLarge = isLargeText()
    Box(
        // Until half way the letters are under here and have the touches.
        modifier.then(if (turn.lettersTakeTouches) Modifier else Modifier.pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } } })
            .semantics { isTraversalGroup = true; traversalIndex = 2f },
    ) {
        if (!reduceMotion) {
            KeysTurning(turn, layout, remember(drawn.people, size, isLarge) { VoteKeysLayout(drawn.people, size, isLarge, showsSides = false) }, ground)
        }
        if (!turn.lettersTakeTouches || reduceMotion) {
            TwoKeys(
                drawn.people, face, ground, avatars, drawn.question, size, showsSides, reduceMotion, vote, isLive = { turn.isLive }, onLetters,
                Modifier.graphicsLayer {
                    val t = ((turn.turned - 0.7f) / 0.28f).coerceIn(0f, 1f)
                    alpha = if (reduceMotion) turn.turned else t * t * (3 - 2 * t)
                },
            )
        }
    }
}

/** What the vote came to, said by the clue bar on its own paper, and there until the person does something in the room,
 *  so that whoever looked away reads it when they look back. */
@Composable
private fun Result(act: CheckVoteAct, isOpen: Boolean, isSomebodyPressed: Boolean, bar: ClueBarState, layout: SolveLayout, ground: GridGround, modifier: Modifier) {
    var said by remember { mutableStateOf<VoteCameTo?>(null) }
    var actsBefore by remember { mutableIntStateOf(0) }
    var isRead by remember { mutableStateOf(false) }
    fun clear() {
        said = null
        bar.sayResult(false)
    }
    LaunchedEffect(act) {
        val next = VoteWords.said(act)
        if (next == null) {
            // What it came to stands on. A check that never came back does not.
            if (said?.isPassing == true) clear()
            return@LaunchedEffect
        }
        said = next
        isRead = false
        actsBefore = bar.acts
        bar.sayResult(true)
        delay(LEAST_MS)
        isRead = true
    }
    LaunchedEffect(bar.acts, isRead, said) { if (said?.isPassing == false && isRead && bar.acts != actsBefore) clear() }
    LaunchedEffect(isOpen) { if (isOpen) clear() }
    DisposableEffect(bar) { onDispose { bar.sayResult(false) } }
    AnimatedContent(said.takeIf { bar.showsResult(isSomebodyPressed) }, modifier, transitionSpec = placeTurn(), contentAlignment = Alignment.CenterStart, contentKey = { it?.text }, label = "") { one ->
        // Clear of an Undo that is small at the end.
        val clear = bar.tile + bar.pair
        Row(
            Modifier.fillMaxSize().padding(start = ClueSlotType.HORIZONTAL_PADDING.dp, end = ClueSlotType.HORIZONTAL_PADDING.dp + clear),
            horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            if (one == null) return@Row
            val room = (layout.clueSlot.width - ClueSlotType.HORIZONTAL_PADDING * 2 - 10).dp - clear
            val style = fittedStyle(listOfNotNull(one.text, one.more), clueType(layout.slotType).withTabularNumerals(), room)
            Text(one.text, color = ground.tokens.ink.toColor(), style = style, maxLines = 1, softWrap = false)
            if (one.more != null) Text(one.more, color = CrewColors.quiet(ground), style = style, maxLines = 1, softWrap = false)
        }
    }
}

/** Long enough to be read by somebody who was looking. */
private const val LEAST_MS = 1_600L
