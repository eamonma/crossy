// The clue slot and the clue list (design/solve/UX.md, Home Row; iOS ClueChrome). The slot shows the
// clue running through the cursor in a frame that never changes size (SolveLayout.clueSlot): the clue
// arrows left it for the verb row, so it is all text. A tap opens the clue browser, a scrollable
// Across/Down list where a tap jumps the cursor to a clue. The browser marks the active row and washes
// the crossing and cross-referenced rows (achromatic emphasis, DESIGN.md §3; D26), and de-emphasizes a
// fully filled word. iOS opens its list over the keys (17.4); here it is still a bottom sheet on a solid
// token surface, with swipe-down to dismiss carried by the sheet. The endgame opens the same sheet.

package crossy.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextIndent
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Direction
import crossy.ui.asks.AskBarMark
import crossy.ui.asks.AskMark
import crossy.ui.asks.AskLineSmall
import crossy.ui.asks.AskRowNote
import crossy.ui.asks.AskTile
import crossy.ui.asks.width
import crossy.ui.asks.BAR_FACE
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places

/** The active clue in plain values: its number, its direction and its prose. A null clue renders an
 *  empty bar so the room chrome keeps its height before a clue resolves. */
data class ActiveClue(val number: Int, val isAcross: Boolean, val prose: AnnotatedString) {
    /** Its words alone, for TalkBack. */
    val text: String get() = prose.text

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

/** A clue list row's spoken line: the same message as the bar's, so a row names its direction too. A row
 *  the current clue names says so, which its tint says to everyone else (design/solve/SALIENCE.md Y20). */
internal fun clueRowSpeech(row: ClueBrowserRow): String {
    val label = Copy.solve.clueName(number = row.number, direction = directionCode(row.isAcross))
    val said = if (row.isReferenced) Copy.solve.speech.linkedClue(label = label, clue = row.text)
    else Copy.solve.speech.clue(label = label, clue = row.text)
    return row.mark?.let { "$said. ${Copy.asking.asked(names = it.names, label = label)}" } ?: said
}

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
 *  A tap opens the clue list. While a rebus entry composes the clue keeps the slot: the entry stands
 *  beside its square (design/solve/REBUS.md R8), and the slot offers Rebus to TalkBack (R27). The
 *  list itself stays the bottom sheet (ClueBrowserSheet); the room owns whether it is open, so Escape can close it. */
@Composable
fun ClueSlot(
    layout: SolveLayout,
    clue: ActiveClue?,
    ground: GridGround,
    // The puzzle's largest clue number, which sizes the run-in label column.
    maxClueNumber: Int,
    modifier: Modifier = Modifier,
    // The slot's TalkBack actions beyond opening the list: Rebus, or Done while an entry is open (R27).
    accessibilityActions: List<CustomAccessibilityAction> = emptyList(),
    // The clue browser's rows (ClueBrowser.rows), Across then Down; empty renders no list to open.
    acrossRows: List<ClueBrowserRow> = emptyList(),
    downRows: List<ClueBrowserRow> = emptyList(),
    browserOpen: Boolean = false,
    onBrowserOpenChange: (Boolean) -> Unit = {},
    // Jump the cursor to a browser row (the room sets the selection; the list closes).
    onJump: (ClueBrowserRow) -> Unit = {},
    // Whoever asked the reader about this clue (design/solve/ASKING.md A11), and their pictures.
    mark: AskMark? = null,
    avatars: RosterAvatars = RosterAvatars.none,
    // Opens the menu of a row's clue, by name (A5). Null where nobody can be asked.
    onAsk: ((ClueBrowserRow) -> Unit)? = null,
    // Done with a row's clue, which somebody asked about (A26).
    onDismissAsk: (ClueBrowserRow) -> Unit = {},
    // The line that says somebody asked, once it is small (A25). The clue's words keep clear of it.
    asked: AskTile? = null,
    // The bar has a message in it and not the clue (inplace/ClueBarSays.kt), or one small at its end this wide.
    isSaying: Boolean = false,
    small: Dp = 0.dp,
    // A check vote's small pair of keys, outside everything else at the bar's end (vote/VotePair.kt).
    pair: Dp = 0.dp,
    places: Places? = null,
    gameId: String = "",
) {
    val askedWidth = asked?.width(layout.slotType)
    val reserve = (if (askedWidth == null) 0.dp else askedWidth + AskTile.INSET + AskTile.GAP - ClueSlotType.HORIZONTAL_PADDING.dp) + small + pair
    val still = rememberReduceMotion()
    val clueShown by animateFloatAsState(if (isSaying) 0f else 1f, tween(if (still) 0 else 160), label = "")
    val hasBrowser = acrossRows.isNotEmpty() || downRows.isNotEmpty()
    val open by rememberUpdatedState(onBrowserOpenChange)
    Box(modifier) {
        Box(
            Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp))
                .background(ground.tokens.cell.toColor()),
        ) {
            Box(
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
                                if (accessibilityActions.isNotEmpty()) customActions = accessibilityActions
                            }
                        } else {
                            Modifier.semantics(mergeDescendants = true) {
                                contentDescription = clueBarSpeech(clue)
                                if (accessibilityActions.isNotEmpty()) customActions = accessibilityActions
                            }
                        },
                    )
                    .pointerInput(hasBrowser) {
                        if (hasBrowser) detectTapGestures { open(true) }
                    },
            ) {
                Box(Modifier.graphicsLayer { alpha = clueShown }) { ClueSlotWords(clue, ground, layout, maxClueNumber, reserve) }
            }
            if (asked != null && askedWidth != null) {
                AskLineSmall(
                    asked, ground, layout.slotType, avatars, askedWidth, layout.clueSlot.height.dp - AskTile.INSET * 2,
                    Modifier.align(Alignment.CenterEnd).padding(end = AskTile.INSET + pair),
                )
            }
        }
        if (mark != null && clue != null && !isSaying) {
            AskBarMark(
                mark, FlareClue(clue.number, clue.isAcross, clue.prose, emptyList()), ground, avatars,
                Modifier.align(Alignment.TopEnd).offset(x = (-12).dp - reserve, y = BAR_FACE * -0.5f),
            )
        }
    }

    if (browserOpen && hasBrowser) {
        ClueBrowserSheet(
            acrossRows = acrossRows,
            downRows = downRows,
            ground = ground,
            onJump = { row -> onJump(row); open(false) },
            onDismiss = { open(false) },
            avatars = avatars,
            onAsk = onAsk,
            onDismissAsk = onDismissAsk,
            places = places,
            gameId = gameId,
        )
    }
}

