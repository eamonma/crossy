// The active-clue bar (DESIGN.md §10: "a tappable active-clue bar"; iOS ClueChrome). Shows the clue
// running through the cursor with prev/next controls that step the word cycle, and grows an expand
// affordance into the clue browser: a tap on the clue opens a scrollable Across/Down list where a tap
// jumps the cursor to a clue. The browser marks the active row and washes the crossing and
// cross-referenced rows (achromatic emphasis, DESIGN.md §3; D26), and de-emphasizes a fully filled
// word. iOS melts the bar into the browser as one glass surface (SP-i1); here the browser is a bottom
// sheet on a solid token surface (the glass melt is a later material pass), with swipe-down to dismiss
// carried by the sheet. A near-pure function of the resolved clue and the browser rows; the room screen
// owns clue selection, the step intents, and the jump.
//
// A COMPLETED room grows the analysis surface (owner ruling 2026-07-13; iOS ClueChrome ~217-284): the
// bar's rest content becomes the gold "Analysis" door, and the browser sheet gains a Clues/Analysis
// segmented pair (AnalysisTabPicker), the Analysis tab showing the post-game AnalysisPanel. The ongoing
// room's bar is untouched (the `completed` branch is the only new path).

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy

/** The active clue in plain values: its number, its direction and its prose. A null clue renders an
 *  empty bar so the room chrome keeps its height before a clue resolves. */
data class ActiveClue(val number: Int, val isAcross: Boolean, val text: String) {
    /** The bar's fixed-width tag, `12A` (solve.clueTag, design/solve/UX.md's clue slot). */
    val tag: String get() = Copy.solve.clueTag(number = number, direction = directionCode(isAcross))
}

/** The direction's select code for solve.direction.name, solve.clueTag, solve.clueName and
 *  solve.grid.cursor. */
internal fun directionCode(isAcross: Boolean): String = if (isAcross) "across" else "down"

/** The bar's spoken line, one whole message: the clue's spoken name, then its prose. With no clue on
 *  this axis both args are empty, the bar's empty state. */
internal fun clueBarSpeech(clue: ActiveClue?): String = Copy.solve.speech.clue(
    label = clue?.let { Copy.solve.clueName(number = it.number, direction = directionCode(it.isAcross)) }.orEmpty(),
    clue = clue?.text.orEmpty(),
)

/** A clue list row's spoken line: the same message as the bar's, so a row names its direction too. */
internal fun clueRowSpeech(row: ClueBrowserRow): String = Copy.solve.speech.clue(
    label = Copy.solve.clueName(number = row.number, direction = directionCode(row.isAcross)),
    clue = row.text,
)

/** A clue list row's spoken state: the clue the cursor is in, a filled clue, or nothing. */
internal fun clueRowState(row: ClueBrowserRow): String? = when {
    row.isCurrent -> Copy.solve.clueList.current
    row.isDimmed -> Copy.solve.clueList.filled
    else -> null
}

