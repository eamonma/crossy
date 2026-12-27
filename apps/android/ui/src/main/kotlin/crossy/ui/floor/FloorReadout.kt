// How long the floor's frames take, and each step on the way to the first, shown over it. Debug builds only: three
// fingers, tapped on the floor, show both and hide them again, and a floor that is late shows its steps by itself.

package crossy.ui.floor

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.floor.FloorStart
import crossy.floor.FloorTimes
import java.util.Locale

private fun said(format: String, vararg values: Any) = String.format(Locale.US, format, *values)

/** [isAsking]: whether frames are being asked for. [density]: points drawn to each of the phone's own. */
internal fun floorSteps(
    notes: List<String>, steps: List<FloorSteps.Step>, missing: List<FloorStart.Need>, isAsking: Boolean, hasView: Boolean, points: Pair<Int, Int>,
    density: Float, counts: FloorTimes.Counts,
): List<String> = buildList {
    addAll(notes)
    for (step in steps) add(said("%s %.2f s", step.name, step.seconds) + step.error?.let { " FAILED: ${it.take(600)}" }.orEmpty())
    if (missing.isNotEmpty()) add("missing: " + missing.joinToString { it.name.lowercase() })
    add("frames ${if (isAsking) "asked for" else "at rest"}, ${points.first} by ${points.second} at ${said("%.1f", density)}, ${if (hasView) "a view" else "no view"}")
    add("${counts.asked} asked, ${counts.seen} seen, ${counts.broken} broken")
    counts.error?.let { add("last error: ${it.take(600)}") }
}

internal fun floorTimes(told: FloorTimes.Told, density: Float): List<String> = listOf(
    said("%.0f a second, %d late of 240", told.rate, told.late), said("moves %.1f ms, worst %.1f", told.step.mid, told.step.worst),
    said("draws %.1f ms, worst %.1f", told.draw.mid, told.draw.worst), said("at %.1fx, %d drawn", density, told.drawn),
)

@Composable
internal fun FloorReadout(lines: List<String>, modifier: Modifier = Modifier) {
    Column(
        modifier.padding(8.dp).background(Color.Black.copy(alpha = 0.78f), RoundedCornerShape(10.dp)).padding(10.dp).clearAndSetSemantics {},
    ) {
        for (line in lines) {
            val isWrong = "FAILED" in line || "error" in line
            Text(line, fontSize = 12.sp, lineHeight = 16.sp, fontFamily = FontFamily.Monospace, color = if (isWrong) Color(0xFFFF8A80) else Color.White)
        }
    }
}
