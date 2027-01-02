package crossy.studio

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

sealed interface Opened {
    data class Document(val document: StudioDocument) : Opened

    /** Saved by a newer Crossy than this one. It is not damaged: update the app and open it. */
    data object MadeByNewer : Opened

    /** Not a puzzle, or a damaged one. */
    data class Damaged(val broken: List<Violation>) : Opened
}

internal const val SCHEMA_VERSION = 2

/** `STEPS[n]` takes a document at schema n + 1 to n + 2. They are kept for good. */
private val STEPS: List<(JsonObject) -> JsonObject> = listOf(
    // A black square can be a suggestion. Every one from before is the maker's.
    { it + ("schemaVersion" to JsonPrimitive(2)) },
)

/**
 * A saved document in today's shape, with any field this version does not know still in it (section 4.5; INV-S9). An older
 * one is brought up by a chain of steps, one for each schema version, pinned by vectors/studio/migrate.json.
 */
fun openDocument(json: JsonElement?): Opened {
    val version = json.obj?.get("schemaVersion")
    if ((version.double ?: 0.0) > SCHEMA_VERSION) return Opened.MadeByNewer
    val from = version.int?.takeIf { it >= 1 }
    val today = if (from == null) json else STEPS.drop(from - 1).fold(json.obj!!) { document, step -> step(document) }
    val broken = validate(today)
    return if (broken.isEmpty()) Opened.Document(StudioDocument(today.obj!!)) else Opened.Damaged(broken)
}
