// The display-name onboarding gate (docs/design/name-onboarding §7, §9), the Android twin of iOS
// DisplayNameOnboardingSheet's states. It fires when GET /me reports needsName on entering the
// signed-in shell and stands between sign-in and Rooms: required, but never a dead end. A pure
// function of the passed state (the composition root owns the DisplayNameOnboardingModel and the
// /me write); the screen renders the field, the live validation gate, the inline error keyed on the
// server code, and the saving state, and emits the draft edits and the submit intent back.
//
// There is no dismiss affordance while nameless (the goal is always a name), but Continue is
// tappable whenever the draft is valid and stays tappable after a failure, so onboarding never
// walls the app and never signs out (INV-11). INV-1 does not apply here: the field shows the name
// back verbatim, never folded.

package crossy.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy

@Composable
fun DisplayNameOnboardingScreen(
    draft: String,
    onDraftChange: (String) -> Unit,
    canSubmit: Boolean,
    isSaving: Boolean,
    // The resolved inline error (from displayNameErrorCopy), or null when there is nothing to show.
    errorMessage: String?,
    onSubmit: () -> Unit,
    // The self identity behind the live puck preview (iOS DisplayNameOnboardingSheet shows one in the
    // gate): the roster color comes from the id, the initial recomputes as the person types, and the
    // avatar layers when it has resolved. A blank userId (a preview) just shows a plain circle.
    userId: String = "",
    avatar: ImageBitmap? = null,
) {
    val ground = if (isSystemInDarkTheme()) GridGround.OBSERVATORY else GridGround.STUDIO
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            Copy.arrival.name.title,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            Copy.arrival.name.hint,
            fontSize = 14.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth(),
        )

        // The live puck: its initial follows the draft as it is typed (iOS's live preview), the whole
        // point of showing one in the gate.
        RosterPuck(
            userId = userId,
            displayName = draft,
            ground = ground,
            diameter = 64.dp,
            avatar = avatar,
        )

        OutlinedTextField(
            value = draft,
            onValueChange = onDraftChange,
            label = { Text(Copy.common.displayName.prompt) },
            singleLine = true,
            isError = errorMessage != null,
            enabled = !isSaving,
            // The error rides the field as its a11y value, so a change is spoken (iOS field
            // accessibilityValue = displayNameError when hasError).
            modifier = Modifier.fillMaxWidth().semantics {
                if (errorMessage != null) error(errorMessage)
            },
        )
        if (errorMessage != null) {
            // Announce the error the instant it changes (iOS errorLine .isStaticText).
            Text(
                errorMessage,
                color = MaterialTheme.colorScheme.error,
                fontSize = 13.sp,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }

        Button(
            onClick = onSubmit,
            enabled = canSubmit,
            // Stable label through the saving beat (iOS accessibilityLabel = arrival.name.submit).
            modifier = Modifier.fillMaxWidth().semantics {
                contentDescription = Copy.arrival.name.submit
            },
        ) { Text(onboardingSubmitLabel(isSaving)) }
    }
}

/** Continue reads the progress label while the save is in flight (copy/arrival.yaml). Internal so
 *  ArrivalCopyLogicTests can pin the mapping. */
internal fun onboardingSubmitLabel(isSaving: Boolean): String =
    if (isSaving) Copy.arrival.name.saving else Copy.arrival.name.submit
