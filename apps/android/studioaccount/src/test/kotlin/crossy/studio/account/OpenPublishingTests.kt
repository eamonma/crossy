package crossy.studio.account

import crossy.studio.StudioDocument
import crossy.studio.printOf
import crossy.studio.problemsOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.UUID
import kotlin.random.Random

/**
 * Publishing an open puzzle, from a press to the room, over a stand-in for the server and the real storage, saving and
 * syncing. A press makes one edition or none, whatever happens to its answer. The cases of
 * apps/web/src/studio/publishing/openPublishing.test.ts.
 */
class OpenPublishingTests {
    private val offline = NoAnswer.Offline()
    private val firstRoom = RoomState.Open(Room("g1", "CODE1"))

    /** A puzzle that could be published: CAT over ORE, with a clue for every entry. */
    private fun ready(title: String = "Pets"): StudioDocument {
        val clues = listOf("CAT", "ORE", "CO", "AR", "TE").map { answer ->
            val clue = """{"id":"$answer","parts":[{"t":"clue for $answer"}],"source":"maker"}"""
            """{"type":"addClue","letters":"$answer","clue":$clue}"""
        }
        return drawn("CAT", "ORE", title = title).after(*clues.toTypedArray())
    }

    private fun says(text: String) = """{"type":"editClue","letters":"CAT","clueId":"CAT","parts":[{"t":"$text"}]}"""

    private class Begun(
        val world: TestWorld, val server: MemoryPublishing, val phone: TestPhone, val id: String, val page: OpenPuzzle,
        val publishing: OpenPublishing,
    ) {
        val now: PublishingState get() = publishing.state.value
        val editions: List<PublishedEdition> get() = server.editionsOf(id)
        val print: String? get() = printOf(page.document)
        val view: PublishView get() = now.view(problemsOf(page.document), print)
        fun press(): Job = world.time.launch { publishing.publish() }

        fun publish() {
            press()
            world.breathe()
            world.until("published") { now.publishing == null }
            world.breathe()
        }
    }

    /** A page on a puzzle that is in the account, and publishing beside it. */
    private suspend fun TestWorld.begin(
        carry: Carry = CARRIED, document: StudioDocument = ready(), server: MemoryPublishing = MemoryPublishing(account),
        phone: TestPhone = phone(), id: String? = null,
    ): Begun {
        val known = id ?: phone.puzzles.create(document)
        val page = phone.page(known)
        val publishing = OpenPublishing(page, { server.port(it, carry) })
        until("in the account") { page.account?.held != null }
        return Begun(this, server, phone, known, page, publishing)
    }

    private suspend fun Begun.again(carry: Carry = CARRIED, phone: TestPhone = this.phone) =
        world.begin(carry, server = server, phone = phone, id = id)

    private suspend fun isListed(puzzles: MakerPuzzles) = puzzles.list(Shelf.KEPT).single().isPublished

    // MARK: what another device published

    @Test
    fun isHeardWhenThePageIsLookedAtAgain_andSoIsThatDeviceWithdrawingIt() = inWorld {
        val it = begin()
        val elsewhere = it.server.port("me")
        until("listed") { it.now.editions == emptyList<PublishedEdition>() }
        elsewhere.publish(it.id, account.puzzles.getValue(it.id).revision, UUID.randomUUID())
        it.phone.puzzles.moment(Moment.LOOK)
        until("heard") { it.now.editions?.size == 1 }
        breathe()
        assertEquals(it.print, it.now.print)
        assertEquals(RoomState.None, it.now.room)
        assertEquals(PublishView.Published(it.editions[0]), it.view)
        elsewhere.withdraw(it.id, number = 1)
        it.phone.puzzles.moment(Moment.ONLINE)
        until("withdrawn") { it.now.editions?.first()?.withdrawnAt != null }
        assertEquals(PublishView.Withdrawn(it.editions[0], emptyList()), it.view)
        assertNull(it.now.stop)
    }

