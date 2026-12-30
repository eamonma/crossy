import XCTest

@testable import CrossyStudio

// The laws of design/studio/ARCHITECTURE.md, section 8, attacked with random puzzles and random commands.
// The vectors say what each command does; these say what no run of them can break. The numbers are seeded,
// so a failure happens again.

/// SplitMix64.
struct Dice: RandomNumberGenerator {
    private var state: UInt64
    init(seed: UInt64) { state = seed }

    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }

    mutating func below(_ n: Int) -> Int { Int.random(in: 0..<n, using: &self) }
    mutating func pick<T>(_ list: [T]) -> T { list[below(list.count)] }
    mutating func flip() -> Bool { below(2) == 0 }
    mutating func some<T>(_ most: Int, _ make: (inout Dice) -> T) -> [T] {
        (0..<below(most + 1)).map { _ in make(&self) }
    }
}

private let side = 5

extension Dice {
    // Small alphabets, so clues, letters and entries meet often. Squares reach past the grid.
    mutating func squares(_ most: Int = 6) -> [Int] {
        (0...below(most)).map { _ in below(side * side + 2) - 1 }
    }
    mutating func values() -> [String] { (0..<6).map { _ in pick(["A", "b", "C", "AB", "", "é"]) } }
    mutating func word() -> String {
        (0...below(5)).map { _ in pick(["A", "B", "C"]) }.joined()
    }
    mutating func written() -> String {
        flip() ? word() : pick(["a b", "A-B c", "ab's c", "the irs", "theirs"])
    }
    mutating func clueId() -> String { pick(["c1", "c2", "c3", "c4", "bad id"]) }
    mutating func place() -> Place {
        Place(dir: pick(Dir.allCases), row: below(7), col: below(7))
    }
    mutating func text() -> String { pick(["", " ", "x", " a\u{301}", "👩‍👩‍👧 y", "\u{FEFF}", "\n"]) }
    mutating func parts() -> [CluePart] {
        some(4) { dice in
            switch dice.below(5) {
            case 0: return .reference(dice.place(), was: "AB")
            case 1, 2: return .text(dice.text(), dice.some(2) { $0.pick(CluePart.Style.allCases) })
            default: return .text(dice.text())
            }
        }
    }
    mutating func newClue() -> NewClue {
        NewClue(id: clueId(), parts: parts(), source: pick(Clue.Source.allCases))
    }

    mutating func gridCommand() -> StudioCommand {
        let run = AutofillRun(
            at: "2026-12-21T00:00:00Z", engine: "test 1", seed: 1, wordLists: [], minScore: 50,
            ownWords: 0)
        switch below(14) {
        case 0, 1, 2: return .fill(squares(), values: values())
        case 3, 4: return suggestion(run)
        case 5: return .clear(squares())
        case 6: return pick([.accept(squares()), .lock(squares()), .unlock(squares())])
        case 7: return .addBlock(squares(2), alone: flip())
        case 8: return .removeBlock(squares(2), alone: flip())
        case 9: return .setVoid(squares(2), on: flip())
        case 10: return flip() ? .setCircle(squares(), on: flip()) : .setGiven(squares(), on: flip())
        case 11: return .setShade(squares(), shade: pick(["gray", "", nil]))
        case 12: return .setBar(squares()[0], side: pick([.right, .below]), on: flip())
        default: return .resize(rows: below(8), cols: below(8))
        }
    }

    mutating func suggestion(_ run: AutofillRun? = nil) -> StudioCommand {
        let blocks = below(3) == 0 ? nil : squares(4)
        return .suggest(
            squares(), values: values(), run: run, blocks: blocks,
            replacing: flip() ? squares() : Array(0..<49))
    }

    mutating func answerCommand() -> StudioCommand {
        switch below(10) {
        case 0, 1, 2: return .addClue(word(), newClue(), at: place())
        case 3:
            let edit = ClueEdit(
                parts: flip() ? parts() : nil, difficulty: pick([nil, .clear, .set(3), .set(9)]),
                ignoredWarnings: flip() ? ["LONG"] : nil)
            return .editClue(word(), id: clueId(), edit, at: place())
        case 4: return .acceptClue(word(), id: clueId())
        case 5: return .setFinalClue(word(), id: flip() ? clueId() : nil)
        case 6: return flip() ? .removeClue(word(), id: clueId()) : .removeAnswer(word())
        case 7: return .moveClue(word(), id: clueId(), to: below(6) - 1)
        case 8:
            let answer = written()
            let edit = AnswerEdit(
                answer: flip() ? .set(answer) : .clear, note: flip() ? .set(text()) : nil,
                required: pick([nil, .clear, .set(true)]), revealer: pick([nil, .clear, .set(true)]))
            return .setAnswer(flip() ? lettersOf(answer) : word(), edit, at: place())
        default: return flip() ? .addThemeEntry(written()) : .removeThemeEntry(word())
        }
    }

