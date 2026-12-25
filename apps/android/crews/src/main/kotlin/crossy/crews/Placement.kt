// Where a person's invitations show, given the answer to `GET /invitations` and where the person is
// (PROTOCOL.md section 12d, "Where an invitation shows"), pinned by vectors/crews/placement.json; the twin
// of packages/protocol/src/crews/placement.ts. Pure: the app keeps what is drawn and passes it back as
// `shown`.

package crossy.crews

import crossy.protocol.Invitation
import crossy.protocol.Invitations
import crossy.protocol.WireTime

/** The answer to `GET /invitations`, reduced to what decides where things go. */
data class InvitationsToPlace(
    val waiting: List<Waiting>,
    val passed: List<Row>,
    val ended: List<Row>,
    /** `CrewNotice.id`: `quiet:{crewId}`, `removed:{crewId}`. */
    val notices: List<String>,
) {
    enum class Kind {
        PUZZLE,

        /** A puzzle being made, which shows wherever a puzzle does. */
        WAIT,
        CREW,
    }

    data class Waiting(
        val id: String,
        val kind: Kind,
        val crewId: String,
        val askedAt: String,
        /** Not yet put aside or seen. */
        val toast: Boolean,
        /** The finished room this follows. */
        val fromGameId: String?,
    )

    data class Row(val id: String, val crewId: String)

    companion object {
        fun of(list: Invitations): InvitationsToPlace = InvitationsToPlace(
            waiting = list.waiting.map { row ->
                val one = row.invitation
                val kind = when (one.subject) {
                    is Invitation.Puzzle -> Kind.PUZZLE
                    is Invitation.Wait -> Kind.WAIT
                    Invitation.ToCrew -> Kind.CREW
                }
                Waiting(one.invitationId, kind, one.crew.crewId, one.askedAt, row.toast, one.fromGameId)
            },
            passed = list.passed.map { row(it.invitation) },
            ended = list.ended.map { row(it.invitation) },
            notices = list.notices.map { it.id },
        )

        private fun row(one: Invitation) = Row(one.invitationId, one.crew.crewId)
    }
}

sealed interface InvitationPlace {
    /** [top]: the page is scrolled to its top. [sincePress]: milliseconds since the last press or key, null
     *  for none. [undo]: an invitation this person has just brought back. */
    data class Home(val top: Boolean, val sincePress: Long?, val undo: String? = null) : InvitationPlace

    /** [covered]: under a sheet or a dialog. */
    data class Elsewhere(val covered: Boolean) : InvitationPlace
    data object Board : InvitationPlace

    /** [crewId] is the crew the finish offers: the room's own, or else the near one, or null. [playing]:
     *  the titles are running. */
    data class Finish(val gameId: String, val crewId: String?, val completedAt: String, val playing: Boolean) :
        InvitationPlace
}

/** One card in the band. [ended]: it says something is over. */
data class BandCard(val id: String, val ended: Boolean = false)

data class BandGroup(val crewId: String, val cards: List<BandCard>)

/** The top of home. */
data class InvitationBand(val heading: Heading, val form: Form, val groups: List<BandGroup>) {
    enum class Heading {
        WAITING,

        /** "While you were away". */
        AWAY,
    }

    /** One card on its own, or a line for each of several. */
    enum class Form { CARD, LINES }
}

/** What home shows now. */
data class ShownAtHome(val band: List<BandGroup> = emptyList(), val notices: List<String> = emptyList())

sealed interface InvitationToast {
    data class One(val id: String) : InvitationToast

    /** Several at once lead home. [ids] are what the cross puts aside. */
    data class Several(val count: Int, val ids: List<String>) : InvitationToast
}

data class Placement(
    /** The number beside home's door. */
    val count: Int = 0,
    val band: InvitationBand? = null,
    /** Below the rooms, under "you said not now". */
    val passed: List<String> = emptyList(),
    val notices: List<String> = emptyList(),
    val toast: InvitationToast? = null,
    /** The one a finish shows. */
    val card: String? = null,
    /** What enters home now. */
    val arrives: Arrival? = null,
    /** Now seen: mark each `aside`, so no toast follows. */
    val aside: List<String> = emptyList(),
    /** Now said: mark each `told`. */
    val told: List<String> = emptyList(),
) {
    data class Arrival(val ids: List<String>, val slides: Boolean)
}

/** How long the page has to be left alone before a card may push it down, in milliseconds. */
const val PLACEMENT_STILL_MS: Long = 1000

