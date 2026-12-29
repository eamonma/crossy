// The Rooms home's parts that came with its shelves (iOS #599 and #612, web Home.tsx): the people on
// a card as pucks, the room's age, Copy invite on a live room you are alone in, the recent solve's
// card with Watch replay, the "N ended rooms" disclosure, and your own puck at the top of Rooms,
// which opens Settings. Every color here is a person's or the ground's ink; the recent card's warm
// paper and gold hairline are its own.

package crossy.ui

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.GameSummary
import crossy.ui.copy.Copy
import crossy.ui.crews.LocalCrewAvatars
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.delay

/** The person at the top of Rooms: their puck, which opens Settings. */
data class SelfPuck(val userId: String, val displayName: String, val avatar: ImageBitmap? = null)

/** The puck at the top of Rooms (where the Settings tab was): your initial in your colour, or your
 *  photo, a 48 dp touch, spoken as Settings. */
@Composable
fun SelfAvatarButton(self: SelfPuck, ground: GridGround, onOpenSettings: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(onClickLabel = Copy.settings.title, role = Role.Button, onClick = onOpenSettings)
            .semantics { contentDescription = Copy.settings.title },
        contentAlignment = Alignment.Center,
    ) {
        RosterPuck(self.userId, self.displayName, ground, diameter = 36.dp, avatar = self.avatar)
    }
}

/** The people in a room as pucks (iOS Crew): up to four faces overlapping, then +N. One spoken
 *  line of their names. */
@Composable
internal fun Crew(game: GameSummary, ground: GridGround, modifier: Modifier = Modifier) {
    val people = game.members
    val (dots, overflow) = RoomCardDots.counts(if (people.isEmpty()) game.memberCount else people.size)
    val names = people.joinToString(", ") { it.name }
    Row(
        modifier.clearAndSetSemantics { if (names.isNotEmpty()) contentDescription = names },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (people.isEmpty()) {
            // An older server sends no members: the creator's colour alone, as the dots did.
            MemberDotsRow(game.memberCount, game.createdBy, ground)
            return@Row
        }
        people.take(dots).forEachIndexed { i, person ->
            CrewPuck(person, ground, if (i == 0) Modifier else Modifier.offset(x = (-4 * i).dp))
        }
        if (overflow > 0) {
            Text(
                Copy.rooms.card.moreMembers(count = overflow),
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = (7 - 4 * (dots - 1)).coerceAtLeast(3).dp),
            )
        }
    }
}

/** One of them. It reads the cache by itself, so a picture that arrives while the list scrolls draws
 *  faces again and no card. */
@Composable
private fun CrewPuck(person: GameSummary.Member, ground: GridGround, modifier: Modifier) =
    RosterPuck(person.userId, person.name, ground, 22.dp, modifier, avatar = LocalCrewAvatars.current.bitmap(person.avatarUrl))

/** How long ago, in the card's own short units (iOS RoomAge.compactAge). Pure. */
internal fun compactAge(seconds: Long): String {
    val minutes = seconds / 60
    return when {
        minutes < 1 -> Copy.rooms.sidebar.age.now
        minutes < 60 -> Copy.rooms.sidebar.age.minutes(minutes = minutes.toInt())
        minutes < 1440 -> Copy.rooms.sidebar.age.hours(hours = (minutes / 60).toInt())
        else -> Copy.rooms.sidebar.age.days(days = (minutes / 1440).toInt())
    }
}

/** The moment a card dates its room from: the solve, the end, the last letter, or the making. */
internal val GameSummary.stamp: String get() = completedAt ?: abandonedAt ?: lastActivityAt ?: createdAt

/** The room's age on its card, ticking each minute. A recent solve reads "Solved 14m ago". */
@Composable
internal fun RoomAge(game: GameSummary, recent: Boolean = false, modifier: Modifier = Modifier) {
    val at = instant(game.stamp) ?: return
    val now by produceState(Instant.now(), at) {
        while (true) {
            delay(60_000)
            value = Instant.now()
        }
    }
    val age = compactAge(Duration.between(at, now).seconds.coerceAtLeast(0))
    val time = if (age == Copy.rooms.sidebar.age.now) age else Copy.rooms.card.ago(time = age)
    Text(
        if (recent) Copy.rooms.card.finished(time = time) else age,
        fontSize = if (recent) 12.sp else 11.sp,
        fontFamily = if (recent) FontFamily.Default else FontFamily.Monospace,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1,
        modifier = modifier,
    )
}