    /** Publishing whose list of editions can take its time to arrive. */
    private class SlowEditions(private val port: PublishingPort) : PublishingPort by port {
        var isSlow = false
        val waiting = mutableListOf<CompletableDeferred<Unit>>()
        override suspend fun editions(id: String): Reply<Found<List<PublishedEdition>>> {
            val answer = port.editions(id)
            if (isSlow) CompletableDeferred<Unit>().also { waiting += it }.await()
            return answer
        }
    }

    @Test
    fun isNotAskedForTwiceAtOnce_andAnOldAnswerDoesNotUndoAPress() = inWorld {
        val phone = phone()
        val page = phone.page(phone.puzzles.create(ready()))
        val port = SlowEditions(MemoryPublishing(account).port("me"))
        val publishing = OpenPublishing(page, { port })
        until("listed") { publishing.state.value.editions == emptyList<PublishedEdition>() }
        port.isSlow = true
        phone.puzzles.moment(Moment.LOOK)
        phone.puzzles.moment(Moment.LOOK)
        until("asked") { port.waiting.size == 1 }
        publishing.publish()
        assertEquals(1, publishing.state.value.editions?.size)
        port.isSlow = false
        port.waiting.single().complete(Unit)
        pass(200)
        assertEquals(1, port.waiting.size)
        assertEquals(1, publishing.state.value.editions?.size)
    }

    // MARK: what the list says of it

    /** The account's list is asked for every half minute at most. A delete asks its question at once. */
    @Test
    fun isListedAsPublishedFromTheMomentItIs_andNotOnceItIsWithdrawn() = inWorld {
        val it = begin()
        isListed(it.phone.puzzles)
        breathe()
        assertFalse(isListed(it.phone.puzzles))
        var told = 0
        it.phone.puzzles.changed.add { told += 1 }
        it.publish()
        assertTrue(told > 0)
        assertTrue(isListed(it.phone.puzzles))
        assertTrue(isListed(it.phone.againOffline()))
        it.publishing.withdraw()
        assertFalse(isListed(it.phone.puzzles))
        breathe()
        assertFalse(isListed(it.phone.againOffline()))
    }

    @Test
    fun aPhoneThatStartsOfflineRemembersWhatTheAccountListed() = inWorld {
        val it = begin()
        it.page.close()
        for (isPublished in listOf(true, false)) {
            account.change(it.id) { kept -> kept.copy(isPublished = isPublished) }
            it.phone.puzzles.moment(Moment.LOOK)
            pass(100)
            // A save here changes nothing about that.
            it.phone.write(it.id, if (isPublished) "CAT" else "DOG")
            assertEquals(isPublished, isListed(it.phone.puzzles))
            assertEquals(isPublished, isListed(it.phone.againOffline()))
        }
    }

    // MARK: a press of Publish

    @Test
    fun waitsForWhatWasJustTypedToBeSaved_andPublishesThat() = inWorld {
        val it = begin()
        until("listed") { it.now.editions == emptyList<PublishedEdition>() }
        assertEquals(PublishView.Ready, it.view)
        it.page.run(says("A pet"))
        it.press()
        breathe()
        assertEquals(1, it.editions.size, "a press does not wait for the quiet")
        until("published") { it.now.publishing == null }
        assertEquals(account.puzzles[it.id]?.revision, it.editions.first().revision)
        assertEquals(it.editions, it.now.editions)
        assertNull(it.now.stop)
        breathe()
        assertEquals(it.print, it.now.print)
        assertEquals(PublishView.Published(it.editions[0]), it.view)
    }

    @Test
    fun aLostAnswerMakesOneEdition_howeverOftenItIsAsked_INVS6() = inWorld {
        var calls = 0
        val it = begin({ deliver ->
            deliver()
            calls += 1
            offline.takeIf { calls % 4 != 0 }
        })
        it.press()
        breathe()
        assertEquals(offline, it.now.trouble)
        assertEquals(PublishStep.SENT, it.now.publishing)
        until("published") { it.now.publishing == null }
        assertEquals(1, it.editions.size)
        until("no trouble") { it.now.trouble == null }
    }

