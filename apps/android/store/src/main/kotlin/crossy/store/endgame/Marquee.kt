// The Marquee (owner ruling 2026-12-19; design/post-game/ENDGAME.md 5.9): after the finish the room's
// titles live as a credits row in the room's head, "The proofreader · Mara", "The seesaw · Ivo and
// Sena", in the order they played, each one tappable to play that title's moment alone on the reveal
// stage (Reveal.moment). On a phone: the lead title and +N, which opens the rest. The lead is the
// rarest, the one the reveal saved for last. Titles stay off the share card (ruling 38). Pure.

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

    /** The credits, in the order the titles played: at most what the reveal plays. */
    fun credits(titles: List<SaidTitle>): List<Credit> =
        titles.take(Reveal.MOST).mapIndexed { i, t -> Credit(i, t.title.kind, t.title.userIds) }

    /** The phone's head: the lead and how many more, and every credit for the sheet +N opens. */
    data class Phone(val lead: Credit, val more: Int, val all: List<Credit>)

    fun phone(credits: List<Credit>): Phone? {
        val lead = credits.lastOrNull() ?: return null
        return Phone(lead, credits.size - 1, credits)
    }
}
