// A crew's solved puzzles as pages of them arrive and the first is read again, and who may do what on a
// crew's page. The twins of apps/web/src/crews/together.ts and questions.ts. Pure.

import CrossyCrews
import CrossyProtocol

extension CrewGames {
    /// The newest page over what is already listed. Whatever the page holds is as the server says it now;
    /// what lies past the page's last puzzle was read by Show older puzzles and stays.
    func readAgain(over listed: CrewGames) -> CrewGames {
        guard nextBefore != nil, let last = games.last,
            let end = WireTime.milliseconds(last.completedAt)
        else { return self }
        let here = Set(games.map(\.face.gameId))
        let older = listed.games.filter { game in
            guard !here.contains(game.face.gameId), let at = WireTime.milliseconds(game.completedAt)
            else { return false }
            return at <= end
        }
        return older.isEmpty ? self : CrewGames(games: games + older, nextBefore: listed.nextBefore)
    }

    /// Without these games.
    func without(_ gone: Set<String>) -> CrewGames {
        CrewGames(games: games.filter { !gone.contains($0.face.gameId) }, nextBefore: nextBefore)
    }

    /// An older page under what is listed.
    func with(older: CrewGames) -> CrewGames {
        let there = Set(games.map(\.face.gameId))
        return CrewGames(
            games: games + older.games.filter { !there.contains($0.face.gameId) },
            nextBefore: older.nextBefore)
    }
}

extension Crew {
    /// Whoever has been in longest removes people, and never themselves.
    func canRemove(_ person: CrewPerson, as you: String) -> Bool {
        !person.asked && person.userId != you && canRemove == you
    }

    /// A question is taken back by whoever asked, or by whoever has been in longest.
    func canTakeBack(_ person: CrewPerson, as you: String) -> Bool {
        person.asked && (canRemove == you || self.you.asked.contains(person.userId))
    }

    /// Who can remove people once `leaver` has left, or nil when that leaves nobody in the crew.
    func successor(of leaver: String) -> String? {
        longestIn(
            people.filter { $0.userId != leaver }
                .map { ChairTimes(userId: $0.userId, joinedAt: $0.joinedAt) })
    }
}