    @Test
    fun asksAgainWithTheSameKeyAfterTheAppEnds_andDoesNotPublishTwice_INVS6() = inWorld {
        val it = begin({ deliver ->
            deliver()
            offline
        })
        it.press()
        until("sent") { it.now.publishing == PublishStep.SENT && it.now.trouble == offline }
        it.page.close()
        assertNotNull(it.phone.database.sentPress(it.id))
        val again = it.again()
        until("published") { again.now.publishing == null }
        breathe()
        assertEquals(1, again.now.editions?.size)
        assertEquals(1, it.editions.size)
        assertNull(it.phone.database.sentPress(it.id))
        // It knows what was published, though the page that sent it never heard.
        assertEquals(again.print, again.now.print)
    }

    @Test
    fun isDropped_notRedirected_whenThePuzzleMovedOnBeforeItLanded() = inWorld {
        val it = begin({ offline })
        it.press()
        until("sent") { it.now.publishing == PublishStep.SENT && it.now.trouble == offline }
        it.publishing.close()
        val revision = account.puzzles.getValue(it.id).revision
        it.page.run(says("Something else"))
        until("saved") { account.puzzles.getValue(it.id).revision > revision }
        it.page.close()
        val again = it.again()
        until("dropped") { again.now.stop == PublishStop.MovedOn }
        assertEquals(0, it.editions.size)
    }

    @Test
    fun comesToNothingWhenTheMakerTypesOnBeforeItIsSaved() = inWorld {
        val it = begin()
        fun letGoFourTimes() = repeat(4) { _ ->
            it.phone.letGo()
            pass(3000)
        }
        it.page.run(says("One"))
        it.phone.hold()
        it.press()
        breathe()
        it.page.run(says("One and a ha"))
        letGoFourTimes()
        assertEquals(PublishStop.MovedOn, it.now.stop)
        assertEquals(0, it.editions.size)
        // A private note is not such a change.
        it.press()
        breathe()
        it.page.run(notes("Check 1 Across"))
        letGoFourTimes()
        assertEquals(1, it.editions.size)
    }

    @Test
    fun stopsForAClash_soTheMakerSaysWhichCopyIsMeant_INVS6() = inWorld {
        val it = begin()
        account.change(it.id) { kept -> kept.copy(document = ready().after(says("Theirs")), revision = kept.revision + 1) }
        it.page.run(says("Mine"))
        it.publish()
        assertEquals(PublishStop.Clash, it.now.stop)
        assertEquals(0, it.editions.size)
        // Pressed again, it is published as it stands.
        it.publish()
        assertEquals(1, it.editions.size)
    }

    @Test
    fun saysItIsOffline_publishesNothing_andDoesNotGoOnSayingSoOnceItIsNot() = inWorld {
        val it = begin()
        it.phone.isOnline = false
        it.page.run(says("Offline"))
        it.publish()
        assertEquals(PublishStop.Met(Hurdle.OFFLINE), it.now.stop)
        assertEquals(Hurdle.OFFLINE, it.now.hurdle)
        assertEquals(0, it.editions.size)
        it.phone.isOnline = true
        it.phone.puzzles.moment(Moment.ONLINE)
        until("back") { it.now.hurdle == null }
        assertNull(it.now.stop)
    }

    @Test
    fun saysWhatIsNotReadyInWhatTheAccountHolds_INVS12() = inWorld {
        val it = begin(document = ready(title = ""))
        it.publish()
        assertEquals(PublishStop.NotReady, it.now.stop)
        assertEquals(0, it.editions.size)
    }

    // MARK: what people solve now

