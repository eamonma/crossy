// The Studio while somebody is in it: the maker's puzzles on this phone and in their account, put together
// from CrossyStudioAccount, and the desk they are worked on. It is made as the Studio is entered. On the way
// out the desk goes at once, and this stays only until what was left is sent, or cannot be for now.

import CrossyStudio
import CrossyStudioAccount
import CrossyStudioDesk
import CrossyUI
import Foundation
import Network
import Observation
import SwiftUI

/// The puzzle that is open. It closes when its page is left for good, and not for a room over it.
@MainActor
protocol OpenInStudio: AnyObject {
    var id: String { get }
    func close()
}

@MainActor @Observable
public final class StudioHome {
    private(set) var kept: [ShownPuzzle] = []
    private(set) var deleted: [ShownPuzzle] = []
    /// Read once at least, so an empty list is known to be empty.
    private(set) var isRead = false
    /// New puzzles go to an account by themselves.
    private(set) var isKeeping = false
    /// The desk and what runs beside it. Nil until a puzzle needs them.
    private(set) var rig: StudioRig?

    @ObservationIgnored let puzzles: MakerPuzzles
    @ObservationIgnored let session: StudioSession
    @ObservationIgnored var current: (any OpenInStudio)?
    /// The pages that are on the stack.
    @ObservationIgnored private var pages: [StudioPage] = []
    /// Nobody is here and nothing is on its way.
    @ObservationIgnored var onOver: () -> Void = {}
    @ObservationIgnored private let ports: StudioPorts
    @ObservationIgnored private let network = NWPathMonitor()
    @ObservationIgnored private var wasOnline = true
    @ObservationIgnored private var ticking: Task<Void, Never>?
    @ObservationIgnored private var ending: Task<Void, Never>?
    /// The list is on screen. Behind an open puzzle it is not read at every letter.
    @ObservationIgnored private var isListShown = true { didSet { if isListShown { read() } } }

    init(_ ports: StudioPorts, _ session: StudioSession) {
        self.ports = ports
        self.session = session
        let database = PuzzleDatabase(
            folder: ports.folder,
            now: { Int(Date().timeIntervalSince1970 * 1000) },
            newId: { UUID().uuidString.lowercased() })
        puzzles = MakerPuzzles(database: database, session: session, portOf: ports.account)
        puzzles.changed.add { [weak self] in self?.read() }
        read()
        network.pathUpdateHandler = { [weak self] path in
            let isOnline = path.status == .satisfied
            Task { @MainActor in self?.online(isOnline) }
        }
        network.start(queue: .main)
    }

    /// The puzzle's page is still there. A puzzle can take a while to come from the account.
    func isOn(_ id: String) -> Bool { pages.contains(.puzzle(id)) }

    /// Everything a puzzle is worked on with. Nil when this build's program does not run.
    func work() -> StudioRig? {
        guard ending == nil else { return nil }
        if rig == nil { rig = StudioRig(files: ports.files()) }
        return rig
    }

    // MARK: In and out

    func comeIn(isInFront: Bool) {
        ending?.cancel()
        ending = nil
        if isInFront { look() }
    }
    func stand(on pages: [StudioPage]) {
        self.pages = pages
        if let open = current, !pages.contains(.puzzle(open.id)) {
            open.close()
            current = nil
        }
        isListShown = pages.last == .puzzles || pages.last == .trash
    }
    /// What is on screen is on the phone when this returns. The web view and the program go, and the rest once
    /// what the account lacks has been sent, or cannot be for now.
    func leave() {
        guard ending == nil else { return }
        pages = []
        current?.close()
        current = nil
        rig = nil
        rest()
        puzzles.leaving()
        ending = Task { [weak self, puzzles, stayAwake = ports.stayAwake] in
            let isDone = stayAwake()
            await puzzles.rest()
            isDone()
            // Somebody came back meanwhile.
            guard !Task.isCancelled else { return }
            puzzles.close()
            self?.network.cancel()
            self?.onOver()
        }
    }

    /// The app is in front, or is not. Leaving puts everything on the phone at once and asks the system for
    /// the seconds it takes to send.
    func phase(_ phase: ScenePhase) {
        guard ending == nil else { return }
        if phase == .active { return look() }
        rest()
        puzzles.leaving()
        guard phase == .background else { return }
        let isDone = ports.stayAwake()
        Task {
            await puzzles.rest()
            isDone()
        }
    }
    /// Look for news now, and go on looking.
    private func look() {
        guard ticking == nil else { return }
        moment(.look)
        ticking = Task { [weak self] in
            // Another app on this phone, or the device beside it, may still be sending what was just
            // changed there. So the first looks come close together.
            var soon = [1, 2, 3]
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(soon.isEmpty ? 10 : soon.removeFirst()))
                if !Task.isCancelled { self?.moment(.tick) }
            }
        }
    }
    private func rest() {
        ticking?.cancel()
        ticking = nil
    }
    private func online(_ isOnline: Bool) {
        defer { wasOnline = isOnline }
        if isOnline, !wasOnline { moment(.online) }
    }
    private func moment(_ moment: Moment) {
        session.moment(moment)
        puzzles.moment(moment)
    }

    // MARK: The list

    private func read() {
        guard isListShown else { return }
        Task {
            let account = session.now.account
            guard let kept = try? await puzzles.list(.kept), let deleted = try? await puzzles.list(.deleted) else { return }
            // One person's list is never another's to see (INV-S10).
            guard session.now.account == account else { return }
            isKeeping = puzzles.isKeeping
            if kept != self.kept { self.kept = kept }
            if deleted != self.deleted { self.deleted = deleted }
            isRead = true
        }
    }

    /// Whoever comes next does not see it for a moment first.
    func forget() {
        (kept, deleted) = ([], [])
        isRead = false
    }

    /// Pulled down. False when an account that should have answered did not.
    func refresh() async -> Bool {
        guard session.now.account != nil else { return true }
        return await puzzles.refresh()
    }

    /// Take the published puzzle back before it is deleted. False: the account could not be asked.
    func withdraw(_ id: String) async -> Bool {
        guard let account = session.now.account else { return false }
        return await puzzles.hearing(ports.account(account)).withdrawLatest(id)
    }

    func publishing(for page: OpenPuzzle) -> OpenPublishing { OpenPublishing(page, portOf: ports.account) }

    /// A new puzzle from a document's text. Its id.
    public func create(_ text: String) async throws -> String {
        guard let document = Self.document(text) else { throw NotADocument() }
        return try await puzzles.create(document)
    }
    struct NotADocument: Error {}

    /// A document the desk wrote.
    static func document(_ text: String) -> StudioDocument? {
        JSONValue(parsing: Data(text.utf8)).flatMap { try? StudioDocument.open($0) }
    }
}

// MARK: - Where a puzzle was left

/// The cursor and the step, kept on this phone and never sent.
struct StudioSpot: Codable {
    var cursor = 0
    var dir = StudioDir.across
    var step = "fill"

    private static func key(_ id: String) -> String { "studio.place.\(id)" }
    static func read(_ id: String) -> StudioSpot? {
        UserDefaults.standard.data(forKey: key(id)).flatMap { try? JSONDecoder().decode(StudioSpot.self, from: $0) }
    }
    /// Where a puzzle was left, or for one that was never left, the step it opens on.
    static func read(_ id: String, opensOn step: String) -> StudioSpot { read(id) ?? StudioSpot(step: step) }
    static func forget(_ id: String) { UserDefaults.standard.removeObject(forKey: key(id)) }
    func keep(_ id: String) { UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: Self.key(id)) }
}
