// The share sheet's review lab (debug builds only): the room's share sheet over a stand-in for the
// room's TVs, with no backend, so the TV list, the room's two TV switches (PROTOCOL.md §9b) and Show
// on a TV can be reviewed on an emulator. The sheet, the switches and the camera sheet are the real
// ones; only the three screen calls and the room's switches are stood in for. A flip answers at
// once, as the room's notice would.
//
//   adb shell am start -n dev.crossy.android/crossy.app.ShareLabActivity \
//       --es tvs one --es options code
//
//   tvs      none | one | two          the room's TVs: none, one put there by Bo, and one of yours
//   options  off | clues | code | both the room's switches as the sheet opens (default off)
//   status   ongoing | completed       the room's state; a finished room offers no switches
//   camera   open                      Show on a TV's camera sheet, open at launch
//
// Evidence only: fixture names, never a wire payload from anywhere.

package crossy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import crossy.protocol.BoardScreenOptions
import crossy.protocol.GameStatus
import crossy.protocol.ScreenSeatView
import crossy.ui.CodeBottomSheet
import crossy.ui.CodeSheetKind
import crossy.ui.CrossyTheme
import crossy.ui.ScreensCall
import crossy.ui.ScreensModel
import crossy.ui.ScreensPort
import crossy.ui.ShareSheet
import crossy.ui.ShareSheetLink
import crossy.ui.copy.CopyRuntime
import crossy.ui.groundFor

class ShareLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val tvs = intent.getStringExtra("tvs") ?: "one"
        val start = when (intent.getStringExtra("options")) {
            "clues" -> BoardScreenOptions(openClues = true, joinCode = false)
            "code" -> BoardScreenOptions(openClues = false, joinCode = true, inviteCode = CODE)
            "both" -> BoardScreenOptions(openClues = true, joinCode = true, inviteCode = CODE)
            else -> BoardScreenOptions.OFF
        }
        val status = if (intent.getStringExtra("status") == "completed") GameStatus.COMPLETED else GameStatus.ONGOING
        val cameraOpen = intent.getStringExtra("camera") == "open"
        setContent {
            val ground = groundFor(rememberThemeSettingsStore().choice)
            val scope = rememberCoroutineScope()
            var options by remember { mutableStateOf(start) }
            var tvSheetOpen by remember { mutableStateOf(cameraOpen) }
            var shareOpen by remember { mutableStateOf(!cameraOpen) }
            val screens = remember {
                ScreensModel(
                    port = StandInScreens(seatsFor(tvs)),
                    scope = scope,
                    me = { ME },
                    nameOf = { if (it == BO) "Bo" else null },
                    options = { if (status == GameStatus.ONGOING) options else null },
                    setOptions = { openClues, joinCode ->
                        val next = options.copy(
                            openClues = openClues ?: options.openClues,
                            joinCode = joinCode ?: options.joinCode,
                        )
                        options = if (next.joinCode) next.copy(inviteCode = CODE) else next.copy(inviteCode = null)
                    },
                )
            }
            CrossyTheme(ground) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                    if (shareOpen) {
                        ShareSheet(
                            ground = ground,
                            code = CODE,
                            link = remember { ShareSheetLink("https://crossy.ing/j/$CODE", status, null) },
                            onSystemShare = {},
                            onCopyLink = {},
                            onDismiss = { shareOpen = false },
                            screens = screens,
                            onShowOnTv = { tvSheetOpen = true },
                        )
                    }
                    if (tvSheetOpen) {
                        CodeBottomSheet(
                            kind = CodeSheetKind.SCREEN,
                            ground = ground,
                            cursor = screens.cursor,
                            camera = rememberCodeCamera(),
                            scanner = { onScan, modifier -> CodeScanner(onScan, modifier) },
                            send = { screens.pair(it) },
                            onAccepted = { tvSheetOpen = false; screens.sheetClosed() },
                            onDismiss = { tvSheetOpen = false; screens.sheetClosed() },
                        )
                    }
                }
            }
        }
    }

    private fun seatsFor(tvs: String): List<ScreenSeatView> = when (tvs) {
        "none" -> emptyList()
        "two" -> listOf(seat("s1", BO), seat("s2", ME))
        else -> listOf(seat("s1", BO))
    }

    private fun seat(id: String, by: String) =
        ScreenSeatView(id, by, "2026-12-19T19:00:00.000Z", "2026-12-20T07:00:00.000Z")

    /** The room's three screen calls, answered here: the list stands, Disconnect takes a TV off, and
     *  every code is refused, so the camera sheet stays up for review. */
    private class StandInScreens(private var seats: List<ScreenSeatView>) : ScreensPort {
        override suspend fun redeem(code: String): ScreensCall = ScreensCall.Refused("SCREEN_CODE_INVALID")

        override suspend fun list(): List<ScreenSeatView> = seats

        override suspend fun disconnect(seatId: String): Boolean {
            seats = seats.filterNot { it.seatId == seatId }
            return true
        }
    }

    private companion object {
        const val CODE = "K7M2QX9P"
        const val ME = "u-me"
        const val BO = "u-bo"
    }
}