    mutating func command() -> StudioCommand {
        switch below(12) {
        case 0...5: return gridCommand()
        case 6...9: return answerCommand()
        case 10: return flip() ? .exclude(written()) : .allow(written())
        default:
            return pick([
                .setRule(RuleEdit(symmetry: pick(Symmetry.allCases), minEntryLength: below(5) - 1)),
                .setMeta(MetaEdit(title: text(), editor: text())), .setNotes(text()),
                .setAutofill(minScore: Double(below(100))),
            ])
        }
    }

    /// A puzzle after some commands.
    mutating func puzzle(_ most: Int = 40) -> StudioDocument {
        let new = NewPuzzle(rows: side, cols: side, preset: .american, themeEntries: ["a b"])
        return edited(.create(new), most)
    }

    mutating func edited(_ document: StudioDocument, _ most: Int) -> StudioDocument {
        some(most) { $0.command() }.reduce(document) { $0.applying($1) }
    }
}

final class LawTests: XCTestCase {
    func test_everyCommandLeavesASoundDocument_andTheSameOneEachTime_INVS4_INVS14() {
        var dice = Dice(seed: 1)
        for i in 0..<400 {
            let before = dice.puzzle()
            let command = dice.command()
            let after = before.applying(command)
            assertSound(after, "puzzle \(i)")
            XCTAssertEqual(after, before.applying(command), "puzzle \(i)")
        }
    }

    func test_noGridCommandTouchesAnAnswerOrAClue_INVS2() {
        var dice = Dice(seed: 2)
        for i in 0..<300 {
            let before = dice.puzzle()
            XCTAssertEqual(before.applying(dice.gridCommand()).answers, before.answers, "\(i)")
        }
    }

    func test_anEntryShowsAClueOnlyFromTheRecordWithItsExactLetters_INVS1() {
        var dice = Dice(seed: 3)
        for i in 0..<200 {
            let document = dice.puzzle()
            for entry in derive(document).entries {
                let own = entry.letters.flatMap { document.answers[$0] }
                XCTAssertEqual(entry.clue?.id, own?.shownClue?.id, "\(i)")
                if own != nil { XCTAssertEqual(entry.offers, [], "\(i)") }
            }
        }
    }

    func test_aChangedLetterSetsTheClueAside_andTheLetterBringsItBack_INVS1() throws {
        let new = NewPuzzle(rows: 1, cols: 3, preset: .custom)
        let place = Place(dir: .across, row: 0, col: 0)
        let clue = NewClue(id: "c1", parts: [.text("Pet")], source: .maker)
        let clued = StudioDocument.create(new).applying(.fill([0, 1, 2], values: ["C", "A", "T"]))
            .applying(.addClue("CAT", clue, at: place)).applying(.setFinalClue("CAT", id: "c1"))
        let changed = clued.applying(.fill([0], values: ["B"]))
        let entry = try XCTUnwrap(derive(changed).entries.first)
        XCTAssertNil(entry.clue)
        XCTAssertEqual(entry.offers, ["CAT"])
        let back = derive(changed.applying(.fill([0], values: ["C"]))).entries.first
        XCTAssertEqual(back?.clue?.id, "c1")
        XCTAssertEqual(back?.clue?.state, .final)
    }

    func test_theChangesBetweenAnyTwoPuzzlesCarryOneToTheOtherAndBack_INVS5() throws {
        var dice = Dice(seed: 5)
        for i in 0..<200 {
            let (a, b) = (dice.puzzle(), dice.puzzle())
            let changes = a.changes(to: b)
            XCTAssertEqual(try a.patched(with: changes), b, "\(i)")
            XCTAssertEqual(try b.patched(with: changes, back: true), a, "\(i)")
            XCTAssertEqual(a.changes(to: a), [])
            guard !changes.isEmpty else { continue }
            XCTAssertThrowsError(try b.patched(with: changes), "\(i): it has moved on")
        }
    }

