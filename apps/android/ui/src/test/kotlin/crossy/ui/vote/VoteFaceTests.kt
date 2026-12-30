// The reader's own face on the two keys, against a clock that is handed in: the twin of iOS VoteFaceTests by name.

package crossy.ui.vote

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import crossy.protocol.RoomColour
import crossy.ui.RosterMember
import kotlin.math.abs
import kotlin.math.hypot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** People for a vote: the reader first, and whoever asked second. */
internal object VoteSample {
    val people = listOf(
        "me" to "Eleanor", "mara" to "Mara Lindqvist-Hughes", "leon" to "Leon", "ana" to "Ana", "greg" to "Greg Olsen",
        "priya" to "Priya", "tomas" to "Tomás", "will" to "Wilhelmina Fitzwilliam-Oyelaran", "sam" to "Sam",
        "noor" to "Noor", "jules" to "Jules", "ingrid" to "Ingrid",
    )

    fun member(i: Int) = RosterMember(people[i].first, people[i].second, RoomColour.wire(i % 12), avatarUrl = null, isHost = i == 0, isSpectator = false, connected = true, cursor = null)

    fun voters(count: Int, ballot: ElectorBallot = ElectorBallot.UNVOTED): List<Voter> = (0 until count).map { i ->
        Voter(member(i), if (i == 0) ElectorBallot.UNVOTED else if (i == 1) ElectorBallot.APPROVED else ballot, isMe = i == 0, isAsker = i == 1)
    }
}

class VoteFaceTests {
    /** The decks of a 360 by 640 phone, a 411 by 914 one and a wide one, in dp. */
    private val keyboards = listOf(Size(336f, 194f), Size(387f, 221f), Size(416f, 236f))

    private fun seats(box: Size = keyboards[1], count: Int = 3) = VoteKeysLayout(VoteSample.voters(count), box, isLarge = false, showsSides = false).seats

    /** Runs the clock at 120 frames a second, keeping what every frame drew and every answer given. */
    private class Run(seats: VoteFaceSeats, end: Double? = null, counted: VoteFaceHold.Rest? = null) {
        val hold = VoteFaceHold(seats, counted).also { it.end = end }
        var now = 100.0
        val frames = mutableListOf<Offset>()
        val answers = mutableListOf<Pair<Double, Boolean>>()
        val said get() = answers.map { it.second }

        init {
            hold.tick(now)
        }

        fun wait(seconds: Double) {
            val until = now + seconds
            while (now < until - 1e-9) {
                now += 1.0 / 120
                hold.tick(now)?.let { answers += now to it }
                frames += hold.at
            }
        }

        var finger = Offset.Zero

        fun down(at: Offset) {
            finger = at
            hold.down(at)
        }

        fun up(speed: Offset = Offset.Zero) = hold.up(finger, speed)

        /** A finger from where it is to [x], over some seconds: how far it and the face went in each of its steps. */
        fun slide(x: Float, over: Double): List<Pair<Float, Float>> {
            val steps = maxOf(1, (over * 120).toInt())
            val from = finger.x
            return (1..steps).map { i ->
                val next = Offset(from + (x - from) * i / steps, finger.y)
                val went = next.x - finger.x
                val face = hold.at.x
                finger = next
                hold.move(next)
                wait(1.0 / 120)
                went to hold.at.x - face
            }
        }
    }

    // MARK: The finger owns the face

    @Test
    fun aSlowWalkBothWays_isOneToOne_fromTheFirstPoint_andNothingIsGivenWhileTheFingerIsDown() {
        for (box in keyboards) {
            val seats = seats(box)
            val run = Run(seats)
            // Not on the face's middle, so that a face that jumped to the finger would show.
            val before = run.hold.at
            run.down(Offset(seats.socket.x + 9, seats.socket.y - 6))
            assertEquals(before, run.hold.at)
            for (x in listOf(seats.keep.x, seats.check.x, seats.keep.x, seats.check.x)) {
                for ((finger, face) in run.slide(x + 9, over = 1.4)) assertEquals(finger, face, 0.001f)
                assertEquals(x, run.hold.at.x, 0.01f)
                val isKeep = x == seats.keep.x
                assertTrue(run.hold.lit(if (isKeep) KEEP else CHECK) > 0.95f)
                assertEquals(0f, run.hold.lit(if (isKeep) CHECK else KEEP))
            }
            assertTrue(run.answers.isEmpty())
            run.up()
            run.wait(1.5)
            assertEquals(listOf(true), run.said)
        }
    }

