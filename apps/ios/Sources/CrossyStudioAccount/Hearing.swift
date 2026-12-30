// Publishing that tells the list of puzzles what came of it. The account's list is asked for only now and
// then, and a puzzle published a moment ago is not to be deleted as one nobody can solve. The twin of
// apps/web/src/studio/account/hearing.ts.
import CrossyStudio
import Foundation

private struct Hearing: PublishingPort {
    let port: any PublishingPort
    let puzzles: MakerPuzzles

    private func heard(_ id: String, _ latest: PublishedEdition?) {
        puzzles.publishedNow(id, latest.map { $0.withdrawnAt == nil } ?? false)
    }

    func publish(
        _ id: String, revision: Int, key: UUID
    ) async -> Result<PublishAnswer, NoAnswer> {
        let answer = await port.publish(id, revision: revision, key: key)
        if case .success(.published(let edition, _)) = answer { heard(id, edition) }
        return answer
    }
    func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer> {
        let answer = await port.editions(id)
        if case .success(.listed(let editions)) = answer { heard(id, editions.first) }
        return answer
    }
    func withdraw(_ id: String, number: Int) async -> Result<WithdrawAnswer, NoAnswer> {
        let answer = await port.withdraw(id, number: number)
        if case .success(.withdrawn(let edition)) = answer { heard(id, edition) }
        return answer
    }
    func published(_ id: String, revision: Int) async -> Result<StudioDocument?, NoAnswer> {
        await port.published(id, revision: revision)
    }
    func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer> {
        await port.startRoom(puzzleId)
    }
    func room(_ puzzleId: String) async -> Result<Room?, NoAnswer> { await port.room(puzzleId) }
}

extension MakerPuzzles {
    /// The same publishing, heard by this list. `OpenPublishing` does this itself. It is for what asks a
    /// port directly, as taking a puzzle back before it is deleted does.
    public func hearing(_ port: any PublishingPort) -> any PublishingPort {
        Hearing(port: port, puzzles: self)
    }
}
