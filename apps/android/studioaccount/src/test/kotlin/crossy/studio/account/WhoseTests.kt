package crossy.studio.account

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.random.Random

/**
 * Whose puzzles a phone shows, under attack: makers sign in and out of one phone, make puzzles signed in and signed out, and
 * delete them, offline at times, while accounts lose puzzles. A puzzle that ever had an owner is never shown to anyone else,
 * on the phone or in an account. The twin of apps/web/src/studio/account/whose.test.ts.
 */
class WhoseTests {
    private val people = listOf(ME, MakerSession.NOBODY, OTHER, WITHOUT_FEATURE)
    private var owned = 0
    private var gone = 0

    @Test
    fun aPuzzleThatEverHadAnOwnerIsNeverShownToAnyoneElse_INVS10() {
        for (seed in 1..40) inWorld { share(seed) }
        // The schedules do reach puzzles with an owner, and ones their account lost.
        assertTrue(owned > 40 && gone > 40, "$owned owned, $gone gone")
    }

    private suspend fun TestWorld.share(seed: Int) {
        val chance = Random(seed)
        val phone = phone(MakerSession.NOBODY)
        val puzzles = phone.puzzles
        var who = MakerSession.NOBODY
        val all = mutableListOf<String>()
        val owners = mutableMapOf<String, String?>()
        fun made(id: String, owner: String?) {
            all += id
            owners[id] = owner
        }

        repeat(40) { step ->
            val id = all.randomOrNull(chance)
            // Each may be refused or offline. Only who sees what is in question.
            try {
                when (val what = chance.nextInt(13)) {
                    0, 1 -> {
                        who = people.random(chance)
                        phone.signIn(who)
                    }
                    2, 3, 4 -> made(phone.create("CAT"), who.keepsIn)
                    5 -> phone.isOnline = !phone.isOnline
                    6 -> puzzles.moment(if (chance.nextBoolean()) Moment.LOOK else Moment.ONLINE)
                    7 -> account.puzzles.keys.removeAll { chance.nextBoolean() }
                    else -> if (id != null) when (what) {
                        8 -> puzzles.remove(id)
                        9 -> puzzles.restore(id)
                        10 -> puzzles.saveToAccount(id)
                        11 -> phone.write(id, "DOG")
                        else -> if (puzzles.stored(id) != null) made(phone.create("CAT", copyOf = id), owners[id] ?: who.keepsIn)
                    }
                }
            } catch (_: AccountUnreachable) {
            } catch (_: AccountFull) {
            }
            if (chance.nextBoolean()) pass(chance.nextLong(20))

            val at = "schedule $seed, step $step"
            for (row in phone.database.rows()) {
                if (row.account?.isGone == true) gone += 1
                if (owners[row.id] == null) owners[row.id] = row.account?.owner
                assertEquals(owners[row.id], row.account?.owner, at)
            }
            for ((puzzle, kept) in account.puzzles) assertEquals(owners[puzzle], kept.owner, at)
            for (puzzle in phone.ids() + phone.ids(Shelf.DELETED)) {
                if (owners[puzzle] != null) assertEquals(owners[puzzle], who.account, at)
            }
            for (puzzle in all) {
                if (owners[puzzle] == null || owners[puzzle] == who.account) continue
                val seen = try {
                    puzzles.stored(puzzle)
                } catch (_: AccountUnreachable) {
                    null
                }
                assertNull(seen, at)
            }
        }
        owned += owners.values.count { it != null }
        puzzles.close()
    }
}
