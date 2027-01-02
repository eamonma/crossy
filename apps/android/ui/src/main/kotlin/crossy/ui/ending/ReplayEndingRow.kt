package crossy.ui.ending

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.toColor

/** The way to see a puzzle's ending again, at the head of the finished room's clues. */
@Composable
internal fun ReplayEndingRow(ground: GridGround, onReplay: () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClick = onReplay)
            .padding(horizontal = 8.dp),
        contentAlignment = Alignment.CenterStart,
    ) { Text(Copy.solve.ending.replay, color = ground.tokens.ink.toColor(), fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
}
