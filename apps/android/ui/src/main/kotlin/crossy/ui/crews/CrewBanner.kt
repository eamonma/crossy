// An invitation on a page that is not Rooms: one banner over the navigation bar that stays until it is
// pressed (vectors/crews/placement.json, `toast`). Never on a board.

package crossy.ui.crews

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.crews.InvitationToast
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.inplace.Place
import crossy.ui.inplace.Says
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor

@Composable
fun CrewBanner(crews: CrewsModel, modifier: Modifier = Modifier) {
    val toast = crews.placement?.toast
    // What it said stays drawn while the banner leaves.
    var last by remember { mutableStateOf<InvitationToast?>(null) }
    if (toast != null) last = toast
    val still = rememberReduceMotion()
    AnimatedVisibility(
        visible = toast != null,
        modifier = modifier,
        enter = if (still) EnterTransition.None else fadeIn() + slideInVertically { it / 2 },
        exit = if (still) ExitTransition.None else fadeOut() + slideOutVertically { it / 2 },
    ) {
        val shown = last ?: return@AnimatedVisibility
        val ground = currentGround()
        Surface(
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp).fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
            shape = CrewPaper, color = CrewColors.bubble(ground), shadowElevation = 6.dp,
        ) {
            // The page behind the banner has the words at any size, on Rooms.
            CappedText(1.6f) {
                val one = shown as? InvitationToast.One
                // What came of its press is said on it.
                if (one == null) BannerRow(shown, crews)
                else Says(crews.places, Place.Invitation(one.id), Modifier.fillMaxWidth()) { BannerRow(shown, crews) }
            }
        }
    }
}

@Composable
private fun BannerRow(toast: InvitationToast, crews: CrewsModel) {
    val ground = currentGround()
    val row = (toast as? InvitationToast.One)?.let { crews.rows[it.id] }
    val title = when (toast) {
        is InvitationToast.One -> row?.said(crews.you)?.title ?: return
        is InvitationToast.Several -> Copy.crews.waiting.many(count = toast.count)
    }
    Row(
        Modifier.heightIn(min = 64.dp).padding(start = 12.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (row != null) InvitationMarkPicture(row, crews.you, 56.dp)
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(
                title, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
                maxLines = 3, overflow = TextOverflow.Ellipsis,
            )
            if (row != null) {
                Text(
                    CrewWords.name(row.invitation.crew, crews.you), fontSize = 12.sp, lineHeight = 16.sp, color = CrewColors.quiet(ground),
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (row != null) CrewJoinButton(row, crews, Copy.rooms.join)
            else CrewMainButton(Copy.crews.waiting.show, isWide = false) { crews.onShowInvitations() }
            val aside = when (toast) {
                is InvitationToast.One -> listOf(toast.id)
                is InvitationToast.Several -> toast.ids
            }
            CrewCloseButton(Copy.crews.waiting.putAside) { crews.putAside(aside) }
        }
    }
}
