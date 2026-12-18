// The titles' words (design/post-game/ENDGAME.md section 5.9). The title table and its rules live in
// :store (crossy.store.endgame.TitleWords); this binds each key to its generated Copy accessor, so a
// renamed argument in copy/endgame.yaml fails compilation here.
//
// The keys below are wire data, not wording: each is a key the server may send, without the
// `endgame.title.` prefix (vectors/endgame/titles/keys.json). EndgameTitleCopyTests holds this
// binding to the table key for key, and the copy ratchet names them as data.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.store.endgame.SpanUnit
import crossy.store.endgame.TitleCatalog
import crossy.ui.copy.Copy
import crossy.ui.copy.Copy.endgame.title as T

/** The titles, said through the copy catalog. */
object EndgameTitleCatalog : TitleCatalog {
    override fun format(key: String, args: Map<String, Any>): String? {
        fun s(name: String) = args.getValue(name) as String
        fun n(name: String) = args.getValue(name) as Int
        return when (key) {
            "sprinter.name" -> T.sprinter.name
            "sprinter.line" -> T.sprinter.line(count = n("count"), amount = s("amount"), span = s("span"))
            "headliner.name" -> T.headliner.name
            "headliner.line" -> T.headliner.line(count = n("count"), amount = s("amount"), clue = s("clue"), span = s("span"))
            "iceBreaker.name" -> T.iceBreaker.name
            "iceBreaker.line" -> T.iceBreaker.line(clue = s("clue"), span = s("span"))
            "canOpener.name" -> T.canOpener.name
            "canOpener.line" -> T.canOpener.line(clue = s("clue"), span = s("span"), count = n("count"), amount = s("amount"))
            "saboteur.name" -> T.saboteur.name
            "saboteur.line" -> T.saboteur.line(count = n("count"), amount = s("amount"), span = s("span"))
            "proofreader.name" -> T.proofreader.name
            "proofreader.line" -> T.proofreader.line(count = n("count"), amount = s("amount"))
            "referee.name" -> T.referee.name
            "referee.line" -> T.referee.line(time = s("time"), count = n("count"), amount = s("amount"))
            "houseSitter.name" -> T.houseSitter.name
            "houseSitter.line" -> T.houseSitter.line(count = n("count"), amount = s("amount"))
            "bloodhound.name" -> T.bloodhound.name
            "bloodhound.line" -> T.bloodhound.line(count = n("count"), amount = s("amount"), span = s("span"))
            "closer.name" -> T.closer.name
            "closer.line" -> T.closer.line(clue = s("clue"), span = s("span"))
            "safecracker.name" -> T.safecracker.name
            "safecracker.line" -> T.safecracker.line(count = n("count"), amount = s("amount"), clue = s("clue"))
            "cavalry.name" -> T.cavalry.name
            "cavalry.line" -> T.cavalry.line(time = s("time"), count = n("count"), amount = s("amount"))
            "seesaw.name" -> T.seesaw.name
            "seesaw.line" -> T.seesaw.line(count = n("count"), amount = s("amount"), clue = s("clue"))
            "seesaw.lineEvery" -> T.seesaw.lineEvery(clue = s("clue"))
            "pillowFight.name" -> T.pillowFight.name
            "pillowFight.line" -> T.pillowFight.line(count = n("count"), amount = s("amount"), clue = s("clue"))
            "jinx.name" -> T.jinx.name
            "jinx.line" -> T.jinx.line(clue = s("clue"))
            "potluck.name" -> T.potluck.name
            "potluck.line" -> T.potluck.line(count = n("count"), amount = s("amount"), clue = s("clue"))
            "potluck.lineOneEach" -> T.potluck.lineOneEach(clue = s("clue"))
            "hinge.name" -> T.hinge.name
            "hinge.line" -> T.hinge.line(clue = s("clue"), other = s("other"))
            "dominoes.name" -> T.dominoes.name
            "dominoes.line" -> T.dominoes.line(count = n("count"), amount = s("amount"), span = s("span"))
            "allHands.name" -> T.allHands.name
            "allHands.line" -> T.allHands.line(clue = s("clue"))
            "hunt.name" -> T.hunt.name
            "hunt.line" -> T.hunt.line(count = n("count"), amount = s("amount"), span = s("span"))
            "secondWind.name" -> T.secondWind.name
            "secondWind.line" -> T.secondWind.line(span = s("span"))
            "secondWind.lineSolo" -> T.secondWind.lineSolo(span = s("span"))
            "slowCooker.name" -> T.slowCooker.name
            "slowCooker.line" -> T.slowCooker.line(count = n("count"), amount = s("amount"), span = s("span"))
            "slowCooker.lineSolo" -> T.slowCooker.lineSolo(count = n("count"), amount = s("amount"), span = s("span"))
            "blitz.name" -> T.blitz.name
            "blitz.line" -> T.blitz.line(squares = n("squares"), span = s("span"))
            "rushHour.name" -> T.rushHour.name
            "rushHour.line" -> T.rushHour.line(squares = n("squares"), count = n("count"), amount = s("amount"))
            "wave.name" -> T.wave.name
            "wave.line" -> T.wave.line(count = n("count"), amount = s("amount"), span = s("span"))
            "slowBurn.name" -> T.slowBurn.name
            "slowBurn.line" -> T.slowBurn.line(span = s("span"))
            "fullHouse.name" -> T.fullHouse.name
            "fullHouse.line" -> T.fullHouse.line(count = n("count"), amount = s("amount"))
            "veto.name" -> T.veto.name
            "veto.line" -> T.veto.line(time = s("time"))
            else -> null
        }
    }

    /** The select codes of `endgame.numeral`, d0 to d9: wire data, not wording. */
    private val DIGITS = listOf("d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9")

    override fun digit(n: Int): String = Copy.endgame.numeral(DIGITS[n])

    override fun span(unit: SpanUnit, count: Int, amount: String): String {
        val d = Copy.endgame.reveal.duration
        return when (unit) {
            SpanUnit.UNDER_SECOND -> d.underSecond
            SpanUnit.SECOND -> d.second(count = count, amount = amount)
            SpanUnit.MINUTE -> d.minute(count = count, amount = amount)
            SpanUnit.HOUR -> d.hour(count = count, amount = amount)
            SpanUnit.DAY -> d.day(count = count, amount = amount)
        }
    }

    override fun moment(span: String): String = Copy.endgame.reveal.moment(span = span)

    override fun clueName(clue: ClueRef): String = Copy.solve.clueName(number = clue.number, direction = directionWire(clue.direction))

    override fun closing(solo: Boolean): String =
        if (solo) Copy.endgame.reveal.closing.solo else Copy.endgame.reveal.closing.room
}