    // MARK: - A field this app does not know (INV-S15)

    /// `document` with a field no version knows in every part the checks let one be in, each holding `x`.
    private func strange(_ document: StudioDocument, _ x: Int) throws -> StudioDocument {
        let value = JSONValue.object([("x", .number(x))])
        var strange = document
        strange.other["future"] = value
        strange.grid.other["wrap"] = value
        strange.rules.json["mood"] = value
        strange.meta.json["mood"] = value
        strange.autofill.json["speed"] = value
        let clue = JSONObject([
            ("id", .string("z")), ("parts", .array([])), ("source", .string("maker")),
            ("accepted", .bool(true)), ("tone", value),
        ])
        strange.answers["ZZ"] = AnswerRecord(
            json: JSONObject([("clues", .array([.object(clue)])), ("era", value)]))
        return try open(strange.json)
    }

    private func assertStrange(
        _ document: StudioDocument, _ x: Int, _ message: String, line: UInt = #line
    ) {
        let value = JSONValue.object([("x", .number(x))])
        let record = document.answers["ZZ"]
        let places = [
            document.other["future"], document.grid.other["wrap"], document.rules.json["mood"],
            document.meta.json["mood"], document.autofill.json["speed"], record?.json["era"],
            record?.clues.first?.json["tone"],
        ]
        for place in places { assertJSON(place, value, message, line: line) }
    }

    func test_whatThisAppDoesNotKnowSurvivesEveryEdit_andUndo_INVS15() throws {
        var dice = Dice(seed: 15)
        for i in 0..<150 {
            let opened = try strange(dice.puzzle(), 1)
            let after = dice.edited(opened, 40)
            assertStrange(after, 1, "\(i): edited")
            assertStrange(try open(after.json), 1, "\(i): saved and opened")
            let undone = try after.patched(with: opened.changes(to: after), back: true)
            XCTAssertEqual(undone, opened, "\(i): undone")
        }
    }

