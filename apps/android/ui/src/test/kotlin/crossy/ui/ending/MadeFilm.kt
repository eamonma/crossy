// Moving pictures written byte by byte, so that a test can say exactly what is in one. The twin of
// apps/web/src/art/ending/films.test-util.ts.

package crossy.ui.ending

/** [cs] is how long it stands, in hundredths of a second, [clear] which colour of the table is clear, and [color] which
 *  fills it: 0 white, 1 red, 2 blue, 3 black. */
internal class GifFrame(val x: Int, val y: Int, val w: Int, val h: Int, val cs: Int, val dispose: Int = 0, val clear: Int? = null, val color: Int = 1)

internal fun gif(w: Int, h: Int, vararg frames: GifFrame, repeats: Boolean = true): ByteArray = bytes(buildList {
    addAll("GIF89a".codes() + two(w) + two(h) + listOf(0b1001_0001, 0, 0))
    addAll(listOf(255, 255, 255, 200, 40, 40, 40, 90, 160, 0, 0, 0))
    if (repeats) addAll(listOf(0x21, 0xFF, 11) + "NETSCAPE2.0".codes() + listOf(3, 1, 0, 0, 0))
    for (f in frames) {
        addAll(listOf(0x21, 0xF9, 4, (f.dispose shl 2) or (if (f.clear == null) 0 else 1)) + two(f.cs) + listOf(f.clear ?: 0, 0))
        addAll(listOf(0x2C) + two(f.x) + two(f.y) + two(f.w) + two(f.h) + listOf(0, 2) + packed(f.w * f.h, f.color))
    }
    add(0x3B)
})

/** One colour, as the format packs it: cleared often enough that a code never grows. */
private fun packed(pixels: Int, color: Int): List<Int> {
    val codes = (0 until pixels).flatMap { if (it % 2 == 0) listOf(4, color) else listOf(color) } + 5
    val bits = codes.flatMap { code -> List(3) { code shr it and 1 } }
    val packed = bits.chunked(8).map { it.foldIndexed(0) { i, sum, bit -> sum or (bit shl i) } }
    return packed.chunked(255).flatMap { listOf(it.size) + it } + 0
}

internal class WebpFrame(val x: Int, val y: Int, val w: Int, val h: Int, val ms: Int, val kind: String, val isClear: Boolean = false, val flags: Int = 0)

internal fun webp(w: Int, h: Int, vararg frames: WebpFrame): ByteArray = riff(
    header(0x12, w, h) + part("ANIM", List(6) { 0 }) + frames.flatMap { f ->
        part("ANMF", three(f.x / 2) + three(f.y / 2) + three(f.w - 1) + three(f.h - 1) + three(f.ms) + f.flags + inside(f.kind, f.isClear))
    },
)

/** A still. One that has clear parts says how large it is. */
internal fun stillWebp(kind: String, clear: Pair<Int, Int>? = null): ByteArray =
    riff((clear?.let { (w, h) -> header(0x10, w, h) }).orEmpty() + inside(kind, clear != null))

/** No pixels that mean anything: whoever takes a file apart does not look at them. */
private fun inside(kind: String, isClear: Boolean) = (if (isClear) part("ALPH", listOf(9, 8, 7)) else emptyList()) + part(kind, listOf(1, 2, 3, 4, 5))
private fun header(flags: Int, w: Int, h: Int) = part("VP8X", listOf(flags, 0, 0, 0) + three(w - 1) + three(h - 1))
private fun riff(parts: List<Int>) = bytes(part("RIFF", "WEBP".codes() + parts))
private fun part(name: String, data: List<Int>) = name.codes() + two(data.size) + listOf(0, 0) + data + List(data.size % 2) { 0 }

private fun String.codes() = map { it.code }
private fun two(n: Int) = listOf(n and 255, n shr 8)
private fun three(n: Int) = listOf(n and 255, n shr 8 and 255, n shr 16)
private fun bytes(all: List<Int>) = ByteArray(all.size) { all[it].toByte() }
