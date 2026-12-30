// The card under the floor: what is being looked at, on a small porcelain plate. The twin of iOS FloorCard.

package crossy.ui.floor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.withTabularNumerals

/** As wide as it is at most, in points. */
internal const val CARD_WIDE = 420f

private val Plate = RoundedCornerShape(14.dp)

private fun glaze(isDark: Boolean, day: Float, red: Float, green: Float, blue: Float) = if (isDark) Color(red, green, blue) else Color(day, day * 0.994f, day * 0.978f)

/** The plate the floor's words are on: glazed on top, and a little of its side to be seen, as every slab there has. */
internal fun Modifier.floorPlate(isDark: Boolean, side: Dp): Modifier {
    val edge = glaze(isDark, 0.86f, 0.42f, 0.46f, 0.56f)
    val top = Brush.verticalGradient(listOf(glaze(isDark, 0.995f, 0.74f, 0.78f, 0.86f), glaze(isDark, 0.955f, 0.66f, 0.7f, 0.79f)))
    val rim = Brush.verticalGradient(0f to Color.White.copy(alpha = if (isDark) 0.35f else 0.9f), 0.5f to Color.Transparent)
    return drawBehind {
        val round = CornerRadius(14.dp.toPx())
        drawRoundRect(edge, topLeft = Offset(0f, side.toPx()), cornerRadius = round)
        drawRoundRect(top, cornerRadius = round)
        drawRoundRect(rim, cornerRadius = round, style = Stroke(1.dp.toPx()))
    }
}

/** [button]: what a press on it does, where there is something. [longest]: the longest it will say before it is anywhere
 *  else, which it is as large as from the start. */
@Composable
internal fun FloorCard(said: FloorSaid, isDark: Boolean, modifier: Modifier = Modifier, button: String? = null, longest: FloorSaid? = null, action: () -> Unit = {}) {
    Box(
        modifier.widthIn(min = 150.dp, max = CARD_WIDE.dp)
            .shadow(if (isDark) 14.dp else 9.dp, Plate)
            .floorPlate(isDark, side = 4.dp)
            .padding(horizontal = 22.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (longest != null) Column(Modifier.alpha(0f).clearAndSetSemantics {}, Arrangement.spacedBy(3.dp)) { FloorCardWords(longest) }
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FloorCardWords(said)
            if (button != null) {
                Button(
                    action, Modifier.padding(top = 6.dp).heightIn(min = 48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1A1A1A), contentColor = glaze(isDark, 0.99f, 0.72f, 0.76f, 0.84f)),
                ) { Text(button, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center) }
            }
        }
    }
}

@Composable
private fun FloorCardWords(said: FloorSaid) {
    val ink = Color(0xFF141414)
    // Beside the bell on the smallest phone a date takes three lines in the largest words. In others two are enough, and a
    // puzzle in the hand is clear of the card.
    val most = if (LocalDensity.current.fontScale > 1.3f) 3 else 2
    Text(
        said.title, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ink, textAlign = TextAlign.Center, maxLines = 2,
        overflow = TextOverflow.Ellipsis, style = Digits,
    )
    for (line in said.lines) {
        Text(
            line, fontSize = 15.sp, lineHeight = 20.sp, color = ink.copy(alpha = 0.78f), textAlign = TextAlign.Center,
            maxLines = most, overflow = TextOverflow.Ellipsis, style = Digits,
        )
    }
}

/** Digits all as wide as each other, so that a count that runs does not shake its line. */
private val Digits = TextStyle.Default.withTabularNumerals()
