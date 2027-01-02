// A puzzle being made, as it is saved (design/studio/ARCHITECTURE.md, section 3): one JSON document, saved whole. Entries,
// numbers and crossings are worked out from the squares and never stored (INV-S3).
//
// Other versions of Crossy write the same document. A field this app does not know is kept and sent back (INV-S15) by how
// these types are made and not by care: each one IS the JSON it came as, and its properties read that JSON. Nothing here
// changes a document. What a maker does is the desk's (packages/studio-desk), and another device's changes are `merge`'s.
package crossy.studio

import kotlinx.serialization.json.JsonObject

/** A document in hand is sound: `open` and `merge` are the ways to one, and both check it (INV-S4). */
class StudioDocument internal constructor(val json: JsonObject) : Unlogged() {
    private val grid = json.getValue("grid").obj!!
    val rows: Int = grid["rows"].int!!
    val cols: Int = grid["cols"].int!!

    /** Row by row, like the rest of Crossy. */
    val squares: List<Square> = grid["squares"].list!!.map { Square(it.obj!!) }

    /** What the maker has written about each answer, by its letters (INV-S1). */
    val answers: Map<String, AnswerRecord> = json.getValue("answers").obj!!.mapValues { AnswerRecord(it.value.obj!!) }

    /** Published with the puzzle. */
    val title: String get() = meta("title").orEmpty()
    val byline: String get() = meta("byline").orEmpty()
    internal val copyright: String get() = meta("copyright").orEmpty()

    /** The note to solvers. */
    val blurb: String get() = meta("blurb").orEmpty()

    /** A name came in with a file, and the maker has not said that it is theirs. */
    val hasNameFromFile: Boolean get() = isBylineFromFile || isCopyrightFromFile
    internal val isBylineFromFile: Boolean get() = meta("bylineFrom") != null
    internal val isCopyrightFromFile: Boolean get() = meta("copyrightFrom") != null

    private fun meta(line: String): String? = json["meta"].obj?.get(line).string

    /** Print (3,5) after each clue. */
    internal val printsCounts: Boolean get() = json["rules"].obj?.isTrue("enumerations") == true

    override fun equals(other: Any?): Boolean = other is StudioDocument && sameJson(json, other.json)
    override fun hashCode(): Int = 31 * squares.size + answers.keys.hashCode()
}

/** An entry's direction. */
enum class Dir(val word: String) {
    ACROSS("across"),
    DOWN("down");

    internal companion object {
        fun of(word: String?): Dir? = entries.firstOrNull { it.word == word }
    }
}

/** An entry's first square and direction. True for one grid pattern only. */
data class Place(val dir: Dir, val row: Int, val col: Int) {
    internal companion object {
        fun of(value: JsonObject?): Place? {
            return Place(
                dir = Dir.of(value?.get("dir").string) ?: return null,
                row = value?.get("row").int ?: return null,
                col = value?.get("col").int ?: return null,
            )
        }
    }
}

class Square internal constructor(internal val json: JsonObject) : Unlogged() {
    enum class Kind(internal val word: String) {
        BLOCK("block"),

        /** Not part of the grid. */
        VOID("void"),
        OPEN("open");

        internal companion object {
            fun of(word: String?): Kind? = entries.firstOrNull { it.word == word }
        }
    }

    val kind: Kind = Kind.of(json["kind"].string)!!
    val isOpen: Boolean get() = kind == Kind.OPEN

    /** The letter, or letters for a rebus. */
    val fill: String? get() = json["fill"].string

    /** The Studio put it there, a letter or a black square, and the maker has not accepted it. */
    internal val isSuggested: Boolean get() = json.isTrue("suggested")

    /** Which autofill run placed it. */
    internal val run: Long? get() = json["run"].whole

    /** Shown to the solver from the start. */
    internal val isGiven: Boolean get() = json.isTrue("given")
    internal val isCircled: Boolean get() = isOpen && json.isTrue("circle")
    internal val isShaded: Boolean get() = isOpen && "shade" in json

    /** A bar between this square and the one to its right. */
    internal val barRight: Boolean get() = json.isTrue("barRight")
    internal val barBelow: Boolean get() = json.isTrue("barBelow")
    internal val hasBar: Boolean get() = barRight || barBelow
}

class AnswerRecord internal constructor(internal val json: JsonObject) : Unlogged() {
    /** The answer as written: "ice cream" for ICECREAM. */
    internal val written: String? get() = json["answer"].string

    /** Only to overrule the count worked out from `written`. */
    internal val enumeration: String? get() = json["enumeration"].string

    /** Candidates, in the maker's order. */
    internal val clues: List<Clue> get() = json["clues"].list.orEmpty().map { Clue(it.obj!!) }

    /** The id of the clue the maker is done with. */
    internal val final: String? get() = json["final"].string
}

class Clue internal constructor(internal val json: JsonObject) : Unlogged() {
    val id: String get() = json["id"].string.orEmpty()
    internal val parts: List<CluePart> get() = json["parts"].list.orEmpty().map { CluePart.of(it.obj!!) }

    /** The maker's own, or one from elsewhere that they took. */
    internal val isAccepted: Boolean get() = json.isTrue("accepted")
}

internal sealed interface CluePart {
    /** A run of styled text (PROTOCOL.md section 12). The styles are in the order every writer has them. */
    data class Text(val text: String, val styles: List<String>) : CluePart

    /** Another entry, read with today's number. A `short` one is the number alone, so "20- and 53 Across" keeps both right. */
    data class Reference(val place: Place?, val isShort: Boolean) : CluePart

    companion object {
        val STYLES = listOf("b", "i", "sub", "sup")

        fun of(json: JsonObject): CluePart =
            if ("ref" in json) Reference(Place.of(json["ref"].obj), json.isTrue("short"))
            else Text(json["t"].string.orEmpty(), strings(json["s"]))
    }
}
