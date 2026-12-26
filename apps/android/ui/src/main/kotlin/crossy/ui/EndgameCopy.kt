// The endgame's words and people (design/post-game/ENDGAME.md section 6). The sentence table and its
// rules live in :store (crossy.store.endgame.PickSentences); this binds each key to its generated
// Copy accessor, so a renamed argument in copy/endgame.yaml fails compilation here, and resolves a
// person to a name and an identity colour the way the room bar does.
//
// The keys below are wire data, not wording: each is a key the picker may send, without the
// `endgame.pick.` prefix (vectors/endgame/sentence-keys.json). EndgameSentenceCopyTests holds this
// binding to the table key for key, and the copy ratchet names them as data.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.store.endgame.SentenceCatalog
import crossy.ui.copy.Copy
import crossy.ui.copy.Copy.endgame.pick as P

/** The endgame's sentences, said through the copy catalog. */
object EndgameSentenceCatalog : SentenceCatalog {
    override fun format(key: String, args: Map<String, Any>): String? {
        fun s(name: String) = args.getValue(name) as String
        fun n(name: String) = args.getValue(name) as Int
        return when (key) {
            "opening.square" -> P.opening.square(user = s("user"), clue = s("clue"))
            "opening.word" -> P.opening.word(clue = s("clue"), time = s("time"))
            "silence.gap" -> P.silence.gap(span = s("span"))
            "silence.next" -> P.silence.next(user = s("user"), clue = s("clue"))
            "silence.nextFollowed" ->
                P.silence.nextFollowed(user = s("user"), clue = s("clue"), count = n("count"), window = s("window"))
            "silence.erased" -> P.silence.erased(user = s("user"), clue = s("clue"))
            "silence.erasedFollowed" ->
                P.silence.erasedFollowed(user = s("user"), clue = s("clue"), count = n("count"), window = s("window"))
            "noPlacement.gap" -> P.noPlacement.gap(span = s("span"), count = n("count"))
            "noPlacement.next" -> P.noPlacement.next(user = s("user"), clue = s("clue"))
            "noPlacement.nextFollowed" ->
                P.noPlacement.nextFollowed(user = s("user"), clue = s("clue"), count = n("count"), window = s("window"))
            "wrongLetter.stood" -> P.wrongLetter.stood(clue = s("clue"), span = s("span"))
            "wrongLetter.passedReplaced" -> P.wrongLetter.passedReplaced(count = n("count"), user = s("user"))
            "wrongLetter.passedErased" -> P.wrongLetter.passedErased(count = n("count"), user = s("user"))
            "wrongLetter.replaced" -> P.wrongLetter.replaced(user = s("user"))
            "wrongLetter.erased" -> P.wrongLetter.erased(user = s("user"))
            "wrongLetter.passedReplacedPlain" -> P.wrongLetter.passedReplacedPlain(count = n("count"))
            "wrongLetter.passedErasedPlain" -> P.wrongLetter.passedErasedPlain(count = n("count"))
            "wrongLetter.replacedPlain" -> P.wrongLetter.replacedPlain
            "wrongLetter.erasedPlain" -> P.wrongLetter.erasedPlain
            "wrongLetter.finished" -> P.wrongLetter.finished(count = n("count"), window = s("window"))
            "writtenOver.squares" -> P.writtenOver.squares(user = s("user"), count = n("count"))
            "writtenOver.squaresOf" -> P.writtenOver.squaresOf(user = s("user"), count = n("count"), owner = s("owner"))
            "writtenOver.rightAgain" -> P.writtenOver.rightAgain(count = n("count"), span = s("span"))
            "writtenOver.wrongFor" -> P.writtenOver.wrongFor(count = n("count"), span = s("span"))
            "traded" -> P.traded(first = s("first"), second = s("second"), count = n("count"), clue = s("clue"))
            "run.placed" -> P.run.placed(user = s("user"), count = n("count"), span = s("span"))
            "run.finished" -> P.run.finished(count = n("count"))
            "check.called" -> P.check.called(user = s("user"), time = s("time"))
            "check.tally" -> P.check.tally(approvals = n("approvals"), electorate = n("electorate"))
            "check.plain" -> P.check.plain(time = s("time"))
            "check.marked" -> P.check.marked(count = n("count"), span = s("span"))
            "vote.failed" -> P.vote.failed
            "vote.cancelled" -> P.vote.cancelled
            "sittingBreak.stopped" -> P.sittingBreak.stopped(span = s("span"))
            "sittingBreak.first" -> P.sittingBreak.first(user = s("user"), sitting = n("sitting"))
            "sittingBreak.firstFollowed" ->
                P.sittingBreak.firstFollowed(user = s("user"), sitting = n("sitting"), count = n("count"), window = s("window"))
            "finish.two" -> P.finish.two(user = s("user"), time = s("time"), first = s("first"), second = s("second"))
            "finish.one" -> P.finish.one(user = s("user"), time = s("time"), clue = s("clue"))
            "finish.plain" -> P.finish.plain(user = s("user"), clue = s("clue"), time = s("time"))
            "quiet.gap" -> P.quiet.gap(span = s("span"))
            "quiet.typed" -> P.quiet.typed(count = n("count"), span = s("span"))
            "quiet.next" -> P.quiet.next(user = s("user"), clue = s("clue"))
            "quiet.nextFollowed" -> P.quiet.nextFollowed(user = s("user"), count = n("count"), window = s("window"))
            "quiet.beatTyped" -> P.quiet.beatTyped(span = s("span"))
            "surge.squares" -> P.surge.squares(count = n("count"), span = s("span"))
            "surge.everyone" -> P.surge.everyone(count = n("count"))
            "surge.pair" -> P.surge.pair(first = s("first"), second = s("second"))
            "surge.more" -> P.surge.more(first = s("first"), second = s("second"), count = n("count"))
            "manyHands.all" -> P.manyHands.all(clue = s("clue"), count = n("count"), span = s("span"))
            "manyHands.both" -> P.manyHands.both(clue = s("clue"), span = s("span"))
            "wiped.squares" -> P.wiped.squares(user = s("user"), count = n("count"))
            "wiped.squaresOf" -> P.wiped.squaresOf(user = s("user"), count = n("count"), owner = s("owner"))
            "wiped.back" -> P.wiped.back(span = s("span"))
            "wiped.beat" -> P.wiped.beat(user = s("user"), count = n("count"), span = s("span"))
            "check.markedSquares" -> P.check.markedSquares(count = n("count"))
            "check.rightLater" -> P.check.rightLater(count = n("count"), span = s("span"))
            "check.calledIt" -> P.check.calledIt(user = s("user"))
            "vote.down" -> P.vote.down
            "vote.off" -> P.vote.off
            "sittingBreak.back" -> P.sittingBreak.back(span = s("span"))
            "sittingBreak.typedFirst" -> P.sittingBreak.typedFirst(user = s("user"))
            "finish.beat" -> P.finish.beat(user = s("user"))
            "finish.fullWrong" -> P.finish.fullWrong(time = s("time"), count = n("count"))
            "finish.lastAfter" -> P.finish.lastAfter(user = s("user"), span = s("span"))
            "finish.twoHands" -> P.finish.twoHands(first = s("first"), second = s("second"), time = s("time"))
            "everyoneIn.all" -> P.everyoneIn.all(count = n("count"))
            "everyoneIn.late" -> P.everyoneIn.late(user = s("user"), time = s("time"))
            "halfway.time" -> P.halfway.time(time = s("time"))
            "longOne.squares" -> P.longOne.squares(clue = s("clue"), count = n("count"))
            "twoAtOnce.words" -> P.twoAtOnce.words(first = s("first"), second = s("second"))
            "toGo.squares" -> P.toGo.squares(count = n("count"))
            else -> null
        }
    }

