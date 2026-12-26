// Asking on the poster, drawn for the keyboard up: the prompt is cast in gold where it is typed and has all of
// the poster. Next lowers the keyboard, and the choices come with Make under the whole poster. Back goes from
// the choices to the words, and from the words away. The twin of iOS SlopAskScreen.

package crossy.ui.slop

import android.os.Build
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import crossy.slop.AskedWords
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.crews.CrewsModel
import crossy.ui.currentGround
import crossy.ui.plan.PlanModel
import crossy.ui.plan.personClock
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What is typed and chosen on the poster. Whoever shows the poster holds this, so that a look at the plan loses
 *  no words. [crewId]: the crew whose page led here. */
@Stable
class SlopPrompt(internal val slop: SlopModel, crews: CrewsModel, crewId: String?) {
    /** Where an ask that was taken leads, while the poster is on the screen. */
    internal var onRoom: (String) -> Unit = {}
    internal val poster = SlopPosterModel(
        SlopAskModel(slop.port) { request ->
            when (val answer = slop.ask(request)) {
                is SlopAnswer.Got -> null.also { onRoom(answer.value) }
                is SlopAnswer.Failed -> answer.failure
            }
        },
        crews, crewId,
    )
}

/** [onRoom]: into a waiting room, by its id. [onPlan]: to where the plan is. The poster draws under the system
 *  bars, so it reads their insets itself. */
@Composable
fun SlopAskScreen(prompt: SlopPrompt, plan: PlanModel, onRoom: (String) -> Unit, onPlan: () -> Unit, onBack: () -> Unit) {
    val slop = prompt.slop
    val model = prompt.poster
    SideEffect { prompt.onRoom = onRoom }
    val owner = LocalLifecycleOwner.current
    val focus = remember { FocusRequester() }
    // Somebody whose puzzle is being made is taken to it. Whether they can ask is read again on return.
    LaunchedEffect(model, owner) {
        owner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            slop.running()?.let { return@repeatOnLifecycle onRoom(it) }
            launch { plan.refresh() }
            model.ask.load()
            if (!model.ask.isBlocked && model.step == SlopPosterModel.Step.TYPING) runCatching { focus.requestFocus() }
        }
    }
    // The count can reset under an open page.
    LaunchedEffect(model.ask.fullUntil) { model.ask.waitUntilOpen() }
    SlopPosterPage(model, plan, focus, onPlan, onBack)
}

/** The poster gives the keyboard its room by the insets. Left to itself, the window would also move up. */
@Composable
private fun KeepsStillForKeyboard() {
    val window = LocalActivity.current?.window ?: return
    DisposableEffect(window) {
        val was = window.attributes.softInputMode
        // Before Android 11 the keyboard's inset comes only with "resize".
        @Suppress("DEPRECATION") val resize = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        window.setSoftInputMode(if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING else resize)
        onDispose { window.setSoftInputMode(was) }
    }
}