    @Test
    fun doesNotChangeWithANote_andDoesWithAClueOrATitle() = inWorld {
        val it = begin()
        it.publish()
        val published = PublishView.Published(it.editions[0])
        val changed = PublishView.Changed(it.editions[0], emptyList())
        it.page.run(notes("Too easy?"), """{"type":"setAnswer","letters":"CAT","fields":{"note":"private"}}""")
        assertEquals(published, it.view)
        val before = it.page.document
        it.page.run(says("Another clue"))
        assertEquals(changed, it.view)
        it.page.changed(to = before)
        assertEquals(published, it.view)
        it.page.run(title("Cats"))
        assertEquals(changed, it.view)
    }

    @Test
    fun aNewTitleJoinsTheEditionThereIs_andIsNotAChangeAfterThat() = inWorld {
        val it = begin()
        it.publish()
        it.page.run(title("Cats"))
        it.publish()
        assertEquals(1, it.editions.size)
        assertEquals(PublishView.Published(it.editions[0]), it.view)
        it.page.close()
        val again = it.again()
        until("known") { again.now.print == it.print }
    }

    @Test
    fun isReadFromTheVersionKeptAtPublishing_onAPhoneThatDidNotPublish() = inWorld {
        val it = begin()
        it.publish()
        val print = it.now.print
        val revision = account.puzzles.getValue(it.id).revision
        it.page.run(says("Changed since"))
        until("saved") { account.puzzles.getValue(it.id).revision > revision }
        val there = it.again(phone = phone())
        until("known") { there.now.print == print && print != null }
        assertEquals(PublishView.Changed(it.editions[0], emptyList()), there.view)
    }

    @Test
    fun goesBackToNoneWhenWithdrawn_andPublishingAgainIsANewEdition() = inWorld {
        val it = begin()
        it.publish()
        it.publishing.withdraw()
        breathe()
        assertNull(it.now.print)
        assertNotNull(it.editions[0].withdrawnAt)
        assertEquals(RoomState.None, it.now.room)
        assertEquals(PublishView.Withdrawn(it.editions[0], emptyList()), it.view)
        it.publish()
        assertEquals(2, it.now.editions?.size)
    }

    /** The website asks this before a published puzzle is deleted. */
    @Test
    fun withdrawsTheLatestBeforeADelete_andTheListHears() = inWorld {
        val it = begin()
        it.publish()
        assertFalse(it.server.port("me") { offline }.withdrawLatest(it.id))
        val port = it.phone.puzzles.hearing(it.server.port("me"))
        for (id in listOf(it.id, it.id, "nowhere")) assertTrue(port.withdrawLatest(id))
        assertNotNull(it.editions[0].withdrawnAt)
        assertFalse(isListed(it.phone.puzzles))
    }

    // MARK: a room on what was published

    @Test
    fun startsARoom_andFindsItAgainTheNextTime() = inWorld {
        val it = begin()
        it.publish()
        assertEquals(RoomState.None, it.now.room)
        it.publishing.startRoom()
        assertEquals(firstRoom, it.now.room)
        it.page.close()
        val again = it.again()
        until("found") { again.now.room == firstRoom }
    }

    /** What the next call, and no other, comes back with. */
    private class Next(private val isDelivered: Boolean) {
        var answer: NoAnswer? = null
        val carry: Carry = { deliver ->
            val why = answer
            answer = null
            if (why == null || isDelivered) deliver()
            why
        }
    }

    @Test
    fun looksForTheRoomWhenTheAnswerIsLost_andNeverStartsASecond() = inWorld {
        val next = Next(isDelivered = true)
        val it = begin(next.carry)
        it.publish()
        next.answer = offline
        it.publishing.startRoom()
        assertEquals(firstRoom, it.now.room)
        assertEquals(1, it.server.rooms.size)
    }

    @Test
    fun saysSoWhenNoRoomWasStarted_andOffersItAgain() = inWorld {
        val next = Next(isDelivered = false)
        val it = begin(next.carry)
        it.publish()
        next.answer = offline
        it.publishing.startRoom()
        assertEquals(RoomState.None, it.now.room)
        assertEquals(PublishStop.NoRoom, it.now.stop)
        it.publishing.startRoom()
        assertEquals(firstRoom, it.now.room)
        assertNull(it.now.stop)
    }