    @Test
    fun aFingerAnywhereOnTheKeys_bringsTheFaceWithIt_withoutAJump() {
        val seats = seats()
        val run = Run(seats)
        run.down(Offset(seats.check.x + 60, seats.check.y + 20))
        // A press so far: the key under the finger says so, and the face has not moved.
        assertEquals(CHECK, run.hold.pressed)
        assertTrue(run.hold.lit(CHECK) > 0.5f)
        val steps = run.slide(run.finger.x - 170, over = 0.8)
        for ((finger, face) in steps) assertTrue(abs(face) <= abs(finger) + 0.001f)
        // One to one from where it began to be a slide.
        for ((finger, face) in steps.drop(12)) assertEquals(finger, face, 0.001f)
        assertNull(run.hold.pressed)
        assertEquals(0f, run.hold.lit(CHECK))
        assertTrue(run.hold.lit(KEEP) > 0.95f)
        run.up()
        run.wait(1.5)
        assertEquals(listOf(false), run.said)
    }

    // MARK: Letting go

    @Test
    fun letGoInTheMiddle_goesBackToTheSocket_andAnswersNothing() {
        val seats = seats()
        val run = Run(seats)
        run.down(seats.socket)
        run.slide(seats.keep.x, over = 0.5)
        run.slide(seats.socket.x - 20, over = 0.5)
        run.up()
        run.wait(3.0)
        assertEquals(seats.socket, run.hold.at)
        assertTrue(run.answers.isEmpty())
    }

    @Test
    fun whatIsLit_isWhatLettingGoChooses_rightUpToTheEdge() {
        val seats = seats()
        for ((past, wants) in listOf(-1f to SOCKET, 1f to CHECK)) {
            val run = Run(seats)
            run.down(seats.socket)
            run.slide(seats.socket.x + seats.half + past, over = 0.4)
            assertEquals(wants == CHECK, run.hold.lit(CHECK) > 0.5f)
            run.up()
            assertEquals(wants, run.hold.rest)
        }
    }

    @Test
    fun aThrow_carriesTheFace_atTheFingersOwnSpeed() {
        val seats = seats()
        val run = Run(seats)
        run.down(seats.socket)
        // Let go in the middle, at 700 dp a second.
        run.slide(seats.socket.x - 24, over = 0.035)
        val last = run.hold.at.x
        run.up(Offset(-700f, 0f))
        run.wait(1.0 / 120)
        // No jump and no pause: the first frame goes on at about the speed of the last.
        assertEquals(-700f, (run.hold.at.x - last) * 120, 180f)
        run.wait(2.0)
        assertEquals(seats.keep, run.hold.at)
        assertEquals(listOf(false), run.said)
    }

    @Test
    fun aThrowTheOtherWay_atTheEdge_wins() {
        val seats = seats()
        val run = Run(seats)
        run.down(seats.socket)
        run.slide(seats.socket.x + seats.half + 6, over = 0.3)
        run.up(Offset(-900f, 0f))
        run.wait(2.0)
        assertEquals(listOf(false), run.said)
    }

    // MARK: Presses

    @Test
    fun aPressOnAKey_sendsTheFaceThere_inOneGo() {
        val seats = seats()
        val run = Run(seats)
        run.down(Offset(seats.keep.x - 40, seats.keep.y + 10))
        run.wait(0.08)
        assertEquals(seats.socket, run.hold.at)
        run.up()
        val from = run.now
        run.wait(1.5)
        assertEquals(listOf(false), run.said)
        // A second at the most from letting go.
        assertTrue(run.answers[0].first - from < 1.05)
        assertTrue(run.answers[0].first - from > VoteFaceHold.MOMENT)
        // Never further from the key than it was the frame before, but for the little it goes past.
        run.frames.zipWithNext { a, b -> assertTrue(b.x - a.x < 1) }
    }

    @Test
    fun twoQuickPresses_onDifferentKeys_giveOneAnswer_theLast_andTheFaceTurnsWithoutAJump() {
        val seats = seats()
        val run = Run(seats)
        for ((x, rest) in listOf(seats.keep.x - 50 to 0.16, seats.check.x + 50 to 2.0)) {
            run.down(Offset(x, seats.keep.y))
            run.wait(0.05)
            run.up()
            run.wait(rest)
        }
        assertEquals(listOf(true), run.said)
        run.frames.zipWithNext { a, b -> assertTrue(abs(b.x - a.x) < 24) }
    }

    // MARK: The moment before an answer counts

