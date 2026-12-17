// PROTOTYPE, debug builds only. Glaze's porcelain tiles over the board, drawn from Glaze's clock: each
// the size of a square, over the square it rose out of. The twin of the iOS lab's
// TitlesGlazeTiles.swift.
//
// The porcelain is four stills of one tile rendered in Blender, the web prototype's own
// (apps/web/src/demo/reveal/kiln/, copied into the debug assets): the bisque, the glazed body's
// shading, the satin and the shadow. The person's colour is a flat fill clipped to the tile, darkened
// by the shading still and lit by the satin still laid over it, so no blend mode is needed. Each tile
// moves by graphicsLayer alone (scale, rotation, translation, alpha); the shadows are drawn under
// every tile, so a lifted tile never shades its neighbour's face.

package crossy.app.titles

import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp

/** Half a tile's side and its corner: the render's own (kiln/tile.py HALF, RC). */
private const val HALF = 0.47f
private const val CORNER = 0.11f
/** The render's frame: 1.6 squares across, centred on the tile. */
private const val FRAME = 1.6f
/** Up, a tile grows toward the eye and leans away from the key, at the upper left. */
private const val GROW = 0.12f
private const val LEAN_X = -0.03f
private const val LEAN_Y = -0.06f
/** Its shadow lies this far down and right of a tile that is all the way up (tile.py LIFT). */
private const val CAST = 0.13f
/** The letter on a tile: the glaze's ink, dark on bisque and on every colour. */
private val TILE_INK = Color(0xFF17161A)

/** The four stills, decoded once per composition. */
@Composable
private fun rememberStills(): Map<String, ImageBitmap> {
    val context = LocalContext.current
    return remember {
        Glaze.STILLS.mapNotNull { name ->
            runCatching {
                context.assets.open(Glaze.stillPath(name)).use { BitmapFactory.decodeStream(it).asImageBitmap() }
            }.getOrNull()?.let { name to it }
        }.toMap()
    }
}

@Composable
fun GlazeTiles(tiles: List<Glaze.Tile>, room: TitledRoom, cell: Dp, color: (String) -> Color, modifier: Modifier = Modifier) {
    if (tiles.isEmpty()) return
    val stills = rememberStills()
    val cellPx = with(LocalDensity.current) { cell.toPx() }
    val f = cell * FRAME
    fun at(c: Int) = Pair(cell * ((c % room.cols) + 0.5f) - f / 2, cell * ((c / room.cols) + 0.5f) - f / 2)
    Box(modifier) {
        for (tile in tiles) {
            if (tile.lift <= 0 || tile.opacity <= 0) continue
            val shadow = stills["shadow"] ?: continue
            val (x, y) = at(tile.cell)
            val off = CAST * (tile.lift.toFloat() - 1) * cellPx
            key("s${tile.cell}") {
                Image(
                    shadow, null,
                    Modifier.offset(x, y).size(f).graphicsLayer {
                        translationX = off
                        translationY = off
                        alpha = (tile.opacity * tile.lift).toFloat()
                    },
                    contentScale = ContentScale.FillBounds,
                )
            }
        }
        // The highest tiles last, so a lifted tile sits over a flush one.
        for (tile in tiles.filter { it.opacity > 0 }.sortedBy { it.lift }) {
            val (x, y) = at(tile.cell)
            val lift = tile.lift.toFloat()
            key("t${tile.cell}") {
                Box(
                    Modifier.offset(x, y).size(f).graphicsLayer {
                        val s = 1 + GROW * lift
                        scaleX = s
                        scaleY = s
                        rotationZ = tile.turn.toFloat()
                        translationX = LEAN_X * lift * cellPx
                        translationY = LEAN_Y * lift * cellPx
                        alpha = tile.opacity.toFloat()
                    },
                ) { TileFace(tile, room, cell, stills, color) }
            }
        }
    }
}

@Composable
private fun TileFace(tile: Glaze.Tile, room: TitledRoom, cell: Dp, stills: Map<String, ImageBitmap>, color: (String) -> Color) {
    stills["bisque"]?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) }
    if (tile.glaze > 0 && tile.who.isNotEmpty()) {
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = tile.glaze.toFloat() }) {
            GlazeBands(
                tile.who.map(color),
                Modifier.align(Alignment.Center).size(cell * (HALF * 2)).clip(RoundedCornerShape(cell * CORNER)),
            )
            stills["shade"]?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds, alpha = 0.75f) }
            stills["sheen"]?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) }
        }
    }
    val ch = room.letters.getOrNull(tile.cell)
    if (ch != null) {
        val size = with(LocalDensity.current) { (cell * 0.52f).toSp() }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(ch.toString(), color = TILE_INK, fontSize = size, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** The glaze's colour: one person's flat, or a shared title's people in equal diagonal bands, top left
 * to bottom right. */
@Composable
private fun GlazeBands(colors: List<Color>, modifier: Modifier) = Canvas(modifier) {
    val s = size.width
    if (colors.size == 1) {
        drawRect(colors[0])
        return@Canvas
    }
    // A band holds the points whose x + y falls in its share of the diagonal's 2s.
    val big = s * 2
    for ((band, c) in Glaze.bands(colors.size).zip(colors)) {
        val a = band.from.toFloat() * 2 * s
        val b = band.to.toFloat() * 2 * s + s * 0.004f
        val p = Path().apply {
            moveTo(a + big, -big)
            lineTo(b + big, -big)
            lineTo(b - big, big)
            lineTo(a - big, big)
            close()
        }
        drawPath(p, c)
    }
}
