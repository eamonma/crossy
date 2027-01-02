// The clue slot (design/solve/UX.md, Home Row; iOS ClueChrome). The slot shows the clue running through the
// cursor in a frame that never changes size (SolveLayout.clueSlot): the clue arrows left it for the verb row, so
// it is all text. A tap or a pull down brings the list of every clue down over the keys (ClueList.kt), and the
// slot is then its header: its top edge stays and the clue is shown in full.

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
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
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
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
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import crossy.ui.asks.AskBarMark
import crossy.ui.asks.AskLineSmall
import crossy.ui.asks.AskMark
import crossy.ui.asks.AskTile
import crossy.ui.asks.BAR_FACE
import crossy.ui.asks.width
import crossy.ui.copy.Copy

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

/** The clue slot (design/solve/UX.md, Home Row; iOS ClueChrome): one constant frame per device
 *  class and text size, read off SolveLayout, all text. The label runs in at the start of the first
 *  line in a fixed column sized to the puzzle's widest tag, so the clue's first glyph has one position
 *  for the whole puzzle; the lines the clue takes are centred in the slot; a longer clue steps its type
 *  once (ClueSlotType, over real line counts from the text measurer) and fades at its tail past that.
 *  While a rebus entry composes the clue keeps the slot: the entry stands beside its square
 *  (design/solve/REBUS.md R8), and the slot offers Rebus to TalkBack (R27). A tap or a pull down brings [list]
 *  down from it; the room owns whether it is open, so Escape can close it. */
@Composable
internal fun ClueSlot(
    layout: SolveLayout,
    clue: ActiveClue?,
    ground: GridGround,
    // The puzzle's largest clue number, which sizes the run-in label column.
    maxClueNumber: Int,
    list: ClueListMotion,
    modifier: Modifier = Modifier,
    // The slot's TalkBack actions beyond opening the list: Rebus, or Done while an entry is open (R27).
    accessibilityActions: List<CustomAccessibilityAction> = emptyList(),
    // The clue browser's rows (ClueBrowser.rows), Across then Down; empty renders no list to open.
    acrossRows: List<ClueBrowserRow> = emptyList(),
    downRows: List<ClueBrowserRow> = emptyList(),
    isOpen: Boolean = false,
    onOpenChange: (Boolean) -> Unit = {},
    // Takes the cursor to a row's clue; the list closes.
    onJump: (ClueBrowserRow) -> Unit = {},
    asks: ClueRowAsks,
    // Whoever asked the reader about this clue (design/solve/ASKING.md A11).
    mark: AskMark? = null,
    // The line that says somebody asked, once it is small (A25). The clue's words keep clear of it.
    asked: AskTile? = null,
    // The bar has a message in it and not the clue (inplace/ClueBarSays.kt), or one small at its end this wide.
    isSaying: Boolean = false,
    small: Dp = 0.dp,
    // A check vote's small pair of keys, outside everything else at the bar's end (vote/VotePair.kt).
    pair: Dp = 0.dp,
) {
    val askedWidth = asked?.width(layout.slotType)
    val reserve = (if (askedWidth == null) 0.dp else askedWidth + AskTile.INSET + AskTile.GAP - ClueSlotType.HORIZONTAL_PADDING.dp) + small + pair
    val still = rememberReduceMotion()
    val clueShown by animateFloatAsState(if (isSaying) 0f else 1f, tween(if (still) 0 else 160), label = "")
    val hasList = acrossRows.isNotEmpty() || downRows.isNotEmpty()
    // The words are the header's from the first of the list to the last of it.
    val setting = clueSetting(clue, layout, maxClueNumber, reserve, isHeader = list.isOut)
    val slot = layout.clueSlot.height
    val density = LocalDensity.current
    SideEffect { list.travel = with(density) { layout.clueList.height.dp.toPx() } }
    LaunchedEffect(isOpen) { list.settle(isOpen && hasList, cuts = still) }
    BackHandler(isOpen) { onOpenChange(false) }
    fun release(open: Boolean) {
        onOpenChange(open)
        // Let go where it was, so nobody hears of a change.
        list.settle(open, cuts = still)
    }
    Box(modifier) {
        Box(
            Modifier
                .comesDown { slot + layout.clueList.height * list.progress }
                .clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp))
                .background(ground.tokens.cell.toColor()),
        ) {
            fun headerHeight() = lerp(slot, setting.height, list.progress)
            Box(
                Modifier
                    .comesDown(::headerHeight)
                    // The whole slot is the list's door: one element reads the clue's spoken name and prose,
                    // a button that shows all clues where one opens.
                    .semantics(mergeDescendants = true) {
                        contentDescription = clueBarSpeech(clue)
                        if (accessibilityActions.isNotEmpty()) customActions = accessibilityActions
                        if (!hasList) return@semantics
                        role = Role.Button
                        stateDescription = if (isOpen) Copy.solve.clueList.hide else Copy.solve.clueList.show
                        onClick { onOpenChange(!isOpen); true }
                    }
                    .pullsClueList(list, enabled = hasList, onRelease = ::release)
                    .pointerInput(hasList, isOpen) { if (hasList) detectTapGestures { onOpenChange(!isOpen) } },
            ) {
                Box(Modifier.graphicsLayer { alpha = clueShown }) { ClueSlotWords(clue, ground, layout.slotType, setting, ::headerHeight) }
            }
            if (asked != null && askedWidth != null) {
                AskLineSmall(
                    asked, ground, layout.slotType, asks.avatars, askedWidth, slot.dp - AskTile.INSET * 2,
                    Modifier.align(Alignment.TopEnd).padding(end = AskTile.INSET + pair, top = AskTile.INSET),
                )
            }
            if (list.isOut) {
                val rows = Modifier.padding(top = setting.height.dp).height((slot + layout.clueList.height - setting.height).coerceAtLeast(0f).dp)
                ClueListOverKeys(list, acrossRows, downRows, ground, asks, onJump = { onJump(it); onOpenChange(false) }, onRelease = ::release, rows)
                Box(
                    Modifier.padding(horizontal = 14.dp).offset(y = setting.height.dp).fillMaxWidth().height(1.dp)
                        .graphicsLayer { alpha = list.progress }.background(ground.tokens.ink.toColor().copy(alpha = 0.08f)),
                )
            }
        }
        if (mark != null && clue != null && !isSaying) {
            AskBarMark(
                mark, FlareClue(clue.number, clue.isAcross, clue.prose, emptyList()), ground, asks.avatars,
                Modifier.align(Alignment.TopEnd).offset(x = (-12).dp - reserve, y = BAR_FACE * -0.5f),
            )
        }
    }
}

