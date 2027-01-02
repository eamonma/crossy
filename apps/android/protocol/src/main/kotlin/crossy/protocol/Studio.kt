// The Studio routes' bodies (PROTOCOL.md section 12c), as much of each as this app reads: the Kotlin twin of
// packages/protocol/src/studio/wire.ts. Times stay ISO 8601 strings. Only the maker who owns a puzzle is ever sent any of
// this (INV-S10), and nothing that holds their work is printed (INV-S11).
//
// A document is here as the JSON it was sent as, since other versions of Crossy write it too: `:studio` reads it.

package crossy.protocol

import kotlinx.serialization.json.JsonElement

/** What a create, a save and an undelete answer. */
public data class StudioSaved(
    /** The save counter. The next save names it. */
    val revision: Int,
) {
    public companion object : ReceivedBody<StudioSaved>("StudioSaved", { StudioSaved(it.int("revision")) })
}

/** `GET /studio/puzzles/{id}`. */
public data class StudioOpened(
    val revision: Int,
    val createdAt: String,
    val updatedAt: String,
    val document: JsonElement,
) {
    override fun toString(): String = "StudioOpened"

    public companion object : ReceivedBody<StudioOpened>("StudioOpened", {
        StudioOpened(it.int("revision"), it.time("createdAt"), it.time("updatedAt"), it.json("document"))
    })
}

/** One puzzle in `GET /studio/puzzles`. */
public data class StudioRow(
    val id: String,
    /** Empty when the maker has not named it. */
    val title: String,
    val rows: Int,
    val cols: Int,
    /**
     * The small picture, a string for each row: `#` a block, `_` a void, `o` a square with a letter and `.` one without. A
     * letter is not a picture, and a row that held one is not read.
     */
    val picture: List<String>,
    /** Squares that take a letter. */
    val openSquares: Int,
    val revision: Int,
    /** Its latest edition is not withdrawn, so a room can be started on it. */
    val isPublished: Boolean,
    val createdAt: String,
    val updatedAt: String,
    /** Only in the trash's list. */
    val deletedAt: String?,
) {
    override fun toString(): String = "StudioRow"
}

private fun readStudioRow(o: JsonRead): StudioRow {
    val rows = o.int("rows")
    val cols = o.int("cols")
    val picture = o.strings("picture")
    val isPicture = picture.size == rows && picture.all { row -> row.length == cols && row.all { it in "#_o." } }
    if (!isPicture) o.wrong("picture", "not a picture")
    return StudioRow(
        id = o.string("id"),
        title = o.string("title"),
        rows = rows,
        cols = cols,
        picture = picture,
        openSquares = o.body("progress") { it.int("squares") },
        revision = o.int("revision"),
        isPublished = o.bool("published"),
        createdAt = o.time("createdAt"),
        updatedAt = o.time("updatedAt"),
        deletedAt = o.timeOrNull("deletedAt"),
    )
}

/** One page of a list, newest first. */
public data class StudioPage<Row>(
    val rows: List<Row>,
    /** Pass it as `cursor` for the next page. Null on the last. */
    val next: String?,
)

/** `GET /studio/puzzles`, or the trash. */
public object StudioPuzzles : ReceivedBody<StudioPage<StudioRow>>("StudioPuzzles", {
    StudioPage(it.rows("puzzles", ::readStudioRow), it.stringOrNull("next"))
})

/** One version in `GET /studio/puzzles/{id}/versions`. */
public data class StudioVersion(
    val id: String,
    /** Why it was kept. `edition`: as it was published. */
    val kind: String,
    /** The revision the puzzle was at. */
    val revision: Int,
)

public object StudioVersions : ReceivedBody<StudioPage<StudioVersion>>("StudioVersions", { page ->
    StudioPage(
        page.rows("versions") { StudioVersion(it.string("id"), it.string("kind"), it.int("revision")) },
        page.stringOrNull("next"),
    )
})

/** `GET /studio/puzzles/{id}/versions/{versionId}`: the document that version kept. */
public object StudioVersionDocument : ReceivedBody<JsonElement>("StudioVersionDocument", { it.json("document") })

/** One published copy, which never changes but to be withdrawn. */
public data class StudioEdition(
    /** 1, 2, 3 in one puzzle. The highest is the one new rooms play, unless it is withdrawn. */
    val number: Int,
    /** What `POST /games` takes. */
    val puzzleId: String,
    /** The revision that was published. */
    val revision: Int,
    val publishedAt: String,
    val withdrawnAt: String?,
) {
    /** What publishing and withdrawing answer. */
    public companion object : ReceivedBody<StudioEdition>("StudioEdition", { it.body("edition", ::readStudioEdition) })
}

private fun readStudioEdition(o: JsonRead) = StudioEdition(
    o.int("number"), o.string("puzzleId"), o.int("revision"), o.time("publishedAt"), o.timeOrNull("withdrawnAt"),
)

/** `GET /studio/puzzles/{id}/editions`, latest first. */
public object StudioEditions : ReceivedBody<List<StudioEdition>>("StudioEditions", { it.rows("editions", ::readStudioEdition) })
