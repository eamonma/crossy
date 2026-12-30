// The share surface (iOS ShareMenu.swift): the invite's three intents plus the read-aloud code as
// the header, and the QR the projector shows drawn on a Compose Canvas (iOS QRTile). Copy link is
// primary (the group chat is the product's honest social space); Share… hands to the system sheet;
// Show QR stages the scannable code, because a row cannot render one inline. The header carries the
// invite code verbatim so the read-aloud channel (the code's alphabet was designed to be spoken on
// a call, EXPERIENCE.md §5) stays visible.
//
// AD-2 split, mirroring iOS: this layer is pure Compose over the link and reports intents; the app
// target owns the clipboard and the system share sheet (the callbacks below). Presentation diverges
// from iOS by platform idiom: iOS drops a native Menu out of the pill, Android raises the share
// surface as a bottom sheet (the platform's share idiom). The composition root presents it, because
// the share link and code live there (RoomBar's chip cannot reach them through RoomScreen), the same
// posture as iOS where the app target closes over the link and CrossyUI stays pure.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.foundation.selection.toggleable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewInviteModel
import crossy.ui.crews.CrewInviteRows

/** The QR tile's pure geometry (iOS QRTileLayout): a paper tile with a quiet zone, sized above the
 *  scannable floor. Dark modules on a light tile in BOTH grounds, the projector's rule. */
object QrTileLayout {
    val side = 220.dp
    val quietZone = 16.dp
    val cornerRadius = 12.dp
}

/** The share surface's row set, pinned in tests (iOS ShareMenuList): three intents, Copy link
 *  keeping the primary slot, then the system's catch-all, then the QR's stage. Each row reads its key
 *  in copy/room.yaml. */
enum class ShareRow {
    COPY_LINK,
    SHARE,
    SHOW_QR,
    ;

    val title: String
        get() = when (this) {
            COPY_LINK -> Copy.room.share.copyLink
            SHARE -> Copy.room.share.send
            SHOW_QR -> Copy.room.share.showQR
        }

    companion object {
        /** Row order (Copy link primary), a one-line change if the owner later swaps QR up. */
        val rows: List<ShareRow> = listOf(COPY_LINK, SHARE, SHOW_QR)
    }
}

/**
 * The invite share sheet (iOS ShareMenu + ShareQRSheet as one bottom sheet). The header is the
 * read-aloud [code]; the rows report their intents through the callbacks; Show QR swaps the row
 * stack for the scannable tile over [link], the sheet's one link (a solved room's share link, so the
 * tile stands blank for the moment that link is being made). The app target supplies
 * [onSystemShare] (the system share sheet) and [onCopyLink] (the clipboard), and passes on the same
 * [link]; this layer owns only the presentation and the matrix.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShareSheet(
    ground: GridGround,
    code: String,
    link: ShareSheetLink,
    onSystemShare: () -> Unit,
    onCopyLink: () -> Unit,
    onDismiss: () -> Unit,
    // The room's TVs (PROTOCOL.md §12b), or null where none can be shown (the demo room): each TV the
    // room is on with Disconnect, while the room is being solved the room's two TV switches (§9b),
    // then Show on a TV, which opens the camera sheet.
    screens: ScreensModel? = null,
    onShowOnTv: () -> Unit = {},
    /** The reader's crews that can be invited while the puzzle is being solved, over the link. */
    crews: CrewInviteModel? = null,
) {
    val tokens = ground.tokens
    // Opens to its whole height: with the room's TVs and their switches the rows run past a half
    // sheet, and Show on a TV, the last row, would sit under the fold.
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var showQr by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(screens) { screens?.refresh() }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = tokens.canvas.toColor(),
        contentColor = tokens.ink.toColor(),
    ) {
        Column(
            // With crews and TVs, or at the largest text, the rows run past a small phone.
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (crews != null && !showQr) CrewInviteRows(crews)
            // The read-aloud headline: the code verbatim, monospaced so it never jitters, tabular for
            // reading it aloud on a call (EXPERIENCE.md §5). Present in both the row view and the QR
            // view, so the spoken channel survives either.
            Text(
                text = code,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace,
                color = tokens.ink.toColor(),
                modifier = Modifier.padding(top = 4.dp, bottom = 20.dp),
            )

            if (showQr) {
                val url by produceState<String?>(null, link) { value = link.url() }
                QrTile(
                    matrix = remember(url) { url?.let(InviteQr::matrix) },
                    label = link.qrLabel,
                )
                Text(
                    text = link.qrHint,
                    fontSize = 13.sp,
                    color = tokens.number.toColor(),
                    modifier = Modifier.padding(top = 16.dp),
                )
            } else {
                Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    for (row in ShareRow.rows) {
                        ShareRowItem(row, ground) {
                            when (row) {
                                ShareRow.COPY_LINK -> { onCopyLink(); onDismiss() }
                                ShareRow.SHARE -> { onSystemShare(); onDismiss() }
                                ShareRow.SHOW_QR -> showQr = true
                            }
                        }
                    }
                    if (screens != null) {
                        HorizontalDivider(Modifier.padding(vertical = 6.dp), color = tokens.gridLine.toColor())
                        for (row in screens.rows) {
                            ScreenRowItem(row, ground) { scope.launch { screens.disconnect(row.seatId) } }
                        }
                        for (option in screens.switches) {
                            ScreenSwitchItem(option, ground) { on -> screens.flip(option.option, on) }
                        }
                        ShareRowItem(Copy.remote.tv.show, ground, bold = false) { onDismiss(); onShowOnTv() }
                    }
                }
            }
        }
    }
}

