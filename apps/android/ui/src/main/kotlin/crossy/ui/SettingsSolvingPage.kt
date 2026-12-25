// The Solving page (design/settings/UX.md, "Solving"; twin of apps/ios SettingsSolvingPage.swift),
// rendered from the Solving registry (SolvingSettingsRegistry, pinned to vectors/settings/solving.json).
// The page is its groups in the manifest's order, each a list group led by its demo:
//
// 1. Within a word: the CROSS trace (SolvingTrace, the real typing advance), then Skip filled
//    squares, At the end of a word, Space switches direction.
// 2. Between clues: the clue hop (ClueHopTrace, the real Tab and Backspace), then Skip finished
//    clues, Backspace into previous word.
// 3. Touch: the swipe test pad (SwipeTestPad, judged by SwipePadVerdict, the real classifier), then
//    the Swipe sensitivity presets, each showing "Counts" or "Ignored" for the pad's last swipe.
// 4. Board: the picture of the board making room (MakeRoomPicture), then Make room for
//    cross-references, then Outline cursors and words. Android has no Increase Contrast signal across
//    minSdk 29, so that switch is the whole truth here. The page footer closes this last section.
//
// A switch is its title over the explanation that follows the value; a choice is a segmented control
// with the selected option's explanation beneath. Motion, the first two demos: still until touched. Changing a
// setting whose registry entry names a demo plays that demo once, about 640 ms a step, then rests on
// the finished diagram; Replay, above each diagram, replays. Nothing loops. When the system's
// animator duration scale is 0 (Android's remove-animations setting) there is no playback and no
// Replay; the finished diagram is the whole design.
//
// AAD-2: the page sees plain SolvingPrefs, one writer, and the person's roster color; the composition
// root writes through to NavigationSettingsStore, which saves each changed setting under its
// registry key.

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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.RGBColor
import crossy.store.BoardNavigation
import kotlinx.coroutines.delay
import crossy.ui.copy.Copy

/** One step of the playback (UX.md: about 640 ms per step), and the fade each step rides in on. */
internal const val TRACE_STEP_MILLIS = 640L
private const val TRACE_FADE_MILLIS = 180

/** One demo's playback: [reveal] is the steps shown, the finished count at rest. */
private class DemoPlayback(val reveal: Float, val play: () -> Unit)

/** Still until touched. [play] bumps a token; the effect plays once from the first step and rests. A
 *  newer token (or leaving the page) cancels a standing playback, so a quick second change restarts
 *  cleanly. Token 0 is arrival: the finished diagram, no playback. */
