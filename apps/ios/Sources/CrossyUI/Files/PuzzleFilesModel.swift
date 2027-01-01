// Puzzle files on their way into somebody's puzzles, from Open a file or from another app. Each is read and kept,
// then sent, one after another, and one that fails never stops the next. With nobody signed in they wait, and so
// does one the network failed. What happens to the app in between costs no file (PuzzleFileShelf).

import CrossyProtocol
import Foundation
import Observation

public protocol PuzzleFilesPort: Sendable {
    /// `POST /puzzles`.
    func add(_ body: Data) async -> Result<PuzzleView, FileRefusal>
}

@MainActor
@Observable
public final class PuzzleFilesModel {
    /// One file, from the press on it to what became of it.
    private struct Opened: Identifiable {
        enum Stage {
            case reading
            /// Kept, and on its way to the server or waiting for somebody to sign in.
            case waiting(KeptPuzzleFile)
            case added(PuzzleView)
            case refused(FileRefusal)
            /// Not added, and nothing wrong with the file. It is kept, to be sent again.
            case failed(FileRefusal, KeptPuzzleFile)
        }

        let id: UUID
        let name: String
        var stage: Stage

        var kept: KeptPuzzleFile? {
            switch stage {
            case .waiting(let kept), .failed(_, let kept): return kept
            case .reading, .added, .refused: return nil
            }
        }
        var isOnItsWay: Bool {
            switch stage {
            case .reading, .waiting: return true
            case .added, .refused, .failed: return false
            }
        }
        /// What to send, of one that is on its way.
        var next: KeptPuzzleFile? {
            if case .waiting(let kept) = stage { return kept }
            return nil
        }
        /// Nil while it is on its way.
        var outcome: Result<PuzzleView, FileRefusal>? {
            switch stage {
            case .reading, .waiting: return nil
            case .added(let view): return .success(view)
            case .refused(let why), .failed(let why, _): return .failure(why)
            }
        }
    }

    struct Adding: Equatable {
        let number: Int
        let count: Int
    }

    private var files: [Opened]
    /// Nil until it is known.
    private var isSignedIn: Bool?
    private var userId: String?

    /// Called once the last of the files opened together has been answered: by the window that opened the last of
    /// them, where an iPad has several.
    @ObservationIgnored public var onSettled: ((FileNews) -> Void)?
    @ObservationIgnored private var isSettled = true
    @ObservationIgnored private var reads: [UUID: Task<Void, Never>] = [:]
    @ObservationIgnored private var sending: Task<Void, Never>?
    @ObservationIgnored private let port: any PuzzleFilesPort
    @ObservationIgnored private let read: @Sendable (URL) async -> Result<PuzzleFile, FileRefusal>
    @ObservationIgnored private let shelf: PuzzleFileShelf
    @ObservationIgnored private let stayAwake: () -> () -> Void

    /// `stayAwake` keeps the app running behind another until what it answers is called.
    public init(
        port: any PuzzleFilesPort, read: @escaping @Sendable (URL) async -> Result<PuzzleFile, FileRefusal>,
        shelf: PuzzleFileShelf = PuzzleFileShelf(), stayAwake: @escaping () -> () -> Void = { {} }
    ) {
        self.port = port
        self.read = read
        self.shelf = shelf
        self.stayAwake = stayAwake
        files = shelf.all().map { Opened(id: $0.id, name: $0.file.name, stage: .waiting($0)) }
        isSettled = files.isEmpty
    }

    // MARK: - What the screens read

    private var isBusy: Bool { files.contains(where: \.isOnItsWay) }

    /// Which file is being added, of how many. Nil when none is.
    var adding: Adding? {
        guard isSignedIn == true, isBusy else { return nil }
        return Adding(number: files.count { !$0.isOnItsWay } + 1, count: files.count)
    }

    /// The names of the files that wait for somebody to sign in.
    public var waiting: [String] { isSignedIn == false ? files.filter(\.isOnItsWay).map(\.name) : [] }

    /// What has to be read, since the page does not show it.
    var news: FileNews? {
        guard !isBusy, let news = told, !news.lines.isEmpty else { return nil }
        return news
    }

    private var told: FileNews? {
        let outcomes = files.compactMap { one in one.outcome.map { (one.name, $0) } }
        return outcomes.isEmpty ? nil : FileNews(outcomes)
    }

    // MARK: - What somebody does

