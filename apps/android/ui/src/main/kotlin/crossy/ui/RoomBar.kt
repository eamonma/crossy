// The room's top chrome (iOS RoomBar): a back affordance, the room name, the roster as a tappable puck
// cluster (opening the participant list), a share affordance, and the time pill carrying the room's
// vital signs. The time pill is the room's facts (owner ruling 2026-07-10): the weather dot and the
// ambient clock while the room runs, a quiet seal at completion (a check beside the frozen clock), the
// bare frozen clock when a host ended it; a tap presents the facts sheet (RoomScreen gates the summon
// to `ongoing`). The pill is one button whose spoken label carries the time; the connection's turn is
// announced by the weather dot, a separate polite live region, so the ticking clock never
// re-announces. Share emits the canonical short invite link (iOS ShareMenu, PROTOCOL.md §12), shown
// only when there is a code (onShare non-null). A near-pure function of the render model's presence,
// cursors, and sync; the room screen owns the exit, share, tap-facts, and roster action intents.

package crossy.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Cursor
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.store.SyncState
import kotlinx.coroutines.delay
import crossy.ui.copy.Copy
import crossy.ui.crews.LocalCrewsWaiting

@Composable
fun RoomBar(
    // The room's name, or its untitled name (roomTitle), resolved by the room screen.
    title: String,
    participants: List<Participant>,
    cursors: Map<String, Cursor>,
    selfUserId: String?,
    sync: SyncState,
    status: GameStatus,
    // The timer's origin and its freeze instant (ID-2; root DESIGN.md D15): the clock ticks from the
    // first fill and stops at the terminal instant (completedAt, or abandonedAt for a host-ended room).
    firstFillAt: String?,
    freezeAt: String?,
    // The time the puzzle was solved in (Stats.headlineSolveSeconds), once the room has said it.
    solvedSeconds: Int? = null,
    ground: GridGround,
    // Who solved the puzzle, the sealed pill's select code (solvedCompany); unread while the game is on.
    company: String,
    modifier: Modifier = Modifier,
    // False while a finished room waits to hear how long it took: the pill's place is kept and nothing is said.
    timeKnown: Boolean = true,
    // The resolved-avatar bridge for the bar's pucks and the roster sheet's (threaded from :app; the demo
    // room and previews pass the no-cache provider, which renders everyone as their initial).
    avatars: RosterAvatars = RosterAvatars.none,
    onExit: () -> Unit = {},
    onShare: (() -> Unit)? = null,
    // A tap on the time pill; RoomScreen gates the facts summon to `ongoing`.
    onTapTime: () -> Unit = {},
    // The roster actions (RoomScreen / the composition root own the seams): jump the local selection to
    // a member's cursor, kick a member (host), promote a spectator to solver.
    onGoTo: (RosterCursor) -> Unit = {},
    onKick: (String) -> Unit = {},
    onJoinIn: () -> Unit = {},
    // The instant (epoch millis) the driver's next reconnect dial is due, or null when none is
    // scheduled. The time pill counts it down while reconnecting; ignored in every other state.
    reconnectRetryAt: Long? = null,
    // Whether the roster sheet stands over the room: while it does the board is not on screen, so a
    // flare arriving then shows nothing (design/solve/FLARE.md F16).
    onRosterOpenChange: (Boolean) -> Unit = {},
    // Steps back from the board to everyone round it, and comes back (around/). A press on the faces then does
    // this, and holding them opens the list. Null where there is no board to step back from, or no room to: a
    // press opens the list, as it always did.
    onStepBack: (() -> Unit)? = null,
) {
    val tokens = ground.tokens
    val members = remember(participants, cursors, selfUserId) {
        RosterList.membersFrom(participants, cursors, selfUserId)
    }
    var rosterOpen by remember { mutableStateOf(false) }
    LaunchedEffect(rosterOpen) { onRosterOpenChange(rosterOpen) }

    Surface(modifier = modifier.fillMaxWidth(), color = tokens.canvas.toColor(), contentColor = tokens.ink.toColor()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Invitations waiting outside the room: all that a board says of them (vectors/crews/
            // placement.json), beside the way out. Zero leaves the button as it was.
            val waiting = LocalCrewsWaiting.current
            Row(
                Modifier
                    .semantics(mergeDescendants = true) {
                        contentDescription = Copy.room.back
                        role = Role.Button
                        if (waiting > 0) stateDescription = Copy.crews.waiting.count(count = waiting)
                    }
                    .pointerInput(Unit) { detectTapGestures { onExit() } },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "‹",
                    color = tokens.ink.toColor(),
                    fontSize = 24.sp,
                    modifier = Modifier.size(28.dp).clearAndSetSemantics {},
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
                if (waiting > 0) {
                    Text(
                        "$waiting", color = tokens.ink.toColor(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clearAndSetSemantics {},
                    )
                }
            }
            Text(
                title,
                color = tokens.ink.toColor(),
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            RosterCluster(members, ground, avatars, onStepBack) { rosterOpen = true }
            if (onShare != null) ShareChip(ground, onShare)
            Box(if (timeKnown) Modifier else Modifier.alpha(0f).clearAndSetSemantics {}) {
                RoomTimePill(sync, status, firstFillAt, freezeAt, solvedSeconds, ground, reconnectRetryAt, company, onTapTime)
            }
        }
    }

    if (rosterOpen) {
        RosterMenu(
            members = members,
            selfUserId = selfUserId,
            ground = ground,
            avatars = avatars,
            onGoTo = onGoTo,
            onKick = onKick,
            onJoinIn = onJoinIn,
            onDismiss = { rosterOpen = false },
        )
    }
}

/** The bar's puck cluster (iOS RosterList.cluster): the solvers-only pucks in presence order, the rest
 *  collapsed to a +N, tappable to open the participant list. Renders nothing before the roster lands
 *  (no welcome, no seed), so the bar shows no hollow chrome. */
@Composable
private fun RosterCluster(members: List<RosterMember>, ground: GridGround, avatars: RosterAvatars, onStepBack: (() -> Unit)?, onOpen: () -> Unit) {
    val (pucks, overflow) = remember(members) { RosterList.cluster(members) }
    if (pucks.isEmpty()) return
    val tokens = ground.tokens
    // A press by a screen reader opens the list, which has everything in it, and stepping back is an action by
    // name: a list behind a hold is one nobody is told of.
    val spoken = rememberTouchExploration()
    val step by rememberUpdatedState(onStepBack)
    val open by rememberUpdatedState(onOpen)
    val haptics = LocalHapticFeedback.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        modifier = Modifier
            // One spoken cluster with the room's head count (iOS RosterList label): the pucks below are
            // decorative once the cluster names the roster.
            .semantics(mergeDescendants = true) {
                contentDescription = Copy.room.roster.label(count = members.size)
                role = Role.Button
                onClick { (if (spoken) null else step)?.invoke() ?: open(); true }
                if (onStepBack != null) {
                    onLongClick(label = Copy.room.roster.title) { open(); true }
                    customActions = listOf(CustomAccessibilityAction(Copy.room.around.step) { step?.invoke(); true })
                }
            }
            .pointerInput(spoken, onStepBack == null) {
                detectTapGestures(
                    onLongPress = if (onStepBack == null) null else { _ ->
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        open()
                    },
                    onTap = { (if (spoken) null else step)?.invoke() ?: open() },
                )
            },
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy((-7).dp)) {
            for (member in pucks) {
                Box(modifier = Modifier.alpha(if (member.connected) 1f else 0.5f)) {
                    RosterPuck(
                        userId = member.userId,
                        displayName = member.displayName,
                        ground = ground,
                        diameter = 22.dp,
                        wireColor = member.wireColor,
                        avatar = avatars.bitmap(member.avatarUrl),
                    )
                }
            }
        }
        if (overflow > 0) {
            Text(
                Copy.room.overflow(count = overflow),
                color = tokens.number.toColor(),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

// The share affordance: a quiet pill matching the time pill idiom. Tapping it opens the room's share
// surface (iOS ShareMenu: copy-link, system-share, show-QR over the invite link). The menu and the QR
// sheet (ShareSheet) live in :ui and are pure over the link, but the composition root PRESENTS them,
// because the invite code and short link live there and cannot reach this chip through RoomScreen (an
// untouched sibling region); onShare is that "open the share surface" intent.
@Composable
private fun ShareChip(ground: GridGround, onShare: () -> Unit) {
    val tokens = ground.tokens
    Surface(
        color = tokens.cell.toColor(),
        contentColor = tokens.ink.toColor(),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(10.dp),
        modifier = Modifier
            .semantics { contentDescription = Copy.room.share.action; role = Role.Button }
            .pointerInput(Unit) { detectTapGestures { onShare() } },
    ) {
        Text(Copy.room.share.action, fontSize = 11.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
    }
}

/** What a room is called: its own name, else its puzzle's title, as its lobby card reads
 *  ([headline]). Null when neither has one, and [roomTitle] says the grid's size. */
fun roomName(name: String?, puzzleTitle: String?): String? =
    name?.takeIf { it.isNotBlank() } ?: puzzleTitle?.takeIf { it.isNotBlank() }

/** The room's title: its name, or the untitled room's name from its grid, width first (the same
 *  words its card shows in the lobby). */
internal fun roomTitle(roomName: String?, cols: Int, rows: Int): String =
    roomName?.takeIf { it.isNotBlank() } ?: Copy.common.untitledRoom(cols = cols, rows = rows)

/** What the time pill speaks (iOS TimePillRegister.accessibilityLabel), as two nodes. [label] is the
 *  pill's own spoken name, which carries the clock and so changes every second while the room runs;
 *  [liveRegion] is the weather dot's, the connection word alone, the only part announced as it
 *  changes. A ticking clock never reaches the live region (TalkBack would re-announce it each
 *  second); null when the pill has no weather (a finished room). [isButton] is whether the pill is a
 *  button at all: a finished room's tap does nothing (RoomScreen gates the facts summon to ongoing),
 *  so the sealed and the ended pill carry no role and no tap, and promise nothing. */
internal data class TimePillSpeech(val label: String, val liveRegion: String?, val isButton: Boolean = true)

/** [company] is the solved room's select code ([solvedCompany]), read only once the game is solved. */
internal fun timePillSpeech(status: GameStatus, sync: SyncState, clock: String, company: String): TimePillSpeech = when (status) {
    GameStatus.ONGOING -> {
        val connection = RoomWeather.connectionCode(sync)
        TimePillSpeech(
            label = Copy.room.clock.live(connection = connection, time = clock),
            liveRegion = Copy.room.connection.status(connection = connection),
        )
    }
    GameStatus.COMPLETED ->
        TimePillSpeech(label = Copy.room.clock.solved(company = company, time = clock), liveRegion = null, isButton = false)
    GameStatus.ABANDONED ->
        TimePillSpeech(label = Copy.room.clock.ended(time = clock), liveRegion = null, isButton = false)
}

/** The time pill (iOS RoomTimePill): the room's vital signs, then its record. Mid-solve the weather dot
 *  and the ambient clock stand together (a reconnect adds the quiet countdown beside the dot); a
 *  completed room seals the pill with a check beside the frozen clock; a host-ended room keeps the
 *  frozen clock alone. The clock ticks on a 1 Hz loop (the only thing in the room that ticks at rest),
 *  tabular so it never jitters. A tap reports up (RoomScreen gates the facts summon to `ongoing`);
 *  the sealed and the ended pill take none. */
@Composable
private fun RoomTimePill(
    sync: SyncState,
    status: GameStatus,
    firstFillAt: String?,
    freezeAt: String?,
    solvedSeconds: Int?,
    ground: GridGround,
    reconnectRetryAt: Long?,
    company: String,
    onTap: () -> Unit,
) {
    val tokens = ground.tokens
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    // The 1 Hz clock: it ages the shared timer every second while the room runs, and ages the reconnect
    // countdown down beside the dot. A frozen (terminal) clock reads a fixed value, so the tick is a
    // harmless no-op there.
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1000)
        }
    }
    val clock = AmbientClock.display(solvedSeconds, firstFillAt, freezeAt, now)
    val speech = timePillSpeech(status, sync, clock, company)
    Surface(
        color = tokens.cell.toColor(),
        contentColor = tokens.number.toColor(),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(10.dp),
        modifier = Modifier
            // One button whose spoken label carries the clock (iOS TimePillRegister). Deliberately
            // not a live region: the label changes every second, so a live region here would make
            // TalkBack re-announce the pill on every tick. The weather dot announces the connection.
            // A finished room's pill is no button: its tap does nothing, so it takes no role and no tap.
            .semantics(mergeDescendants = true) {
                contentDescription = speech.label
                if (speech.isButton) role = Role.Button
            }
            .then(if (speech.isButton) Modifier.pointerInput(Unit) { detectTapGestures { onTap() } } else Modifier),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            when (status) {
                GameStatus.ONGOING -> {
                    // The weather cluster: a reconnect names its countdown ("Back in Ns") beside the
                    // dot; live and resyncing carry only the dot (the terse pill, DESIGN.md §8).
                    val line = if (RoomWeather.showsCountdown(sync)) RoomWeather.reconnectLine(reconnectRetryAt, now) else null
                    if (line != null) {
                        Text(
                            line,
                            color = tokens.number.toColor(),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            style = TextStyle.Default.withTabularNumerals(),
                        )
                    }
                    // The dot is the pill's live region, a node of its own so the pill's merged label
                    // (which ticks) stays out of it: it says only the connection word, so TalkBack
                    // announces the connection's turn (connected, catching up, reconnecting) and
                    // nothing else.
                    WeatherDot(
                        RoomWeather.dot(sync),
                        ground,
                        modifier = speech.liveRegion?.let { word ->
                            Modifier.semantics(mergeDescendants = true) {
                                contentDescription = word
                                liveRegion = LiveRegionMode.Polite
                            }
                        } ?: Modifier,
                    )
                }
                // The solved seal: a quiet check in the weather's tone, the record that the room
                // finished (achromatic like all chrome, DESIGN.md §3).
                GameStatus.COMPLETED -> SealCheck(ground)
                // A host-ended room retires the weather and keeps the frozen clock alone.
                GameStatus.ABANDONED -> Unit
            }
            Text(
                clock,
                color = tokens.number.toColor(),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                style = TextStyle.Default.withTabularNumerals(),
            )
        }
    }
}

/** The weather dot's three registers (iOS WeatherDot; DESIGN.md §8): a filled dot when calm, a slow
 *  opacity pulse while breathing (resync), a hollow ring while dimmed (connecting / reconnecting).
 *  Achromatic (§3): the tone is the quiet `number` ink, weather being the room's state, not a person.
 *  Reduce Motion holds the breath at half strength instead of moving (§7). */
@Composable
private fun WeatherDot(register: RoomWeather.Dot, ground: GridGround, modifier: Modifier = Modifier) {
    val tone = ground.tokens.number.toColor()
    val reduceMotion = rememberReduceMotion()
    when (register) {
        RoomWeather.Dot.CALM ->
            Box(modifier.size(7.dp).clip(CircleShape).background(tone))
        RoomWeather.Dot.BREATHING -> {
            val alpha = if (reduceMotion) {
                0.5f
            } else {
                val transition = rememberInfiniteTransition(label = "weather-breath")
                val pulsed by transition.animateFloat(
                    initialValue = 1f,
                    targetValue = 0.25f,
                    animationSpec = infiniteRepeatable(tween(1200), RepeatMode.Reverse),
                    label = "weather-breath-alpha",
                )
                pulsed
            }
            Box(modifier.size(7.dp).clip(CircleShape).background(tone.copy(alpha = alpha)))
        }
        RoomWeather.Dot.DIMMED ->
            Box(modifier.size(7.dp).clip(CircleShape).border(1.5.dp, tone, CircleShape))
    }
}

/** The solved seal: a small check drawn in the quiet tone (no icon dependency; a hand-drawn tick keeps
 *  the pill achromatic and self-contained). */
@Composable
private fun SealCheck(ground: GridGround) {
    val tone = ground.tokens.number.toColor()
    Canvas(Modifier.size(11.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = w * 0.16f)
        drawLine(tone, Offset(w * 0.18f, h * 0.55f), Offset(w * 0.42f, h * 0.80f), strokeWidth = stroke.width)
        drawLine(tone, Offset(w * 0.42f, h * 0.80f), Offset(w * 0.84f, h * 0.24f), strokeWidth = stroke.width)
    }
}
