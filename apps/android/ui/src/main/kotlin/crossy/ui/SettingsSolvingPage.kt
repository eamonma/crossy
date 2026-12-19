// The Solving page (design/settings/UX.md, "Solving"; twin of apps/ios SettingsSolvingPage.swift):
// show the cursor. Two parts.
//
// 1. The typing card ("Route"), one instrument read top to bottom: the Skip filled squares switch, the
//    trace of the word CROSS (SolvingTrace, computed from the real navigation), and the At the end of
//    a word control. Still until touched: changing either setting plays the keystrokes once, about
//    640 ms a step, then rests on the finished diagram. Replay replays. Nothing loops. When the
//    system's animator duration scale is 0 (Android's remove-animations / reduce-motion setting)
//    there is no playback and no Replay; the finished diagram is the whole design. Below a hairline,
//    the card's second row: the Backspace into previous word switch, a plain toggle with no diagram
//    and no playback (the trace only types), and under another the Space switches direction switch,
//    built the same way (only a hardware keyboard has a Space key).
// 2. Swipe sensitivity: the test pad (SwipeTestPad, judged by SwipePadVerdict, the real classifier)
//    and the three presets, each showing "Counts" or "Ignored" for the pad's last swipe so the person
//    picks the preset that matches their hand.
//
// AAD-2: the page sees plain values, writers, and the person's roster color; the composition root
// writes them through to NavigationSettingsStore.

package crossy.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.store.BoardNavigation
import kotlinx.coroutines.delay
import crossy.ui.copy.Copy

/** One step of the playback (UX.md: about 640 ms per step), and the fade each step rides in on. */
internal const val TRACE_STEP_MILLIS = 640L
private const val TRACE_FADE_MILLIS = 180

