package crossy.studio.account

import crossy.studio.Unlogged
import crossy.studio.readJson
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URLEncoder

internal data class Unsaved(
    /** The phone's revision it was typed after. */
    val after: Int,
    /** As it was written. */
    val document: JsonElement,
) : Unlogged()

/**
 * What was typed and could not be saved, as its page closed or the app was left. It is taken up when the puzzle next opens,
 * or kept as a puzzle of its own if the puzzle was saved since. The puzzles file has just said no, so this is beside it: in
 * memory, which has room when the phone has none, and in a small file for when the app ends. The twin of
 * apps/web/src/studio/storage/unsaved.ts. From any thread.
 */
internal class UnsavedPuzzles(private val folder: File) {
    private val kept = mutableMapOf<String, Unsaved>()

    private fun file(id: String) = File(folder, URLEncoder.encode(id, "UTF-8") + ".json")

    @Synchronized
    fun keep(id: String, unsaved: Unsaved) {
        kept[id] = unsaved
        val json = JsonObject(mapOf("after" to JsonPrimitive(unsaved.after), "document" to unsaved.document))
        val next = File(folder, "next")
        try {
            folder.mkdirs()
            FileOutputStream(next).use { out ->
                out.write(json.toString().toByteArray())
                out.fd.sync()
            }
            next.renameTo(file(id))
        } catch (_: IOException) {
            // Refused or full: it is in memory, and nothing more can be done on the way out.
        }
    }

    @Synchronized
    fun read(id: String): Unsaved? {
        kept[id]?.let { return it }
        val text = try {
            file(id).readText()
        } catch (_: IOException) {
            return null
        }
        val json = readJson(text) as? JsonObject ?: return null
        val after = (json["after"] as? JsonPrimitive)?.intOrNull ?: return null
        return Unsaved(after, json["document"] ?: return null)
    }

    @Synchronized
    fun forget(id: String) {
        kept.remove(id)
        file(id).delete()
    }
}
