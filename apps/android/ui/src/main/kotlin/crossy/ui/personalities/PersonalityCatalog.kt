// The personalities' words (design/post-game/PERSONALITIES.md). The table and its rules live in :store
// (crossy.store.endgame.PersonalityWords); this binds each key to its generated Copy accessor, so a renamed
// argument in copy/personality.yaml fails compilation here. The keys are wire data, not wording
// (vectors/endgame/personalities/keys.json); values are written out as the titles' are.

package crossy.ui.personalities

import crossy.store.endgame.TitleCatalog
import crossy.ui.EndgameTitleCatalog
import crossy.ui.copy.Copy.personality as P

object PersonalityCatalog : TitleCatalog by EndgameTitleCatalog {
    override fun format(key: String, args: Map<String, Any>): String? {
        fun s(name: String) = args.getValue(name) as String
        fun n(name: String) = args.getValue(name) as Int
        return when (key) {
            "steadyHand.name" -> P.steadyHand.name
            "steadyHand.line" -> P.steadyHand.line(count = n("count"), amount = s("amount"))
            "regular.name" -> P.regular.name
            "regular.line" -> P.regular.line(count = n("count"), amount = s("amount"))
            "regular.lineBoth" -> P.regular.lineBoth
            "cameo.name" -> P.cameo.name
            "cameo.line" -> P.cameo.line(count = n("count"), amount = s("amount"), clue = s("clue"))
            "metronome.name" -> P.metronome.name
            "metronome.line" -> P.metronome.line(count = n("count"), amount = s("amount"))
            "homebody.name" -> P.homebody.name
            "homebody.line" -> P.homebody.line(part = n("part"), count = n("count"))
            "homebody.lineAll" -> P.homebody.lineAll(count = n("count"))
            "workhorse.name" -> P.workhorse.name
            "workhorse.line" -> P.workhorse.line(count = n("count"), amount = s("amount"))
            "lateBloomer.name" -> P.lateBloomer.name
            "lateBloomer.line" -> P.lateBloomer.line(part = n("part"), count = n("count"))
            "lateBloomer.lineAll" -> P.lateBloomer.lineAll(count = n("count"))
            "earlyBird.name" -> P.earlyBird.name
            "earlyBird.line" -> P.earlyBird.line(part = n("part"), count = n("count"))
            "earlyBird.lineAll" -> P.earlyBird.lineAll(count = n("count"))
            "openingAct.name" -> P.openingAct.name
            "openingAct.line" -> P.openingAct.line(count = n("count"), amount = s("amount"))
            "wanderer.name" -> P.wanderer.name
            "wanderer.line" -> P.wanderer.line(part = n("part"), count = n("count"))
            "wanderer.lineAll" -> P.wanderer.lineAll
            "meddler.name" -> P.meddler.name
            "meddler.line" -> P.meddler.line(count = n("count"), amount = s("amount"))
            "topBilling.name" -> P.topBilling.name
            "topBilling.line" -> P.topBilling.line(count = n("count"), amount = s("amount"))
            "scribbler.name" -> P.scribbler.name
            "scribbler.line" -> P.scribbler.line(count = n("count"), amount = s("amount"))
            "allRounder.name" -> P.allRounder.name
            "allRounder.line" -> P.allRounder.line(count = n("count"), amount = s("amount"))
            else -> null
        }
    }
}
