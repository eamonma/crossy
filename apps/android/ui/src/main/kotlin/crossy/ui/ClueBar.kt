// The clue slot and the clue list (design/solve/UX.md, Home Row; iOS ClueChrome). The slot shows the
// clue running through the cursor in a frame that never changes size (SolveLayout.clueSlot): the clue
// arrows left it for the verb row, so it is all text. A tap opens the clue browser, a scrollable
// Across/Down list where a tap jumps the cursor to a clue. The browser marks the active row and washes
// the crossing and cross-referenced rows (achromatic emphasis, DESIGN.md §3; D26), and de-emphasizes a
// fully filled word. iOS opens its list over the keys (17.4); here it is still a bottom sheet on a solid
// token surface, with swipe-down to dismiss carried by the sheet.
//
// A COMPLETED room grows the analysis surface (owner ruling 2026-07-13; iOS ClueChrome): the slot keeps
// its frame as the gold "Analysis" door, and the browser sheet gains a Clues/Analysis segmented pair
// (AnalysisTabPicker), the Analysis tab showing the post-game AnalysisPanel.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.AlignmentLine
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextIndent
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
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

/** The clue slot (design/solve/UX.md, Home Row; iOS ClueChrome at rest): one constant frame per device
 *  class and text size, read off SolveLayout, all text. The label runs in at the start of the first
 *  line in a fixed column sized to the puzzle's widest tag, so the clue's first glyph has one position
 *  for the whole puzzle; the lines the clue takes are centred in the slot; a longer clue steps its type
 *  once (ClueSlotType, over real line counts from the text measurer) and fades at its tail past that.
 *  A tap opens the clue list. While a rebus entry composes, the entry takes the slot's frame (the
 *  interim rebus rule). A completed room's slot is the gold Analysis door. The list itself stays the
 *  bottom sheet (ClueBrowserSheet); the room owns whether it is open, so the vote and Escape can
 *  close it. */