/** [shown] is null when home is being opened, and matters nowhere else. */
fun placeInvitations(
    list: InvitationsToPlace,
    at: InvitationPlace,
    shown: ShownAtHome? = null,
    lessMotion: Boolean = false,
): Placement = when (at) {
    is InvitationPlace.Home -> {
        val still = at.top && (at.sincePress ?: PLACEMENT_STILL_MS) >= PLACEMENT_STILL_MS
        atHome(list, still, at.undo, shown, lessMotion)
    }
    is InvitationPlace.Elsewhere -> {
        val fresh = list.waiting.filter { it.toast }.map { it.id }
        Placement(
            count = list.waiting.size,
            toast = when {
                at.covered || fresh.isEmpty() -> null
                fresh.size == 1 -> InvitationToast.One(fresh[0])
                else -> InvitationToast.Several(list.waiting.size, fresh)
            },
        )
    }
    InvitationPlace.Board -> Placement(count = list.waiting.size)
    is InvitationPlace.Finish -> atFinish(list, at)
}

private fun atFinish(list: InvitationsToPlace, at: InvitationPlace.Finish): Placement {
    val own = list.waiting.filter { follows(it, at) }
    // A puzzle, or one being made, comes before a question.
    val next = own.firstOrNull { it.kind != InvitationsToPlace.Kind.CREW } ?: own.firstOrNull()
        ?: return Placement(count = list.waiting.size)
    // Left out of the count from the first title on, so the number never gives the card away.
    val count = list.waiting.size - 1
    if (at.playing) return Placement(count = count)
    return Placement(count = count, card = next.id, aside = if (next.toast) listOf(next.id) else emptyList())
}

/** Whether an invitation is what comes after this finish, and not only something else that waits. */
private fun follows(invitation: InvitationsToPlace.Waiting, at: InvitationPlace.Finish): Boolean {
    if (invitation.fromGameId == at.gameId) return true
    if (invitation.kind == InvitationsToPlace.Kind.CREW || invitation.crewId != at.crewId) return false
    val asked = WireTime.milliseconds(invitation.askedAt) ?: return false
    val completed = WireTime.milliseconds(at.completedAt) ?: return false
    return asked >= completed
}

/** [still]: a card may enter now without moving the page under a finger. */
private fun atHome(
    list: InvitationsToPlace,
    still: Boolean,
    undo: String?,
    shown: ShownAtHome?,
    lessMotion: Boolean,
): Placement {
    val was = shown?.band.orEmpty()
    val drawn = was.flatMap { it.cards }.map { it.id }.toSet() + shown?.notices.orEmpty()
    fun mayDraw(id: String) = shown == null || still || id == undo || id in drawn
    val waiting = list.waiting.filter { mayDraw(it.id) }
    val ended = list.ended.filter { mayDraw(it.id) }
    val notices = list.notices.filter(::mayDraw)
    val waits = waiting.map { it.id }.toSet()
    val over = ended.map { it.id }.toSet()

    // What is drawn keeps its place. A card that says something is over stays though the list has let it
    // go, since telling the server it was said is what took it off the list.
    val kept = was.mapNotNull { group ->
        val cards = group.cards.mapNotNull { card ->
            when {
                card.id in waits -> BandCard(card.id)
                card.ended || card.id in over -> BandCard(card.id, ended = true)
                else -> null
            }
        }
        if (cards.isEmpty()) null else BandGroup(group.crewId, cards)
    }

    val fresh = waiting.filter { it.id !in drawn }
        .fold(emptyList<BandGroup>()) { groups, row -> groups.adding(BandCard(row.id), row.crewId) }
    // A crew already there takes its new waiting cards first in its own group.
    val there = kept.map { group ->
        val new = fresh.firstOrNull { it.crewId == group.crewId }
        if (new == null) group else group.copy(cards = new.cards + group.cards)
    }
    val above = fresh.filter { new -> kept.none { it.crewId == new.crewId } }
    val groups = ended.filter { it.id !in drawn }
        .fold(above + there) { all, row -> all.adding(BandCard(row.id, ended = true), row.crewId) }

    val cards = groups.flatMap { it.cards }
    val toasts = list.waiting.filter { it.toast }.map { it.id }.toSet()
    val arrived = (cards.map { it.id } + notices).filter { it !in drawn }
    return Placement(
        count = list.waiting.size,
        band = if (cards.isEmpty()) {
            null
        } else {
            InvitationBand(
                heading = if (cards.any { !it.ended }) InvitationBand.Heading.WAITING else InvitationBand.Heading.AWAY,
                form = if (cards.size == 1) InvitationBand.Form.CARD else InvitationBand.Form.LINES,
                groups = groups,
            )
        },
        passed = list.passed.map { it.id },
        notices = notices,
        arrives = if (shown == null || arrived.isEmpty()) null else Placement.Arrival(arrived, slides = !lessMotion),
        aside = cards.map { it.id }.filter { it in toasts },
        told = cards.map { it.id }.filter { it in over },
    )
}

/** Last in its crew's group, or in a new one after the rest. */
private fun List<BandGroup>.adding(card: BandCard, crewId: String): List<BandGroup> =
    if (none { it.crewId == crewId }) {
        this + BandGroup(crewId, listOf(card))
    } else {
        map { if (it.crewId == crewId) it.copy(cards = it.cards + card) else it }
    }