@Composable
internal fun SettingsSolvingPage(
    prefs: SolvingPrefs,
    onSkipFilledChange: (Boolean) -> Unit,
    onEndOfWordNextClueChange: (Boolean) -> Unit,
    onBackspaceIntoPreviousWordChange: (Boolean) -> Unit,
    onSwipeSensitivityChange: (SwipeSensitivity) -> Unit,
    onOutlinedMarksChange: (Boolean) -> Unit,
    onSpaceSwitchesDirectionChange: (Boolean) -> Unit = {},
    accent: Color,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    val reduceMotion = rememberReduceMotion()
    val trace = remember(prefs.skipFilledInWord, prefs.endOfWordIsNextClue) {
        SolvingTrace(
            BoardNavigation.NavigationPrefs(
                skipFilledInWord = prefs.skipFilledInWord,
                endOfWord = if (prefs.endOfWordIsNextClue) BoardNavigation.EndOfWord.NEXT_CLUE else BoardNavigation.EndOfWord.FIRST_BLANK,
            ),
        )
    }

    // Motion: still until touched. A change or Replay bumps the token; the effect plays once from the
    // first keystroke and rests. A newer token (or leaving the page) cancels a standing playback, so a
    // quick second change restarts cleanly. Token 0 is arrival: the finished diagram, no playback.
    var playToken by remember { mutableIntStateOf(0) }
    var playing by remember { mutableStateOf(false) }
    val reveal = remember { Animatable(0f) }
    val latestTrace = rememberUpdatedState(trace)
    LaunchedEffect(playToken, reduceMotion) {
        if (playToken == 0 || reduceMotion) {
            playing = false
            return@LaunchedEffect
        }
        val total = latestTrace.value.steps.size
        reveal.snapTo(0f)
        playing = true
        try {
            for (k in 1..maxOf(total, 1)) {
                delay(TRACE_STEP_MILLIS)
                reveal.animateTo(k.toFloat(), tween(TRACE_FADE_MILLIS, easing = FastOutSlowInEasing))
            }
        } finally {
            playing = false
        }
    }
    fun play() {
        if (!reduceMotion) playToken += 1
    }

    // The pad's last swipe, and whether a finger is down on it.
    var shot by remember { mutableStateOf<SwipePadShot?>(null) }
    var padLive by remember { mutableStateOf(false) }
    fun verdict(preset: SwipeSensitivity): SwipePadVerdict? {
        val s = shot ?: return null
        if (padLive) return null
        return SwipePadVerdict.judge(s.translation, s.predicted, preset.tuning)
    }

    SettingsPage(title = Copy.settings.solving.title, g = g, onBack = onBack) {
        // 1. The typing card.
        SettingsGroup(g) {
            Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 16.dp)) {
                SolvingSwitch(
                    title = Copy.settings.solving.skipFilled.title,
                    explanation = ArrivalCopy.settingsSkipFilledExplanation(prefs.skipFilledInWord),
                    checked = prefs.skipFilledInWord,
                    g = g,
                ) { on ->
                    onSkipFilledChange(on)
                    play()
                }

                Box(Modifier.fillMaxWidth().padding(top = 14.dp), contentAlignment = Alignment.TopCenter) {
                    SolvingTraceView(
                        trace = trace,
                        reveal = if (playing) reveal.value else trace.steps.size.toFloat(),
                        nextClueSelected = prefs.endOfWordIsNextClue,
                        accent = accent,
                        g = g,
                    )
                    if (!reduceMotion) {
                        ReplayButton(g, Modifier.align(Alignment.TopStart)) { play() }
                    }
                }

                Text(
                    Copy.settings.solving.endOfWord.title,
                    fontSize = 17.sp,
                    color = g.ink,
                    modifier = Modifier.padding(top = 4.dp),
                )
                Box(Modifier.padding(top = 8.dp)) {
                    SettingsSegments(
                        label = Copy.settings.solving.endOfWord.title,
                        options = listOf(
                            SegmentOption(false, Copy.settings.solving.endOfWord.firstBlank),
                            SegmentOption(true, Copy.settings.solving.endOfWord.nextClue),
                        ),
                        selection = prefs.endOfWordIsNextClue,
                        onSelect = { nextClue ->
                            if (nextClue != prefs.endOfWordIsNextClue) {
                                onEndOfWordNextClueChange(nextClue)
                                play()
                            }
                        },
                        g = g,
                    )
                }
                Text(
                    ArrivalCopy.settingsEndOfWordExplanation(prefs.endOfWordIsNextClue),
                    fontSize = 13.sp,
                    lineHeight = 18.sp,
                    color = g.explanation,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }

            // The Backspace switch: a second row of the typing card, under the hairline, so it reads as
            // its own control rather than a part of the instrument above. The trace only types, so
            // this switch draws nothing and never replays it.
            SettingsDivider(g)
            SolvingSwitch(
                title = Copy.settings.solving.backspace.title,
                explanation = ArrivalCopy.settingsBackspaceExplanation(prefs.backspaceIntoPreviousWord),
                checked = prefs.backspaceIntoPreviousWord,
                g = g,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                onCheckedChange = onBackspaceIntoPreviousWordChange,
            )
            // The Space switch, built as the Backspace switch is (twin of iOS spaceSwitch). Space never
            // appears in the trace, so it replays nothing.
            SettingsDivider(g)
            SolvingSwitch(
                title = Copy.settings.solving.space.title,
                explanation = ArrivalCopy.settingsSpaceExplanation(prefs.spaceSwitchesDirection),
                checked = prefs.spaceSwitchesDirection,
                g = g,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                onCheckedChange = onSpaceSwitchesDirectionChange,
            )
        }

        // 2. Swipe sensitivity.
        val selectedVerdict = verdict(prefs.swipeSensitivity)
        SettingsGroup(
            g,
            header = Copy.settings.solving.swipe.title,
            footer = { SettingsFooter(Copy.settings.solving.swipe.footer, g) },
        ) {
            Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SwipeTestPad(
                    tuning = prefs.swipeSensitivity.tuning,
                    shot = shot,
                    verdict = selectedVerdict,
                    accent = accent,
                    g = g,
                    onShot = { s, live ->
                        shot = s
                        padLive = live
                    },
                )
                val line = when {
                    padLive -> Copy.settings.solving.swipe.padDuring
                    selectedVerdict != null -> ArrivalCopy.swipePadVerdictLine(selectedVerdict, prefs.swipeSensitivity)
                    else -> Copy.settings.solving.swipe.padIdle
                }
                Text(
                    line,
                    fontSize = 13.sp,
                    color = if (selectedVerdict == null) g.explanation else g.ink,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 18.dp)
                        .padding(horizontal = 2.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                )
                SettingsSegments(
                    label = Copy.settings.solving.swipe.title,
                    options = SwipeSensitivity.entries.map { preset ->
                        val v = verdict(preset)
                        SegmentOption(
                            value = preset,
                            label = ArrivalCopy.settingsSwipePresetName(preset),
                            mark = v?.let { if (it.counts) Copy.settings.solving.swipe.counts else Copy.settings.solving.swipe.ignored },
                            markStrong = v?.counts == true,
                        )
                    },
                    selection = prefs.swipeSensitivity,
                    onSelect = onSwipeSensitivityChange,
                    g = g,
                    reservesMarks = true,
                )
            }
        }

        // 3. Board (UX.md §Solving 3): its own short section so it reads as about the board, not
        // typing. One switch built like Backspace's, no diagram; the page footer closes this last
        // section. A change reaches an open room on its next composition. iOS also holds the switch on
        // under Increase Contrast; Android has no such signal across minSdk 29, so the switch is the
        // whole truth here and the "held by the system" line never renders.
        SettingsGroup(
            g,
            header = Copy.settings.solving.board.title,
            footer = { SettingsFooter(Copy.settings.solving.footer, g) },
        ) {
            SolvingSwitch(
                title = Copy.settings.solving.board.outline.title,
                explanation = ArrivalCopy.settingsOutlineMarksExplanation(prefs.outlinedMarks),
                checked = prefs.outlinedMarks,
                g = g,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                onCheckedChange = onOutlinedMarksChange,
            )
        }
    }
}

/** A Solving switch: the title in the list's reading voice, the one-line explanation that follows the
 *  value beneath it, the switch trailing. The whole row is the toggle (Role.Switch), so the title and
 *  explanation merge into the one node a screen reader announces with its on/off state. */
@Composable
private fun SolvingSwitch(
    title: String,
    explanation: String,
    checked: Boolean,
    g: SettingsGround,
    contentPadding: PaddingValues = PaddingValues(0.dp),
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .toggleable(value = checked, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(contentPadding),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            SettingsLabel(title, g)
            Text(explanation, fontSize = 13.sp, lineHeight = 18.sp, color = g.explanation)
        }
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = g.ink,
                checkedThumbColor = g.cell,
                uncheckedTrackColor = g.ink.copy(alpha = 0.08f),
                uncheckedBorderColor = g.rule,
                uncheckedThumbColor = g.explanation,
            ),
        )
    }
}

@Composable
private fun ReplayButton(g: SettingsGround, modifier: Modifier, onClick: () -> Unit) {
    Row(
        modifier = modifier
            .heightIn(min = 44.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Text("↺", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = g.explanation, modifier = Modifier.clearAndSetSemantics {})
        Text(Copy.settings.solving.replay, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = g.explanation)
    }
}
