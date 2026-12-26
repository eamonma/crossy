// A list read a page at a time, newest first (PROTOCOL.md section 12): what Rooms and Puzzles each hold
// behind their cards. It reads through a closure handed to each call, so it knows no network, and it is
// where the rules both lists share are tested:
//
//   - reading again never blanks what is on screen, and replaces the rows at once, as far down as they
//     had been read, so a person partway down stays there
//   - a failed read keeps the rows and says so (`failure`), until a read lands
//   - the latest reading wins: one it overtook, or one its screen abandoned, changes nothing

import Observation

@MainActor
@Observable
final class PagedList<Row: Identifiable & Sendable> where Row.ID: Sendable {
    struct Page: Sendable {
        let rows: [Row]
        /// The cursor for the next page; nil when this one ended the list.
        let nextBefore: String?
    }
    typealias Read = (_ before: String?) async -> Result<Page, ArrivalFailure>

    private(set) var rows: [Row] = []
    /// The first reading has been answered, one way or the other.
    private(set) var loaded = false
    /// Why the last reading failed; nil once one lands.
    private(set) var failure: ArrivalFailure?
    /// The cursor for more, nil at the end of the list.
    private(set) var nextBefore: String?

    @ObservationIgnored private var reading = 0
    @ObservationIgnored private var loadingMore = false

    func has(_ id: Row.ID) -> Bool { rows.contains { $0.id == id } }

    /// Read the list again from the top, as far down as it had been read, and on to `id` where one is
    /// looked for. True when the rows are now the server's: then `has(id)` is the answer about `id`.
    @discardableResult
    func reload(reaching id: Row.ID? = nil, _ read: Read) async -> Bool {
        reading += 1
        let mine = reading
        let had = rows.count
        var fresh: [Row] = []
        var cursor: String?
        repeat {
            let answer = await read(cursor)
            guard mine == reading, !Task.isCancelled else { return false }
            switch answer {
            case .success(let page):
                fresh += page.rows
                // An empty page ends the list (section 12).
                cursor = page.rows.isEmpty ? nil : page.nextBefore
            case .failure(let why):
                failure = why
                loaded = true
                return false
            }
        } while cursor != nil && (fresh.count < had || (id != nil && !fresh.contains { $0.id == id }))
        rows = fresh
        nextBefore = cursor
        failure = nil
        loaded = true
        return true
    }

    /// The next page, under the ones already shown. A failure leaves the cursor to be asked again.
    func loadMore(_ read: Read) async {
        guard let cursor = nextBefore, !loadingMore else { return }
        loadingMore = true
        defer { loadingMore = false }
        let mine = reading
        guard case .success(let page) = await read(cursor), mine == reading else { return }
        rows += page.rows
        nextBefore = page.rows.isEmpty ? nil : page.nextBefore
    }
}

/// Whether the app has just come back in front, told each phase of its scene. A glance at Control Centre
/// is not going away.
struct ReturnToFront {
    enum Phase { case front, glance, behind }
    private var wasBehind = false

    mutating func isBack(_ phase: Phase) -> Bool {
        switch phase {
        case .behind:
            wasBehind = true
            return false
        case .glance: return false
        case .front:
            defer { wasBehind = false }
            return wasBehind
        }
    }
}
