import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// INV-S6 under attack: two devices, one puzzle, one account, and a network that loses calls and answers,
// delays them and delivers them twice. Apps end at any moment, devices fill up, and the puzzle is deleted
// and brought back, or the whole account is. Whatever happens, everything a maker typed is somewhere: on a
// device, in the account, or in a version. Every schedule comes from its number, so a failure can be run
// again alone. The twin of apps/web/src/studio/account/twoDevices.test.ts.

/// Two corners that meet in the middle, so entries are short and some are shared.
private let grid = [
    "....#....", "....#....", "....#....", "....#....", "##.....##", "....#....", "....#....",
    "....#....", "....#....",
]
private let side = grid.count
private let answers = ["OAK", "ELM", "ASH"]
private let steps = 60

/// Everything typed that a document holds. Each letter, clue and title typed here is one of a kind.
private func typed(in document: StudioDocument) -> [String] {
    let letters = document.grid.squares.compactMap(\.fill)
    let clues = document.answers.values.flatMap { $0.clues.map(\.id) }
    let title = document.meta.title
    return letters + clues + (title.isEmpty ? [] : [title])
}

/// One schedule: two devices and what they share.
@MainActor
private final class World {
    let chance: Chance
    let time = TestTime()
    let account: MemoryAccount
    let merging: Merge
    var merges = 0
    var things = 0
    /// What the maker took out, or typed in an app that ended before the device had it.
    var letGo: Set<String> = []
    var typedEver: Set<String> = []
    var isCalm = false
    let blank = drawn(grid)

    init(seed: Int, _ merging: @escaping Merge) {
        chance = Chance(seed)
        self.merging = merging
        let time = time
        account = MemoryAccount(now: { time.now })
        account.puzzles["p"] = .init(
            owner: "me", revision: 1, document: blank, createdAt: 0, savedAt: 0)
    }

    func merge(_ a: StudioDocument, _ b: StudioDocument, _ c: StudioDocument) -> Merged {
        let answer = merging(a, b, c)
        if case .merged = answer { merges += 1 }
        return answer
    }

    var inAccount: [String] {
        account.puzzles["p"].map { ([$0.document] + $0.versions).flatMap(typed) } ?? []
    }
}

/// One phone. `Page` is the app running on it, which can end without a word.
@MainActor
private final class Phone: SyncStorage {
    let world: World
    let corner: Int
    var kept: (document: StudioDocument, at: Int)
    var record: SyncRecord
    var working: StudioDocument
    var unsaved: Set<String> = []
    var isOnline = true
    var isFull = false
    private(set) var sync: RunningSync!
    private var page: Page!

    @MainActor
    final class Page: WorkingCopy {
        weak var phone: Phone?
        init(_ phone: Phone) { self.phone = phone }

        var document: StudioDocument { phone!.working }
        func show(_ document: StudioDocument) { phone!.working = document }
        func store() async -> Int? {
            guard let phone else { return nil }
            repeat {
                await phone.world.time.sleep(phone.world.isCalm ? 0 : phone.world.chance.under(50))
                if phone.page !== self || phone.isFull { return nil }
                if phone.kept.document == phone.working { break }
                phone.kept = (phone.working, phone.kept.at + 1)
                phone.unsaved = []
            } while phone.kept.document != phone.working
            return phone.kept.at
        }
    }

    init(_ world: World, corner: Int) {
        self.world = world
        self.corner = corner
        kept = (world.blank, 1)
        record = SyncRecord(base: Held(revision: 1, document: world.blank))
        working = world.blank
        open()
    }

    func keep(_ id: String, at: Int, _ record: SyncRecord, allSaved: Bool) async -> Bool {
        await world.time.sleep(world.isCalm ? 0 : world.chance.under(50))
        if at != kept.at { return false }
        self.record = record
        return true
    }
    func forgetAccount(_ id: String) async {}

    private func carry(_ deliver: @escaping @MainActor () -> Void) async -> NoAnswer? {
        let (world, chance, time) = (world, world.chance, world.time)
        if world.isCalm {
            deliver()
            return nil
        }
        if !isOnline { return .offline() }
        await time.sleep(chance.under(3000))
        if chance.chance(0.15) { return .offline() }  // the call was lost
        deliver()
        // The network sent it again, on its own.
        if chance.chance(0.15) { time.after(chance.under(20_000), deliver) }
        await time.sleep(chance.under(3000))
        return chance.chance(0.2) ? .offline() : nil  // the answer was lost
    }

    private func open() {
        let page = Page(self)
        self.page = page
        working = kept.document
        unsaved = []
        sync = RunningSync(
            "p", port: world.account.port("me") { [unowned self] in await carry($0) },
            merge: world.merge, copy: page, storage: self, record: record, clock: world.time.clock)
    }

    /// The app ends without a word, and is opened again.
    func crash() {
        world.letGo.formUnion(unsaved)
        sync.stop()
        open()
    }

    var everything: [String] {
        let sent = record.sent.map { typed(in: $0.document) } ?? []
        return typed(in: working) + typed(in: kept.document) + sent
    }

    private func newThing() -> String {
        world.things += 1
        let thing = "T\(world.things)"
        world.typedEver.insert(thing)
        unsaved.insert(thing)
        return thing
    }

    private func run(_ command: StudioCommand) {
        let before = typed(in: working)
        working = working.applying(command)
        let after = Set(typed(in: working))
        world.letGo.formUnion(before.filter { !after.contains($0) })
        sync.edited()
    }