@Composable
fun ClueBar(
    clue: ActiveClue?,
    ground: GridGround,
    modifier: Modifier = Modifier,
    // The clue browser's rows (ClueBrowser.rows), Across then Down; empty renders no expand affordance
    // (the demo room and previews pass nothing, so the bar stays the plain stepping bar).
    acrossRows: List<ClueBrowserRow> = emptyList(),
    downRows: List<ClueBrowserRow> = emptyList(),
    onPrev: () -> Unit = {},
    onNext: () -> Unit = {},
    // Jump the cursor to a browser row (the room screen sets the selection and closes the browser).
    onJump: (ClueBrowserRow) -> Unit = {},
    // The completed room grows the analysis surface (owner ruling 2026-07-13). False mid-solve, where
    // the bar stays exactly the stepping bar; true swaps the rest content for the gold Analysis door and
    // the sheet for the tabbed Clues/Analysis surface.
    completed: Boolean = false,
    // The analysis fetch's state, shown under the Analysis tab (read only when `completed`).
    analysisPhase: AnalysisModel.Phase = AnalysisModel.Phase.Idle,
    // The room's people, for the legend and moment names/colors (same list the roster reads).
    analysisMembers: List<RosterMember> = emptyList(),
    selfUserId: String? = null,
    // Fired when the completed room's analysis surface is opened, so the room can kick the idempotent
    // fetch on a tab-open as well as on the completion edge.
    onOpenAnalysis: () -> Unit = {},
    // The legend's solver isolation (iOS 877b504): the isolated solver (null = everyone) and the tap
    // intent, forwarded to the panel; the room owns the state on its MosaicMoment. Null intent keeps
    // the legend rows plain (the bloom in flight, previews).
    isolatedSolverId: String? = null,
    onIsolateSolver: ((String) -> Unit)? = null,
    // The completion card share intent (design/post-game/SHARE.md; Wave 14.6), forwarded to the
    // analysis panel's header. Null when the game cannot be shared (the demo room, an unfinished
    // game), where the "Share card" affordance never appears.
    onShareCard: (() -> Unit)? = null,
    // Who solved the puzzle, the panel eyebrow's select code (solvedCompany); read only when `completed`.
    company: String = solvedCompany(null, null),
    // The "vote wins the stage" signal (Wave 15.12, U8): a bump collapses an open browser sheet so a
    // pending check vote is never hidden behind it. Zero (the default) never collapses.
    collapseSignal: Int = 0,
    // The pencil key (D33) at the bar's trailing end, after next clue: on, it wears graphite. Null
    // hides it (a spectator, a terminal room, the demo room and previews), so the bar is unchanged.
    pencil: PencilKey? = null,
) {
    val tokens = ground.tokens
    val hasBrowser = acrossRows.isNotEmpty() || downRows.isNotEmpty()
    var expanded by remember { mutableStateOf(false) }
    // A vote opening (collapseSignal bumps) closes the browser: the card wins the stage. Guarded so the
    // first composition (signal 0) never force-closes; only a bump after an open collapses it.
    LaunchedEffect(collapseSignal) { if (collapseSignal > 0) expanded = false }
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = tokens.cell.toColor(),
        contentColor = tokens.ink.toColor(),
    ) {
        if (completed) {
            // The finished bar's affordance into the analysis (iOS analysisDoor): the gold ANALYSIS
            // label and a chevron; a tap opens the sheet on the Analysis tab.
            AnalysisDoor(ground) { expanded = true; onOpenAnalysis() }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Chevron("‹", Copy.solve.previousClue, tokens.number.toColor(), onPrev)
                androidx.compose.foundation.layout.Column(
                    modifier = Modifier
                        .weight(1f)
                        // The whole clue is the expand affordance (iOS: the bar row melts open); it opens
                        // the browser when there is one to open (a live room), a no-op otherwise. One merged
                        // element reads the clue label and prose; a button that shows all clues where one opens.
                        .then(
                            if (hasBrowser) {
                                Modifier.semantics(mergeDescendants = true) {
                                    contentDescription = clueBarSpeech(clue)
                                    role = Role.Button
                                    stateDescription = Copy.solve.clueList.show
                                }
                            } else {
                                Modifier.semantics(mergeDescendants = true) {}
                            },
                        )
                        .pointerInput(hasBrowser) {
                            if (hasBrowser) detectTapGestures { expanded = true }
                        },
                ) {
                    Text(
                        clue?.tag.orEmpty(),
                        color = tokens.number.toColor(),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        clue?.text.orEmpty(),
                        color = tokens.ink.toColor(),
                        fontSize = 16.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Chevron("›", Copy.solve.nextClue, tokens.number.toColor(), onNext)
                pencil?.let { PencilKeyButton(it, ground) }
            }
        }
    }

    if (expanded && (hasBrowser || completed)) {
        ClueBrowserSheet(
            acrossRows = acrossRows,
            downRows = downRows,
            ground = ground,
            onJump = { row -> onJump(row); expanded = false },
            onDismiss = { expanded = false },
            completed = completed,
            analysisPhase = analysisPhase,
            analysisMembers = analysisMembers,
            selfUserId = selfUserId,
            onOpenAnalysis = onOpenAnalysis,
            isolatedSolverId = isolatedSolverId,
            onIsolateSolver = onIsolateSolver,
            onShareCard = onShareCard,
            company = company,
        )
    }
}

/** The gold Analysis door, the completed bar's rest content (iOS analysisDoor): analysis.title in
 *  capitals in the text gold, a trailing chevron in the line gold, over a faint gold ground. A tap melts
 *  the sheet open on the Analysis tab. One button named for the tab it opens, so TalkBack stops once
 *  and Voice Access's "tap Analysis" finds it (ACCESSIBILITY.md A7). */
