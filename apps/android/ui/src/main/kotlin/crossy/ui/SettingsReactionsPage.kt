// The Reactions page (design/settings/UX.md, "Reactions"; twin of apps/ios SettingsReactionsPage.swift).
// The five stand as the room's open fan over a mock clue bar, in the fan's own surface, so the person
// edits the thing they will see. Tap one to select it (a ring and a lift): that emoji is the replace
// target. A Suggested pick replaces it and saves at once through PATCH /me; a pick already in the set
// swaps the two (ReactionSetEdit). The grid's last cell opens a sheet with one field, filtered by
// ReactionSetSpec (newest grapheme wins). Reset to defaults stands only when the set differs from
// them. One commit model: no Edit, no Save, no Cancel. Errors render inline under the stage, keyed on
// the code.

package crossy.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
internal fun SettingsReactionsPage(
    model: ReactionSetEditorModel,
    isGuest: Boolean,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val reduceMotion = rememberReduceMotion()
    var choosingAny by remember { mutableStateOf(false) }
    val scopeFooter = if (isGuest) ArrivalCopy.settingsReactionsGuestFooter else ArrivalCopy.settingsReactionsFooter

    SettingsPage(title = ArrivalCopy.settingsReactionsTitle, g = g, onBack = onBack) {
        SettingsGroup(
            g,
            headerContent = {
                Column(
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.padding(horizontal = 12.dp),
                ) {
                    Text(ArrivalCopy.settingsReactionsIntro, fontSize = 15.sp, lineHeight = 20.sp, color = g.explanation)
                    Text(ArrivalCopy.settingsReactionsIntroTouch, fontSize = 15.sp, lineHeight = 20.sp, color = g.explanation)
                }
            },
            footer = {
                model.errorMessage?.let { SettingsErrorLine(it) }
                SettingsFooter(ArrivalCopy.settingsReactionsEditInstruction, g)
            },
        ) {
            Box(Modifier.padding(12.dp)) {
                ReactionStage(model = model, g = g, reduceMotion = reduceMotion)
            }
        }

        SettingsGroup(
            g,
            header = ArrivalCopy.settingsReactionSuggested,
            footer = if (!model.showsReset) {
                { SettingsFooter(scopeFooter, g) }
            } else {
                null
            },
        ) {
            SuggestedGrid(
                model = model,
                g = g,
                onPick = { emoji -> scope.launch { model.pick(emoji) } },
                onAnyEmoji = { choosingAny = true },
            )
        }

        if (model.showsReset) {
            SettingsGroup(g, footer = { SettingsFooter(scopeFooter, g) }) {
                SettingsRow(g, onClick = { scope.launch { model.reset() } }, enabled = !model.isSaving) {
                    SettingsLabel(ArrivalCopy.settingsReactionSetReset, g)
                }
            }
        }
    }

    if (choosingAny) {
        AnyEmojiSheet(
            target = model.slots.getOrElse(model.selected) { "" },
            g = g,
            onDismiss = { choosingAny = false },
            onPick = { emoji ->
                choosingAny = false
                scope.launch { model.pick(emoji) }
            },
        )
    }
}

/** A slice of the room: the fan's row standing open over the react button, both above a clue bar,
 *  all on the canvas the board sits on. */
@Composable
private fun ReactionStage(model: ReactionSetEditorModel, g: SettingsGround, reduceMotion: Boolean) {
    val surface = if (g.isDark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.06f)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(g.canvas)
            .padding(start = 12.dp, end = 12.dp, top = 22.dp, bottom = 12.dp),
        horizontalAlignment = Alignment.End,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(28.dp))
                .background(surface)
                .padding(ReactionFanLayout.CAPSULE_PADDING.dp),
            horizontalArrangement = Arrangement.spacedBy(ReactionFanLayout.SLOT_SPACING.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            model.slots.forEachIndexed { index, emoji ->
                StageEmoji(
                    index = index,
                    emoji = emoji,
                    isSelected = index == model.selected,
                    saving = model.isSaving,
                    reduceMotion = reduceMotion,
                    g = g,
                    onSelect = { model.select(index) },
                )
            }
        }
        // The react button the fan opens from, pressed (the fan stands open above it).
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(surface)
                .clearAndSetSemantics {},
            contentAlignment = Alignment.Center,
        ) {
            Text("☺", fontSize = 20.sp, color = g.ink)
        }
        // The clue bar the fan stands over, its text quieted to a placeholder: the stage is about the
        // fan, and a real clue would be copy the page never says.
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(g.cell)
                .border(1.dp, g.rule, RoundedCornerShape(22.dp))
                .padding(horizontal = 18.dp)
                .clearAndSetSemantics {},
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.size(width = 26.dp, height = 8.dp).clip(CircleShape).background(g.explanation.copy(alpha = 0.55f)))
            Box(Modifier.widthIn(max = 150.dp).fillMaxWidth().height(8.dp).clip(CircleShape).background(g.explanation.copy(alpha = 0.3f)))
        }
    }
}

