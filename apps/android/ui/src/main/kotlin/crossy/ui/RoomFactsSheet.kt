// The room-facts sheet (owner ruling 2026-07-10: the time pill is the room's facts; twin of apps/ios
// RoomFactsSheet.swift). A tap on the time pill mid-solve presents this sheet: the room's name, the
// live clock as the headline, the puzzle's facts when known, and (for the host) the End game action
// under a hairline, one two-beat confirm. A mid-solve surface only: at completion the pill seals and
// stands as the record, and the caller gates the summon to `ongoing`, so a tap on a terminal pill does
// nothing. The words and operations are pure (RoomFactsContent, FactsOperations, RoomFactsClock); the
// clock ticks against `now` on a 1 Hz loop, the bar clock's own arithmetic. A solid token surface (the
// glass register is a later material pass); the behavior is in.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import crossy.ui.copy.Copy
import crossy.ui.vote.CHECK_HOLD_MS
import crossy.ui.vote.checkHoldFraction
import crossy.ui.crews.CrewColors

/** The header's spoken line (twin of iOS RoomFactsSheet.accessibilityLine): the name, the clock, each
 *  puzzle fact, then the checked line, folded with common.list.series. The visible " · " between facts
 *  is a separator in code, so the spoken line never reads it. */
internal fun factsAccessibilityLine(label: String, clock: String, facts: List<String>, checkedLine: String? = null): String =
    CopyLists.series(listOf(label, clock) + facts + listOfNotNull(checkedLine))

/** The sheet's headline clock, one pure rule (twin of iOS RoomFactsClock): the ambient clock's value,
 *  which ticks against `now` while the room runs and freezes at the terminal instant (ID-2). The sheet
 *  stands only while the game is on (RoomScreen composes it under `ongoing` and drops it the moment the
 *  game completes), and completion stats arrive only with completion (PROTOCOL.md §4), so no stat ever
 *  reaches it. */
object RoomFactsClock {
    fun headline(
        firstFillAt: String?,
        freezeAt: String?,
        nowMillis: Long,
    ): String = AmbientClock.display(firstFillAt, freezeAt, nowMillis)
}

/** What the sheet says of the puzzle, from the game's view. */
data class RoomPuzzleFacts(val title: String? = null, val author: String? = null)

/** The sheet's words, derived once as plain strings (twin of iOS RoomFactsContent). Mid-solve the
 *  label is the room's name and the facts the puzzle's (title, byline), each dropped when
 *  absent; the detail line joins them with " · ", a separator in code (a variable list of facts). */
data class RoomFactsContent(val label: String, val facts: List<String>, val checkedLine: String? = null) {
    /** The visible facts line, or null when there are none. */
    val detail: String? get() = if (facts.isEmpty()) null else facts.joinToString(" · ")

    companion object {
        fun make(
            roomName: String,
            puzzle: RoomPuzzleFacts = RoomPuzzleFacts(),
            // The room's mid-solve check record (PROTOCOL.md §10, D27; design R10): a quiet, neutral
            // line among the facts, no attribution (the wire event carries no `by`). Nil until the
            // first accepted check.
            checkCount: Int = 0,
        ): RoomFactsContent {
            // A room called by its puzzle's title does not say the title again under it.
            val facts = listOfNotNull(puzzle.title.takeIf { it != roomName }, puzzle.author).filter { it.isNotEmpty() }
            return RoomFactsContent(
                label = roomName,
                facts = facts,
                checkedLine = checkedLine(checkCount),
            )
        }

        /** The R10 record (check.count), no zeros: null before the first check. */
        internal fun checkedLine(count: Int): String? = if (count < 1) null else Copy.check.count(count = count)
    }
}

/** The sheet's operations, derived once so the view renders no policy (twin of iOS FactsOperations).
 *  Two rows can stand: the room check (any host or solver, PROTOCOL.md §5, §10; D27) above the host's
 *  end-game (POST /games/{id}/abandon, host only, §12). A participant offered neither sees facts alone. */
data class FactsOperations(val check: Check?, val canEndGame: Boolean) {
    val hasAny: Boolean get() = check != null || canEndGame

