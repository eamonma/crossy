// One account's crews and invitations while the app is open: the two reads behind Rooms, the banner, the
// count and the finish, and what each answer does. When the invitations are asked for is :crews'
// `InvitationTiming`, and where anything shows is its `placeInvitations` (vectors/crews/placement.json).
// Neither is decided here: this tells them where the person is and what is drawn, and keeps what they say.
// The twin of iOS CrewsModel.
//
// Without the `crews` feature nothing here asks the server anything, and every screen draws what it drew
// before crews (PROTOCOL.md section 12d, "When to ask"). The server names the feature for anyone who is in
// a crew or has been asked into one, so somebody who cannot make a crew still sees theirs.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.InvitationPlace
import crossy.crews.InvitationTiming
import crossy.crews.InvitationsToPlace
import crossy.crews.PLACEMENT_STILL_MS
import crossy.crews.Placement
import crossy.crews.ShownAtHome
import crossy.crews.placeInvitations
import crossy.design.IdentityRoster
import crossy.protocol.APIErrorCode
import crossy.protocol.AccountFeature
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewMaking
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleOn
import crossy.protocol.CrewToken
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.protocol.InvitationMark
import crossy.protocol.Invitations
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.PassedInvitation
import crossy.protocol.WaitingInvitation
import crossy.ui.copy.Copy
import crossy.ui.floor.CrewFloorModel
import crossy.ui.floor.CrewHockey
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** An invitation as some list had it. */
sealed interface CrewInvitation {
    val invitation: Invitation
    val id: String get() = invitation.invitationId
    val isEnded: Boolean get() = this is Ended

    data class Waiting(val row: WaitingInvitation) : CrewInvitation {
        override val invitation: Invitation get() = row.invitation
    }

    data class Passed(val row: PassedInvitation) : CrewInvitation {
        override val invitation: Invitation get() = row.invitation
    }

    data class Ended(val row: EndedInvitation) : CrewInvitation {
        override val invitation: Invitation get() = row.invitation
    }

    fun said(you: String): CrewSaid = if (this is Ended) CrewWords.say(row) else CrewWords.say(invitation, you)

    val joinTitle: String
        // A puzzle being made says what it will say once it has landed, so nothing changes under a finger.
        get() = if (invitation.subject is Invitation.ToCrew) Copy.crews.waiting.joinCrew else Copy.crews.page.joinPuzzle
}

/** Where answering an invitation leads. */
sealed interface CrewDestination {
    data class Room(val gameId: String) : CrewDestination

    /** Where a puzzle is being made (PROTOCOL.md section 12e). It turns into the puzzle's room. */
    data class WaitingRoom(val waitingRoomId: String) : CrewDestination
    data class CrewPage(val crewId: String) : CrewDestination

    companion object {
        fun of(joined: JoinedSlop): CrewDestination = when (joined) {
            is JoinedSlop.WaitingRoom -> WaitingRoom(joined.waitingRoomId)
            is JoinedSlop.Game -> Room(joined.gameId)
        }
    }
}

/** Why somebody would want notifications ([CrewsModel.notificationReason]). */
sealed interface NotificationReason {
    /** They are in this crew. */
    data class InCrew(val crew: Crew) : NotificationReason

    /** They are in none, and somebody has invited them. */
    data object Invited : NotificationReason

    /** They have left a game that is still going. */
    data object LeftGame : NotificationReason
}

/** Where the person is, as the app's shell knows it. */
sealed interface CrewsScreen {
    /** A name that tells one screen from another, for the timing. */
    val name: String

    data object Home : CrewsScreen {
        override val name: String get() = "home"
    }

    /** Any other page. [covered]: under a sheet. */
    data class Elsewhere(val page: String, val covered: Boolean) : CrewsScreen {
        override val name: String get() = "page:$page"
    }

    data class Room(val gameId: String) : CrewsScreen {
        override val name: String get() = "room:$gameId"
    }

    companion object {
        /** Puzzles, by the name the shell gives it. */
        const val PUZZLES = "puzzles"
    }
}

/** A room at its finish, as the room itself says. */
data class CrewsFinish(
    val gameId: String,
    /** The crew the finish offers: the room's own, or else the near one. */
    val crewId: String?,
    val completedAt: String,
    /** The titles are running. */
    val playing: Boolean,
)