@Composable
fun ClueSlot(
    layout: SolveLayout,
    clue: ActiveClue?,
    ground: GridGround,
    // The puzzle's largest clue number, which sizes the run-in label column.
    maxClueNumber: Int,
    modifier: Modifier = Modifier,
    // The rebus entry in flight (null when closed): it composes in the slot's frame.
    rebusBuffer: String? = null,
    // The clue browser's rows (ClueBrowser.rows), Across then Down; empty renders no list to open.
    acrossRows: List<ClueBrowserRow> = emptyList(),
    downRows: List<ClueBrowserRow> = emptyList(),
    browserOpen: Boolean = false,
    onBrowserOpenChange: (Boolean) -> Unit = {},
    // Jump the cursor to a browser row (the room sets the selection; the list closes).
    onJump: (ClueBrowserRow) -> Unit = {},
    // The completed room grows the analysis surface (owner ruling 2026-07-13): the slot becomes the gold
    // Analysis door and the sheet gains the Clues/Analysis tabs.
    completed: Boolean = false,
    analysisPhase: AnalysisModel.Phase = AnalysisModel.Phase.Idle,
    analysisMembers: List<RosterMember> = emptyList(),
    selfUserId: String? = null,
    onOpenAnalysis: () -> Unit = {},
    isolatedSolverId: String? = null,
    onIsolateSolver: ((String) -> Unit)? = null,
    onShareCard: (() -> Unit)? = null,
    company: String = solvedCompany(null, null),
) {
    val tokens = ground.tokens
    val hasBrowser = acrossRows.isNotEmpty() || downRows.isNotEmpty()
    val open by rememberUpdatedState(onBrowserOpenChange)
    Box(
        modifier
            .clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp))
            .background(if (completed) AnalysisPalette.doorWash(ground).toColor() else tokens.cell.toColor()),
    ) {
        when {
            completed -> AnalysisDoor(ground) { open(true); onOpenAnalysis() }
            rebusBuffer != null -> RebusSlotContent(clue, rebusBuffer, ground, layout, maxClueNumber)
            else -> Box(
                Modifier
                    .fillMaxSize()
                    // The whole slot is the list's door: one element reads the clue's spoken name and prose,
                    // a button that shows all clues where one opens.
                    .then(
                        if (hasBrowser) {
                            Modifier.semantics(mergeDescendants = true) {
                                contentDescription = clueBarSpeech(clue)
                                role = Role.Button
                                stateDescription = Copy.solve.clueList.show
                                onClick { open(true); true }
                            }
                        } else {
                            Modifier.semantics(mergeDescendants = true) { contentDescription = clueBarSpeech(clue) }
                        },
                    )
                    .pointerInput(hasBrowser) {
                        if (hasBrowser) detectTapGestures { open(true) }
                    },
            ) {
                ClueSlotWords(clue, ground, layout, maxClueNumber)
            }
        }
    }

    if (browserOpen && (hasBrowser || completed)) {
        ClueBrowserSheet(
            acrossRows = acrossRows,
            downRows = downRows,
            ground = ground,
            onJump = { row -> onJump(row); open(false) },
            onDismiss = { open(false) },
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

private const val SLOT_CORNER_RADIUS = 14f

/** The run-in label column for a puzzle (iOS ClueSlotMeasure.labelColumn): wide enough for its widest
 *  tag (digits are tabular, so the most digits in either direction, measured through solve.clueTag so a
 *  translated tag still fits), plus the gap. Fixed for the puzzle's life at one text size. */
@Composable
private fun labelColumn(maxClueNumber: Int, scale: SlotTypeScale): Float {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val style = tagStyle(scale)
    return remember(maxClueNumber, scale, density, style) {
        val widest = "8".repeat(maxClueNumber.coerceAtLeast(1).toString().length).toInt()
        listOf(true, false).maxOf { across ->
            measurer.measure(Copy.solve.clueTag(number = widest, direction = directionCode(across)), style).size.width
        } / density.density + scale.labelGap
    }
}

/** The tag's dress (DESIGN.md §6): the scale's tag size, semibold, a touch of tracking, tabular digits. */
@Composable
private fun tagStyle(scale: SlotTypeScale): TextStyle = TextStyle(
    fontSize = fixedSp(scale.tag),
    fontWeight = FontWeight.SemiBold,
    letterSpacing = fixedSp(scale.tag * ClueSlotType.LABEL_TRACKING_EM),
).withTabularNumerals()

@Composable
private fun clueStyle(size: Float, line: Float, indent: Float): TextStyle = TextStyle(
    fontSize = fixedSp(size),
    lineHeight = fixedSp(line),
    fontWeight = FontWeight.Medium,
    textIndent = TextIndent(firstLine = fixedSp(indent)),
    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
)

/** The slot's words: the step chosen from the clue's real line counts at both sizes, the shown lines
 *  centred in the constant frame, the tag run in on the first line's baseline, the tail faded when the
 *  clue still does not fit. */
@Composable
private fun ClueSlotWords(clue: ActiveClue?, ground: GridGround, layout: SolveLayout, maxClueNumber: Int) {
    val tokens = ground.tokens
    val scale = layout.slotType
    val slot = layout.clueSlot
    val textWidth = slot.width - ClueSlotType.HORIZONTAL_PADDING * 2
    val column = labelColumn(maxClueNumber, scale)
    val regularStyle = clueStyle(scale.clue, scale.clueLine, column)
    val smallStyle = clueStyle(scale.step, scale.stepLine, column)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val widthPx = with(density) { textWidth.dp.roundToPx() }.coerceAtLeast(1)
    val text = clue?.text
    val (regular, small) = remember(text, widthPx, regularStyle, smallStyle) {
        if (text == null) {
            1 to 1
        } else {
            val constraints = Constraints(maxWidth = widthPx)
            val r = measurer.measure(text, regularStyle, constraints = constraints).lineCount
            val sm = if (scale.step == scale.clue) r else measurer.measure(text, smallStyle, constraints = constraints).lineCount
            r to sm
        }
    }
    val step = ClueSlotType.step(layout.deviceClass, scale, regular, small)
    val lineHeight = ClueSlotType.lineHeight(step, scale)
    val shown = ClueSlotType.shownLines(step, scale, regular, small)
    val top = ClueSlotType.topInset(slot.height, lineHeight, shown)
    Box(
        Modifier
            .fillMaxSize()
            .padding(start = ClueSlotType.HORIZONTAL_PADDING.dp, end = ClueSlotType.HORIZONTAL_PADDING.dp, top = top.dp),
    ) {
        if (clue == null) {
            Text(
                Copy.solve.noWord,
                color = tokens.number.toColor(),
                style = clueStyle(scale.clue, scale.clueLine, 0f),
            )
            return@Box
        }
        val style = if (step.fontSize == scale.clue) regularStyle else smallStyle
        val lastLineTop = lineHeight * (step.lineLimit - 1)
        Layout(
            content = {
                Text(clue.tag, color = tokens.number.toColor(), style = tagStyle(scale), maxLines = 1)
                Text(
                    clue.text,
                    color = tokens.ink.toColor(),
                    style = style,
                    maxLines = step.lineLimit,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier
                        .width(textWidth.dp)
                        .then(if (step.overflows) Modifier.tailFade(lastLineTop, lineHeight) else Modifier),
                )
            },
        ) { measurables, constraints ->
            val words = measurables[1].measure(constraints.copy(minHeight = 0))
            val tag = measurables[0].measure(Constraints())
            val wordsBase = words[FirstBaseline].takeIf { it != AlignmentLine.Unspecified } ?: 0
            val tagBase = tag[FirstBaseline].takeIf { it != AlignmentLine.Unspecified } ?: 0
            layout(words.width, words.height) {
                words.place(0, 0)
                tag.place(0, wordsBase - tagBase)
            }
        }
    }
}

/** The fade at the tail of a clue that does not fit: every line opaque but the last, whose trailing
 *  stretch fades out. */
private fun Modifier.tailFade(lastLineTop: Float, lineHeight: Float): Modifier = this
    .graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen)
    .drawWithContent {
        drawContent()
        val y = lastLineTop.dp.toPx()
        val h = lineHeight.dp.toPx()
        drawRect(
            brush = Brush.horizontalGradient(
                0f to Color.Black,
                0.55f to Color.Black,
                1f to Color.Transparent,
                startX = 0f,
                endX = size.width,
            ),
            topLeft = Offset(0f, y),
            size = Size(size.width, h),
            blendMode = BlendMode.DstIn,
        )
    }

/** The rebus entry composing in the slot's frame (iOS RebusSlotContent): the tag in the label column,
 *  the buffer as it grows with an ink caret, vertically centred. Committed by the deck's rebus key. */
@Composable
private fun RebusSlotContent(clue: ActiveClue?, buffer: String, ground: GridGround, layout: SolveLayout, maxClueNumber: Int) {
    val tokens = ground.tokens
    val scale = layout.slotType
    val column = labelColumn(maxClueNumber, scale)
    Row(
        modifier = Modifier
            .fillMaxSize()
            .semantics(mergeDescendants = true) { contentDescription = rebusFieldSpeech(buffer) }
            .padding(horizontal = ClueSlotType.HORIZONTAL_PADDING.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(clue?.tag.orEmpty(), color = tokens.number.toColor(), style = tagStyle(scale), modifier = Modifier.width(column.dp))
        if (buffer.isEmpty()) {
            Text(Copy.solve.rebus.placeholder, color = tokens.number.toColor(), fontSize = fixedSp(scale.rebus), fontWeight = FontWeight.Medium)
        } else {
            Text(buffer, color = tokens.ink.toColor(), fontSize = fixedSp(scale.rebus), fontWeight = FontWeight.SemiBold, letterSpacing = fixedSp(1.2f))
        }
        Box(
            Modifier
                .padding(start = 3.dp)
                .size(width = 2.dp, height = Math.round(scale.rebus * 19 / 17).dp)
                .clip(RoundedCornerShape(1.dp))
                .background(tokens.ink.toColor()),
        )
    }
}

/** The gold Analysis door, the completed bar's rest content (iOS analysisDoor): analysis.title in
 *  capitals in the text gold, a trailing chevron in the line gold, over a faint gold ground. A tap melts
 *  the sheet open on the Analysis tab. One button named for the tab it opens, so TalkBack stops once
 *  and Voice Access's "tap Analysis" finds it (ACCESSIBILITY.md A7). */
@Composable
private fun AnalysisDoor(ground: GridGround, onTap: () -> Unit) {
    val currentTap by rememberUpdatedState(onTap)
    Row(
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(Unit) { detectTapGestures { currentTap() } }
            .padding(horizontal = 16.dp, vertical = 14.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = Copy.analysis.title
                role = Role.Button
                onClick { currentTap(); true }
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
