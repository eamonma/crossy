// What this phone remembers of an account's crews between runs: how many there were, for the blank row
// that holds their place on a cold start (docs/design/loading.md, rule 4), and that the person closed the
// card for someone in no crew. The composition root keeps it in preferences.

package crossy.ui.crews

interface CrewsShelf {
    /** How many crews the account's last visit showed. Null where the account had none of this on. */
    fun count(userId: String): Int?
    fun remember(count: Int?, userId: String)
    fun hidesCard(userId: String): Boolean
    fun hideCard(userId: String)

    /** Remembers for as long as the object lives. */
    class InMemory : CrewsShelf {
        private val counts = HashMap<String, Int>()
        private val hidden = HashSet<String>()
        override fun count(userId: String): Int? = counts[userId]
        override fun remember(count: Int?, userId: String) {
            if (count == null) counts.remove(userId) else counts[userId] = count
        }
        override fun hidesCard(userId: String): Boolean = userId in hidden
        override fun hideCard(userId: String) {
            hidden += userId
        }
    }
}