@Stable
class CrewsModel(
    server: CrewsPort,
    private val scope: CoroutineScope,
    private val shelf: CrewsShelf = CrewsShelf.InMemory(),
    private val now: () -> Long = System::currentTimeMillis,
    private val lessMotion: () -> Boolean = { false },
    /** How long something to press, meant to stand for so many milliseconds, stands for whoever is reading now. */
    stands: (Long) -> Long = { it },
    /** Tells a screen reader what a press came to. */
    private val announce: (String) -> Unit = {},
    /** Where what was waiting for its Undo is sent from. It has to outlive the screens, and nothing else runs there. */
    private val farewells: CoroutineScope = CoroutineScope(scope.coroutineContext + SupervisorJob(scope.coroutineContext[Job])),
    /** Air hockey on this phone, for whoever is signed in. */
    val hockey: CrewHockey = CrewHockey(),
) {
    sealed interface Crews {
        data object Loading : Crews
        data class Ready(val crews: List<Crew>) : Crews
        data object Failed : Crews
    }

    /** Where what a press came to is said. */
    val places = Places(scope, stands, announce)

    // MARK: What the screens read

    /** The account has crews. False draws and asks for nothing. */
    var isOn by mutableStateOf(false)
        private set
    var you by mutableStateOf("")
        private set

    /** Every crew the server says the reader is in. */
    private var all by mutableStateOf<Crews>(Crews.Loading)

    /** Most recently played first, as the server sends them, without any the reader has just left. */
    val crews: Crews
        get() = when (val all = all) {
            is Crews.Ready -> if (leavings.hidden.isEmpty()) all else Crews.Ready(all.crews.filter { it.crewId !in leavings.hidden })
            else -> all
        }

    /** The crews as [crews] has them, and one just left where it was among them. */
    internal val withLeft: List<String>
        get() = (all as? Crews.Ready)?.crews.orEmpty().map { it.crewId }.filter { id -> id !in leavings.hidden || left.any { it.crewId == id } }

    /** Where things go on the screen the person is on. Null until the first answer. */
    var placement by mutableStateOf<Placement?>(null)
        private set

    /** How many invitations wait for an answer. */
    val waiting: Int get() = placement?.count ?: 0

    /** What Rooms draws. It keeps what it had while the person is elsewhere, and is placed afresh when they
     *  come back. */
    var home by mutableStateOf<Placement?>(null)
        private set

    /** Everything that has been in the list since the app opened: a card that says something is over stays
     *  on screen after the list has let it go. */
    var rows by mutableStateOf<Map<String, CrewInvitation>>(emptyMap())
        private set
    var notices by mutableStateOf<List<CrewNotice>>(emptyList())
        private set
    /** The invitations with a press out. */
    var busy by mutableStateOf<Set<String>>(emptySet())
        private set

    /** The person closed the card for someone in no crew, on this phone. */
    var hidesCard by mutableStateOf(false)
        private set

    /** This account has answered about notifications on this phone, and is not asked again. */
    private var answeredNotifications by mutableStateOf(false)

    /** Since the app opened. Whoever has no crews leaves games too. */
    private var hasLeftGame by mutableStateOf(false)

    /** How many crews to hold a place for until the crews are read. Null holds none. */
    var blanks by mutableStateOf<Int?>(null)
        private set

    /** The crews just left, while leaving one can still be undone. */
    val left: List<CrewLeft> get() = leavings.lines

    /** Puzzles the reader has taken out of a crew since the app opened, by game. Nothing adds one again but a press
     *  that says so, and no list read before keeps one. */
    internal var takenOut: Set<String> = emptySet()
        private set

    /** Counts the puzzles that joined a crew or left one by a press here, so a crew's page reads itself again. */
    var puzzleMoves by mutableIntStateOf(0)
        private set

    /** What a crew made on the way into a room has to say there. */
    internal var roomLine: String? = null

    private var isBeingDeleted = false
    private val leavings = CrewLeavings(
        scope, farewells, { stands(Places.UNDO_MS) },
        tell = { if (isBeingDeleted) CrewsAnswer.Failed(CrewsFailure(CrewsFailure.Why.Unknown)) else server.leave(it) },
        onTold = ::toldOf,
        onOver = { places.finish(Place.Crew(it)) },
        onHidden = {
            settle()
            // What is on screen is ahead of the list the server last sent.
            feed(InvitationTiming.Input.Acted)
        },
    )

    /** The server, which hears of the crews just left before it is asked for another. */
    val port: CrewsPort = LeavingFirst(server, leavings)
    private val newCrew = NewCrew(port, scope) { scope.launch { reload() } }
    private var myName by mutableStateOf<String?>(null)
    private var myPicture by mutableStateOf<String?>(null)

    // MARK: Where things lead (the shell sets these)

    var onGo: (CrewDestination) -> Unit = {}

    /** Show Rooms, where every invitation stands. */
    var onShowInvitations: () -> Unit = {}

    /** The page of rooms is scrolled to its top, as the page itself says. */
    var homeAtTop = true

    private var pressedAt: Long? = null
    private var timing = InvitationTiming()
    private var list: Invitations? = null
    private var screen: CrewsScreen = CrewsScreen.Elsewhere("", covered = true)
    private var finish: CrewsFinish? = null

    /** The app is in front. */
    private var front = false

    /** What there is to say that came while the app was behind another, the last for each place. */
    private val owed = LinkedHashMap<Place, Pair<String, Boolean>>()
    private var undone: String? = null

    /** Ended cards put away with Done, which the list may still hold for a moment. */
    private val done = HashSet<String>()

    /** Already sent, so a card drawn again is not marked again. */
    private val marked = HashSet<String>()
    private var tick: Job? = null
    private var held: Job? = null

    /** Counts the reads of the crews, so an old answer never lands over a newer one. */
    private var reading = 0
    private var newest: Job? = null

    // MARK: - The account

    /** `MeResponse.features`, each time they are read, and whose they are. */
    fun account(userId: String, features: List<String>, name: String? = null, avatarUrl: String? = null) {
        myName = name
        myPicture = avatarUrl
        if (turn(userId, features) && isOn) scope.launch { reload() }
    }

    /** True when this account's crews went on or off, or the account is another. */
    private fun turn(userId: String, features: List<String>): Boolean {
        val on = AccountFeature.CREWS in features
        if (on == isOn && userId == you) return false
        if (userId != you && you.isNotEmpty()) forget()
        you = userId
        isOn = on
        hidesCard = shelf.hidesCard(userId)
        answeredNotifications = shelf.answeredNotifications(userId)
        blanks = if (on) shelf.count(userId) else null
        hockey.belongs(userId)
        if (!on) shelf.remember(null, userId)
        feed(InvitationTiming.Input.Features(features))
        if (!on) {
            list = null
            placement = null
            home = null
        }
        return true
    }

    /** Signed out: nothing of one account is left for the next. */
    fun forget() {
        tick?.cancel()
        held?.cancel()
        held = null
        // The app is where it was, whoever is signed in.
        timing = InvitationTiming()
        timing.handle(InvitationTiming.Input.InFront(front), now())
        timing.handle(InvitationTiming.Input.Screen(screen.name), now())
        isOn = false
        you = ""
        hockey.belongs("")
        newCrew.forget()
        all = Crews.Loading
        placement = null
        home = null
        rows = emptyMap()
        notices = emptyList()
        busy = emptySet()
        list = null
        finish = null
        undone = null
        done.clear()
        marked.clear()
        hidesCard = false
        answeredNotifications = false
        hasLeftGame = false
        blanks = null
        owed.clear()
        reading += 1
        floors.clear()
        lastPage = null
        roomLine = null
        takenOut = emptySet()
        leavings.forget()
        places.forget()
        isBeingDeleted = false
    }

    // MARK: - The floors

    /** Those that have been looked at, so that going back to one has it as it was. */
    private val floors = HashMap<String, CrewFloorModel>()

    /** A crew's solved puzzles where they lie round its table. */
    fun floor(crewId: String): CrewFloorModel = floors.getOrPut(crewId) { CrewFloorModel(crewId, port) }

    // MARK: - The pages

    private var lastPage: CrewPageModel? = null

    /** A crew's page. The last one is kept, so that somebody who comes back to it from a room or the floor has it as it was. */
    fun page(crewId: String): CrewPageModel = lastPage?.takeIf { it.isMade && it.crewId == idNow(crewId) } ?: CrewPageModel(crewId, this).also { lastPage = it }

    // MARK: - Where the person is

    fun inFront(front: Boolean) {
        this.front = front
        if (front) {
            for ((place, said) in owed.toMap()) say(said.first, place, isFailure = said.second)
            owed.clear()
        } else {
            leavings.sendAll()
            places.appLeaves()
        }
        feed(InvitationTiming.Input.InFront(front))
        if (front && isOn) scope.launch { reload() }
    }

    fun online() = feed(InvitationTiming.Input.Online)

    fun stand(next: CrewsScreen) {
        val was = screen
        if (next == was) return
        finish = null
        // A sheet going up or down is not another page.
        val moved = next.name != was.name
        screen = next
        // Home is drawn afresh each time it is opened.
        if (moved) placement = null
        settle()
        feed(InvitationTiming.Input.Screen(next.name, finish?.completedAt))
        if (moved && isOn && next == CrewsScreen.Home) scope.launch { reload() }
    }

    /** The room on screen is at its finish, or its titles began or ended. */
    fun finish(next: CrewsFinish?) {
        if (next == finish) return
        finish = next
        settle()
        feed(InvitationTiming.Input.Screen(screen.name, next?.completedAt))
    }

    /** A hand is on the page. Only when, never what. */
    fun pressed() {
        pressedAt = now()
    }

    private val place: InvitationPlace
        get() = when (val at = screen) {
            CrewsScreen.Home -> InvitationPlace.Home(homeAtTop, pressedAt?.let { now() - it }, undone)
            is CrewsScreen.Elsewhere -> InvitationPlace.Elsewhere(at.covered)
            is CrewsScreen.Room -> finish?.takeIf { it.gameId == at.gameId }
                ?.let { InvitationPlace.Finish(at.gameId, it.crewId, it.completedAt, it.playing) }
                ?: InvitationPlace.Board
        }

    // MARK: - The crews

    val known: List<Crew> get() = (crews as? Crews.Ready)?.crews.orEmpty()

    fun crew(crewId: String): Crew? = known.firstOrNull { it.crewId == crewId }

    /** Read the crews. Back only when the newest read has landed, whichever call asked for it. */
    suspend fun reload() {
        if (!isOn) return
        reading += 1
        var waitedFor = reading
        val mine = reading
        newest = scope.launch { read(mine) }
        newest?.join()
        while (waitedFor != reading) {
            waitedFor = reading
            newest?.join()
        }
    }

    private suspend fun read(mine: Int) {
        // The app may have started again, by turning the phone, while a leaving was on its way.
        if (all !is Crews.Ready) leavings.settled()
        val gone = leavings.gone()
        val answer = port.crews()
        if (mine != reading) return
        when (answer) {
            is CrewsAnswer.Got -> {
                all = Crews.Ready(answer.value)
                leavings.readSince(gone)
                blanks = null
                shelf.remember(known.size, you)
            }
            // What is on screen is not taken away by one read that failed.
            is CrewsAnswer.Failed -> if (all !is Crews.Ready) all = Crews.Failed
        }
    }

    /** The person has joined a crew by its link. They have crews from now on, whatever `GET /me` said
     *  before they were in one. */
    suspend fun joinedByLink(userId: String) {
        turn(userId, listOf(AccountFeature.CREWS))
        reload()
    }

    /** Close the card for someone in no crew. Crews and New crew stand in its place from then on. */
    fun hideCard() {
        hidesCard = true
        shelf.hideCard(you)
    }

    /** Why this person would want notifications, until they have answered here once: they have just left a game
     *  that is still going, or they have a crew, however and wherever they came into it, or somebody has invited
     *  them. Null asks nothing. */
    val notificationReason: NotificationReason?
        get() = when {
            answeredNotifications -> null
            hasLeftGame -> NotificationReason.LeftGame
            !isOn -> null
            else -> known.firstOrNull()?.let(NotificationReason::InCrew) ?: NotificationReason.Invited.takeIf { waiting > 0 }
        }

    /** The person has left a game that is still going. */
    fun leftGame() {
        hasLeftGame = true
    }

    /** The question about notifications was answered or put away, whichever way. */
    fun answerNotifications() {
        answeredNotifications = true
        shelf.answerNotifications(you)
    }

    // MARK: - A new crew

    /** To the page of a crew that is not made yet, where its name and its link are. */
    fun newCrew() {
        newCrew.forget()
        onGo(CrewDestination.CrewPage(NEW_CREW))
    }

    /** There is something to keep: make the crew, once, and call it [name]. */
    suspend fun keepNewCrew(name: String? = null): CrewsAnswer<Crew> = newCrew.keep(name)

    /** The new crew as it stands: the crew it became, or the reader alone at the table. */
    val theNewCrew: Crew
        get() = newCrew.crew ?: Crew(
            CrewBrief(NEW_CREW, null, listOf(CrewPerson(you, myName, myPicture, IdentityRoster.wireSlot(you), joinedAt = null, asked = false))),
            madeBy = you, canRemove = you, Crew.You(CrewInvitations.On, emptyList()), on = emptyList(), lastSolvedAt = null,
        )

    /** The id of a crew now: the new one has [NEW_CREW] until it is made. */
    fun idNow(crewId: String): String = if (crewId == NEW_CREW) theNewCrew.crewId else crewId

    /** The crews to choose from on a page that was opened for [crewId]: the new one is among them for whoever
     *  comes from its page. */
    fun toChoose(crewId: String?): List<Crew> {
        val new = theNewCrew.takeIf { crewId == NEW_CREW && known.none { one -> one.crewId == it.crewId } }
        return listOfNotNull(new) + known
    }

    /** Into a crew's puzzle from the crew's picture on Rooms, with no invitation where the reader has no
     *  seat yet. */
    suspend fun enter(puzzle: CrewPuzzleOn, crewId: String) {
        places.again(Place.Crew(crewId))
        if (puzzle.inRoom) return onGo(CrewDestination.Room(puzzle.face.gameId))
        when (val answer = port.joinPuzzle(puzzle.face.gameId, crewId)) {
            is CrewsAnswer.Got -> onGo(CrewDestination.Room(answer.value))
            is CrewsAnswer.Failed -> {
                say(whyNotIn(answer.failure), Place.Crew(crewId), isFailure = true)
                reload()
            }
        }
    }

    /** Into the waiting room of a puzzle being made for a crew, from the crew's picture on Rooms, or into the
     *  puzzle's room when the puzzle has landed since. */
    suspend fun enter(making: CrewMaking, crewId: String) {
        places.again(Place.Crew(crewId))
        if (making.inRoom) return onGo(CrewDestination.WaitingRoom(making.waitingRoomId))
        when (val answer = port.joinMaking(making.waitingRoomId, crewId)) {
            is CrewsAnswer.Got -> onGo(CrewDestination.of(answer.value))
            is CrewsAnswer.Failed -> {
                say(whyNotIn(answer.failure), Place.Crew(crewId), isFailure = true)
                reload()
            }
        }
    }

    // MARK: - A crew's puzzles (CrewPuzzles.kt)

    /** A puzzle joined a crew, or was taken out. */
    internal fun moved(gameId: String, crewId: String, isOut: Boolean) {
        takenOut = if (isOut) takenOut + gameId else takenOut - gameId
        floors[crewId]?.isStale = true
        puzzleMoves += 1
    }

    /** What there is to say in the room somebody has just started, once. */
    fun takeRoomLine(): String? = roomLine.also { roomLine = null }

    /** Something pressed on a page that may be gone before it is answered. */
    internal fun outliving(work: suspend () -> Unit) {
        scope.launch { work() }
    }

    /** How long inviting a crew can be undone: as long as leaving one. */
    internal val undoFor: () -> Long = { stands(Places.UNDO_MS) }

    /** Something whose time to undo has passed. The request is out when this returns, before the app can be stopped. */
    internal fun farewell(work: suspend () -> Unit) {
        farewells.launch(start = CoroutineStart.UNDISPATCHED) { work() }
    }

    // MARK: - Leaving a crew

    /** Leave a crew, with a while to undo it. */
    fun leave(crew: Crew, link: CrewLink?) {
        if (newCrew.crew?.crewId == crew.crewId) newCrew.forget()
        val called = CrewWords.name(crew.brief, you)
        leavings.leave(CrewLeft(crew.crewId, called, link?.address?.substringAfterLast('/')))
        // Its picture on Rooms says so, for as long as leaving can be undone.
        places.post(
            Copy.crews.said.left(crew = called), Place.Crew(crew.crewId), time = Places.Time.Owners { leavings.hold(crew.crewId, it) }, leavesRoom = true,
            // Swiped away. Where the server has been told already, nothing is left to say.
            gone = { if (left.any { it.crewId == crew.crewId }) leavings.send(crew.crewId) },
        ) { stay(crew.crewId) }
    }

    /** Undo was pressed. The picture is back, which says it to whoever sees. */
    private fun stay(crewId: String) {
        val called = left.firstOrNull { it.crewId == crewId }?.called ?: return
        if (leavings.undo(crewId)) announce(Copy.crews.said.stayed(crew = called))
    }

    /** Whoever has just left this crew and comes to its page has thought again. */
    fun comesBack(crewId: String) {
        leavings.undo(crewId)
    }

    /** The same for whoever opens a crew's link. */
    fun comesBackBy(link: CrewToken) = leavings.undoBy(link)

    /** Before signing out, while there is still somebody to say it for. */
    fun sendLeavings() {
        leavings.sendAll()
    }

    /** Deleting an account leaves its crews, and a request after it would bring some of the account back. */
    suspend fun <T> whileDeleting(delete: suspend () -> T): T {
        isBeingDeleted = true
        val account = you
        try {
            return delete().also { hockey.forget(account) }
        } catch (e: Throwable) {
            isBeingDeleted = false
            throw e
        }
    }

    private fun toldOf(crew: CrewLeft, isGone: Boolean) {
        if (isGone) {
            list = list?.outside(setOf(crew.crewId))
            return
        }
        sayInFront(Copy.crews.error.notLeft(crew = crew.called), Place.Crew(crew.crewId), isFailure = true)
    }

    /** Said now, or when the app is in front again. */
    internal fun sayInFront(sentence: String, at: Place = Place.Heading, isFailure: Boolean = false) {
        if (front) say(sentence, at, isFailure) else owed[at] = sentence to isFailure
    }

    // MARK: - Answering

    /** Somebody is asked into something, so they have crews, whatever `GET /me` said before. */
    private fun hasCrews() {
        if (you.isNotEmpty()) turn(you, listOf(AccountFeature.CREWS))
    }

    /** Show an invitation by its id, from a notification: on Rooms, where it waits for an answer or says what
     *  became of it. */
    suspend fun open(id: String) {
        hasCrews()
        onShowInvitations()
        when (val read = port.invitations(null)) {
            is CrewsAnswer.Got -> {
                val listed = (read.value as? InvitationsAnswer.Listed)?.list ?: return
                show(listed)
                if (listed.passed.any { it.invitation.invitationId == id }) {
                    // They said Not now, and want to see the invitation after all.
                    undo(id)
                } else if (!listed.names(id)) {
                    say(Copy.crews.error.withdrawn, isFailure = true)
                }
            }
            // No list at all is what somebody has whom nobody is asking into anything.
            is CrewsAnswer.Failed ->
                say(if (read.failure.why == CrewsFailure.Why.NotOpen) Copy.crews.error.withdrawn else CrewWords.whyNot(read.failure), isFailure = true)
        }
    }

    /** Join an invitation and go where that leads. From a notification, one that cannot be joined says why on
     *  Rooms. */
    suspend fun join(id: String, fromNotification: Boolean = false): CrewDestination? {
        if (id in busy) return null
        if (fromNotification) hasCrews()
        val pressed = placeOf(id)
        places.again(pressed)
        busy = busy + id
        if (rows[id]?.invitation?.subject is Invitation.ToCrew) leavings.sendNow()
        feed(InvitationTiming.Input.Acting)
        val answer = port.joinInvitation(id)
        busy = busy - id
        // Not shown here: Rooms keeps the card until the room stands over it.
        if (answer is CrewsAnswer.Got) list = list?.without(id)
        feed(InvitationTiming.Input.Acted)
        val to = when (answer) {
            is CrewsAnswer.Failed -> {
                // The card may turn out to be over, and says this first.
                say(whyNotIn(answer.failure), if (fromNotification) Place.Heading else pressed, isFailure = true)
                if (fromNotification) onShowInvitations()
                return null
            }
            is CrewsAnswer.Got -> when (val joined = answer.value) {
                is JoinedInvitation.Game -> {
                    scope.launch { reload() }
                    CrewDestination.Room(joined.game.gameId)
                }
                is JoinedInvitation.IntoCrew -> {
                    settle()
                    reload()
                    CrewDestination.CrewPage(joined.crewId)
                }
                is JoinedInvitation.WaitingRoom -> {
                    scope.launch { reload() }
                    CrewDestination.WaitingRoom(joined.waitingRoomId)
                }
            }
        }
        onGo(to)
        return to
    }

    /** Where an invitation stands as it is pressed: on its card, or further down among those put off. At a finish it goes
     *  on with the finish, and the room says what came of it. */
    private fun placeOf(id: String): Place = when {
        screen is CrewsScreen.Room -> Place.Heading
        rows[id] is CrewInvitation.Passed -> Place.Passed(id)
        else -> Place.Invitation(id)
    }

    /** Not now: kept below the rooms, and nobody is told. */
    suspend fun notNow(id: String) {
        val place = placeOf(id)
        places.post(Copy.crews.said.passed, place, leavesRoom = true) { scope.launch { undo(id, place) } }
        answer(id, InvitationMark.PASSED, place) { it.passing(id, now()) }
    }

    /** Undo was pressed where that was said, or the invitation in a notification that had been put off. */
    suspend fun undo(id: String, at: Place = Place.Heading) {
        undone = id
        answer(id, InvitationMark.WAITING, at) { it.waitingAgain(id) }
    }

    /** The banner's cross, for each invitation it stood for. */
    fun putAside(ids: List<String>) {
        seen(ids)
        settle()
    }

    /** Clear a card with nothing to join. It has been told already. */
    fun clear(id: String) {
        done += id
        settle()
    }

    /** Answer something Rooms says once about a crew. */
    suspend fun answer(notice: CrewNotice, keepShowing: Boolean) {
        feed(InvitationTiming.Input.Acting)
        val before = list
        change { it.copy(notices = it.notices - notice) }
        val body = if (keepShowing) CrewMeRequest.invitations(on = true) else CrewMeRequest.seen(notice.kind)
        val answer = port.updateMe(notice.crewId, body)
        if (answer is CrewsAnswer.Failed) {
            // The card is there again, and says why.
            before?.let(::show)
            say(CrewWords.whyNot(answer.failure), Place.Notice(notice.id), isFailure = true)
        }
        feed(InvitationTiming.Input.Acted)
        reload()
    }

    private suspend fun answer(id: String, mark: InvitationMark, at: Place, body: (Invitations) -> Invitations) {
        feed(InvitationTiming.Input.Acting)
        val before = list
        change(body)
        val answer = port.mark(id, mark)
        if (answer is CrewsAnswer.Failed) {
            // As it was, with why.
            before?.let(::show)
            say(CrewWords.whyNot(answer.failure), at, isFailure = true)
        }
        // Right or wrong, the server has the last word.
        feed(InvitationTiming.Input.Acted)
    }

    /** What the list becomes under a press, before the server has answered. */
    private fun change(body: (Invitations) -> Invitations) {
        list?.let { show(body(it)) }
    }

    // MARK: - Saying

    /** Say what a press came to, in its place. With none, in the heading of the page the person is on. */
    fun say(text: String, at: Place = Place.Heading, isFailure: Boolean = false, leavesRoom: Boolean = false, undo: (() -> Unit)? = null) =
        places.post(text, at, isFailure, leavesRoom = leavesRoom, undo = undo)

    /** What a press came to where the page itself shows it, for a screen reader. */
    internal fun tell(text: String) = announce(text)

    // MARK: - Asking

    private fun feed(input: InvitationTiming.Input) {
        for (effect in timing.handle(input, now())) {
            if (effect is InvitationTiming.Effect.Ask) scope.launch { ask(effect.turn, effect.tag) }
        }
        schedule()
    }

    private suspend fun ask(turn: Int, tag: String?) {
        val asked = timing
        val read = port.invitations(tag)
        // Another account's by now.
        if (asked !== timing) return
        val listed = (read as? CrewsAnswer.Got)?.value as? InvitationsAnswer.Listed
        val answer = when {
            read is CrewsAnswer.Failed -> InvitationTiming.Answer.Failed
            listed != null -> InvitationTiming.Answer.List(listed.tag)
            else -> InvitationTiming.Answer.Unchanged
        }
        val taken = InvitationTiming.Effect.Take(turn) in timing.handle(InvitationTiming.Input.Answered(turn, answer), now())
        schedule()
        if (!taken) return
        if (listed != null) show(listed.list) else settle()
    }

    private fun schedule() {
        tick?.cancel()
        val dueAt = timing.dueAt ?: return
        tick = scope.launch {
            delay((dueAt - now()).coerceAtLeast(0))
            tick = null
            feed(InvitationTiming.Input.Tick)
        }
    }

    // MARK: - Placing

    /** Look again at where things go, with the same list. */
    fun settle() {
        list?.let(::show)
    }

    private fun show(whole: Invitations) {
        if (!isOn) return
        list = whole
        val next = whole.outside(leavings.hidden)
        rows = rows +
            next.waiting.associate { it.invitation.invitationId to CrewInvitation.Waiting(it) } +
            next.passed.associate { it.invitation.invitationId to CrewInvitation.Passed(it) } +
            next.ended.associate { it.invitation.invitationId to CrewInvitation.Ended(it) }

        val all = InvitationsToPlace.of(next)
        val toPlace = all.copy(
            waiting = all.waiting.map { if (key(it.id, InvitationMark.ASIDE) in marked) it.copy(toast = false) else it },
            ended = all.ended.filter { it.id !in done },
        )
        val place = place
        val isHome = place is InvitationPlace.Home
        val placed = placeInvitations(toPlace, place, if (isHome) shown else null, lessMotion())
        placement = placed
        if (isHome) {
            home = placed
            notices = next.notices.filter { it.id in placed.notices }
        }

        if (undone != null && placed.arrives?.ids?.contains(undone) == true) undone = null
        seen(placed.aside)
        for (id in placed.told) markOnce(id, InvitationMark.TOLD)
        hold(isHome && isHeldBack(toPlace, placed))
    }

    /** What Rooms is drawing, for the next placement. */
    private val shown: ShownAtHome?
        get() = placement?.let { now ->
            val groups = now.band?.groups.orEmpty().mapNotNull { group ->
                group.copy(cards = group.cards.filter { it.id !in done }).takeIf { it.cards.isNotEmpty() }
            }
            ShownAtHome(groups, now.notices)
        }

    /** Something in the list is waiting for the page to be still before it is drawn. */
    private fun isHeldBack(list: InvitationsToPlace, placed: Placement): Boolean {
        val drawn = placed.band?.groups.orEmpty().flatMap { it.cards }.map { it.id } + placed.notices
        return !drawn.containsAll(list.waiting.map { it.id } + list.ended.map { it.id } + list.notices)
    }

    private fun hold(on: Boolean) {
        if (on == (held != null)) return
        held?.cancel()
        held = if (!on) null else scope.launch {
            while (true) {
                delay(PLACEMENT_STILL_MS)
                settle()
            }
        }
    }

    private fun seen(ids: List<String>) {
        for (id in ids) markOnce(id, InvitationMark.ASIDE)
    }

    private fun key(id: String, mark: InvitationMark) = "${mark.wire}:$id"

    private fun markOnce(id: String, mark: InvitationMark) {
        if (!marked.add(key(id, mark))) return
        // Said again the next time it is drawn.
        scope.launch { if (port.mark(id, mark) is CrewsAnswer.Failed) marked -= key(id, mark) }
    }

    companion object {
        /** About a room, not a crew's link: DENIED there means that its host removed the reader. */
        internal fun whyNotIn(failure: CrewsFailure): String =
            if (failure.has(APIErrorCode.DENIED)) Copy.common.removedByHost else CrewWords.whyNot(failure)
    }
}

