// The way in on Puzzles: paper like the cards under it, cut on a slant, and behind the cut the poster is already
// up. While a puzzle is being made the same row leads back into its waiting room, and then says it is ready.

package crossy.ui.slop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import crossy.slop.SlopDeal
import crossy.slop.SlopNews
import crossy.slop.SlopSuit
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround
import crossy.ui.toColor

/** What Puzzles needs to offer Slop, and where its row leads. */
class SlopOnPuzzles(val slop: SlopModel, val onAsk: () -> Unit, val onRoom: (String) -> Unit, val onGame: (String) -> Unit)

/** A waiting room is asked for while this person is looking at Puzzles, and at once when they come back. */
@Composable
fun SlopWatch(slop: SlopModel) {
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(slop, owner) { owner.repeatOnLifecycle(Lifecycle.State.RESUMED) { slop.watch() } }
}

/** [news]: a headline under the line, which is art and is never spoken. */
private class RowWords(val title: String, val line: String, val spoken: String, val news: String? = null, val press: () -> Unit)

private fun rowWords(on: SlopOnPuzzles): RowWords? {
    val slop = on.slop
    slop.ready?.let { ready ->
        val title = ready.title?.let { Copy.slop.card.ready(title = SlopWords.typeset(it)) } ?: Copy.slop.line.ready
        return RowWords(title, Copy.slop.card.play, "$title. ${Copy.slop.card.play}") {
            slop.opened()
            on.onGame(ready.gameId)
        }
    }
    val making = slop.making
    val wait = making?.wait
    if (making != null && wait != null) {
        val title = wait.ask.title?.let(SlopWords::typeset)
        val line = SlopWords.line(making.line, wait, yours = making.isYours, tryNumber = null)
        val spoken = Copy.slop.card.label(title = title ?: Copy.slop.card.untitled)
        val news = SlopNews.headline(SlopSuit.of(making.line), SlopDeal.seed(wait.ask.askId))
        return RowWords(title ?: Copy.slop.card.title, line, "$spoken. $line", news) { on.onRoom(making.roomId) }
    }
    if (!slop.isOn) return null
    return RowWords(Copy.slop.newGame.make, Copy.slop.newGame.title, "${Copy.slop.newGame.make}. ${Copy.slop.newGame.title}", press = on.onAsk)
}

@Composable
internal fun SlopRow(on: SlopOnPuzzles) {
    val words = rowWords(on) ?: return
    val ground = currentGround()
    val isLarge = isLargeText()
    val cut = if (isLarge) 0.26f else 0.42f
    val paper = SlopSlant(cut)
    Card(
        words.press, Modifier.fillMaxWidth().semantics { contentDescription = words.spoken }, colors = CardDefaults.cardColors(containerColor = SlopColors.ox),
    ) {
        Box(Modifier.fillMaxWidth()) {
            Box(Modifier.matchParentSize()) {
                SlopGround(Offset(1 - cut / 2 + 0.01f, 0.5f), 0f, Modifier.matchParentSize(), hasSun = false)
                Box(Modifier.matchParentSize().shadow(6.dp, paper).background(ground.cardFace.toColor(), paper))
                SlopRows(
                    listOf(Copy.slop.name), SlopMetalKind.GOLD,
                    Modifier.align(Alignment.CenterEnd).fillMaxWidth(cut).fillMaxHeight().padding(start = 14.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                )
            }
            Column(
                Modifier.fillMaxWidth(1 - cut).heightIn(min = 88.dp).padding(start = 14.dp, end = 12.dp, top = 14.dp, bottom = 14.dp)
                    .clearAndSetSemantics { words.news?.let { this[SlopNewsShown] = it } },
                verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
            ) {
                Text(words.title, color = ground.tokens.ink.toColor(), fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
                Text(words.line, color = CrewColors.quiet(ground), fontSize = 14.sp, lineHeight = 19.sp)
                words.news?.let { SlopNewsLine(it, Modifier.padding(top = 3.dp, end = 6.dp)) }
            }
        }
    }
}

/** The left part of a card, down to a slanted cut. */
private class SlopSlant(private val cut: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val edge = size.width * (1 - cut)
        val lean = 12 * density.density
        return Outline.Generic(
            Path().apply {
                moveTo(0f, 0f)
                lineTo(edge + lean, 0f)
                lineTo(edge - lean, size.height)
                lineTo(0f, size.height)
                close()
            },
        )
    }
}