internal const val SLOT_CORNER_RADIUS = 14f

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
    lineHeight = fixedLine(size, line),
    fontWeight = FontWeight.Medium,
    textIndent = TextIndent(firstLine = fixedSp(indent)),
    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
)

/** The slot's words: the step chosen from the clue's real line counts at both sizes, the shown lines
 *  centred in the constant frame, the tag run in on the first line's baseline, the tail faded when the
 *  clue still does not fit. */
@Composable
private fun ClueSlotWords(clue: ActiveClue?, ground: GridGround, layout: SolveLayout, maxClueNumber: Int, reserve: Dp) {
    val tokens = ground.tokens
    val scale = layout.slotType
    val slot = layout.clueSlot
    val textWidth = slot.width - ClueSlotType.HORIZONTAL_PADDING * 2 - reserve.value
    val column = labelColumn(maxClueNumber, scale)
    val regularStyle = clueStyle(scale.clue, scale.clueLine, column)
    val smallStyle = clueStyle(scale.step, scale.stepLine, column)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val widthPx = with(density) { textWidth.dp.roundToPx() }.coerceAtLeast(1)
    val prose = clue?.prose
    val (regular, small) = remember(prose, widthPx, regularStyle, smallStyle) {
        if (prose == null) {
            1 to 1
        } else {
            val constraints = Constraints(maxWidth = widthPx)
            val r = measurer.measure(prose, regularStyle, constraints = constraints).lineCount
            val sm = if (scale.step == scale.clue) r else measurer.measure(prose, smallStyle, constraints = constraints).lineCount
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
                    clue.prose,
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

/** The clue browser: the scrollable Across/Down list the bar opens (iOS ClueChrome.browserList). A
 *  bottom sheet carries the swipe-down dismissal; a tap on a row jumps and closes. The active row wears
 *  a quiet ink wash, the crossing word half of one, a cross-referenced clue a fainter rung, and a
 *  filled word de-emphasizes (achromatic emphasis, DESIGN.md §3). */
@Composable
internal fun ClueBrowserSheet(
    acrossRows: List<ClueBrowserRow>,
    downRows: List<ClueBrowserRow>,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    onDismiss: () -> Unit,
    endgameClues: Boolean = false,
    avatars: RosterAvatars = RosterAvatars.none,
    onAsk: ((ClueBrowserRow) -> Unit)? = null,
    onDismissAsk: (ClueBrowserRow) -> Unit = {},
    places: Places? = null,
    gameId: String = "",
    // What stands over the clues and goes with them as they scroll.
    head: @Composable () -> Unit = {},
) {
    // The list is a window of its own over the room, so a row that was dismissed says so itself.
    val done = remember { DismissedRows() }
    AppSheet(ground, onDismiss = onDismiss, halfway = true) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 12.dp)
                .padding(bottom = 24.dp),
        ) {
            head()
            for ((isAcross, rows) in listOf(true to acrossRows, false to downRows)) {
                ClueBrowserSection(
                    Copy.solve.direction.name(direction = directionCode(isAcross)), rows, ground, onJump, endgameClues, avatars, onAsk, onDismissAsk, places, gameId, done,
                )
            }
        }
    }
}