// MARK: - The list, under a press

/** How long a question answered with Not now is kept (`QUESTION_KEPT_MS`, vectors/crews/state.json). */
private const val QUESTION_KEPT_MS = 30L * 24 * 60 * 60 * 1000

internal fun Invitations.without(id: String): Invitations = copy(
    waiting = waiting.filter { it.invitation.invitationId != id },
    passed = passed.filter { it.invitation.invitationId != id },
)

/** This list has the invitation, wherever in it. */
internal fun Invitations.names(id: String): Boolean =
    (waiting.map { it.invitation } + passed.map { it.invitation } + ended.map { it.invitation }).any { it.invitationId == id }

/** Without what these crews say. */
internal fun Invitations.outside(crewIds: Set<String>): Invitations = if (crewIds.isEmpty()) this else copy(
    waiting = waiting.filter { it.invitation.crew.crewId !in crewIds },
    passed = passed.filter { it.invitation.crew.crewId !in crewIds },
    ended = ended.filter { it.invitation.crew.crewId !in crewIds },
    notices = notices.filter { it.crewId !in crewIds },
)

internal fun Invitations.passing(id: String, now: Long): Invitations {
    val row = waiting.firstOrNull { it.invitation.invitationId == id } ?: return this
    val until = if (row.invitation.subject is Invitation.ToCrew) Instant.ofEpochMilli(now + QUESTION_KEPT_MS).toString() else null
    val rest = without(id)
    return rest.copy(passed = listOf(PassedInvitation(row.invitation, until)) + rest.passed)
}

internal fun Invitations.waitingAgain(id: String): Invitations {
    val row = passed.firstOrNull { it.invitation.invitationId == id } ?: return this
    val rest = without(id)
    return rest.copy(waiting = listOf(WaitingInvitation(row.invitation, toast = false)) + rest.waiting)
}
