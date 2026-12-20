// The Marquee (owner ruling 2026-12-19; design/post-game/ENDGAME.md 5.9; vectors/endgame/titles/
// marquee.json): after the finish the room's titles live as a credits row in the room's head, "The
// proofreader · Mara", "The seesaw · Ivo and Sena", each one tappable to play that title's moment
// alone on the reveal stage (Reveal.moment). It leads with the rarest, the one the reveal saved for
// last: the playing order reversed. On a phone: the lead and +N, which opens the rest. Titles stay
// off the share card (ruling 38). Pure.

package crossy.store.endgame

object Marquee {
    data class Credit(
        /** Its place in the reveal's order, and in the titles as said. */
        val index: Int,
        val kind: String,
        /** Whom it names; empty for the room's moment. */
        val userIds: List<String>,
    ) {
        /** The room's moment names nobody. */
        val room: Boolean get() = userIds.isEmpty()
    }

    /** The credits, the rarest first: the playing order reversed, at most what the reveal plays. */
    fun credits(titles: List<SaidTitle>): List<Credit> =
        titles.take(Reveal.MOST).mapIndexed { i, t -> Credit(i, t.title.kind, t.title.userIds) }.reversed()

    /** The phone's head: the lead and how many more, and every credit, in order, for the sheet +N
     *  opens. */
    data class Phone(val lead: Credit, val more: Int, val all: List<Credit>)

    fun phone(credits: List<Credit>): Phone? {
        val lead = credits.firstOrNull() ?: return null
        return Phone(lead, credits.size - 1, credits)
    }
}
