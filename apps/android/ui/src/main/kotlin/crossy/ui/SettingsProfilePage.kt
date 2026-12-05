// The Profile page (design/settings/UX.md, "Profile"; twin of apps/ios SettingsProfilePage.swift): a
// large puck in the roster vocabulary, its initial following the draft live, then one row, "Name",
// that edits in place. Save and Cancel take the top bar while editing (the back arrow stands down, so
// the edit is never abandoned by accident), Save shows its spinner on an unchanged label, and a
// rejection renders inline under the row keyed on its code. A guest sees "Guest", read-only, and the
// guest footer. Validation, sanitizing, the resilient submit, and the error codes are onboarding's
// (DisplayNameOnboardingModel, docs/design/name-onboarding.md), unchanged.

package crossy.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
internal fun SettingsProfilePage(
    identity: AccountIdentity,
    currentName: String?,
    onNameSaved: (String) -> Unit,
    onSaveDisplayName: (suspend (String) -> DisplayNameOutcome)?,
    avatar: ImageBitmap?,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val editable = onSaveDisplayName != null && !identity.isGuest
    var editing by remember { mutableStateOf(false) }
    // One model per edit session, so each edit opens clean (no stale error) from the saved name. The
    // resilient submit is onboarding's; a confirmed save adopts the canonical name.
    var session by remember { mutableStateOf(0) }
    // Read through updated state: the composition root hands a fresh lambda on each recomposition,
    // which must never rebuild the model mid-edit.
    val saveName by rememberUpdatedState(onSaveDisplayName)
    val model = remember(session) {
        DisplayNameOnboardingModel(
            prefill = currentName.orEmpty(),
            submit = { name -> saveName?.invoke(name) ?: DisplayNameOutcome.Retryable(null) },
            onSaved = { stored ->
                onNameSaved(stored)
                editing = false
            },
        )
    }
    val focus = remember { FocusRequester() }
    // The field's text and caret; an edit opens with the caret after the saved name.
    var field by remember(session) { mutableStateOf(TextFieldValue(model.draft, TextRange(model.draft.length))) }

    fun begin() {
        if (!editable) return
        session += 1
        editing = true
    }

    fun save() {
        if (model.canSubmit) scope.launch { model.submitDraft() }
    }

    // While editing, back cancels the edit rather than leaving the page.
    BackHandler(enabled = editing) { if (!model.isSaving) editing = false }

    val pucksName = when {
        identity.isGuest -> ""
        editing -> model.draft
        else -> currentName.orEmpty()
    }
    val displayedName = when {
        identity.isGuest -> ArrivalCopy.settingsGuestName
        !currentName.isNullOrEmpty() -> currentName
        else -> ArrivalCopy.settingsAddName
    }
    val errorText = if (editing && model.hasError) ArrivalCopy.displayNameError(model.errorCode) else null

    SettingsPage(
        title = ArrivalCopy.settingsProfileTitle,
        g = g,
        onBack = onBack,
        leading = if (editing) {
            {
                TextButton(onClick = { editing = false }, enabled = !model.isSaving) {
                    Text(ArrivalCopy.settingsNameCancel, color = g.ink, fontSize = 16.sp)
                }
            }
        } else {
            null
        },
        trailing = {
            if (editing) {
                TextButton(
                    onClick = { save() },
                    enabled = model.canSubmit,
                    modifier = Modifier.semantics { contentDescription = ArrivalCopy.settingsNameSave },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        // The label holds its place under the spinner: progress never renames it.
                        Text(
                            ArrivalCopy.settingsNameSave,
                            color = g.ink,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.alpha(if (model.isSaving) 0f else if (model.canSubmit) 1f else 0.4f),
                        )
                        if (model.isSaving) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = g.ink)
                        }
                    }
                }
            }
        },
    ) {
        Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
            RosterPuck(
                userId = identity.userId,
                displayName = pucksName,
                ground = g.ground,
                diameter = 96.dp,
                avatar = if (identity.isGuest) null else avatar,
            )
        }

        SettingsGroup(
            g,
            footer = {
                errorText?.let { SettingsErrorLine(it) }
                SettingsFooter(
                    if (identity.isGuest) ArrivalCopy.settingsProfileGuestFooter else ArrivalCopy.settingsProfileFooter,
                    g,
                )
            },
        ) {
            if (editing) {
                LaunchedEffect(Unit) { focus.requestFocus() }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SettingsLabel(ArrivalCopy.settingsNameTitle, g)
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                        if (model.draft.isEmpty()) {
                            Text(ArrivalCopy.displayNameFieldPrompt, fontSize = 17.sp, color = g.explanation)
                        }
                        BasicTextField(
                            value = field,
                            onValueChange = { edit ->
                                // The model sanitizes; the field keeps the caret, clamped to what stood.
                                model.draft = edit.text
                                val clean = model.draft
                                field = if (clean == edit.text) edit else TextFieldValue(clean, TextRange(clean.length))
                            },
                            enabled = !model.isSaving,
                            singleLine = true,
                            textStyle = TextStyle(fontSize = 17.sp, color = g.ink, textAlign = TextAlign.End),
                            cursorBrush = SolidColor(g.ink),
                            keyboardOptions = KeyboardOptions(
                                capitalization = KeyboardCapitalization.Words,
                                autoCorrectEnabled = false,
                                imeAction = ImeAction.Done,
                            ),
                            keyboardActions = KeyboardActions(onDone = { save() }),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(focus)
                                .semantics {
                                    contentDescription = ArrivalCopy.settingsNameTitle
                                    errorText?.let { error(it) }
                                },
                        )
                    }
                }
            } else {
                SettingsRow(
                    g,
                    onClick = if (editable) ({ begin() }) else null,
                    trailing = {
                        Text(
                            displayedName,
                            fontSize = 17.sp,
                            color = g.explanation,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    },
                ) { SettingsLabel(ArrivalCopy.settingsNameTitle, g) }
            }
        }
    }
}
