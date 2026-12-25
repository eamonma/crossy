// What a waiting room's link opens in the app: a sheet over whatever is on screen, as a crew's link is, with the
// poster up and a place for the reader. Somebody signed out reads the same thing and signs in from the sheet,
// which then has the button in place of the ways to sign in. The twin of iOS SlopLinkSheet.

package crossy.ui.slop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopToken
import crossy.ui.SignInProvider
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewLinkSignIn
import crossy.ui.crews.CrewMainButton
import crossy.ui.crews.CrewNothingHere
import crossy.ui.crews.CrewOtherButton
import crossy.ui.currentGround
import crossy.ui.plan.personClock
import crossy.ui.toColor
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SlopLinkSheet(
    token: SlopToken,
    port: SlopPort,
    /** Null for somebody signed in. */
    signIn: CrewLinkSignIn?,
    onJoined: (JoinedSlop) -> Unit,
    onClose: () -> Unit,
) {
    val ground = currentGround()
    val model = remember(token) { SlopLinkModel(token, port) }
    LaunchedEffect(model) { model.load() }
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        SlopLinkBody(model, signIn, onJoined, onClose)
    }
}

@Composable
internal fun SlopLinkBody(model: SlopLinkModel, signIn: CrewLinkSignIn?, onJoined: (JoinedSlop) -> Unit, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    val clock = personClock()

    // Two lines and a button do not need the whole screen.
    @Composable
    fun short(title: String, line: String, button: String, onClick: () -> Unit) =
        Box(Modifier.fillMaxWidth().heightIn(max = 360.dp)) { CrewNothingHere(title, line, button, onClick = onClick) }

    @Composable
    fun ending(title: String, line: String) = short(title, line, Copy.crews.link.home, onClose)

    when (val link = model.link) {
        SlopLinkModel.Link.Loading -> Box(Modifier.fillMaxWidth().heightIn(min = 280.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(
                color = currentGround().tokens.ink.toColor(), modifier = Modifier.semantics { contentDescription = Copy.slop.link.loading },
            )
        }
        SlopLinkModel.Link.NotFound -> ending(Copy.slop.link.notFound.title, Copy.slop.link.notFound.body)
        SlopLinkModel.Link.Denied -> ending(Copy.slop.link.denied.title, Copy.slop.link.denied.body)
        is SlopLinkModel.Link.Failed ->
            short(Copy.slop.link.failed, SlopWords.whyNot(link.failure, System.currentTimeMillis(), clock), Copy.slop.wait.retry) { scope.launch { model.load() } }
        is SlopLinkModel.Link.Open -> when (link.view.state) {
            SlopLinkView.State.NEVER_MADE -> ending(Copy.slop.link.neverMade.title, Copy.slop.link.neverMade.body)
            SlopLinkView.State.CLOSED -> ending(link.view.title?.let(SlopWords::typeset) ?: Copy.slop.link.neverMade.title, Copy.slop.link.closed)
            else -> Invitation(link.view, model, signIn, onJoined)
        }
    }
}

@Composable
private fun Invitation(view: SlopLinkView, model: SlopLinkModel, signIn: CrewLinkSignIn?, onJoined: (JoinedSlop) -> Unit) {
    val ink = currentGround().tokens.ink.toColor()
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val clock = personClock()
    Column(Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).fillMaxWidth()) {
            Seat(Modifier.fillMaxWidth().height((LocalConfiguration.current.screenHeightDp * 0.34f).dp))
            Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(top = 20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    view.title?.let(SlopWords::typeset) ?: Copy.slop.link.making, fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, color = ink,
                    modifier = Modifier.semantics { heading() },
                )
                Text(SlopWords.asked(view), fontSize = 16.sp, lineHeight = 22.sp, color = ink)
                SlopWords.company(view)?.let { Text(it, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(currentGround())) }
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            model.problem?.let {
                Text(
                    SlopWords.whyNot(it, System.currentTimeMillis(), clock), fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, color = ink,
                    modifier = Modifier.padding(bottom = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            if (signIn == null) {
                CrewMainButton(press(view.state), enabled = !model.isJoining) {
                    scope.launch {
                        val joined = model.join() ?: return@launch
                        haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                        onJoined(joined)
                    }
                }
            } else {
                Text(needsAccount(view.state), fontSize = 15.sp, lineHeight = 20.sp, color = ink, modifier = Modifier.padding(bottom = 6.dp))
                for (provider in listOf(SignInProvider.APPLE, SignInProvider.DISCORD)) {
                    CrewMainButton(Copy.arrival.welcome.continueWith(provider = provider.code), enabled = !signIn.isBusy) { signIn.onProvider(provider) }
                }
                CrewOtherButton(Copy.arrival.welcome.anotherWay, onClick = signIn.onOther)
            }
        }
    }
}

private fun press(state: SlopLinkView.State): String = when (state) {
    SlopLinkView.State.WAITING -> Copy.slop.link.join
    SlopLinkView.State.ON -> Copy.slop.link.joinPuzzle
    else -> Copy.slop.link.play
}

private fun needsAccount(state: SlopLinkView.State): String = when (state) {
    SlopLinkView.State.WAITING -> Copy.slop.link.signInWait
    SlopLinkView.State.ON -> Copy.slop.link.signInSolve
    else -> Copy.slop.link.signInPlay
}

/** The poster over the invitation: a singer in a gilt frame, and what she sings. */
@Composable
private fun Seat(modifier: Modifier) = Box(modifier.clipToBounds()) {
    SlopGround(Offset(0.5f, 0.3f), 0.3f, Modifier.fillMaxSize())
    SlopPicture("singer", -1.6f, Modifier.fillMaxSize().padding(horizontal = 26.dp).padding(top = 18.dp, bottom = 22.dp), gilt = 10f)
    SlopRows(
        listOf("Saved you", "a seat"), SlopMetalKind.CHROME,
        Modifier.align(Alignment.BottomCenter).fillMaxWidth().fillMaxHeight(0.5f).padding(horizontal = 24.dp).padding(bottom = 8.dp),
    )
}
