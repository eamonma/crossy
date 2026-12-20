// The camera sheet's model: the one sheet Join a room and Show on a TV share (CodeSheet; twin of iOS
// CodeSheetModel). A code goes in one of two ways, read by the camera or written into the squares,
// and both take one path: the squares fill, the last square sends. There is no button.
//
//   entering   the squares take keys; the camera looks
//   sending    the code is on its way; nothing edits it and nothing sends a second
//   refused    the code stands with one sentence under it. The next key starts over, delete edits
//              what stands, return sends it again. A final refusal (DENIED) is never asked again,
//              typed or scanned.
//   done       the code was accepted. The sheet shows it for a beat and closes itself.
//
// One try per scanned code: a QR held in front of the lens never becomes a retry loop. A code that
// arrives already refused (a tapped invite link that failed) opens standing with its sentence and
// never asks for the camera.
//
// AAD-2: the camera is :app's, handed in as CodeCamera; what is sent and where the sheet goes after
// are the composition root's closures. This file holds the decisions.

package crossy.ui

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import crossy.protocol.ScreenCode
import crossy.protocol.ScreenCodeRule
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The shape of a code and how it is read: an invite code or a TV's. */
class CodeRule(
    /** How many squares. */
    val length: Int,
    /** The squares in groups, as the code is shown and said aloud. */
    val groups: List<Int>,
    /** What the squares keep of typing or a paste: only what a code can hold, at most [length]. */
    val keep: (String) -> String,
    /** The code a scanned payload carries, or null when it names none. */
    val read: (String) -> String?,
) {
    companion object {
        /** A room's invite code: eight characters, two fours (InviteCode, InviteScan). */
        val INVITE = CodeRule(
            length = InviteCode.LENGTH,
            groups = listOf(4, 4),
            // A pasted invite link is its code; anything else is filtered square by square.
            keep = { raw -> if (isLink(raw)) InviteScan.parse(raw).orEmpty() else InviteCode.sanitize(raw) },
            read = { InviteScan.parse(it) },
        )

        /** A TV's code: six characters, two threes (PROTOCOL.md §12b "Reading a code", ScreenCode). */
        val SCREEN = CodeRule(
            length = ScreenCodeRule.LENGTH,
            groups = listOf(3, 3),
            keep = { raw ->
                ScreenCode.read(raw) ?: if (isLink(raw)) {
                    ""
                } else {
                    val kept = StringBuilder()
                    for (ch in raw) {
                        // ASCII a-z to A-Z by arithmetic, never a locale's casing (INV-1).
                        val upper = if (ch.code in 0x61..0x7A) (ch.code - 0x20).toChar() else ch
                        if (upper !in ScreenCodeRule.ALPHABET) continue
                        kept.append(upper)
                        if (kept.length == ScreenCodeRule.LENGTH) break
                    }
                    kept.toString()
                }
            },
            read = { ScreenCode.read(it) },
        )

        /** `http://` or `https://`, ASCII, either case: a link's letters are not a code's. */
        private fun isLink(raw: String): Boolean {
            val head = raw.take(8).map { if (it.code in 0x41..0x5A) (it.code + 0x20).toChar() else it }.joinToString("")
            return head.startsWith("http://") || head.startsWith("https://")
        }
    }
}

/** How a sent code was answered. */
sealed interface CodeAnswer {
    data object Accepted : CodeAnswer

    /** Refused, in the sheet's own sentence. [final] when asking again cannot change it. */
    data class Refused(val sentence: String, val final: Boolean) : CodeAnswer
}

/** The camera, from :app (CameraX stays there). [authority] asks for the camera and says whether
 *  scanning can happen; [openSettings] opens this app's page in the system settings, where the
 *  camera can be turned back on. The live scanner itself is a composable slot beside it. */
class CodeCamera(
    val authority: suspend () -> Boolean,
    val openSettings: (() -> Unit)? = null,
)

/** What the sheet hands the live scanner each time it draws (iOS CodeCameraFeed): where codes go,
 *  and what the lens is asked to do (CodeZoom). The scanner says back how far it zooms. */
