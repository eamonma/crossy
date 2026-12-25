// What a crew's link opens in the app: a sheet over whatever is on screen, with the crew's people and a
// place in gold for the reader. Somebody signed out reads the same thing and signs in from the sheet,
// which then has Join in place of the sign-in buttons. The twin of iOS CrewLinkSheet.

package crossy.ui.crews

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewToken
import crossy.ui.SignInProvider
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.launch

/** The ways to sign in from a crew's link, while nobody is signed in. [onOther]: every other way is on
 *  Welcome, under the sheet. */
class CrewLinkSignIn(val isBusy: Boolean, val onProvider: (SignInProvider) -> Unit, val onOther: () -> Unit)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CrewLinkSheet(
    token: CrewToken,
    port: CrewsPort,
    /** Null for somebody signed in. */
    signIn: CrewLinkSignIn?,
    /** They are in: go to the crew's page. */
    onJoined: (String) -> Unit,
    onClose: () -> Unit,
) {
    val ground = currentGround()
    val model = remember(token) { CrewLinkModel(token, port) }
    LaunchedEffect(model) { model.load() }
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        CrewLinkBody(model, signIn, onJoined, onClose)
    }
}

@Composable
internal fun CrewLinkBody(model: CrewLinkModel, signIn: CrewLinkSignIn?, onJoined: (String) -> Unit, onClose: () -> Unit) {
    val words = Copy.crews.link
    val scope = rememberCoroutineScope()

    @Composable
    fun ending(title: String, line: String) = ShortSheet { CrewNothingHere(title, line, words.home, onClick = onClose) }

    when (val link = model.link) {
        CrewLinkModel.Link.Loading -> Box(Modifier.fillMaxWidth().heightIn(min = 280.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(
                color = currentGround().tokens.ink.toColor(), modifier = Modifier.semantics { contentDescription = words.loading },
            )
        }
        is CrewLinkModel.Link.Open -> OpenLink(link.view, model, signIn, onJoined, onClose)
        CrewLinkModel.Link.Replaced -> ending(Copy.crews.link.replaced.title, Copy.crews.link.replaced.body)
        CrewLinkModel.Link.NotFound -> ending(Copy.crews.link.notFound.title, Copy.crews.link.notFound.body)
        CrewLinkModel.Link.Denied -> ending(Copy.crews.link.denied.title, Copy.crews.link.denied.body)
        is CrewLinkModel.Link.Failed -> ShortSheet {
            CrewNothingHere(Copy.crews.link.failed.title, CrewWords.whyNot(link.failure), Copy.crews.retry) { scope.launch { model.load() } }
        }
    }
}

/** Two lines and a button do not need the whole screen. */
@Composable
private fun ShortSheet(content: @Composable () -> Unit) = Box(Modifier.fillMaxWidth().heightIn(max = 360.dp)) { content() }

@Composable
private fun OpenLink(view: CrewLinkView, model: CrewLinkModel, signIn: CrewLinkSignIn?, onJoined: (String) -> Unit, onClose: () -> Unit) {
    val ground = currentGround()
    val words = Copy.crews.link
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    Column(Modifier.fillMaxWidth()) {
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).fillMaxWidth().padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val large = isLargeText()
            CrewTable(
                CrewLinkModel.chairs(view), if (view.full) null else CrewLinkModel.YOU, if (large) 200.dp else 288.dp,
                Modifier.clearAndSetSemantics {}, showsNames = view.people.size < 7 && !large,
            )
            Text(
                if (view.full) Copy.crews.link.full.title else words.title, fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold,
                color = ground.tokens.ink.toColor(), textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() },
            )
            Text(CrewLinkModel.line(view), fontSize = 16.sp, lineHeight = 22.sp, color = ground.tokens.ink.toColor(), textAlign = TextAlign.Center)
            Text(
                if (view.full) Copy.crews.link.full.body else words.reach, fontSize = 13.sp, lineHeight = 18.sp,
                color = CrewColors.quiet(ground), textAlign = TextAlign.Center,
            )
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            model.problem?.let {
                Text(
                    it, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, color = ground.tokens.ink.toColor(),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            if (signIn == null) {
                CrewMainButton(if (view.full) Copy.crews.link.full.goIn else words.join, enabled = !model.isJoining) {
                    scope.launch {
                        val crewId = model.join() ?: return@launch
                        haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                        onJoined(crewId)
                    }
                }
                CrewOtherButton(words.notNow, onClick = onClose)
            } else {
                Text(
                    if (view.full) Copy.crews.link.full.signIn else words.needsAccount, fontSize = 15.sp, lineHeight = 20.sp,
                    color = ground.tokens.ink.toColor(), textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
                )
                for (provider in listOf(SignInProvider.APPLE, SignInProvider.DISCORD)) {
                    CrewMainButton(Copy.arrival.welcome.continueWith(provider = provider.code), enabled = !signIn.isBusy) {
                        signIn.onProvider(provider)
                    }
                }
                CrewOtherButton(Copy.arrival.welcome.anotherWay, onClick = signIn.onOther)
            }
        }
    }
}