    @Test
    fun keepsTheRoomThereIsWhenAnotherDoesNotStart() = inWorld {
        val next = Next(isDelivered = false)
        val it = begin(next.carry)
        it.publish()
        it.publishing.startRoom()
        for ((why, stop) in listOf(offline to PublishStop.NoRoom, NoAnswer.NotSignedIn to PublishStop.Met(Hurdle.SIGN_IN_AGAIN))) {
            next.answer = why
            it.publishing.startRoom()
            assertEquals(firstRoom, it.now.room)
            assertEquals(stop, it.now.stop)
        }
    }

    @Test
    fun aRoomBelongsToItsEdition_soACorrectionStartsWithoutOne() = inWorld {
        val it = begin()
        it.publish()
        it.publishing.startRoom()
        it.page.run(says("Corrected"))
        it.publish()
        assertEquals(2, it.now.editions?.size)
        assertEquals(RoomState.None, it.now.room)
    }

    // MARK: who may publish

    @Test
    fun saysWhoCannotPublish() = inWorld {
        val server = MemoryPublishing(account)
        val phone = phone(MakerSession.NOBODY)
        val id = phone.puzzles.create(ready())
        val publishing = OpenPublishing(phone.page(id), { server.port(it) })
        assertEquals(Hurdle.SIGNED_OUT, publishing.state.value.hurdle)
        phone.signIn(WITHOUT_FEATURE)
        breathe()
        assertEquals(Hurdle.NOT_ALLOWED, publishing.state.value.hurdle)
        phone.signIn(ME)
        breathe()
        assertEquals(Hurdle.HERE, publishing.state.value.hurdle)
        publishing.publish()
        assertEquals(PublishStop.Met(Hurdle.HERE), publishing.state.value.stop)
        phone.puzzles.saveToAccount(id)
        until("ready") { publishing.state.value.let { it.hurdle == null && it.editions != null } }
        publishing.publish()
        assertEquals(1, server.editionsOf(id).size)
    }

    /** A press waits for the maker who made it. Whoever signs in meanwhile neither sends nor loses it. */
    @Test
    fun aPressIsNeverSentForSomeoneElse_INVS10() = inWorld {
        val server = MemoryPublishing(account)
        var isOffline = true
        val asked = mutableListOf<String>()
        val phone = phone()
        val id = phone.puzzles.create(ready())
        val page = phone.page(id)
        val publishing = OpenPublishing(page, { owner ->
            server.port(owner) { deliver ->
                asked += owner
                if (!isOffline) deliver()
                offline.takeIf { isOffline }
            }
        })
        until("saved") { page.status == SyncStatus.Saved }
        time.launch { publishing.publish() }
        until("sent") { publishing.state.value.let { it.publishing == PublishStep.SENT && it.trouble == offline } }
        isOffline = false
        phone.signIn(OTHER)
        pass(120_000)
        assertTrue(page.state.value.isSomeoneElses)
        assertFalse("other" in asked)
        assertEquals(0, server.editionsOf(id).size)
        assertNotNull(phone.database.sentPress(id))
        phone.signIn(ME)
        until("published") { publishing.state.value.publishing == null }
        assertFalse(page.state.value.isSomeoneElses)
        assertEquals(1, server.editionsOf(id).size)
    }

    // MARK: publishing over a poor network

