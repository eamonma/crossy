// The Studio's routes (PROTOCOL.md section 12c): the list, a puzzle made, opened, saved, put in the trash
// and taken out of it, its versions and its editions. Restoring a version and naming one have no
// caller yet.
//
// A refusal with one of these routes' codes is thrown as `StudioRefusal`; anything else fails as every
// route does (CrossyAPIError). A `404` with no code is how the server answers an account without the
// feature: `CrossyAPIError.invalidResponse(status: 404)`.
//
// Nothing here logs, and no error it throws holds a document, an address in one or a title (INV-S11).
import CrossyStudio
import Foundation

/// The server answered a Studio route with something that is not its answer. It says no more: what did not
/// read may be a maker's puzzle.
public struct StudioAnswerUnreadable: Error, Sendable, Equatable {
    public init() {}
}

/// `GET /studio/puzzles/{id}`.
public enum PuzzleRead: Sendable, Equatable {
    case opened(PuzzleOpened)
    /// It is at the revision that was named.
    case unchanged
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    // MARK: - The maker's puzzles

    /// `GET /studio/puzzles`: most recently saved first, or the trash, most recently deleted first.
    /// `cursor` is the last page's `next`.
    public func studioPuzzles(
        trash: Bool = false, limit: Int? = nil, cursor: String? = nil
    ) async throws -> PuzzleList {
        var query = studioPage(limit, cursor)
        if trash { query.append(URLQueryItem(name: "trash", value: "1")) }
        return try await studio(Endpoint(method: "GET", path: studioPath(), query: query))
    }

    /// `GET /studio/puzzles/{id}`. `known` is the revision this device has, to be told only of another.
    public func openStudioPuzzle(_ id: String, known: Int? = nil) async throws -> PuzzleRead {
        var endpoint = Endpoint(method: "GET", path: studioPath(id))
        if let known { endpoint.headers["If-None-Match"] = revisionTag(known) }
        let trip = try await exchange(endpoint)
        if trip.http.statusCode == 304 { return .unchanged }
        return .opened(try studioAnswer(trip))
    }

    // MARK: - Saving

    /// `PUT /studio/puzzles/{id}` with `If-None-Match: *`: a puzzle the account does not have. The device
    /// mints the id, a UUID. Sending the same again answers the same, so an answer can be lost.
    public func createStudioPuzzle(
        _ id: String, _ document: StudioDocument
    ) async throws -> PuzzleSaved {
        try await put(id, putPuzzleBody(document), ["If-None-Match": "*"])
    }

    /// `PUT /studio/puzzles/{id}` with `If-Match`: a save, from the revision this device last had. When
    /// another landed first it is refused, `revisionMismatch`, and nothing is written. `keepingPrevious`
    /// keeps the copy it replaces, for two that could not be merged.
    public func saveStudioPuzzle(
        _ id: String, _ document: StudioDocument, from revision: Int, keepingPrevious: Bool = false
    ) async throws -> PuzzleSaved {
        try await put(
            id, putPuzzleBody(document, keepingPrevious: keepingPrevious),
            ["If-Match": revisionTag(revision)])
    }

    private func put(
        _ id: String, _ body: JSONValue, _ condition: [String: String]
    ) async throws -> PuzzleSaved {
        try await studio(
            Endpoint(
                method: "PUT", path: studioPath(id), body: Data(body.text.utf8),
                headers: condition))
    }

    /// `DELETE /studio/puzzles/{id}`: to the trash, for 30 days. The same again when it is there.
    public func deleteStudioPuzzle(_ id: String) async throws {
        let trip = try await exchange(Endpoint(method: "DELETE", path: studioPath(id)))
        try refuse(trip)
    }

    /// `POST /studio/puzzles/{id}/undelete`: out of the trash.
    public func undeleteStudioPuzzle(_ id: String) async throws -> PuzzleSaved {
        try await studio(Endpoint(method: "POST", path: studioPath(id, "undelete")))
    }

    // MARK: - Versions and editions

    /// `GET /studio/puzzles/{id}/versions`, newest first.
    public func studioVersions(
        _ id: String, limit: Int? = nil, cursor: String? = nil
    ) async throws -> VersionList {
        try await studio(
            Endpoint(
                method: "GET", path: studioPath(id, "versions"), query: studioPage(limit, cursor)))
    }

    /// `GET /studio/puzzles/{id}/versions/{versionId}`: the puzzle as that version kept it.
    public func openStudioVersion(_ id: String, _ version: String) async throws -> VersionOpened {
        try await studio(Endpoint(method: "GET", path: studioPath(id, "versions", version)))
    }

    /// `GET /studio/puzzles/{id}/editions`, latest first.
    public func studioEditions(_ id: String) async throws -> [Edition] {
        let list: EditionList = try await studio(
            Endpoint(method: "GET", path: studioPath(id, "editions")))
        return list.editions
    }

    /// `POST /studio/puzzles/{id}/editions`: publish what is saved at `revision`. `key` is one UUID for
    /// each press of Publish, and the same one when that press is sent again.
    public func publishStudioPuzzle(
        _ id: String, revision: Int, key: UUID
    ) async throws -> PublishedPuzzle {
        try await studio(
            Endpoint(
                method: "POST", path: studioPath(id, "editions"),
                body: Data(publishBody(revision: revision).text.utf8),
                headers: ["Idempotency-Key": key.uuidString.lowercased()]))
    }

    /// `POST /studio/puzzles/{id}/editions/{number}/withdraw`: no new room can start on it. The same
    /// again when it is withdrawn already. It cannot be undone.
    public func withdrawStudioEdition(_ id: String, number: Int) async throws -> Edition {
        let withdrawn: WithdrawnEdition = try await studio(
            Endpoint(
                method: "POST", path: studioPath(id, "editions", String(number), "withdraw")))
        return withdrawn.edition
    }

    // MARK: - Plumbing

    private func studioPath(_ parts: String...) -> [String] { ["studio", "puzzles"] + parts }

    /// A client builds this from the revision it was given, never from a received `ETag`, which a proxy
    /// may have weakened.
    private func revisionTag(_ revision: Int) -> String { "\"r\(revision)\"" }

    private func studioPage(_ limit: Int?, _ cursor: String?) -> [URLQueryItem] {
        var items: [URLQueryItem] = []
        if let limit { items.append(URLQueryItem(name: "limit", value: String(limit))) }
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        return items
    }

    private func studio<Answer: StudioAnswer>(_ endpoint: Endpoint) async throws -> Answer {
        try studioAnswer(await exchange(endpoint))
    }

    private func studioAnswer<Answer: StudioAnswer>(_ trip: Trip) throws -> Answer {
        try refuse(trip)
        // The app's own JSON: Foundation's would round a number in the document.
        guard let answer = JSONValue(parsing: trip.data).flatMap(Answer.init) else {
            throw StudioAnswerUnreadable()
        }
        return answer
    }

    /// Throws for anything but 2xx.
    private func refuse(_ trip: Trip) throws {
        if (200..<300).contains(trip.http.statusCode) { return }
        if let refusal = JSONValue(parsing: trip.data).flatMap(StudioRefusal.init) { throw refusal }
        _ = try outcome(of: trip)
    }
}