/** As tall as [height] says, in dp, from the top of a frame that stays as it is. */
private fun Modifier.comesDown(height: () -> Float): Modifier = layout { measurable, constraints ->
    val tall = height().dp.roundToPx()
    val placed = measurable.measure(constraints.copy(minWidth = constraints.maxWidth, minHeight = tall, maxHeight = tall))
    layout(placed.width, constraints.constrainHeight(tall)) { placed.place(0, 0) }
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

/** How a clue is set: its type, its lines and the height they ask for. */
private class ClueSetting(
    val step: ClueSlotType.Step, val style: TextStyle, val lineHeight: Float, val lines: Int, val textWidth: Float,
    /** The slot's own, or taller where the list's header needs it to show the clue in full. */
    val height: Float,
)

/** The step is chosen from the clue's real line counts at both sizes, never from a count of characters. */
@Composable
private fun clueSetting(clue: ActiveClue?, layout: SolveLayout, maxClueNumber: Int, reserve: Dp, isHeader: Boolean): ClueSetting {
    val scale = layout.slotType
    val textWidth = layout.clueSlot.width - ClueSlotType.HORIZONTAL_PADDING * 2 - reserve.value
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
    val step = if (isHeader) ClueSlotType.openStep(scale, regular, small) else ClueSlotType.step(layout.deviceClass, scale, regular, small)
    val lineHeight = ClueSlotType.lineHeight(step, scale)
    val lines = ClueSlotType.shownLines(step, scale, regular, small)
    val slot = layout.clueSlot.height
    return ClueSetting(
        step, if (step.fontSize == scale.clue) regularStyle else smallStyle, lineHeight, lines, textWidth,
        height = if (isHeader) ClueSlotType.openHeight(slot, lineHeight, lines) else slot,
    )
}

/** The slot's words: the lines centred in [height], the tag run in on the first line's baseline, the tail faded
 *  when the clue still does not fit. */
@Composable
private fun ClueSlotWords(clue: ActiveClue?, ground: GridGround, scale: SlotTypeScale, setting: ClueSetting, height: () -> Float) {
    val tokens = ground.tokens
    val step = setting.step
    Box(
        Modifier
            .fillMaxSize()
            .padding(horizontal = ClueSlotType.HORIZONTAL_PADDING.dp)
            .offset { IntOffset(0, ClueSlotType.topInset(height(), setting.lineHeight, setting.lines).dp.roundToPx()) },
    ) {
        if (clue == null) {
            Text(
                Copy.solve.noWord,
                color = tokens.number.toColor(),
                style = clueStyle(scale.clue, scale.clueLine, 0f),
            )
            return@Box
        }
        val lastLineTop = setting.lineHeight * (step.lineLimit - 1)
        Layout(
            content = {
                Text(clue.tag, color = tokens.number.toColor(), style = tagStyle(scale), maxLines = 1)
                Text(
                    clue.prose,
                    color = tokens.ink.toColor(),
                    style = setting.style,
                    maxLines = step.lineLimit,
                    overflow = TextOverflow.Clip,
                    modifier = Modifier
                        .width(setting.textWidth.dp)
                        .then(if (step.overflows) Modifier.tailFade(lastLineTop, setting.lineHeight) else Modifier),
                )
            },
        ) { measurables, constraints ->
            val words = measurables[1].measure(constraints.copy(minHeight = 0, maxHeight = Constraints.Infinity))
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
