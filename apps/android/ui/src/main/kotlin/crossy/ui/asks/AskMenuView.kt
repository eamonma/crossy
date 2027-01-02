// The menu of a held clue (design/solve/ASKING.md A1, A3, A5): Material's own menu, where the finger is, for the
// clue's name and words, the call to everyone here, the people of the room and, a page further in, the people of
// the reader's crews. What is in it is AskMenu's to say.

package crossy.ui.asks

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.RosterAvatars
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.toColor

/** Where the menu of a held square comes from: under an across word's row, and beside a down word, on the side with
 *  the room, so the word stays in sight. In dp of the board. */
internal fun askMenuAnchor(cell: Int, isAcross: Boolean, camera: GridCamera, cols: Int, width: Float, height: Float): Rect {
    val side = GridModule.UNIT * camera.scale
    val left = camera.offsetX + (cell % cols) * side
    val top = camera.offsetY + (cell / cols) * side
    val x = { at: Float -> at.coerceIn(0f, width) }
    val y = { at: Float -> at.coerceIn(0f, height) }
    if (isAcross) {
        // As far over as leaves the menu whole, clear of the screen's edge.
        val start = minOf(x(left), (width - WIDEST.value - GAP).coerceAtLeast(GAP))
        return Rect(start, y(top - GAP), maxOf(start, x(left + side)), y(top + side + GAP))
    }
    val beside = if (left + side / 2 < width / 2) x(left + side + GAP) else x(left - GAP)
    return Rect(beside, y(top), beside, y(top))
}

private const val GAP = 6f

/** The menu over the board, at the square that was held. [modifier] is the board's own frame. */
@Composable
internal fun AskMenuOnBoard(
    menu: AskMenu?, geometry: GridGeometry, camera: GridCamera?, ground: GridGround, avatars: RosterAvatars, reduceMotion: Boolean,
    onChoose: (AskMenu.Choice, AskMenu) -> Unit, onDismiss: () -> Unit, modifier: Modifier = Modifier,
) {
    val cell = menu?.cell ?: return
    BoxWithConstraints(modifier) {
        val (w, h) = maxWidth.value to maxHeight.value
        val cam = (camera ?: GridCamera.initial(w, h, geometry.rows, geometry.cols)).clamped(w, h, geometry.rows, geometry.cols)
        val at = askMenuAnchor(cell, menu.clue.isAcross, cam, geometry.cols, w, h)
        Box(Modifier.offset(at.left.dp, at.top.dp).size(at.width.dp, at.height.dp)) {
            AskMenuView(menu, ground, avatars, reduceMotion, onChoose, onDismiss)
        }
    }
}

@Composable
internal fun AskMenuView(
    menu: AskMenu?, ground: GridGround, avatars: RosterAvatars, reduceMotion: Boolean, onChoose: (AskMenu.Choice, AskMenu) -> Unit, onDismiss: () -> Unit,
) {
    if (menu == null) return
    var showsCrews by remember(menu) { mutableStateOf(false) }
    DropdownMenu(
        expanded = true,
        // Back goes to the first page before it closes the menu. A press outside does the same.
        onDismissRequest = { if (showsCrews) showsCrews = false else onDismiss() },
        shape = RoundedCornerShape(16.dp),
        containerColor = CrewColors.bubble(ground),
        modifier = if (reduceMotion) Modifier else Modifier.animateContentSize(),
    ) {
        if (showsCrews) CrewsPage(menu, ground, avatars, onBack = { showsCrews = false }) { onChoose(AskMenu.Choice.Person(it), menu) }
        else FirstPage(menu, ground, avatars, onCrews = { showsCrews = true }) { onChoose(it, menu) }
    }
}

@Composable
private fun FirstPage(menu: AskMenu, ground: GridGround, avatars: RosterAvatars, onCrews: () -> Unit, onChoose: (AskMenu.Choice) -> Unit) {
    val people = menu.people
    Heading(menu.clue.label, menu.clue.prose, ground)
    if (people.everyone) {
        MenuRow(
            Copy.asking.menu.everyone, ground, enabled = !menu.isResting,
            leading = { CallGlyph(ground.tokens.ink.toColor().copy(alpha = if (menu.isResting) 0.38f else 1f)) },
        ) { onChoose(AskMenu.Choice.Everyone) }
    }
    if (people.room.isNotEmpty()) {
        Rule(ground)
        Text(
            Copy.asking.menu.people, color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium,
            modifier = Modifier.padding(horizontal = 16.dp).padding(top = 6.dp, bottom = 2.dp).semantics { heading() },
        )
        for (person in people.room) PersonRow(person, menu, ground, avatars) { onChoose(AskMenu.Choice.Person(person)) }
    }
    if (people.crews.isNotEmpty()) {
        Rule(ground)
        MenuRow(
            Copy.asking.menu.crews, ground,
            leading = { SomeFaces(people.crews, ground, avatars) },
            trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = CrewColors.quiet(ground)) },
            onClick = onCrews,
        )
    }
}

