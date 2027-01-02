// A clue's words as they are drawn (PROTOCOL.md section 12): its runs, each in italics, bold, or small
// and raised or lowered. The one place that knows what a run is; everywhere else a clue is an
// AnnotatedString, or its plain `text` where it is spoken or read for the clues it names. Twin of
// apps/ios ClueRunText.swift and apps/web ui/ClueText.tsx.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.BaselineShift
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import crossy.protocol.Clue
import crossy.protocol.ClueRef
import crossy.protocol.ClueRun
import crossy.store.endgame.GridWord
import crossy.store.endgame.wordKey

internal val Clue.prose: AnnotatedString get() = clueProse(text, runs)

/** The clue of a finished grid's word, or no words for one the grid does not have. */
internal fun Map<String, GridWord>.proseOf(clue: ClueRef): AnnotatedString = this[wordKey(clue)]?.prose ?: AnnotatedString("")

internal val GridWord.prose: AnnotatedString get() = clueProse(text, runs)

/** A clue with no runs is its [text]. The runs of one that has them spell out the same words. */
internal fun clueProse(text: String, runs: List<ClueRun>?): AnnotatedString =
    if (runs.isNullOrEmpty()) AnnotatedString(text)
    else buildAnnotatedString { for (run in runs) withStyle(spanOf(run.s)) { append(run.t) } }

/** Everything is relative to the words round it, so a clue keeps the size and weight of the place it is
 *  drawn in. A style this build does not know is left out. */
private fun spanOf(styles: List<String>): SpanStyle {
    val isRaised = "sup" in styles
    val isLowered = !isRaised && "sub" in styles
    return SpanStyle(
        fontWeight = if ("b" in styles) FontWeight.Bold else null,
        fontStyle = if ("i" in styles) FontStyle.Italic else null,
        fontSize = if (isRaised || isLowered) SMALL else TextUnit.Unspecified,
        baselineShift = if (isRaised) RISE else if (isLowered) DROP else null,
    )
}

/** As small as iOS's, and moved by parts of the font's ascent that keep it between the top and the foot of
 *  the letters round it, so no line of a clue moves and no row grows. */
private val SMALL = 0.72.em
private val RISE = BaselineShift(0.28f)
private val DROP = BaselineShift(-0.06f)
