package crossy.studio.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.WebView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.EngineTrouble
import crossy.ui.copy.Copy
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** One puzzle, from the phone or the account, or what to say when it does not open. */
@Composable
internal fun PuzzlePage(
    home: StudioHome, id: String, paint: StudioPaint, onPuzzle: (String) -> Unit, onSignIn: () -> Unit, rooms: RoomWays,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var tries by remember(id) { mutableIntStateOf(0) }
    var opened by remember(id, tries) { mutableStateOf<OpenedStudio?>(null) }
    LaunchedEffect(id, tries) { opened = home.open(id) }
    when (val now = opened) {
        null -> Loading(paint)
        is OpenedStudio.Open -> {
            val puzzle = now.puzzle
            val ways = AccountWays(
                onSignIn,
                onRestore = { scope.launch { puzzle.restore() } },
                onSaveToAccount = { scope.launch { puzzle.say(home.saveToAccount(id)) } },
                onTryAgain = { scope.launch { puzzle.saveAgain() } },
                onPuzzle,
            )
            PuzzleScreen(puzzle, paint, ways, rooms, onBack)
        }
        else -> {
            val context = LocalContext.current
            val again = { tries += 1 }
            var notRestored by remember(now) { mutableStateOf<ListTrouble?>(null) }
            val restore: () -> Unit = {
                scope.launch {
                    notRestored = home.restore(id)
                    if (notRestored == null) again()
                }
            }
            Trouble(troubleOf(now, context, again, restore, notRestored), paint, onBack)
        }
    }
}

/** Why a puzzle is not on screen, and what can be done about that. */
private class Why(val title: String, val body: String? = null, val way: String? = null, val run: () -> Unit = {})

private fun troubleOf(opened: OpenedStudio, context: Context, again: () -> Unit, restore: () -> Unit, notRestored: ListTrouble?): Why {
    return when (opened) {
        is OpenedStudio.NoDesk -> when (opened.why) {
            EngineTrouble.BROKEN -> Why(Copy.studioPhone.engine.broken, way = Copy.studio.unreachable.action, run = again)
            EngineTrouble.OLD_WEBVIEW -> {
                val view = WebViewApp.of(context)
                Why(Copy.studioPhone.engine.old.title(view.name), Copy.studioPhone.engine.old.body, Copy.studioPhone.engine.old.action(view.name)) { view.update(context) }
            }
        }
        OpenedStudio.Damaged -> Why(Copy.studio.damaged.title, Copy.studio.damaged.body)
        OpenedStudio.MadeByNewer -> Why(Copy.studio.newer.title)
        OpenedStudio.Unreachable -> Why(Copy.studio.unreachable.title, Copy.studio.unreachable.body, Copy.studio.unreachable.action, again)
        OpenedStudio.NotFound -> Why(Copy.studioPhone.notFound)
        OpenedStudio.Deleted -> Why(Copy.studio.deleted.title, notRestored?.words, way = Copy.studio.gone.action, run = restore)
        OpenedStudio.Failed, is OpenedStudio.Open -> Why(Copy.studio.list.failed, way = Copy.studio.unreachable.action, run = again)
    }
}

/** The app that gives this phone its WebView, which the Studio's program runs in. */
private class WebViewApp(val name: String, private val id: String) {
    /** Its page in the Play Store, or on the web where there is no store. */
    fun update(context: Context) {
        for (address in listOf("market://details?id=$id", "https://play.google.com/store/apps/details?id=$id")) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (runCatching { context.startActivity(intent) }.isSuccess) return
        }
    }

    companion object {
        fun of(context: Context): WebViewApp {
            val app = WebView.getCurrentWebViewPackage()
            val name = app?.applicationInfo?.loadLabel(context.packageManager)?.toString()
            return WebViewApp(name ?: "Android System WebView", app?.packageName ?: "com.google.android.webview")
        }
    }
}

@Composable
private fun Trouble(why: Why, paint: StudioPaint, onBack: () -> Unit) {
    Box(Modifier.fillMaxSize().background(paint.canvas).systemBarsPadding()) {
        IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, Copy.settings.back, tint = paint.ink) }
        Column(
            Modifier.align(Alignment.Center).padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(why.title, color = paint.ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            if (why.body != null) Text(why.body, color = paint.quiet, fontSize = 15.sp, textAlign = TextAlign.Center)
            if (why.way != null) StudioButton(why.way, paint, Modifier.padding(top = 8.dp), isFilled = true, onClick = why.run)
        }
    }
}

/** A moment is not worth a word. */
@Composable
private fun Loading(paint: StudioPaint) {
    var isSlow by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(SLOW)
        isSlow = true
    }
    Box(Modifier.fillMaxSize().background(paint.canvas), contentAlignment = Alignment.Center) {
        if (isSlow) Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            CircularProgressIndicator(color = paint.ink)
            Text(Copy.studio.editor.loading, color = paint.quiet, fontSize = 15.sp)
        }
    }
}
private const val SLOW = 400L