    override fun join(before: String, after: String): String = Copy.endgame.sentenceJoin(before = before, after = after)

    override fun clueName(clue: ClueRef): String = Copy.solve.clueName(number = clue.number, direction = directionWire(clue.direction))

    override val unknownPerson: String get() = Copy.common.someone
}

/** The wire's spelling of an axis, the select code the clue accessors take. */
internal fun directionWire(direction: Direction): String = if (direction == Direction.ACROSS) "across" else "down"

/** One person of the room, as the endgame draws them: a name and a wire colour. */
data class EndgamePerson(val userId: String, val name: String, val wireColor: String)

/** The room's people on a ground: names for sentences, identity colours for squares, chips and dots,
 *  resolved the way the room bar resolves a dot (the wire colour's slot, else the identity hash).
 *  [isPlain] draws no one's colour: everyone in the ground's number ink, the neutral someone unknown
 *  gets, the quiet phone's page while the TV says the names (ENDGAME.md rulings 50 and 52). */
class EndgamePeople(
    private val roster: List<EndgamePerson>,
    private val ground: GridGround,
    val isPlain: Boolean = false,
) {
    private val byId = roster.associateBy { it.userId }

    /** The same people with no one's colour; every name kept. */
    fun plain(): EndgamePeople = EndgamePeople(roster, ground, isPlain = true)

    fun nameOf(userId: String): String? = byId[userId]?.name

    fun colorOf(userId: String?): RGBColor {
        if (userId == null || isPlain) return ground.tokens.number
        val identity = byId[userId]?.let { IdentityRoster.colorForWireColor(it.wireColor) } ?: IdentityRoster.color(userId)
        return ground.rosterColor(identity)
    }

    /** A person's colour as the kiln fires it (ENDGAME.md 5.9): the gold player's toward umber, so its satin never
     *  reads as the house gold. */
    fun glazeOf(userId: String?): RGBColor {
        val c = colorOf(userId)
        if (userId == null || isPlain) return c
        val identity = byId[userId]?.let { IdentityRoster.colorForWireColor(it.wireColor) } ?: IdentityRoster.color(userId)
        return crossy.design.Glazes.amberGuard(identity, c)
    }
}