    @Test
    fun takingHoldOfTheFaceInTheMoment_stopsTheAnswer() {
        val seats = seats()
        val run = Run(seats)
        run.down(Offset(seats.check.x + 50, seats.check.y))
        run.up()
        run.wait(0.75)
        assertTrue(run.hold.sure(CHECK, run.now) > 0.3f)
        run.down(seats.check)
        assertEquals(0f, run.hold.sure(CHECK, run.now))
        run.wait(3.0)
        assertTrue(run.answers.isEmpty())
        run.slide(seats.keep.x, over = 0.4)
        run.up()
        run.wait(1.2)
        assertEquals(listOf(false), run.said)
    }

    /** A ballot is sent once and cannot be moved (PROTOCOL.md section 10). The face gives a little, and stays. */
    @Test
    fun afterTheAnswer_nothingMovesTheFace_andNothingElseIsGiven_PROTOCOL10() {
        val seats = seats()
        val run = Run(seats, end = 120.0)
        run.hold.choose(true)
        run.wait(1.5)
        assertEquals(CHECK, run.hold.counted)
        run.down(seats.check)
        run.slide(seats.keep.x, over = 0.3)
        assertTrue(run.hold.at.x > seats.check.x - 14, "it gives, so that the finger is felt")
        assertTrue(run.hold.at.x < seats.check.x)
        assertEquals(1f, run.hold.lit(CHECK), 0.01f)
        run.up(Offset(-2000f, 0f))
        run.wait(1.0)
        assertEquals(seats.check, run.hold.at)
        // A press on the other key, by name too, and the end of the time.
        run.down(seats.keep)
        run.up()
        run.hold.choose(false)
        run.wait(20.0)
        assertEquals(seats.check, run.hold.at)
        assertEquals(listOf(true), run.said)
    }

    @Test
    fun anAnswerThatNeverArrived_isTakenBack_andCanBeGivenAgain() {
        val seats = seats()
        val run = Run(seats)
        run.hold.choose(true)
        run.wait(1.5)
        run.hold.take(null)
        run.wait(1.0)
        assertEquals(seats.socket, run.hold.at)
        run.hold.choose(false)
        run.wait(1.5)
        assertEquals(listOf(true, false), run.said)
    }

    @Test
    fun anAnswerFromAnotherDevice_takesTheFaceThere_outOfTheHand() {
        val seats = seats()
        val run = Run(seats)
        run.down(seats.socket)
        run.slide(seats.keep.x, over = 0.2)
        run.hold.take(true)
        assertFalse(run.hold.isHeld)
        run.wait(1.5)
        assertEquals(seats.check, run.hold.at)
        assertTrue(run.answers.isEmpty())
    }

    // MARK: Time

    @Test
    fun theTimeRunsOutWithTheFingerDown_andWhatTheFaceIsOverIsTheAnswer() {
        val seats = seats()
        for ((x, wants) in listOf(seats.check.x to listOf(true), seats.socket.x + 4 to emptyList())) {
            val run = Run(seats, end = 103.0)
            run.down(seats.socket)
            run.slide(x, over = 0.5)
            run.wait(4.0)
            assertEquals(wants, run.said)
            // In time for the room to hear it.
            run.answers.firstOrNull()?.let { assertTrue(it.first <= 103 - 0.3) }
            assertFalse(run.hold.isHeld)
        }
    }

    @Test
    fun anAnswerOnItsWayAsTheTimeEnds_isGivenInTime() {
        val run = Run(seats(), end = 100.7)
        run.hold.choose(true)
        run.wait(1.0)
        assertEquals(listOf(true), run.said)
        assertTrue(run.answers[0].first < 100.7)
    }

    @Test
    fun aFaceNobodyMoves_fallsToKeepSolving_answersNothing_andCanBeCaught() {
        val seats = seats()
        val run = Run(seats, end = 120.0)
        run.wait(20 - VoteFaceHold.LAST - 0.1)
        assertEquals(seats.socket, run.hold.at)
        run.wait(3.0)
        assertTrue(run.hold.at.x < seats.socket.x - 4)
        val caught = run.hold.at
        run.down(caught)
        assertEquals(caught, run.hold.at)
        run.slide(seats.check.x, over = 0.4)
        run.up()
        run.wait(1.5)
        assertEquals(listOf(true), run.said)

        val other = Run(seats, end = 120.0)
        other.wait(21.0)
        assertEquals(seats.keep.x, other.hold.at.x, 12f)
        assertTrue(other.answers.isEmpty())
    }