    /** How many operation rows render (the check above end-game), the sheet-height input. */
    val rowCount: Int get() = (if (check != null) 1 else 0) + (if (canEndGame) 1 else 0)

    /** The check row's render facts (design R7): present means the row stands; enabled only when the
     *  grid is full, with the quiet remaining-cells hint teaching the gate below full. */
    data class Check(val emptyCells: Int) {
        // A negative input (a stand-in puzzle racing state) clamps to zero (R9: sequenced state only).
        val clampedEmpty: Int get() = maxOf(0, emptyCells)

        /** The grid-full gate (PROTOCOL.md §5: checkPuzzle requires a full grid). */
        val isEnabled: Boolean get() = clampedEmpty == 0

        /** The quiet trailing hint while the grid is short (check.emptySquares); null at full. */
        val hint: String? get() = if (clampedEmpty == 0) null else Copy.check.emptySquares(count = clampedEmpty)

        /** The disabled row's spoken line while the grid is short: the control, that it is
         *  unavailable, and how many squares are left (check.unavailable). */
        val unavailableDescription: String get() = Copy.check.unavailable(count = clampedEmpty)
    }

    companion object {
        /** `isHost` gates the destructive end-game; the check row needs a live check-capable transport
         *  (R8: the demo's loopback drops the command), a playing seat (spectators never see it,
         *  §5's host|solver), and carries the sequenced empty-cell count for its own enable gate (R9). */
        fun make(
            isHost: Boolean,
            isSpectator: Boolean,
            supportsCheck: Boolean,
            emptyCells: Int,
        ): FactsOperations = FactsOperations(
            check = if (supportsCheck && !isSpectator) Check(emptyCells) else null,
            canEndGame = isHost,
        )

        val none = FactsOperations(check = null, canEndGame = false)
    }
}

/** The check row's quiet trailing word: the squares left while the grid is short, the hold cue once
 *  a full multiplayer grid can propose (U3), nothing for a full solo grid (its confirm needs no cue). */
internal fun checkRowTrailing(check: FactsOperations.Check, holdToPropose: Boolean): String? =
    check.hint ?: if (holdToPropose) Copy.check.hold.cue else null

/**
 * The facts sheet as pixels. Presented by the composition root off the time pill's tap (gated to
 * ongoing). The 1 Hz loop keeps the headline honest while the room runs; [onEndGame] fires only after
 * the two-beat confirm.
 */
