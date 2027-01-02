// A finished puzzle for the Studio's lab: every letter, a clue for each answer and a title, so that there is one to publish.

package crossy.app

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.openDocument
import crossy.studio.readJson

internal object FixtureStudio {
    private val clues = mapOf(
        "CAT" to "One who sleeps on the keyboard", "ORE" to "A miner's find", "WET" to "Like a swimmer", "COW" to "A grazer on a dairy farm", "ARE" to "Exist",
        "TET" to "A new year in Hanoi",
    )

    /** `byline`: the name on the file it came from. Null: the maker made it here. */
    fun finished(byline: String? = null): StudioDocument {
        val squares = "CATOREWET".toList().joinToString(",") { """{"kind":"open","fill":"$it"}""" }
        val answers = clues.entries.joinToString(",") { (word, clue) ->
            """"$word":{"clues":[{"id":"$word-1","source":"maker","parts":[{"t":"$clue"}],"accepted":true}]}"""
        }
        val names = if (byline == null) """"byline":"Mara"""" else """"byline":"$byline","bylineFrom":"file""""
        val text = """
            {"schemaVersion":2,"type":"crossword","rules":{"preset":"mini","symmetry":"none","minEntryLength":2,"uncheckedAllowed":false,"connected":true,
            "maxWordCount":null,"enumerations":false},"grid":{"rows":3,"cols":3,"squares":[$squares]},"answers":{$answers},
            "meta":{"title":"Pets and farms",$names},"autofill":{"wordLists":[],"minScore":50,"excluded":[],"runs":{}}}
        """
        return (openDocument(readJson(text)) as Opened.Document).document
    }
}
