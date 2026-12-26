// How the news is dealt (apps/web/src/slop/looks/kit/news/dealing.ts). An ask's number deals all of it, so
// friends in one room read the same paper, whatever each of them holds, and the next puzzle has another.

package crossy.slop

public object SlopNews {
    /** How long one headline stands before the next. */
    public const val MILLISECONDS: Long = SlopScenes.MILLISECONDS

    /** The steps that can go on for a while, and share the quiet news out between them. */
    private val LONG = listOf(SlopSuit.AHEAD, SlopSuit.FINDING, SlopSuit.PLACING, SlopSuit.WRITING, SlopSuit.CHECKING)

    /** How much a step says of itself before there is nothing new to say. */
    private const val FIRST = 3

    /** Everything a step has to say, in its order: the next chapter of the wait's one story, two lines of the
     *  step's own, and then a quiet one between every two for as long as there are any. */
    public fun of(step: SlopSuit, seed: UInt): List<String> {
        val own = listOf(headline(step, seed)) + SlopDeal.shuffled(SlopNewsLines.news.getValue(step), seed)
        val share = LONG.indexOf(step)
        val quiet = if (share < 0) emptyList()
        else SlopDeal.shuffled(SlopNewsLines.news.getValue(SlopSuit.QUIET), seed).filterIndexed { i, _ -> i % LONG.size == share }
        return own.flatMapIndexed { i, line -> listOfNotNull(quiet.getOrNull(i - FIRST), line) }
    }

    /** What there is to say with room for one line, or time for one: the story's chapter. */
    public fun headline(step: SlopSuit, seed: UInt): String {
        val stories = SlopNewsLines.stories.values.toList()
        return stories[(seed % stories.size.toUInt()).toInt()].getValue(step)
    }
}