/** One share row: a calm full-width tap target, ink title, no invented color (the roster owns the
 *  only color, ID-8). Text-only by choice, so the sheet pulls in no icon pack and reads as paper. */
@Composable
private fun ShareRowItem(row: ShareRow, ground: GridGround, onClick: () -> Unit) =
    ShareRowItem(row.title, ground, bold = row == ShareRow.COPY_LINK, onClick)

@Composable
internal fun ShareRowItem(title: String, ground: GridGround, bold: Boolean, onClick: () -> Unit) {
    val tokens = ground.tokens
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 16.dp),
    ) {
        Text(
            text = title,
            fontSize = 17.sp,
            fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
            color = tokens.ink.toColor(),
        )
    }
}

/** A TV the room is on: "TV" over who put the room on it, and Disconnect, which any member may use. */
@Composable
private fun ScreenRowItem(row: ScreenRow, ground: GridGround, onDisconnect: () -> Unit) {
    val tokens = ground.tokens
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = 4.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(row.title, fontSize = 17.sp, color = tokens.ink.toColor())
            Text(row.byline, fontSize = 13.sp, color = tokens.number.toColor())
        }
        Box(
            Modifier
                .defaultMinSize(minHeight = 48.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onDisconnect)
                .semantics { contentDescription = row.disconnectLabel }
                .padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(Copy.remote.tv.disconnect, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = tokens.ink.toColor())
        }
    }
}

/** One of the room's TV switches (PROTOCOL.md §9b): its words and the switch they name, one node a
 *  screen reader announces with its state. The room's, so every member's sheet follows a flip. */
@Composable
private fun ScreenSwitchItem(option: ScreenSwitch, ground: GridGround, onChange: (Boolean) -> Unit) {
    val tokens = ground.tokens
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clip(RoundedCornerShape(12.dp))
            .toggleable(value = option.on, role = androidx.compose.ui.semantics.Role.Switch, onValueChange = onChange)
            .padding(start = 4.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(option.title, fontSize = 17.sp, color = tokens.ink.toColor(), modifier = Modifier.weight(1f))
        Switch(
            checked = option.on,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = tokens.ink.toColor(),
                checkedThumbColor = tokens.cell.toColor(),
                uncheckedTrackColor = tokens.ink.toColor().copy(alpha = 0.08f),
                uncheckedBorderColor = tokens.gridLine.toColor(),
                uncheckedThumbColor = tokens.number.toColor(),
            ),
        )
    }
}

/**
 * The QR as paper (iOS QRTile): the pure [InviteQr] matrix drawn in a Canvas, dark modules on a
 * light tile in BOTH grounds (a scannable code is dark-on-light, the projector's rule, apps/web
 * PartyView), Studio's paper tokens fixed so Observatory never darkens it. Module edges snap to
 * pixels so adjacent modules tile without seams. Content, not chrome.
 */
@Composable
fun QrTile(matrix: QrMatrix?, modifier: Modifier = Modifier, label: String = Copy.room.share.qr) {
    // Studio paper and ink in both grounds: a scannable code is always dark-on-light.
    val paper = GridGround.STUDIO.tokens.cell.toColor()
    val ink = GridGround.STUDIO.tokens.ink.toColor()
    Box(
        modifier = modifier
            // One spoken node for the whole tile (iOS QRTile accessibilityLabel).
            .semantics { contentDescription = label }
            .size(QrTileLayout.side)
            .clip(RoundedCornerShape(QrTileLayout.cornerRadius))
            .background(paper)
            .padding(QrTileLayout.quietZone),
        contentAlignment = Alignment.Center,
    ) {
        if (matrix != null && matrix.size > 0) {
            Canvas(modifier = Modifier.fillMaxWidth().size(QrTileLayout.side - QrTileLayout.quietZone * 2)) {
                val count = matrix.size
                val side = size.minDimension
                // Snap each module's edges to whole pixels so neighbours tile seamlessly (iOS's
                // rounded min/max edges), never a fractional gap that a scanner reads as noise.
                for (y in 0 until count) {
                    val minY = (y * side / count).roundToInt().toFloat()
                    val maxY = ((y + 1) * side / count).roundToInt().toFloat()
                    for (x in 0 until count) {
                        if (!matrix.modules[y][x]) continue
                        val minX = (x * side / count).roundToInt().toFloat()
                        val maxX = ((x + 1) * side / count).roundToInt().toFloat()
                        drawRect(
                            color = ink,
                            topLeft = Offset(minX, minY),
                            size = Size(maxX - minX, maxY - minY),
                        )
                    }
                }
            }
        } else {
            // No matrix: a solved room's share link still on its way, or a payload past version 40,
            // which no link reaches. A blank tile at full size, never a crash or a jump.
            Box(modifier = Modifier.size(QrTileLayout.side - QrTileLayout.quietZone * 2).background(Color.Transparent))
        }
    }
}