/** A card's footer: the crew, then the age, or Copy invite where the card offers one. */
@Composable
internal fun CardFooter(game: GameSummary, ground: GridGround, inviteLink: String?, onCopyInvite: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 22.dp), verticalAlignment = Alignment.CenterVertically) {
        Crew(game, ground)
        Spacer(Modifier.weight(1f))
        if (inviteLink != null) {
            CopyInviteAction(inviteLink, ground, onCopyInvite)
        } else {
            RoomAge(game)
        }
    }
}

/** How long Copied stands before it reads Copy invite again. A second copy restarts it. */
internal const val CopiedHoldMillis = 2_000L

/** Copy invite (iOS CopyRoomInvite): a small capsule in the ground's ink that copies the room's link.
 *  The link glyph becomes a check and the words cross-fade to Copied for two seconds, with a confirm
 *  haptic, and TalkBack hears "Copied". Both labels are always laid out, so the capsule never changes
 *  width. With animations off the swap is a cut. */
@Composable
internal fun CopyInviteAction(link: String, ground: GridGround, onCopy: (String) -> Unit) {
    var copies by remember { mutableIntStateOf(0) }
    var copied by remember { mutableStateOf(false) }
    val view = LocalView.current
    val still = rememberReduceMotion()
    LaunchedEffect(copies) {
        if (copies == 0) return@LaunchedEffect
        delay(CopiedHoldMillis)
        copied = false
    }
    val label = if (copied) Copy.room.share.copied else Copy.rooms.card.copyInvite
    CardAction(
        ground = ground,
        onClick = {
            onCopy(link)
            copied = true
            copies += 1
            view.performHapticFeedback(
                if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY,
            )
            @Suppress("DEPRECATION")
            view.announceForAccessibility(Copy.room.share.copied)
        },
        modifier = Modifier.semantics { contentDescription = label },
        icon = {
            AnimatedContent(
                targetState = copied,
                transitionSpec = {
                    if (still) {
                        fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                    } else {
                        (fadeIn(tween(200)) + scaleIn(tween(240), initialScale = 0.6f)) togetherWith
                            (fadeOut(tween(120)) + scaleOut(tween(160), targetScale = 0.6f))
                    }
                },
            ) { done ->
                if (done) Icon(Icons.Filled.Check, contentDescription = null, Modifier.size(14.dp)) else LinkGlyph(Modifier.size(14.dp))
            }
        },
    ) {
        val shown by animateFloatAsState(if (copied) 1f else 0f, tween(if (still) 0 else 200))
        Box {
            Text(Copy.rooms.card.copyInvite, Modifier.alpha(1f - shown))
            Text(Copy.room.share.copied, Modifier.alpha(shown))
        }
    }
}

/** Two links of a chain on the diagonal, the link glyph the core icon set lacks, in the content
 *  colour. */
@Composable
internal fun LinkGlyph(modifier: Modifier = Modifier) {
    val tint = androidx.compose.material3.LocalContentColor.current
    Canvas(modifier.clearAndSetSemantics {}) {
        val u = size.minDimension
        val stroke = androidx.compose.ui.graphics.drawscope.Stroke(width = u * 0.13f)
        val w = u * 0.56f
        val h = u * 0.32f
        val r = androidx.compose.ui.geometry.CornerRadius(h / 2, h / 2)
        rotate(-45f) {
            drawRoundRect(tint, topLeft = androidx.compose.ui.geometry.Offset(u * 0.04f, (u - h) / 2), size = androidx.compose.ui.geometry.Size(w, h), cornerRadius = r, style = stroke)
            drawRoundRect(tint, topLeft = androidx.compose.ui.geometry.Offset(u * 0.40f, (u - h) / 2), size = androidx.compose.ui.geometry.Size(w, h), cornerRadius = r, style = stroke)
        }
    }
}

/** A card's own action: a small capsule washed in the ground's ink on the card's paper, achromatic
 *  as every interactive state is, dimming while pressed, its touch widened to 48 dp. */
