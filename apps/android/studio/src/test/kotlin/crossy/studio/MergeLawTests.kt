package crossy.studio

import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import kotlin.random.Random

/** Puzzles two devices made up, from seeds so that a failure comes back. */
class MergeLawTests {
    private fun commands(chance: Random, device: String): String = List(chance.nextInt(1, 4)) { i ->
        val square = chance.nextInt(30)
        val letters = listOf("CATS", "DOG", "TEMPO").random(chance)
        val clue = "$device$i"
        when (chance.nextInt(14)) {
            0, 1, 2 -> """{"type":"fill","squares":[$square],"values":["${('A'..'E').random(chance)}"]}"""
            3 -> """{"type":"clear","squares":[$square]}"""
            4 -> """{"type":"addBlock","squares":[$square]}"""
            5 -> """{"type":"removeBlock","squares":[$square]}"""
            6 -> """{"type":"setCircle","squares":[$square],"on":${chance.nextBoolean()}}"""
            7 -> """{"type":"addClue","letters":"$letters","clue":{"id":"$clue","parts":[{"t":"$clue"}],"source":"maker"}}"""
            8 -> """{"type":"removeClue","letters":"$letters","clueId":"first"}"""
            9 -> """{"type":"editClue","letters":"$letters","clueId":"first","parts":[{"t":"$clue"}]}"""
            10 -> """{"type":"setMeta","meta":{"${listOf("title", "byline").random(chance)}":"$clue"}}"""
            11 -> """{"type":"exclude","word":"${listOf("ERNE", "OLEO", "ESNE").random(chance)}"}"""
            12 -> """{"type":"resize","rows":${chance.nextInt(4, 7)},"cols":6}"""
            else -> """{"type":"setRule","rules":{"symmetry":"${listOf("none", "rotational").random(chance)}"}}"""
        }
    }.joinToString(",", "[", "]")

    private val base = opened(
        draw(
            """{"grid":["CATS#.","A#....","..#...","....#.",".#DOG."],"rules":{"symmetry":"rotational"},
                "squares":{"4":{"suggested":true}},"autofill":{"excluded":["ERNE"]},
                "answers":{"CATS":{"clues":[{"id":"first","parts":[{"t":"Pets"}],"source":"maker","accepted":true}]}}}""",
        ),
    )
    private fun made(chance: Random, device: String) =
        opened(StudioRules.after(base.json, readJson(commands(chance, device))!!))

    @Test
    fun theChangesBetweenAnyTwoPuzzlesCarryOneToTheOther_INVS5() = repeat(300) { seed ->
        val chance = Random(seed)
        val one = made(chance, "a")
        val two = made(chance, "b")
        assertEquals(two, opened(one.patched(changes(one, two))), "seed $seed")
    }

    @Test
    fun aMergeIsTheWebsites_whicheverSideComesFirst_INVS7() {
        var merges = 0
        repeat(500) { seed ->
            val chance = Random(seed)
            val mine = made(chance, "a")
            val theirs = made(chance, "b")
            val website = StudioRules.ask("merge", "base" to base.json, "mine" to mine.json, "theirs" to theirs.json).obj!!
            val expected = website["document"]?.let(::opened)
            assertEquals(expected, merge(base, mine, theirs), "seed $seed")
            assertEquals(expected, merge(base, theirs, mine), "seed $seed, the other way round")
            assertEquals(website["status"] == JsonPrimitive("clash"), expected == null)
            if (expected != null) merges += 1
        }
        check(merges in 50..450) { "of 500, $merges merged: the puzzles say little" }
    }
}