    public func open(_ urls: [URL], onSettled: @escaping (FileNews) -> Void) {
        self.onSettled = onSettled
        startOver()
        for url in urls {
            let one = Opened(id: UUID(), name: url.lastPathComponent, stage: .reading)
            files.append(one)
            // All at once, so that one that has to be fetched first holds up none of the others.
            reads[one.id] = Task { [userId] in await take(url, as: one.id, for: userId) }
        }
    }

    /// The phone's file chooser gave nothing but an error.
    func couldNotChoose() {
        startOver()
        files.append(Opened(id: UUID(), name: "", stage: .refused(.unreadable)))
        goOn()
    }

    /// Those already added stay added.
    func stop() {
        sending?.cancel()
        sending = nil
        for one in files where one.isOnItsWay { letGo(of: one) }
        goOn()
    }

    func tryAgain() {
        sendFailedAgain()
        goOn()
    }

    /// What was said has been read.
    func close() {
        for one in files where !one.isOnItsWay { letGo(of: one) }
    }

    /// Who is signed in. Files opened by one person never go into another's puzzles.
    public func account(isSignedIn: Bool, userId: String?) {
        guard isSignedIn != self.isSignedIn || userId != self.userId else { return }
        self.isSignedIn = isSignedIn
        self.userId = userId
        sendFailedAgain()
        if isSignedIn {
            for one in files { claim(one) }
        } else {
            sending?.cancel()
            sending = nil
            // What was said of them was said to whoever has gone.
            for one in files where one.outcome != nil { letGo(of: one) }
        }
        goOn()
    }

    // MARK: - On their way

    private func take(_ url: URL, as id: UUID, for owner: String?) async {
        let answer = await read(url)
        guard !Task.isCancelled else { return }
        switch answer {
        case .success(let file):
            let kept = KeptPuzzleFile(id: id, file: file, owner: owner, openedAt: Date())
            move(id, to: .waiting(kept))
            await shelf.keep(kept)
            // Stopped while it was being kept.
            guard !Task.isCancelled else { return await shelf.drop(id) }
        case .failure(let why): move(id, to: .refused(why))
        }
        reads[id] = nil
        goOn()
    }

    /// Send the next file, if there is one and somebody to send it for.
    private func goOn() {
        guard isSignedIn == true, sending == nil, let next = files.lazy.compactMap(\.next).first else {
            return settle()
        }
        let isDone = stayAwake()
        sending = Task {
            let answer = await send(next.file)
            isDone()
            guard !Task.isCancelled else { return }
            sending = nil
            land(answer, of: next)
            goOn()
        }
    }

    private func send(_ file: PuzzleFile) async -> Result<PuzzleView, FileRefusal> {
        switch await file.body() {
        case .success(let body): return await port.add(body)
        case .failure(let why): return .failure(why)
        }
    }

    private func land(_ answer: Result<PuzzleView, FileRefusal>, of kept: KeptPuzzleFile) {
        switch answer {
        case .success(let view): move(kept.id, to: .added(view))
        case .failure(let why) where why.mayPass: return move(kept.id, to: .failed(why, kept))
        case .failure(let why): move(kept.id, to: .refused(why))
        }
        drop(kept.id)
    }

    private func settle() {
        guard !isBusy, !isSettled else { return }
        isSettled = true
        if let told { onSettled?(told) }
    }

    // MARK: - The list

    /// Files opened while others are on their way are one lot with them. Otherwise what was said before is over,
    /// and one that failed then goes along.
    private func startOver() {
        isSettled = false
        guard !isBusy else { return }
        sendFailedAgain()
        close()
    }

    private func sendFailedAgain() {
        for one in files {
            guard case .failed(_, let kept) = one.stage else { continue }
            move(one.id, to: .waiting(kept))
            isSettled = false
        }
    }

    private func claim(_ one: Opened) {
        guard var kept = one.kept, kept.owner != userId else { return }
        guard kept.owner == nil else { return letGo(of: one) }
        kept.owner = userId
        move(one.id, to: .waiting(kept))
        Task { [shelf, kept] in await shelf.keep(kept) }
    }

    private func move(_ id: UUID, to stage: Opened.Stage) {
        if let at = files.firstIndex(where: { $0.id == id }) { files[at].stage = stage }
    }

    private func letGo(of one: Opened) {
        reads.removeValue(forKey: one.id)?.cancel()
        files.removeAll { $0.id == one.id }
        drop(one.id)
    }

    private func drop(_ id: UUID) { Task { [shelf] in await shelf.drop(id) } }
}