    /// The parts an edit rewrites: a square typed over, a record and a clue written to.
    func test_anEditedPartKeepsWhatItDoesNotKnow_INVS15() throws {
        let document = try open(
            draw(
                #"""
                {"grid": ["AB"], "squares": {"0": {"x": 1}}, "answers": {"AB": {"x": 2, "clues": [
                {"id": "c1", "parts": [{"ref": {"dir": "across", "row": 0, "col": 0, "x": 5}, "x": 6}],
                "source": "maker", "accepted": true, "x": 3, "from": {"name": "n", "x": 4}}]}}}
                """#))
        let clue = try XCTUnwrap(document.answers["AB"]?.clues.first)
        let edit = ClueEdit(parts: clue.parts + [.text(" and more")], difficulty: .set(2))
        let after = document.applying(.fill([0], values: ["C"])).applying(.setCircle([0], on: true))
            .applying(.editClue("AB", id: "c1", edit)).applying(.setFinalClue("AB", id: "c1"))
            .applying(.setAnswer("AB", AnswerEdit(note: .set("n"))))
        XCTAssertEqual(after.grid.squares[0].json["x"], .number(1))
        let record = try XCTUnwrap(after.answers["AB"])
        XCTAssertEqual(record.json["x"], .number(2))
        XCTAssertEqual(record.clues[0].json["x"], .number(3))
        XCTAssertEqual(record.clues[0].json.object("from")["x"], .number(4))
        XCTAssertEqual(record.clues[0].parts[0].json["x"], .number(6))
        XCTAssertEqual(record.clues[0].parts[0].json.object("ref")["x"], .number(5))
        XCTAssertEqual(record.clues[0].difficulty, 2)
    }

    // MARK: - What is the maker's (INV-S16)

    func test_nothingTheStudioDoesChangesASquareThatIsTheMakers_INVS16() {
        var dice = Dice(seed: 16)
        var put = 0
        for i in 0..<800 {
            let before = dice.puzzle()
            let after = before.applying(dice.suggestion())
            let gray = derive(before).slices.suggestedBlocks
            for (n, was) in before.grid.squares.enumerated() {
                let now = after.grid.squares[n]
                let isFree = was.kind == .block ? gray.contains(n) : was.isOpen && isEmpty(was)
                if !isFree { XCTAssertEqual(now, was, "\(i): square \(n)") }
                if now != was, now.kind == .block {
                    put += 1
                    XCTAssertTrue(now.suggested, "\(i): square \(n)")
                }
            }
        }
        XCTAssertGreaterThan(put, 50)
    }

    private func isEmpty(_ square: Square) -> Bool { square.fill == nil || square.suggested }

    func test_whereEveryLetterIsTheMakersNoGrayBlackSquareClosesAnEntry_INVS16() {
        var dice = Dice(seed: 160)
        for i in 0..<200 {
            let puzzle = dice.puzzle().applying(dice.suggestion())
            let all = Array(puzzle.grid.squares.indices)
            let filled = puzzle.applying(.unlock(all))
                .applying(.fill(all, values: all.map { _ in "A" }))
            let slices = derive(filled).slices
            for entry in derive(filled).entries {
                let ends = slices.closingBlocks(entry.place.dir, entry.squares)
                XCTAssertTrue(slices.suggestedBlocks.isDisjoint(with: ends), "\(i)")
            }
        }
    }

    // MARK: - Two devices (INV-S7)

    /// Which squares differ, by row and column.
    private func changed(_ a: StudioDocument, _ b: StudioDocument, not c: StudioDocument) -> Set<[Int]>
    {
        var found: Set<[Int]> = []
        for row in 0..<8 {
            for col in 0..<8 {
                let (was, now) = (a.square(row: row, col: col), b.square(row: row, col: col))
                if now != was, now != c.square(row: row, col: col) { found.insert([row, col]) }
            }
        }
        return found
    }

    func test_merges_soundSymmetricAndNeverTwoHandsInOneEntry_INVS7() {
        var dice = Dice(seed: 7)
        var joined = 0
        for i in 0..<500 {
            // Black squares keep entries short, so that some edits miss each other.
            let base = dice.puzzle(12).applying(.addBlock(dice.squares(12), alone: true))
            let mine = dice.edited(base, 3)
            let theirs = dice.edited(base, 3)
            let merged = merge(base: base, mine: mine, theirs: theirs)
            XCTAssertEqual(merged, merge(base: base, mine: theirs, theirs: mine), "\(i): swapped")
            guard case .merged(let document) = merged else { continue }
            assertSound(document, "\(i)")
            let byMine = changed(base, mine, not: theirs)
            let byTheirs = changed(base, theirs, not: mine)
            if mine != base, theirs != base, mine != theirs { joined += 1 }
            for one in [base, mine, theirs, document] {
                for entry in derive(one).entries {
                    let places = Set(entry.squares.map { [$0 / one.grid.cols, $0 % one.grid.cols] })
                    XCTAssertTrue(
                        places.isDisjoint(with: byMine) || places.isDisjoint(with: byTheirs), "\(i)")
                }
            }
        }
        // The law says nothing if every pair clashed.
        XCTAssertGreaterThan(joined, 50)
    }

    func test_whatThisAppDoesNotKnowSurvivesAMerge_fromEitherSide_INVS7_INVS15() throws {
        var dice = Dice(seed: 77)
        for i in 0..<100 {
            let base = dice.puzzle(12)
            let old = try strange(base, 0)
            let titled = old.applying(.setMeta(MetaEdit(title: "Mine")))
            // Another device, on a newer version, changed only what this one does not know.
            let newer = try strange(base, 1)
            for merged in [
                merge(base: old, mine: titled, theirs: newer),
                merge(base: old, mine: newer, theirs: titled),
            ] {
                guard case .merged(let document) = merged else { return XCTFail("\(i): a clash") }
                assertStrange(document, 1, "\(i)")
                XCTAssertEqual(document.meta.title, "Mine")
            }
        }
    }

    // MARK: - Numbers no command should meet

    func test_squaresAndSizesFarOutsideAreNothing() {
        let document = StudioDocument.create(NewPuzzle(rows: 3, cols: 3, preset: .american))
        let far = [Int.min, -1, 9, Int.max]
        for command in [
            .fill(far, values: ["A"]), .addBlock(far), .setVoid(far, on: true),
            .setBar(Int.max, side: .below, on: true), .setCircle(far, on: true),
        ] as [StudioCommand] {
            XCTAssertEqual(document.applying(command), document)
        }
        let large = document.applying(.resize(rows: Int.max, cols: Int.min))
        XCTAssertEqual([large.grid.rows, large.grid.cols], [50, 1])
    }
}