    func edit() {
        let chance = world.chance
        let squares = working.grid.squares
        // Mostly in a corner of its own, as two devices left at different work are.
        func inCorner() -> Int { corner * 5 + chance.under(4) }
        let isOwn = chance.chance(0.8)
        let row = isOwn ? inCorner() : 0
        let square = isOwn ? row * side + inCorner() : chance.under(squares.count)
        let through = derive(working).entries.filter { $0.squares.contains(square) }
        let pick = chance.under(2)
        let entry = pick < through.count ? through[pick].squares : [square]
        let letters =
            chance.chance(0.7) ? answers[corner] : answers[chance.under(answers.count)]
        let clues = working.answers[letters]?.clues ?? []
        let some = clues.isEmpty ? nil : clues[chance.under(clues.count)]
        let kind = chance.under(20)
        switch (kind, some) {
        case (0, _): return run(.clear(entry))
        case (1, _):
            let isBlock = squares[square].kind == .block
            return run(isBlock ? .removeBlock([square]) : .addBlock([square]))
        case (2, _): return run(.setMeta(MetaEdit(title: newThing())))
        case (3, let clue?): return run(.removeClue(letters, id: clue.id))
        case (4, let clue?): return run(.setFinalClue(letters, id: clue.id))
        case (5, let clue?):
            let parts = [CluePart.text("again \(world.things)")]
            return run(.editClue(letters, id: clue.id, ClueEdit(parts: parts)))
        case (..<11, _):
            let clue = NewClue(id: newThing(), parts: [.text("?")], source: .maker)
            return run(.addClue(letters, clue))
        default: break
        }
        // A word at a time, or one letter.
        let at = chance.chance(0.5) ? entry : [square]
        guard squares[square].kind == .open else { return }
        run(.fill(at, values: at.map { _ in newThing() }))
    }
}

@MainActor
final class TwoDevicesTests: XCTestCase {
    private struct Lived {
        var versions = 0
        var merges = 0
        var ended = false
    }

    private func live(_ seed: Int, _ merging: @escaping Merge) async -> Lived {
        let world = World(seed: seed, merging)
        let (chance, time, account) = (world.chance, world.time, world.account)
        let phones = [Phone(world, corner: 0), Phone(world, corner: 1)]
        /// The account is deleted, from a third device whose maker meant it.
        var ended = false
        func missing() -> [String] {
            let found = Set(world.inAccount + phones.flatMap(\.everything))
            return world.typedEver.filter { !found.contains($0) && !world.letGo.contains($0) }
                .sorted()
        }

        for i in 0..<steps {
            let phone = phones[chance.under(2)]
            let what = chance.under(20)
            switch what {
            case ..<9: phone.edit()
            case 9: phone.crash()
            case 10: phone.isOnline.toggle()
            case 11: phone.sync.look()
            case 12: phone.sync.now()
            case 13: phone.isFull = chance.chance(0.3)
            case 14 where chance.chance(0.2): account.puzzles["p"]?.deletedAt = time.now
            case 15: phone.sync.restore()
            case 16 where chance.chance(0.02):
                ended = true
                let there = world.inAccount
                account.puzzles = [:]
                let here = Set(phones.flatMap(\.everything))
                world.letGo.formUnion(there.filter { !here.contains($0) })
            default: break
            }
            await time.pass(chance.chance(0.1) ? 40_000 : chance.under(3000))
            XCTAssertEqual(missing(), [], "schedule \(seed), step \(i)")
        }

        // The network comes back, there is room, and nobody types.
        for phone in phones {
            phone.isOnline = true
            phone.isFull = false
        }
        await time.pass(100_000)
        world.isCalm = true
        for _ in 0..<4 {
            for phone in phones {
                phone.sync.now()
                await time.pass(1000)
                phone.sync.look()
                await time.pass(1000)
                if phone.sync.notice.status == .deleted { phone.sync.restore() }
                await time.pass(1000)
            }
        }
        let at = "schedule \(seed), at the end"
        let stands = phones.map(\.sync.notice.status)
        defer { phones.forEach { $0.sync.stop() } }
        guard let kept = account.puzzles["p"] else {
            // Nobody put it back, and what was on the phones still is.
            XCTAssertTrue(ended, at)
            XCTAssertEqual(stands, [.gone, .gone], at)
            XCTAssertEqual(missing(), [], at)
            return Lived(merges: world.merges, ended: true)
        }
        XCTAssertFalse(ended, at)
        XCTAssertEqual(stands, [.saved, .saved], at)
        for phone in phones { XCTAssertEqual(phone.working, kept.document, at) }
        let there = Set(world.inAccount)
        let lost = world.typedEver.filter { !there.contains($0) && !world.letGo.contains($0) }
        XCTAssertEqual(lost.sorted(), [], at)
        return Lived(versions: kept.versions.count, merges: world.merges)
    }

    /// The website runs schedules 1 to 250. These run beside it on a slower build, so they are fewer:
    /// the ones from here on reach an account that ends.
    private func attack(_ merging: @escaping Merge) async -> Lived {
        let schedules = 17...40
        var all = Lived()
        for seed in schedules {
            let lived = await live(seed, merging)
            all.versions += lived.versions
            all.merges += lived.merges
            all.ended = all.ended || lived.ended
        }
        // The schedules do reach clashes, and accounts that end.
        XCTAssertGreaterThan(all.versions, schedules.count / 10)
        XCTAssertTrue(all.ended)
        return all
    }

    func test_nothingTypedIsLost_withAMergeThatAlwaysClashes_INVS6() async {
        _ = await attack(alwaysClash)
    }

    func test_nothingTypedIsLost_withTheRealMerge_INVS6() async {
        let all = await attack(realMerge)
        XCTAssertGreaterThan(all.merges, 24)
    }
}