@Composable
private fun StageEmoji(
    index: Int,
    emoji: String,
    isSelected: Boolean,
    saving: Boolean,
    reduceMotion: Boolean,
    g: SettingsGround,
    onSelect: () -> Unit,
) {
    val lift by animateDpAsState(
        targetValue = if (isSelected && !reduceMotion) (-6).dp else 0.dp,
        animationSpec = tween(if (reduceMotion) 0 else 200),
        label = "lift",
    )
    val slot = ReactionFanLayout.SLOT_SIZE.dp
    Box(
        modifier = Modifier
            .offset(y = lift)
            .size(slot)
            .then(
                if (isSelected) {
                    Modifier
                        .shadow(6.dp, CircleShape)
                        .background(g.cell, CircleShape)
                        .border(2.dp, g.ink, CircleShape)
                } else {
                    Modifier
                },
            )
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onSelect)
            .semantics(mergeDescendants = false) {
                contentDescription = ArrivalCopy.settingsReactionLabel(index + 1, emoji)
                selected = isSelected
            },
        contentAlignment = Alignment.Center,
    ) {
        Text(emoji, fontSize = 26.sp, modifier = Modifier.alpha(if (isSelected && saving) 0.25f else 1f).clearAndSetSemantics {})
        if (isSelected && saving) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = g.ink)
        }
    }
}

/** The Suggested grid: eight columns of house picks, the last cell the any-emoji entry. */
@Composable
private fun SuggestedGrid(
    model: ReactionSetEditorModel,
    g: SettingsGround,
    onPick: (String) -> Unit,
    onAnyEmoji: () -> Unit,
) {
    val cells: List<String?> = ReactionSetEdit.suggested + listOf(null)
    Column(
        modifier = Modifier.fillMaxWidth().padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        cells.chunked(ReactionSetEdit.GRID_COLUMNS).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) {
                row.forEach { emoji ->
                    val inSet = emoji != null && emoji in model.slots
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(42.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                when {
                                    emoji == null -> g.canvas
                                    inSet -> g.ink.copy(alpha = 0.07f)
                                    else -> Color.Transparent
                                },
                            )
                            .clickable(enabled = !model.isSaving, role = Role.Button) {
                                if (emoji == null) onAnyEmoji() else onPick(emoji)
                            }
                            .semantics {
                                contentDescription = if (emoji == null) {
                                    ArrivalCopy.settingsReactionFieldLabel
                                } else {
                                    ArrivalCopy.settingsReactionPickLabel(emoji)
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (emoji == null) {
                            Icon(Icons.Filled.Add, contentDescription = null, tint = g.ink, modifier = Modifier.size(22.dp))
                        } else {
                            Text(emoji, fontSize = 24.sp, modifier = Modifier.clearAndSetSemantics {})
                        }
                    }
                }
                repeat(ReactionSetEdit.GRID_COLUMNS - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** The any-emoji sheet: one field, filtered by the spec. A valid emoji picks at once (the newest
 *  grapheme wins when the keyboard appends); anything else filters back out and the gentle rule shows. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AnyEmojiSheet(
    target: String,
    g: SettingsGround,
    onDismiss: () -> Unit,
    onPick: (String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var draft by remember { mutableStateOf("") }
    var ruleNudge by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = g.canvas,
        contentColor = g.ink,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                ArrivalCopy.settingsReactionReplaceHeading(target),
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
                color = g.ink,
                modifier = Modifier.semantics { heading() },
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(g.cell)
                    .border(1.dp, g.rule, RoundedCornerShape(12.dp))
                    .padding(horizontal = 14.dp, vertical = 12.dp),
            ) {
                if (draft.isEmpty()) {
                    Text(ArrivalCopy.settingsReactionFieldPrompt, fontSize = 20.sp, color = g.explanation)
                }
                BasicTextField(
                    value = draft,
                    onValueChange = { new ->
                        when (val entry = ReactionSetEdit.entry(draft, new)) {
                            is ReactionSetEdit.Entry.Pick -> onPick(entry.emoji)
                            ReactionSetEdit.Entry.Refuse -> ruleNudge = true
                            ReactionSetEdit.Entry.Clear -> {
                                draft = ""
                                ruleNudge = false
                            }
                        }
                    },
                    singleLine = true,
                    textStyle = TextStyle(fontSize = 20.sp, color = g.ink),
                    cursorBrush = SolidColor(g.ink),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(focus)
                        .semantics { contentDescription = ArrivalCopy.settingsReactionFieldLabel },
                )
            }
            if (ruleNudge) {
                Text(
                    ArrivalCopy.settingsReactionRule,
                    fontSize = 13.sp,
                    color = g.explanation,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
    }
}