    @Test
    fun makesOneEditionAPressAtMost_eachWhatTheMakerHadWhenTheyPressed_INVS6() {
        var lostAnswers = 0
        var made = 0
        for (seed in 1..30) inWorld {
            val chance = Random(seed)
            val carry: Carry = { deliver ->
                val isCarried = chance.nextDouble() >= 0.3
                if (isCarried) deliver()
                val isHeard = isCarried && chance.nextDouble() < 0.7
                if (isCarried && !isHeard) lostAnswers += 1
                offline.takeIf { !isHeard }
            }
            var it = begin(carry)
            val pressed = mutableSetOf<String>()
            var presses = 0
            repeat(14) { step ->
                when (chance.nextInt(6)) {
                    0, 1 -> it.page.run(says("$seed $step"))
                    2, 3 -> if (it.now.publishing == null) {
                        presses += 1
                        pressed += it.print!!
                        it.press()
                        breathe()
                    }
                    4 -> {
                        it.page.close()
                        it = it.again(carry)
                    }
                    else -> pass(chance.nextLong(20_000))
                }
                if (chance.nextBoolean()) pass(chance.nextLong(3000))
            }
            // Half the calls get no answer, and each wait is longer than the last, up to a minute.
            pass(600_000)
            until("seed $seed") { it.now.publishing == null }
            val published = it.editions.map { edition -> printOf(it.server.documentOf(it.id, edition))!! }
            made += published.size
            assertTrue(published.size <= presses, "seed $seed")
            assertTrue(pressed.containsAll(published), "seed $seed")
            // The same puzzle twice running would be a press that counted twice.
            published.zipWithNext().forEach { (one, next) -> assertNotEquals(one, next, "seed $seed") }
            it.phone.puzzles.close()
        }
        assertTrue(lostAnswers > 30 && made > 30, "$lostAnswers lost, $made made")
    }
}

/** The cases of apps/web/src/studio/publishing/view.test.ts. */
class PublishViewTests {
    private val errors = problemsOf(drawn("CAT"))
    private val edition = PublishedEdition(1, "z", revision = 3, publishedAt = 0, withdrawnAt = null)
    private val none = emptyList<PublishedEdition>()

    private fun state(editions: List<PublishedEdition>?, hurdle: Hurdle? = null, print: String? = null) =
        PublishingState(editions = editions, hurdle = hurdle, print = print)

    @Test
    fun asksForTheErrorsFirst_thenForAnAccount_thenForOnePress() {
        assertTrue(errors.isNotEmpty())
        assertEquals(PublishView.NotReady(errors), state(none).view(errors, null))
        assertEquals(PublishView.NotReady(errors), state(none, Hurdle.SIGNED_OUT).view(errors, null))
        assertEquals(PublishView.Cannot(Hurdle.SIGNED_OUT), state(none, Hurdle.SIGNED_OUT).view(emptyList(), "a"))
        assertEquals(PublishView.Ready, state(none).view(emptyList(), "a"))
    }

    @Test
    fun doesNotOfferAFirstPressBeforeItKnowsWhetherThereWasOne() {
        assertEquals(PublishView.Unknown, state(null).view(emptyList(), "a"))
        // Nobody can have published what is in no account. Offline, nothing is known and nothing can be done.
        for (hurdle in listOf(Hurdle.SIGNED_OUT, Hurdle.OFFLINE)) {
            assertEquals(PublishView.Cannot(hurdle), state(null, hurdle).view(emptyList(), "a"))
        }
    }

    @Test
    fun saysPublishedUntilSomethingPeopleWouldSeeHasChanged() {
        val published = state(listOf(edition), print = "a")
        assertEquals(PublishView.Published(edition), published.view(emptyList(), "a"))
        assertEquals(PublishView.Changed(edition, emptyList()), published.view(emptyList(), "b"))
        assertEquals(PublishView.Changed(edition, errors), published.view(errors, null))
        // Not known yet: it claims no change.
        assertEquals(PublishView.Published(edition), state(listOf(edition)).view(emptyList(), "a"))
    }

    @Test
    fun aWithdrawnPuzzleCanBePublishedAgain_onceItIsReady() {
        val gone = edition.copy(number = 2, withdrawnAt = 9)
        for (problems in listOf(emptyList(), errors)) {
            assertEquals(PublishView.Withdrawn(gone, problems), state(listOf(gone, edition)).view(problems, null))
        }
    }

    @Test
    fun aPressUnderWayComesBeforeAnythingElse() {
        for (step in PublishStep.entries) {
            assertEquals(PublishView.Busy(step), state(none, Hurdle.SIGNED_OUT).copy(publishing = step).view(errors, null))
        }
    }
}