@Composable
fun RoomFactsSheet(
    ground: GridGround,
    content: RoomFactsContent,
    operations: FactsOperations,
    firstFillAt: String?,
    freezeAt: String?,
    // Check the puzzle for the room (PROTOCOL.md §5, §10; D32). In multiplayer this proposes an
    // attributed room vote, so the control is press-and-hold (design/check-vote/UX.md U3): a plain tap
    // opening a public vote is the mispress the ruling prevents. In a solo room the proposal
    // auto-passes, so the confirm dialog stands (there is no room to interpose). The caller re-derives
    // the grid-full gate at the propose moment (design R2) and owns the send.
    isSolo: Boolean = true,
    onCheckPuzzle: () -> Unit = {},
    onEndGame: () -> Unit,
    onDismiss: () -> Unit,
    // Whether this person has muted the room's clues (design/solve/ASKING.md A21). Null has no switch.
    isMuted: Boolean? = null,
    onMute: (Boolean) -> Unit = {},
    // Whether this person leaves the maker's pictures out (pictures/). Null has no switch.
    isPlainGrid: Boolean? = null,
    onPlainGrid: (Boolean) -> Unit = {},
) {
    val tokens = ground.tokens
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    var confirmingCheck by remember { mutableStateOf(false) }
    var confirmingEnd by remember { mutableStateOf(false) }
    // The 1 Hz headline tick: the room's shared clock ages while the sheet stands.
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1000)
        }
    }

    AppSheet(ground, onDismiss = onDismiss, halfway = true) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(top = 8.dp, bottom = 32.dp),
        ) {
            val label = content.label
            val clock = RoomFactsClock.headline(firstFillAt, freezeAt, now)
            // The facts read as one element (iOS accessibilityElement children:.ignore +
            // accessibilityLine "label, time, detail"); the End game row below stays its own node.
            Column(
                modifier = Modifier.fillMaxWidth().clearAndSetSemantics {
                    contentDescription = factsAccessibilityLine(label, clock, content.facts, content.checkedLine)
                },
            ) {
                Text(
                    label,
                    color = tokens.number.toColor(),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    clock,
                    color = tokens.ink.toColor(),
                    fontSize = 52.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = androidx.compose.ui.text.TextStyle.Default.withTabularNumerals(),
                    modifier = Modifier.padding(top = 10.dp),
                )
                content.detail?.let { detail ->
                    Text(
                        detail,
                        color = tokens.number.toColor(),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }
                // The check record (R10): quiet and neutral, no attribution (the wire event carries
                // no `by`, D27). Its own line below the facts detail, tabular so the count sits still.
                content.checkedLine?.let { checkedLine ->
                    Text(
                        checkedLine,
                        color = tokens.number.toColor(),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        style = androidx.compose.ui.text.TextStyle.Default.withTabularNumerals(),
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }
            }
            // The operations block (the check above end-game, R7): air, one hairline, air, then the
            // rows, rendered only when at least one stands. The check row's remaining-cells hint sits
            // INSIDE the standard row height at the trailing edge, no extra slot.
            if (operations.hasAny || isMuted != null || isPlainGrid != null) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(top = 22.dp, bottom = 14.dp)
                        .height(1.dp)
                        .background(tokens.number.toColor().copy(alpha = 0.28f)),
                )
                operations.check?.let { check ->
                    // Multiplayer proposes a public vote, so the control is press-and-hold (U3); solo
                    // keeps the confirm dialog. The propose action re-derives nothing here (the caller
                    // owns the grid-full re-check and the send) and closes the sheet.
                    val holdToPropose = check.isEnabled && !isSolo
                    val proposeCheck = { confirmingCheck = false; onCheckPuzzle(); onDismiss() }

                    // The hold state: the gesture sets the press start, the frame loop advances the
                    // fill, and the completion timer proposes at threshold; any early release clears
                    // the start, cancelling both cleanly (design U3: early release cancels).
                    var holdStartMs by remember { mutableStateOf<Long?>(null) }
                    var holdNowMs by remember { mutableLongStateOf(0L) }
                    LaunchedEffect(holdStartMs) {
                        val start = holdStartMs ?: return@LaunchedEffect
                        while (holdStartMs == start) { withFrameMillis { holdNowMs = System.currentTimeMillis() } }
                    }
                    LaunchedEffect(holdStartMs) {
                        val start = holdStartMs ?: return@LaunchedEffect
                        delay(CHECK_HOLD_MS)
                        if (holdStartMs == start) { holdStartMs = null; proposeCheck() } // the hold filled: propose
                    }
                    val fill = holdStartMs?.let { checkHoldFraction(holdNowMs - it) } ?: 0f

                    val gesture = when {
                        // The grid-short disabled row: name it and mark it disabled so TalkBack does
                        // not present it as an actionable control (fix 8). The hint carries the reason.
                        !check.isEnabled -> Modifier.clearAndSetSemantics {
                            contentDescription = check.unavailableDescription
                            disabled()
                        }
                        holdToPropose -> Modifier
                            .pointerInput(check.isEnabled) {
                                awaitEachGesture {
                                    awaitFirstDown(requireUnconsumed = false)
                                    val start = System.currentTimeMillis()
                                    holdStartMs = start
                                    holdNowMs = start
                                    waitForUpOrCancellation() // suspends until lift or cancel
                                    // If the completion timer already proposed, holdStartMs is null;
                                    // otherwise this is an early release, which cancels the fill.
                                    if (holdStartMs == start) holdStartMs = null
                                }
                            }
                            // The accessible activation path (U3): TalkBack cannot perform a timed
                            // hold, so a custom click action proposes directly. The name is the
                            // visible text, so Voice Access answers to what it sees (ACCESSIBILITY.md
                            // A7); the click label names the act. clearAndSetSemantics so the child
                            // Texts are not read twice (fix 8).
                            .clearAndSetSemantics {
                                contentDescription = Copy.check.action
                                onClick(label = Copy.check.propose) { proposeCheck(); true }
                            }
                        else -> Modifier.pointerInput(Unit) { detectTapGestures { confirmingCheck = true } }
                    }

                    Box(modifier = Modifier.fillMaxWidth().height(44.dp).then(gesture)) {
                        // The fill affordance (U3): a warm-gold sweep behind the row that tracks the
                        // hold; it recedes to nothing on an early release. The gold ties the control to
                        // the ring the completed hold ignites (AnalysisPalette.gold, ID-8, never a
                        // roster color).
                        if (fill > 0f) {
                            Box(
                                Modifier
                                    .fillMaxHeight()
                                    .fillMaxWidth(fill)
                                    .background(AnalysisPalette.gold(ground).toColor().copy(alpha = 0.18f)),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxSize(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                Copy.check.action,
                                // The gate teaches through tone: full is ink, short is the quiet number
                                // color (disabled), never red (a check is non-destructive).
                                color = if (check.isEnabled) tokens.ink.toColor() else tokens.number.toColor(),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            // The multiplayer hint teaches the gesture; solo keeps the plain confirm and
                            // shows only the grid-full hint. The remaining-cells hint wins while short.
                            val trailing = checkRowTrailing(check, holdToPropose)
                            trailing?.let { hint ->
                                Spacer(Modifier.weight(1f))
                                Text(
                                    hint,
                                    color = tokens.number.toColor(),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                    style = androidx.compose.ui.text.TextStyle.Default.withTabularNumerals(),
                                )
                            }
                        }
                    }
                }
                if (isPlainGrid != null) SwitchRow(Copy.solve.plainGrid, isPlainGrid, ground, onPlainGrid)
                if (isMuted != null) SwitchRow(Copy.asking.mute.mute, isMuted, ground, onMute, line = Copy.asking.mute.footer)
                if (operations.canEndGame) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                            .pointerInput(Unit) { detectTapGestures { confirmingEnd = true } },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            Copy.room.endGame.action,
                            color = tokens.ink.toColor(),
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
        }
    }

    if (confirmingCheck) {
        AlertDialog(
            onDismissRequest = { confirmingCheck = false },
            containerColor = tokens.canvas.toColor(),
            title = { Text(Copy.check.confirm.title, color = tokens.ink.toColor()) },
            text = { Text(Copy.check.confirm.body, color = tokens.number.toColor()) },
            confirmButton = {
                TextButton(onClick = {
                    confirmingCheck = false
                    onCheckPuzzle()
                    onDismiss()
                }) { Text(Copy.check.confirm.action) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingCheck = false }) { Text(Copy.check.confirm.cancel) }
            },
        )
    }

    if (confirmingEnd) {
        AlertDialog(
            onDismissRequest = { confirmingEnd = false },
            containerColor = tokens.canvas.toColor(),
            title = { Text(Copy.room.endGame.title, color = tokens.ink.toColor()) },
            text = { Text(Copy.room.endGame.body, color = tokens.number.toColor()) },
            confirmButton = {
                TextButton(onClick = {
                    confirmingEnd = false
                    onEndGame()
                    onDismiss()
                }) { Text(Copy.room.endGame.confirm) }
            },
            dismissButton = {
                TextButton(onClick = { confirmingEnd = false }) { Text(Copy.room.endGame.cancel) }
            },
        )
    }
}

/** One of the person's own switches for this room, with a [line] under its name where that does not say it all. */
@Composable
private fun SwitchRow(name: String, isOn: Boolean, ground: GridGround, onChange: (Boolean) -> Unit, line: String? = null) {
    val tokens = ground.tokens
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(isOn, role = Role.Switch, onValueChange = onChange).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, color = tokens.ink.toColor(), fontSize = 16.sp, fontWeight = FontWeight.Medium)
            line?.let { Text(it, color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 18.sp) }
        }
        Switch(isOn, onCheckedChange = null)
    }
}