    /** Behind another app no frame is drawn, and the next comes after everything that happened meanwhile. */
    @Test
    fun backFromAnotherApp_theFaceIsWhereItWas_orTheTimeIsOver() {
        val seats = seats()
        val run = Run(seats, end = 130.0)
        run.wait(1.0)
        run.now += 12
        run.wait(0.1)
        assertEquals(seats.socket, run.hold.at)
        run.hold.choose(true)
        run.wait(1.5)
        assertEquals(listOf(true), run.said)

        val late = Run(seats, end = 130.0)
        late.wait(1.0)
        late.now += 60
        late.wait(1.0)
        assertTrue(late.answers.isEmpty())
        late.down(seats.check)
        late.up()
        late.wait(1.0)
        assertTrue(late.answers.isEmpty(), "the vote is over, whatever the screen still has")
    }

    /** The app going to the back takes the touch with it, and no throw is in that. */
    @Test
    fun aTouchTheSystemTakesAway_leavesTheFaceToWhatItIsOver() {
        val seats = seats()
        for ((x, wants) in listOf(seats.check.x to CHECK, seats.socket.x + 5 to SOCKET)) {
            val run = Run(seats)
            run.down(seats.socket)
            run.slide(x, over = 0.3)
            run.hold.cancel()
            assertFalse(run.hold.isHeld)
            assertEquals(wants, run.hold.rest)
        }
        // A press that was no more than that chooses nothing.
        val run = Run(seats)
        run.down(Offset(seats.keep.x - 40, seats.keep.y))
        run.hold.cancel()
        assertEquals(SOCKET, run.hold.rest)
        assertNull(run.hold.pressed)
    }

    // MARK: Nothing else moves

    @Test
    fun whereverTheFaceIs_andWhoeverElseIsWhere_noKeyAndNoSeatChanges() {
        for (box in keyboards) for (count in listOf(2, 3, 6, 12)) {
            val layouts = ElectorBallot.entries.flatMap { ballot ->
                listOf(true, false).map { VoteKeysLayout(VoteSample.voters(count, ballot), box, isLarge = false, showsSides = it) }
            }
            val first = layouts[0]
            for (one in layouts) {
                assertEquals(first.seats, one.seats)
                assertEquals(listOf(first.keep, first.check, first.socket), listOf(one.keep, one.check, one.socket))
            }
            // The face goes along one level, and the socket is inside the keys' height.
            assertEquals(first.seats.keep.y, first.seats.socket.y)
            assertEquals(first.seats.check.y, first.seats.socket.y)
            assertTrue(first.socket.top > first.keep.top)
            assertTrue(first.socket.bottom < first.keep.bottom)
        }
    }

    @Test
    fun nobodyStandsOnTheReadersSeat_norOnAnybody() {
        for (box in keyboards) for ((count, isLarge) in listOf(2 to false, 3 to false, 6 to false, 12 to false, 12 to true)) {
            for (ballot in ElectorBallot.entries) for (sides in listOf(true, false)) {
                val layout = VoteKeysLayout(VoteSample.voters(count, ballot), box, isLarge, sides)
                assertEquals(count - 1, layout.faces.size)
                assertEquals(box.height, layout.keep.bottom, 0.1f)
                val own = listOf(layout.seats.socket, layout.seats.keep, layout.seats.check).map { it to layout.seats.radius * 2 }
                val all = layout.faces.values.map { it.at to it.size }
                all.forEachIndexed { i, (at, size) ->
                    assertTrue(at.x in 0f..box.width && at.y in 0f..box.height)
                    for ((there, wide) in own + all.drop(i + 1)) {
                        assertTrue(hypot(at.x - there.x, at.y - there.y) > (size + wide) / 2 * 0.97f, "$box $count $isLarge $ballot $sides")
                    }
                }
            }
        }
    }

    /** Every target is a finger's size, on the smallest phone and with the most people. */
    @Test
    fun aKeyIsAFingersSize_whoeverIsThere() {
        for (box in keyboards) for (isLarge in listOf(false, true)) {
            val layout = VoteKeysLayout(VoteSample.voters(12), box, isLarge, showsSides = false)
            for (key in listOf(layout.keep, layout.check)) assertTrue(key.width >= 48 && key.height >= 48, "$box $isLarge $key")
        }
    }

    private companion object {
        val SOCKET = VoteFaceHold.Rest.SOCKET
        val KEEP = VoteFaceHold.Rest.KEEP
        val CHECK = VoteFaceHold.Rest.CHECK
    }
}