@Composable
private fun CrewsPage(menu: AskMenu, ground: GridGround, avatars: RosterAvatars, onBack: () -> Unit, onPerson: (RosterMember) -> Unit) {
    MenuRow(
        Copy.asking.menu.ask(label = menu.clue.label), ground, isStrong = true, spoken = Copy.settings.back,
        leading = { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null, tint = ground.tokens.ink.toColor()) }, onClick = onBack,
    )
    Text(
        Copy.asking.crews.note, color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 18.sp,
        modifier = Modifier.widthIn(max = WIDEST).padding(horizontal = 16.dp).padding(bottom = 6.dp),
    )
    Rule(ground)
    for (person in menu.people.crews) PersonRow(person, menu, ground, avatars) { onPerson(person) }
}

/** The clue's name, and its text in full under it. */
@Composable
private fun Heading(label: String, clue: AnnotatedString, ground: GridGround) {
    Column(
        Modifier.widthIn(max = WIDEST).padding(horizontal = 16.dp).padding(top = 6.dp, bottom = 8.dp).semantics(mergeDescendants = true) { heading() },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(label, color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.SemiBold)
        if (clue.isNotBlank()) Text(clue, color = ground.tokens.ink.toColor(), fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun PersonRow(person: RosterMember, menu: AskMenu, ground: GridGround, avatars: RosterAvatars, onClick: () -> Unit) {
    val name = AskWords.name(person.displayName)
    MenuRow(
        name, ground, spoken = Copy.asking.menu.person(name = name, label = menu.clue.label), leading = { AskFace(person, 28.dp, ground, avatars) }, onClick = onClick,
    )
}

/** Some of them, small, where the row is about all of them. */
@Composable
private fun SomeFaces(people: List<RosterMember>, ground: GridGround, avatars: RosterAvatars) {
    val size = if (people.size > 1) 20.dp else 28.dp
    Row(horizontalArrangement = Arrangement.spacedBy((-10).dp)) { for (person in people.take(2)) AskFace(person, size, ground, avatars) }
}

/** Somebody calling to both sides: what the row does, where the rows under it are people. */
@Composable
private fun CallGlyph(ink: Color) = Canvas(Modifier.size(28.dp)) {
    drawCircle(ink, 3.dp.toPx())
    for (reach in listOf(7.dp, 11.dp)) {
        val r = reach.toPx()
        for (side in listOf(-40f, 140f)) {
            drawArc(ink, side, 80f, useCenter = false, center - Offset(r, r), Size(r * 2, r * 2), style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round))
        }
    }
}

@Composable
private fun MenuRow(
    title: String, ground: GridGround, enabled: Boolean = true, isStrong: Boolean = false, spoken: String? = null,
    leading: @Composable () -> Unit, trailing: (@Composable () -> Unit)? = null, onClick: () -> Unit,
) {
    val ink = ground.tokens.ink.toColor()
    DropdownMenuItem(
        text = { Text(title, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = if (isStrong) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.padding(vertical = 4.dp)) },
        onClick = onClick,
        enabled = enabled,
        leadingIcon = { Box(Modifier.width(30.dp), contentAlignment = Alignment.CenterStart) { leading() } },
        trailingIcon = trailing,
        colors = MenuDefaults.itemColors(textColor = ink, disabledTextColor = ink.copy(alpha = 0.38f)),
        modifier = if (spoken == null) Modifier else Modifier.semantics { contentDescription = spoken },
    )
}

@Composable
private fun Rule(ground: GridGround) = HorizontalDivider(Modifier.padding(vertical = 4.dp), color = ground.tokens.ink.toColor().copy(alpha = 0.12f))

/** Material's own widest menu. */
private val WIDEST = 280.dp