@Composable
private fun rememberDemoPlayback(steps: Int, reduceMotion: Boolean): DemoPlayback {
    var playToken by remember { mutableIntStateOf(0) }
    var playing by remember { mutableStateOf(false) }
    val reveal = remember { Animatable(0f) }
    val latestSteps = rememberUpdatedState(steps)
    LaunchedEffect(playToken, reduceMotion) {
        if (playToken == 0 || reduceMotion) {
            playing = false
            return@LaunchedEffect
        }
        val total = latestSteps.value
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
    return DemoPlayback(
        reveal = if (playing) reveal.value else steps.toFloat(),
        play = { if (!reduceMotion) playToken += 1 },
    )
}

@Composable
internal fun SettingsSolvingPage(
    prefs: SolvingPrefs,
    onPrefsChange: (SolvingPrefs) -> Unit,
    /** The person's own colour, as their cursor wears it in a room. */
    tint: RGBColor,
    g: SettingsGround,
    onBack: () -> Unit,
) {
    val accent = tint.toColor()
    val reduceMotion = rememberReduceMotion()
    val trace = remember(prefs.skipFilledInWord, prefs.endOfWordIsNextClue) {
        SolvingTrace(
            BoardNavigation.NavigationPrefs(
                skipFilledInWord = prefs.skipFilledInWord,
                endOfWord = if (prefs.endOfWordIsNextClue) BoardNavigation.EndOfWord.NEXT_CLUE else BoardNavigation.EndOfWord.FIRST_BLANK,
            ),
        )
    }
    val hop = remember(prefs.skipFinishedClues, prefs.backspaceIntoPreviousWord) {
        ClueHopTrace(
            BoardNavigation.NavigationPrefs.DEFAULT.copy(
                skipFinishedClues = prefs.skipFinishedClues,
                backspaceIntoPreviousWord = prefs.backspaceIntoPreviousWord,
            ),
        )
    }
    val route = rememberDemoPlayback(trace.steps.size, reduceMotion)
    val hopPlay = rememberDemoPlayback(hop.steps.size, reduceMotion)
    fun play(demo: SolvingDemo?) = when (demo) {
        SolvingDemo.ROUTE -> route.play()
        SolvingDemo.CLUE_HOP -> hopPlay.play()
        SolvingDemo.SWIPE_PAD, SolvingDemo.MAKE_ROOM, null -> Unit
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
        val groups = SolvingSettingsRegistry.groups
        groups.forEachIndexed { index, group ->
            val footer = group.footer?.text() ?: if (index == groups.lastIndex) Copy.settings.solving.footer else null
            SettingsGroup(
                g,
                header = group.title.text(),
                footer = footer?.let { text -> { SettingsFooter(text, g) } },
            ) {
                when (group.demo) {
                    SolvingDemo.ROUTE -> DemoPanel(reduceMotion, g, onReplay = route.play) {
                        SolvingTraceView(
                            trace = trace,
                            reveal = route.reveal,
                            nextClueSelected = prefs.endOfWordIsNextClue,
                            accent = accent,
                            g = g,
                        )
                    }
                    SolvingDemo.CLUE_HOP -> DemoPanel(reduceMotion, g, onReplay = hopPlay.play) {
                        ClueHopTraceView(trace = hop, reveal = hopPlay.reveal, accent = accent, g = g)
                    }
                    SolvingDemo.SWIPE_PAD -> {
                        val selected = verdict(prefs.swipeSensitivity)
                        Column(
                            Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            SwipeTestPad(
                                tuning = prefs.swipeSensitivity.tuning,
                                shot = shot,
                                verdict = selected,
                                accent = accent,
                                g = g,
                                onShot = { s, live ->
                                    shot = s
                                    padLive = live
                                },
                            )
                            val line = when {
                                padLive -> Copy.settings.solving.swipe.padDuring
                                selected != null -> ArrivalCopy.swipePadVerdictLine(selected, prefs.swipeSensitivity)
                                else -> Copy.settings.solving.swipe.padIdle
                            }
                            Text(
                                line,
                                fontSize = 13.sp,
                                color = if (selected == null) g.explanation else g.ink,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 18.dp)
                                    .padding(horizontal = 2.dp)
                                    .semantics { liveRegion = LiveRegionMode.Polite },
                            )
                        }
                    }
                    SolvingDemo.MAKE_ROOM -> MakeRoomPicture(
                        on = prefs.makesRoom,
                        tint = tint,
                        reduceMotion = reduceMotion,
                        g = g,
                    )
                    null -> Unit
                }
                SolvingSettingsRegistry.settingsIn(group).forEachIndexed { i, setting ->
                    if (i > 0 || (group.demo != null && group.demo != SolvingDemo.SWIPE_PAD)) SettingsDivider(g)
                    when (setting) {
                        is SwitchSetting -> {
                            val on = setting.read(prefs)
                            SolvingSwitch(
                                title = setting.title.text(),
                                explanation = (if (on) setting.on else setting.off).text(),
                                checked = on,
                                g = g,
                                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                            ) { next ->
                                onPrefsChange(setting.write(prefs, next))
                                play(setting.replays)
                            }
                        }
                        is ChoiceSetting -> SolvingChoice(
                            setting = setting,
                            value = setting.read(prefs),
                            // The swipe presets carry the pad's verdict for its last swipe.
                            markOf = if (group.demo == SolvingDemo.SWIPE_PAD) {
                                { value ->
                                    verdict(SwipeSensitivity.entries.first { it.manifestValue == value })?.counts
                                }
                            } else {
                                { null }
                            },
                            g = g,
                        ) { next ->
                            if (next != setting.read(prefs)) {
                                onPrefsChange(setting.write(prefs, next))
                                play(setting.replays)
                            }
                        }
                    }
                }
            }
        }
    }
}

/** A demo at the head of its group: Replay above it unless motion is removed, the drawing centered. */
@Composable
internal fun DemoPanel(reduceMotion: Boolean, g: SettingsGround, onReplay: () -> Unit, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 14.dp)) {
        if (!reduceMotion) ReplayButton(g, Modifier) { onReplay() }
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) { content() }
    }
}

/** A choice: its title, the segmented control, and the selected option's explanation beneath. A
 *  [markOf] answer of true or false shows "Counts" or "Ignored" under that option (the swipe pad). */
@Composable
private fun SolvingChoice(
    setting: ChoiceSetting,
    value: String,
    markOf: (String) -> Boolean?,
    g: SettingsGround,
    onSelect: (String) -> Unit,
) {
    val marks = setting.options.map { markOf(it.value) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)) {
        Text(setting.title.text(), fontSize = 17.sp, color = g.ink)
        Box(Modifier.padding(top = 8.dp)) {
            SettingsSegments(
                label = setting.title.text(),
                options = setting.options.mapIndexed { i, option ->
                    val counts = marks[i]
                    SegmentOption(
                        value = option.value,
                        label = option.label.text(),
                        mark = counts?.let { if (it) Copy.settings.solving.swipe.counts else Copy.settings.solving.swipe.ignored },
                        markStrong = counts == true,
                    )
                },
                selection = value,
                onSelect = onSelect,
                g = g,
                reservesMarks = marks.any { it != null } || setting.group.demo == SolvingDemo.SWIPE_PAD,
            )
        }
        setting.options.firstOrNull { it.value == value }?.explanation?.let { explanation ->
            Text(
                explanation.text(),
                fontSize = 13.sp,
                lineHeight = 18.sp,
                color = g.explanation,
                modifier = Modifier.padding(top = 8.dp),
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