@Composable
internal fun CardAction(
    ground: GridGround,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit,
    label: @Composable () -> Unit,
) {
    val ink = ground.tokens.ink.toColor()
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    // The capsule keeps the card's footer at its own height; Compose widens a small target's touch
    // to the platform's 48 dp minimum around it, so the touch is full size anyway.
    Box(
        modifier.clickable(interactionSource = source, indication = null, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier
                .alpha(if (pressed) 0.45f else 1f)
                .clip(CircleShape)
                .background(ink.copy(alpha = 0.08f))
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.material3.LocalContentColor provides ink,
                androidx.compose.material3.LocalTextStyle provides androidx.compose.ui.text.TextStyle(
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ink,
                ),
            ) {
                icon()
                label()
            }
        }
    }
}

/** The recent card's warm paper and its gold hairline (iOS RecentRoomCard). */
private val RecentPaperStudio = RGBColor(0xFAF8F0)
private val RecentPaperObservatory = RGBColor(0x1A1915)
private val RecentHairline = RGBColor(0xB49252)

/** A room solved in the last seven days, on warm paper (iOS RecentRoomCard): tap the face to open the
 *  room at rest on its finished board, or Watch replay to open it with the replay playing from the
 *  top. Two sibling targets, so neither sits inside the other. */
@Composable
internal fun RecentRoomCard(game: GameSummary, ground: GridGround, onOpen: () -> Unit, onReplay: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    val paper = (if (ground.isDark) RecentPaperObservatory else RecentPaperStudio).toColor()
    Column(
        Modifier
            .width(274.dp)
            .clip(shape)
            .background(paper)
            .border(BorderStroke(1.dp, RecentHairline.toColor().copy(alpha = 0.42f)), shape),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 9.dp),
            horizontalArrangement = Arrangement.spacedBy(11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                RoomSilhouette(game, ground, Modifier.size(58.dp))
                // The crew's colours as one bar under the face: who solved it, at a glance.
                Canvas(Modifier.size(width = 58.dp, height = 3.dp).clearAndSetSemantics {}) {
                    val people = game.members
                    if (people.isEmpty()) return@Canvas
                    val w = size.width / people.size
                    people.forEachIndexed { i, person ->
                        drawRect(
                            ground.rosterColor(IdentityRoster.color(person.userId)).toColor(),
                            topLeft = androidx.compose.ui.geometry.Offset(w * i, 0f),
                            size = androidx.compose.ui.geometry.Size(w, size.height),
                        )
                    }
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    game.headline,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = ground.tokens.ink.toColor(),
                )
                RoomAge(game, recent = true)
                Crew(game, ground)
            }
        }
        HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = ground.tokens.gridLine.toColor())
        Box(Modifier.padding(horizontal = 12.dp).padding(bottom = 2.dp)) {
            CardAction(ground, onClick = onReplay, icon = {
                Icon(Icons.Filled.PlayArrow, contentDescription = null, Modifier.size(14.dp))
            }) { Text(Copy.rooms.card.replay) }
        }
    }
}

/** The ended rooms, folded behind one line (iOS DisclosureGroup): "3 ended rooms" and a chevron that
 *  turns as the cards open under it. */
@Composable
internal fun EndedDisclosure(count: Int, ground: GridGround, open: Boolean, onToggle: () -> Unit) {
    val turn by animateFloatAsState(if (open) 0f else -90f, tween(200))
    Row(
        Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clickable(role = Role.Button, onClick = onToggle)
            // The platform's own expanded and collapsed state, so TalkBack says it in its words.
            .semantics(mergeDescendants = true) {
                if (open) collapse { onToggle(); true } else expand { onToggle(); true }
            }
            .animateContentSize(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            Copy.rooms.section.endedCount(count = count),
            fontSize = 14.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f),
        )
        Icon(
            Icons.Filled.KeyboardArrowDown,
            contentDescription = null,
            tint = ground.tokens.number.toColor(),
            modifier = Modifier.rotate(turn),
        )
    }
}

/** A section's heading over the recent rail, in the card's ink. */
@Composable
internal fun ShelfHeading(text: String) {
    Text(
        text,
        fontSize = 17.sp,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier.padding(top = 8.dp).semantics { heading() },
    )
}
