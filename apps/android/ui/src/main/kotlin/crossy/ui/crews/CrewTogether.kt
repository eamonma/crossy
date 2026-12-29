// A crew's solved puzzles as pages of them arrive and the first is read again, and who may do what on a
// crew's page. The twins of apps/web/src/crews/together.ts and questions.ts. Pure.

package crossy.ui.crews

import crossy.crews.ChairTimes
import crossy.crews.longestIn
import crossy.protocol.Crew
import crossy.protocol.CrewGames
import crossy.protocol.CrewPerson
import crossy.protocol.WireTime

/** The newest page over what is already listed. Whatever the page holds is as the server says it now; what
 *  lies past the page's last puzzle was read by Show older puzzles and stays. */
internal fun CrewGames.readAgainOver(listed: CrewGames): CrewGames {
    val end = games.lastOrNull()?.completedAt?.let(WireTime::milliseconds)
    if (nextBefore == null || end == null) return this
    val here = games.map { it.face.gameId }.toSet()
    val older = listed.games.filter { game ->
        val at = WireTime.milliseconds(game.completedAt)
        game.face.gameId !in here && at != null && at <= end
    }
    return if (older.isEmpty()) this else CrewGames(games + older, listed.nextBefore)
}

/** Without these games. */
internal fun CrewGames.without(gone: Set<String>): CrewGames = copy(games = games.filter { it.face.gameId !in gone })

/** An older page under what is listed. */
internal fun CrewGames.withOlder(older: CrewGames): CrewGames {
    val there = games.map { it.face.gameId }.toSet()
    return CrewGames(games + older.games.filter { it.face.gameId !in there }, older.nextBefore)
}

/** Whoever has been in longest removes people, and never themselves. */
internal fun Crew.canRemove(person: CrewPerson, you: String): Boolean =
    !person.asked && person.userId != you && canRemove == you

/** A question is taken back by whoever asked, or by whoever has been in longest. */
internal fun Crew.canTakeBack(person: CrewPerson, you: String): Boolean =
    person.asked && (canRemove == you || person.userId in this.you.asked)

/** Who can remove people once [leaver] has left, or null when that leaves nobody in the crew. */
internal fun Crew.successor(leaver: String): String? =
    longestIn(people.filter { it.userId != leaver }.map { ChairTimes(it.userId, it.joinedAt) })