/** How tall the note was on each row whose clue was dismissed while the list is open, and on the rows that have one. */
@Stable
private class DismissedRows {
    private val px = mutableStateMapOf<Pair<Int, Boolean>, Int>()

    fun measured(row: ClueBrowserRow): Modifier = Modifier.onSizeChanged { px[row.number to row.isAcross] = it.height }
    fun of(row: ClueBrowserRow): Int? = px[row.number to row.isAcross]
}

@Composable
private fun ClueBrowserSection(
    title: String,
    rows: List<ClueBrowserRow>,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    endgameClues: Boolean,
    avatars: RosterAvatars,
    onAsk: ((ClueBrowserRow) -> Unit)?,
    onDismissAsk: (ClueBrowserRow) -> Unit,
    places: Places?,
    gameId: String,
    done: DismissedRows,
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
        ClueBrowserRowItem(row, ground, onJump, endgameClues, avatars, onAsk, onDismissAsk, places, gameId, done)
    }
}

private val ROW_NUMBER = 13.sp

/** The column of a list's numbers, the same on every row: twice as wide as the numbers are tall, which
 *  holds three digits at any text size. */
@Composable
private fun numberColumn(): Dp = with(LocalDensity.current) { ROW_NUMBER.toDp() } * 2

@Composable
private fun ClueBrowserRowItem(
    row: ClueBrowserRow,
    ground: GridGround,
    onJump: (ClueBrowserRow) -> Unit,
    endgameClues: Boolean,
    avatars: RosterAvatars,
    onAsk: ((ClueBrowserRow) -> Unit)?,
    onDismissAsk: (ClueBrowserRow) -> Unit,
    places: Places?,
    gameId: String,
    done: DismissedRows,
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
    val strength = if (row.isDimmed) 0.4f else 1f
    Column {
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
                val label = Copy.solve.clueName(number = row.number, direction = directionCode(row.isAcross))
                customActions = listOfNotNull(
                    onAsk?.let { CustomAccessibilityAction(Copy.asking.menu.ask(label = label)) { it(row); true } },
                    row.mark?.let { CustomAccessibilityAction(Copy.asking.dismiss.clue(label = label)) { onDismissAsk(row); true } },
                )
            }
            .pointerInput(row) { detectTapGestures { onJump(row) } }
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            "${row.number}",
            color = tokens.number.toColor(),
            fontSize = ROW_NUMBER,
            fontWeight = FontWeight.SemiBold,
            style = TextStyle.Default.withTabularNumerals(),
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.width(numberColumn()).heightIn(min = 20.dp).alpha(strength),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
        Column(Modifier.weight(1f)) {
            Text(
                row.prose,
                color = tokens.ink.toColor(),
                fontSize = 14.sp,
                fontWeight = if (row.isCurrent) FontWeight.SemiBold else FontWeight.Normal,
                modifier = Modifier.alpha(strength),
            )
            row.mark?.let { Box(done.measured(row)) { AskRowNote(it, ground, avatars) { onDismissAsk(row) } } }
        }
    }
    // Where the note was: what its press came to, and then the room it had for as long as the list is open.
    val was = done.of(row)
    if (row.mark == null && was != null && places != null) {
        val place = Place.Room(gameId)
        val tall = with(LocalDensity.current) { was.toDp() }
        if (places.said[place]?.clue?.let { it.number == row.number && (it.direction == Direction.ACROSS) == row.isAcross } == true) {
            PlaceTurned(places, place, tall, Modifier.padding(start = 32.dp, bottom = 10.dp))
        } else {
            Spacer(Modifier.height(tall))
        }
    }
    }
}