@Composable
internal fun SlopPosterPage(model: SlopPosterModel, plan: PlanModel, focus: FocusRequester, onPlan: () -> Unit, onBack: () -> Unit) {
    KeepsStillForKeyboard()
    val ask = model.ask
    val isTyping = model.step == SlopPosterModel.Step.TYPING
    val haptics = LocalHapticFeedback.current
    val focuses = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    val clock = personClock()
    val promise = model.promise
    var hasPaused by remember { mutableStateOf(false) }
    LaunchedEffect(ask.words) {
        hasPaused = false
        delay(1_100)
        hasPaused = true
    }
    val foot = SlopPoster.foot(ask.words, ask.problem(clock), ask.left, hasPaused)
    // Ten asks in a day can end asking with puzzles still left on the plan, and then the plan says nothing of when.
    val leadsToPlan = plan.hasSection && (ask.fullUntil == null || (plan.slopPuzzles?.left ?: 0) == 0)

    // These read the model as they run. A reference to one counts as the same from frame to frame, so what it
    // captured would stay as it was.
    fun goOn() {
        if (!model.canGoOn) return
        haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
        model.goOn()
        if (model.step == SlopPosterModel.Step.CHOOSING) focuses.clearFocus()
    }
    fun goBack() {
        if (model.step == SlopPosterModel.Step.TYPING || ask.isBlocked) onBack() else if (!ask.isOpening) {
            model.goBack()
            focus.requestFocus()
        }
    }
    BackHandler(enabled = !isTyping && !ask.isBlocked, onBack = ::goBack)
    LaunchedEffect(ask.isBlocked) { if (ask.isBlocked) focuses.clearFocus() }

    var middle by remember { mutableStateOf(0.45f) }
    var page by remember { mutableStateOf(1f) }
    Box(Modifier.fillMaxSize().background(SlopColors.wall(currentGround().isDark)).onGloballyPositioned { page = it.size.height.toFloat() }) {
        // The more there is to read, the quieter the rays are behind.
        SlopGround(Offset(0.5f, middle), 0.34f + 0.34f * ((ask.words.length - 24) / 90f).coerceIn(0f, 1f), Modifier.fillMaxSize())
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
            Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    ::goBack, colors = IconButtonDefaults.iconButtonColors(containerColor = SlopColors.ox.copy(alpha = 0.72f), contentColor = SlopColors.gold0),
                ) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = Copy.settings.back) }
                // From the first letter the promise takes nothing from the prompt, and the poster is still one sentence.
                Box(Modifier.weight(1f).height(48.dp).padding(horizontal = 8.dp)) {
                    androidx.compose.animation.AnimatedVisibility(ask.words.isNotEmpty(), enter = fadeIn(tween(180)), exit = fadeOut(tween(120))) {
                        Column(Modifier.fillMaxSize()) {
                            SlopRows(listOf(promise.joinToString(" ")), SlopMetalKind.CHROME, Modifier.fillMaxWidth().weight(0.58f))
                            SlopRows(listOf(SlopDecks.ABOUT), SlopMetalKind.GOLD, Modifier.fillMaxWidth().weight(0.42f))
                        }
                    }
                }
                if (isTyping) {
                    CappedText(1.4f) {
                        Button(
                            ::goOn, enabled = model.canGoOn,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = SlopColors.paper, contentColor = SlopColors.wallDark,
                                disabledContainerColor = SlopColors.ox.copy(alpha = 0.72f), disabledContentColor = SlopColors.gold0.copy(alpha = 0.6f),
                            ),
                        ) { Text(Copy.slop.ask.next, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
            }
            BoxWithConstraints(
                Modifier.weight(1f).fillMaxWidth().onGloballyPositioned { middle = (it.positionInRoot().y + it.size.height / 2f) / page },
            ) {
                // Nothing can be typed while they cannot ask, so there is no example and no room for one.
                val example = if (ask.isBlocked) null else SlopWords.typeset(model.example)
                val type = rememberSlopType()
                val room = SlopPoster.Room(maxWidth.value - 32, maxHeight.value, LocalDensity.current.fontScale)
                val low = remember(example, room) { example?.let { SlopPoster.example(it, room, type::advance).tall + 12 } ?: 0f }.dp
                androidx.compose.animation.AnimatedVisibility(
                    ask.words.isEmpty(), Modifier.align(Alignment.TopCenter), enter = fadeIn(tween(200)), exit = fadeOut(tween(120)),
                ) {
                    val free = maxHeight - low - 10.dp
                    // With no keyboard there is more room than the rows can use, and they stay together.
                    val tall = minOf(free, maxWidth * 0.76f)
                    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp).padding(top = maxOf(0.dp, (free - tall) / 2)).height(maxOf(1.dp, tall))) {
                        SlopRows(listOf(promise.take(2).joinToString(" "), promise.drop(2).joinToString(" ")), SlopMetalKind.CHROME, Modifier.fillMaxWidth().weight(0.8f))
                        // A sentence that nobody can finish stops at the promise.
                        if (!ask.isBlocked) SlopRows(listOf(SlopDecks.ABOUT), SlopMetalKind.GOLD, Modifier.fillMaxWidth().weight(0.2f))
                    }
                }
                SlopPosterField(
                    ask.words, { ask.words = it }, focus, Copy.slop.ask.words, Modifier.fillMaxSize(),
                    foot = if (isTyping && foot is SlopPoster.Foot.Count) 28.dp else 0.dp,
                    example = example, isReadOnly = ask.isBlocked || ask.isOpening, isAtRest = !isTyping, onNext = ::goOn,
                    // Pressing the prompt under the whole poster is going back to typing.
                    onFocus = { if (it && model.step == SlopPosterModel.Step.CHOOSING) model.goBack() },
                )
                // Over the poster's own free space, so the prompt does not move for them.
                if (isTyping) {
                    when (foot) {
                        is SlopPoster.Foot.More -> SlopMore(foot.words, onAdd = { ask.add(it) }, Modifier.align(Alignment.BottomCenter).padding(bottom = 6.dp))
                        is SlopPoster.Foot.Count -> SlopCount(foot.count, AskedWords.MOST, Modifier.align(Alignment.BottomCenter).padding(bottom = 6.dp))
                        else -> Unit
                    }
                }
            }
            // What takes room of its own: before anything is typed, and when something is wrong.
            Box(Modifier.fillMaxWidth().padding(bottom = if (foot is SlopPoster.Foot.Problem || isTyping) 8.dp else 0.dp), contentAlignment = Alignment.Center) {
                when {
                    foot is SlopPoster.Foot.Problem -> SlopSlip(foot.said, onPlan.takeIf { ask.fullUntil != null && leadsToPlan })
                    !isTyping -> Unit
                    foot is SlopPoster.Foot.About -> SlopNote { SlopNoteText(Copy.slop.ask.about) }
                    foot is SlopPoster.Foot.Left -> SlopNote { SlopLeft(foot.said, onPlan.takeIf { leadsToPlan }) }
                }
            }
            AnimatedVisibility(!isTyping, enter = expandVertically(tween(260), Alignment.Top) + fadeIn(tween(160)), exit = shrinkVertically(tween(160), Alignment.Top) + fadeOut(tween(100))) {
                SlopPosterFoot(
                    model, onPlan.takeIf { leadsToPlan },
                    onMake = {
                        haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                        scope.launch { model.make() }
                    },
                    // On its side the phone has little room, and the foot scrolls.
                    Modifier.heightIn(max = (LocalConfiguration.current.screenHeightDp * 0.72f).dp),
                )
            }
            // The keyboard, or the bar the system draws, which the wall runs under.
            Box(
                Modifier.fillMaxWidth().then(if (isTyping) Modifier else Modifier.background(SlopColors.wall(currentGround().isDark)))
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom)),
            )
        }
    }
}