@Composable
private fun AnalysisDoor(ground: GridGround, onTap: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(AnalysisPalette.doorWash(ground).toColor())
            .pointerInput(Unit) { detectTapGestures { onTap() } }
            .padding(horizontal = 16.dp, vertical = 14.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = Copy.analysis.title
                role = Role.Button
                onClick { onTap(); true }
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            Copy.analysis.title.uppercase(),
            color = AnalysisPalette.goldText(ground).toColor(),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 1.4.sp,
        )
        Text(
            "›",
            color = AnalysisPalette.gold(ground).toColor(),
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

/** The clue browser: the scrollable Across/Down list the bar opens (iOS ClueChrome.browserList). A
 *  bottom sheet carries the swipe-down dismissal; a tap on a row jumps and closes. The active row wears
 *  a quiet ink wash, the crossing word half of one, a cross-referenced clue a fainter rung, and a
 *  filled word de-emphasizes (achromatic emphasis, DESIGN.md §3). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ClueBrowserSheet(
    acrossRows: List<ClueBrowserRow>,
    downRows: List<ClueBrowserRow>,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    onDismiss: () -> Unit,
    completed: Boolean = false,
    analysisPhase: AnalysisModel.Phase = AnalysisModel.Phase.Idle,
    analysisMembers: List<RosterMember> = emptyList(),
    selfUserId: String? = null,
    onOpenAnalysis: () -> Unit = {},
    isolatedSolverId: String? = null,
    onIsolateSolver: ((String) -> Unit)? = null,
    onShareCard: (() -> Unit)? = null,
    company: String = solvedCompany(null, null),
    endgameClues: Boolean = false,
) {
    val tokens = ground.tokens
    val sheetState = rememberModalBottomSheetState()
    // A completed room opens on the Analysis tab (the gold door leads there); the picker switches to the
    // clue sections. A live room never carries the tab pair (AnalysisChrome.tabbed), so this is Clues.
    var tab by remember { mutableStateOf(if (completed) AnalysisTab.ANALYSIS else AnalysisTab.CLUES) }
    // Kick the idempotent fetch whenever the Analysis tab is the one showing (the tab-open edge, beside
    // the completion edge the room already drives).
    LaunchedEffect(tab, completed) {
        if (AnalysisChrome.showsAnalysis(completed, tab)) onOpenAnalysis()
    }
    // The sheet's bottom bleed: the ModalBottomSheet draws edge to edge and its default insets
    // (BottomSheetDefaults.windowInsets) pad only the top and sides, so the scroll content bleeds
    // under the system navigation bar, the Android twin of iOS's melt geometry overshooting the
    // safe-area bottom by ChromeLayout.sheetBottomBleed. The completed sheet grows tall enough to
    // scroll, so margin the completed scroll by that same bleed (margin == bleed, iOS commit
    // 78237ad) and its last analysis rows land above the nav bar instead of under it. Mid-solve the
    // clue list is short and anchored, so no margin then, matching iOS's `completed ? bleed : 0`.
    val bleed = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = tokens.canvas.toColor(),
        contentColor = tokens.ink.toColor(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp)
                .padding(bottom = 24.dp + if (completed) bleed else 0.dp),
        ) {
            if (AnalysisChrome.tabbed(completed)) {
                AnalysisTabPicker(
                    selection = tab,
                    onSelect = { tab = it },
                    modifier = Modifier.padding(top = 8.dp, bottom = 4.dp),
                )
            }
            if (AnalysisChrome.showsAnalysis(completed, tab)) {
                AnalysisPanel(
                    phase = analysisPhase,
                    members = analysisMembers,
                    selfUserId = selfUserId,
                    ground = ground,
                    isolatedSolverId = isolatedSolverId,
                    onIsolateSolver = onIsolateSolver,
                    onShareCard = onShareCard,
                    company = company,
                )
            } else {
                ClueBrowserSection(Copy.solve.direction.name(direction = directionCode(isAcross = true)), acrossRows, ground, onJump, endgameClues)
                ClueBrowserSection(Copy.solve.direction.name(direction = directionCode(isAcross = false)), downRows, ground, onJump, endgameClues)
            }
        }
    }
}

@Composable
private fun ClueBrowserSection(
    title: String,
    rows: List<ClueBrowserRow>,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    endgameClues: Boolean,
) {
    if (rows.isEmpty()) return
    val tokens = ground.tokens
    Text(
        title.uppercase(),
        color = tokens.number.toColor(),
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .padding(start = 6.dp, top = 12.dp, bottom = 4.dp)
            .semantics { heading() },
    )
    for (row in rows) {
        ClueBrowserRowItem(row, ground, onJump, endgameClues)
    }
}

@Composable
private fun ClueBrowserRowItem(
    row: ClueBrowserRow,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    endgameClues: Boolean,
) {
    val tokens = ground.tokens
    // Achromatic emphasis (DESIGN.md §3): the current word leans on a quiet ink wash, the crossing word
    // on half of one, a referenced clue on a fainter rung, everything else nothing.
    val wash = when {
        row.isCurrent -> 0.10f
        row.isCrossing -> 0.05f
        row.isReferenced -> 0.03f
        else -> 0f
    }
    // One spoken row (iOS browserList row label): the clue's spoken name and prose merge, and the
    // active/filled state rides as a state word.
    val rowState = clueRowState(row)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp)
            .then(if (endgameClues) Modifier.heightIn(min = 48.dp) else Modifier)
            .clip(RoundedCornerShape(10.dp))
            .background(tokens.ink.toColor().copy(alpha = wash))
            .semantics(mergeDescendants = true) {
                contentDescription = clueRowSpeech(row)
                role = Role.Button
                if (rowState != null) stateDescription = rowState
                onClick { onJump(row); true }
            }
            .pointerInput(row) { detectTapGestures { onJump(row) } }
            .padding(horizontal = 8.dp, vertical = 8.dp)
            .alpha(if (row.isDimmed) 0.4f else 1f),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            "${row.number}",
            color = tokens.number.toColor(),
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            style = TextStyle.Default.withTabularNumerals(),
            modifier = Modifier.size(width = 26.dp, height = 20.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
        Text(
            row.text,
            color = tokens.ink.toColor(),
            fontSize = 14.sp,
            fontWeight = if (row.isCurrent) FontWeight.SemiBold else FontWeight.Normal,
            modifier = Modifier.weight(1f),
        )
    }
}

/** The pencil key's state and its one intent (D33): the room owns the mode, the key only shows it. */
data class PencilKey(val on: Boolean, val onToggle: () -> Unit)

/** The pencil key: a pencil glyph on the bar's quiet ground, wearing the graphite of the letters it
 *  will write while pencil is on (the glyph turns to the square's paper over it). One toggle for
 *  TalkBack, named once; the system speaks on or off. */
@Composable
private fun PencilKeyButton(key: PencilKey, ground: GridGround) {
    val tokens = ground.tokens
    val fill = if (key.on) ground.graphite.toColor() else androidx.compose.ui.graphics.Color.Transparent
    val glyph = if (key.on) ground.board.cell.toColor() else tokens.number.toColor()
    androidx.compose.foundation.layout.Box(
        modifier = Modifier
            .size(36.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(fill)
            .toggleable(value = key.on, role = Role.Switch, onValueChange = { key.onToggle() })
            .semantics { contentDescription = Copy.solve.pencil.name },
        contentAlignment = Alignment.Center,
    ) {
        PencilGlyph(glyph, Modifier.size(18.dp))
    }
}

/** A pencil drawn on a 24-unit square, tip at the lower left: the body, a break
 *  before the eraser, and the sharpened cone, one colour. Drawn rather than borrowed so it needs no icon pack. */
@Composable
private fun PencilGlyph(color: androidx.compose.ui.graphics.Color, modifier: Modifier) {
    androidx.compose.foundation.Canvas(modifier) {
        val u = size.minDimension / 24f
        rotate(-45f) {
            val cx = size.width / 2f
            val cy = size.height / 2f
            val half = 3.2f * u
            // The body to the cone's shoulder, then a break, then the eraser.
            drawRoundRect(
                color,
                topLeft = androidx.compose.ui.geometry.Offset(cx - 6f * u, cy - half),
                size = androidx.compose.ui.geometry.Size(9.6f * u, 2 * half),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(0.6f * u),
            )
            drawRoundRect(
                color,
                topLeft = androidx.compose.ui.geometry.Offset(cx + 4.8f * u, cy - half),
                size = androidx.compose.ui.geometry.Size(3.4f * u, 2 * half),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(1.2f * u),
            )
            // The sharpened cone and its point.
            val cone = androidx.compose.ui.graphics.Path().apply {
                moveTo(cx - 6.6f * u, cy - half)
                lineTo(cx - 11f * u, cy)
                lineTo(cx - 6.6f * u, cy + half)
                close()
            }
            drawPath(cone, color)
        }
    }
}

@Composable
private fun Chevron(glyph: String, label: String, color: androidx.compose.ui.graphics.Color, onTap: () -> Unit) {
    // The tap loop is keyed on nothing, so it calls the latest handler: the room rebuilds next and
    // previous word over the board as it stands, and the handler from the first tap would skip full
    // clues against the board as it stood then.
    val currentOnTap by rememberUpdatedState(onTap)
    Text(
        glyph,
        color = color,
        fontSize = 26.sp,
        modifier = Modifier
            .size(36.dp)
            .semantics { contentDescription = label; role = Role.Button }
            .pointerInput(Unit) { detectTapGestures { currentOnTap() } }
            .padding(top = 2.dp),
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
    )
}