@Immutable
class CodeScannerFeed(
    /** A payload the camera read. */
    val onScan: (String) -> Unit,
    /** The zoom factor, 1 the main camera's own picture. */
    val zoom: Float = 1f,
    /** Ease to the factor, or take it at once (a pinch, or reduced motion). */
    val ramp: Boolean = false,
    /** Where to focus and meter, or null to find both by itself. */
    val focus: CodeFocus? = null,
    /** The camera's most zoom ratio. */
    val onReach: (Float) -> Unit = {},
)

/** How the camera stands for this sheet. */
enum class CodeCameraStanding {
    /** No camera here (previews, a code that arrived already refused): the squares alone. */
    NONE,

    /** Android is being asked: the window holds its place. */
    PROBING,

    /** The scanner is live in the window. */
    LIVE,

    /** Refused or absent: the squares alone, with one sentence and the way to Settings. */
    DENIED,
}

/** Where the sheet stands. */
sealed interface CodePhase {
    data object Entering : CodePhase
    data object Sending : CodePhase
    data class Refused(val sentence: String) : CodePhase
    data object Done : CodePhase
}

@Stable
class CodeSheetModel(
    val rule: CodeRule,
    /** What return says on a short code; null where the sheet has no words for it. */
    private val incomplete: String?,
    /** A code that arrives already refused. */
    standing: Standing? = null,
    camera: CodeCamera? = null,
    /** How long an accepted code is shown before the sheet closes itself. */
    private val doneHoldMillis: Long,
    private val scope: CoroutineScope,
    /** Send the code; the answer is the sheet's to show. */
    private val send: suspend (String) -> CodeAnswer,
    /** Close the sheet. */
    private val onDone: () -> Unit,
    private val wait: suspend (Long) -> Unit = { delay(it) },
) {
    /** A code the sheet opens with, already refused. */
    data class Standing(val code: String, val sentence: String, val final: Boolean)

    /** What the squares hold. */
    var code by mutableStateOf("")
        private set
    var phase by mutableStateOf<CodePhase>(CodePhase.Entering)
        private set

    /** The code in the squares was refused and stands to be read: the next key starts over. */
    var stale by mutableStateOf(false)
        private set
    var camera by mutableStateOf(CodeCameraStanding.NONE)
        private set

    /** Codes the camera read and sent: each is felt. */
    var locks by mutableIntStateOf(0)
        private set

    /** Refusals so far: each is felt, and shakes the squares once. */
    var refusals by mutableIntStateOf(0)
        private set

    /** The window's zoom (CodeZoom). */
    var zoom by mutableStateOf(CodeZoom())
        private set

    /** The factor shows over the picture while a pinch is in progress and a beat after. */
    var readoutShown by mutableStateOf(false)
        private set

    /** Where a tap asked the camera to focus and meter; null while it finds both by itself. */
    var focus by mutableStateOf<CodeFocus?>(null)
        private set

    /** Where the tap's mark shows, in the window's pixels, for a beat. */
    var focusMark by mutableStateOf<Offset?>(null)
        private set

    /** The camera's source, while there is one to ask. */
    val source: CodeCamera?

    private var work: Job? = null
    private var pinches = 0
    private var taps = 0
    private var lastScanned: String? = null

    /** Codes a final refusal judged, each with its sentence. */
    private val dead = HashMap<String, String>()
    private var gone = false

    init {
        if (standing != null) {
            // A link that failed opened this sheet: no camera, so no camera prompt for a link.
            source = null
            code = rule.keep(standing.code)
            phase = CodePhase.Refused(standing.sentence)
            stale = true
            if (standing.final) dead[code] = standing.sentence
        } else {
            source = camera
            this.camera = if (camera == null) CodeCameraStanding.NONE else CodeCameraStanding.PROBING
        }
    }

    /** Whether every square is filled. */
    val complete: Boolean get() = code.length == rule.length

    private val held: Boolean get() = phase == CodePhase.Sending || phase == CodePhase.Done

    /** Ask for the camera, once the sheet is up. */
    suspend fun lookForCamera() {
        val source = source ?: return
        if (camera != CodeCameraStanding.PROBING) return
        camera = if (source.authority()) CodeCameraStanding.LIVE else CodeCameraStanding.DENIED
    }

    /** The field's text changed: a key, a delete or a paste. */
    fun typed(raw: String) {
        if (held) return
        val next = if (stale && raw.length > code.length && raw.startsWith(code)) {
            // A key after a refused code starts over with that key.
            rule.keep(raw.substring(code.length))
        } else {
            rule.keep(raw)
        }
        if (next == code) return
        code = next
        stale = false
        phase = CodePhase.Entering
        if (complete) dispatch()
    }

    /** Return on the keyboard. */
    fun submitted() {
        if (held) return
        if (complete) {
            dispatch()
        } else if (incomplete != null) {
            phase = CodePhase.Refused(incomplete)
        }
    }

    /** The camera read a payload. Anything that carries no code is passed over without a word. */
    fun scanned(payload: String) {
        if (held) return
        val read = rule.read(payload) ?: return
        if (read == lastScanned || dead.containsKey(read)) return
        lastScanned = read
        locks += 1
        code = read
        stale = false
        dispatch()
    }

    /** The sheet has left the screen: a beat still running closes nothing. */
    fun closed() {
        gone = true
    }

    // ---- Zoom and focus ----------------------------------------------------------------------------

    /** The sheet has come up: the window opens at 1x, the lens finding its own focus. */
    fun opened() {
        zoom = CodeZoom().reached(zoom.reach)
        readoutShown = false
        focus = null
        focusMark = null
        pinches += 1
        taps += 1
    }

    /** The camera says how far it zooms. */
    fun zoomReached(most: Float) {
        zoom = zoom.reached(most)
    }

    fun pinchBegan() {
        pinches += 1
        zoom = zoom.pinchBegan()
        readoutShown = true
    }

    /** The fingers' spread against where they began. */
    fun pinched(scale: Float) {
        if (!zoom.pinching) pinchBegan()
        zoom = zoom.pinched(scale)
    }

    /** The fingers lifted: the readout stays a beat, unless another pinch starts in it. */
    fun pinchEnded() {
        zoom = zoom.pinchEnded()
        val mine = pinches
        scope.launch {
            wait(CodeZoom.READOUT_LINGER_MS)
            if (pinches == mine && !zoom.pinching) readoutShown = false
        }
    }

    fun doubleTapped() {
        zoom = zoom.doubleTapped()
    }

    /** A screen reader's step in. */
    fun zoomIn() {
        zoom = zoom.stepIn()
    }

    /** A screen reader's step out. */
    fun zoomOut() {
        zoom = zoom.stepOut()
    }

    /** A tap on the picture at ([x], [y]) of a [width] by [height] window: focus and meter there at
     *  once, mark it for a beat, and after the hold let the lens find both by itself again. A later
     *  tap is a new focus with its own beat. */
    fun tapped(x: Float, y: Float, width: Float, height: Float) {
        val point = CodeFocus.point(x, y, width, height) ?: return
        taps += 1
        val mine = taps
        focus = CodeFocus(point.first, point.second, mine)
        focusMark = Offset(x, y)
        scope.launch {
            wait(CodeFocus.MARK_LINGER_MS)
            if (taps != mine) return@launch
            focusMark = null
            wait(CodeFocus.HOLD_MS - CodeFocus.MARK_LINGER_MS)
            if (taps != mine) return@launch
            focus = null
        }
    }

    private fun dispatch() {
        val code = code
        dead[code]?.let { sentence ->
            phase = CodePhase.Refused(sentence)
            stale = true
            return
        }
        phase = CodePhase.Sending
        work = scope.launch {
            when (val answer = send(code)) {
                CodeAnswer.Accepted -> {
                    phase = CodePhase.Done
                    wait(doneHoldMillis)
                    if (!gone) onDone()
                }
                is CodeAnswer.Refused -> {
                    if (answer.final) dead[code] = answer.sentence
                    phase = CodePhase.Refused(answer.sentence)
                    stale = true
                    refusals += 1
                }
            }
        }
    }
}
