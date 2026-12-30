// The desk in an app: the open puzzle being worked on, as packages/studio-desk decides it
// (design/studio/DESK.md), run in JavaScriptCore on the main thread. A press answers at once, and what
// there is to draw is here before `press` returns. This carries messages, keeps timers, ids and what the
// device remembers, and decides nothing.
import Foundation
import JavaScriptCore
import Observation

@MainActor
@Observable
public final class StudioDesk {
    // MARK: What there is to draw

    /// Nil until a puzzle has been opened.
    public private(set) var puzzle: DeskPuzzle?
    public private(set) var place: DeskPlace?
    public private(set) var hand: DeskHand?
    public private(set) var says: [DeskSaying] = []
    public private(set) var autofill: DeskAutofill?
    /// These three are kept up to date only while `shows` has them.
    public private(set) var words: DeskWords?
    public private(set) var clues: DeskClues?
    public private(set) var review: DeskReview?
    /// The commands in `watches` that belong where the maker is.
    public private(set) var commands: [String: DeskCommand] = [:]

    /// The parts on screen. The others cost nothing, and are as they last were.
    @ObservationIgnored public var shows: Set<DeskPart> = [.puzzle, .place, .hand, .says, .autofill] {
        didSet { if shows != oldValue { look() } }
    }
    /// The commands with a button on screen.
    @ObservationIgnored public var watches: [String] = [] {
        didSet { if watches != oldValue { look() } }
    }

    // MARK: What is told

    /// There was something new to draw, and it is here: these parts.
    @ObservationIgnored public var onChange: ((Set<DeskPart>) -> Void)?
    /// The puzzle is another one now: save what `document()` and `history()` give.
    @ObservationIgnored public var onSave: (() -> Void)?
    /// A command wants this on screen: "fill" or "clues", and the field in it.
    @ObservationIgnored public var onShow: ((_ panel: String, _ field: Bool) -> Void)?
    /// The program failed, which is a fault of ours. The text can hold what is in the puzzle, so it is
    /// never logged.
    @ObservationIgnored public var onFault: ((String) -> Void)?

    // MARK: The program

    @ObservationIgnored private let context: JSContext
    @ObservationIgnored private let program: JSValue
    @ObservationIgnored private let outside: DeskOutside
    @ObservationIgnored private let beside: any BesideDesk
    @ObservationIgnored private let storage: any DeskStorage
    @ObservationIgnored private var versions: [String: Int] = [:]
    @ObservationIgnored private let decoder = JSONDecoder()
    /// The desk is being called, and what it tells is dealt with once it has answered.
    @ObservationIgnored private var depth = 0
    @ObservationIgnored private var isNew = false
    @ObservationIgnored private var isSaving = false
    @ObservationIgnored private var toShow: [(panel: String, field: Bool)] = []
    /// Words whose meaning is on its way.
    @ObservationIgnored private var lookingUp: Set<String> = []
    /// Timers that have not come back, by how long each was asked for.
    @ObservationIgnored private(set) var timers: [Int: Double] = [:]
    /// Nothing is on its way from the definitions.
    var isLookingUp: Bool { !lookingUp.isEmpty }

    /// Nil when the program does not run.
    public init?(
        files: StudioFiles, beside: any BesideDesk, storage: any DeskStorage = DeskDefaults(),
        outside: DeskOutside = .device
    ) {
        guard let context = JSContext() else { return nil }
        context.evaluateScript(files.program)
        guard let studio = context.objectForKeyedSubscript("Studio"), studio.isObject else { return nil }
        let relay = DeskRelay()
        guard let program = studio.invokeMethod("desk", withArguments: [relay.outside(outside, context)]),
            program.isObject
        else { return nil }
        self.context = context
        self.program = program
        self.outside = outside
        self.beside = beside
        self.storage = storage
        relay.to = self
        context.exceptionHandler = { [weak self] _, error in
            let text = error?.toString() ?? ""
            MainActor.assumeIsolated { self?.onFault?(text) }
        }
        beside.heard = { [weak self] in self?.hear($0) }
    }

    // MARK: Opening

    public enum Opened: Sendable, Equatable {
        case open
        /// It needs a newer version of the app, or cannot be read.
        case madeByNewer, damaged
    }
    /// Where a puzzle was left, for `open`.
    public struct Place: Codable, Sendable, Equatable {
        public var cursor: Int
        public var direction: DeskDirection
        public init(cursor: Int, direction: DeskDirection) {
            self.cursor = cursor
            self.direction = direction
        }
    }
    /// Open a puzzle in the place of the one before it. `draws`: letters that were found wait for
    /// `.placed`, so that the app can draw how they came.
    public func open(
        id: String, document: String, history: String? = nil, at place: Place? = nil, typing: DeskTyping? = nil,
        draws: Bool = false
    ) -> Opened {
        var fields = ["\"id\":\(text(id))", "\"document\":\(document)"]
        if let history, !history.isEmpty { fields.append("\"history\":\(history)") }
        if let place { fields += ["\"cursor\":\(place.cursor)", "\"direction\":\(text(place.direction.rawValue))"] }
        fields.append("\"kept\":\(json(storage.kept))")
        if let typing { fields.append("\"typing\":\(json(typing))") }
        if draws { fields.append("\"draws\":true") }
        return open("{\(fields.joined(separator: ","))}")
    }
    /// The options as the program takes them.
    func open(_ options: String) -> Opened {
        struct Answer: Decodable {
            let ok: Bool
            let why: String?
        }
        versions = [:]
        lookingUp = []
        var answer: Answer?
        call {
            answer = decode(Answer.self, invoke("open", options))
            isNew = answer?.ok == true
        }
        return answer?.ok == true ? .open : answer?.why == "madeByNewer" ? .madeByNewer : .damaged
    }
    /// A new puzzle's document.
    public func create(_ new: DeskNewPuzzle) -> String { invoke("create", json(new)) }
    public func document() -> String { invoke("document") }
    public func history() -> String { invoke("history") }
    /// Let go of the puzzle. What is being written is tidied first, so save after this.
    public func finish() {
        call { _ = invoke("press", DeskPress.leaveClue.json) }
    }
    public func close() {
        onChange = nil
        onSave = nil
        onShow = nil
        call { _ = invoke("close") }
        isNew = false
    }

    // MARK: Pressing

    @discardableResult
    public func press(_ press: DeskPress) -> DeskPressed { self.press(json: press.json) }
    @discardableResult
    func press(json: String) -> DeskPressed {
        var answer: DeskPressed?
        call { answer = decode(DeskPressed.self, invoke("press", json)) }
        return answer ?? .nothing
    }

    // MARK: Reading

    /// Commands as they stand now, for a menu about to open: these, in this order, or every one that
    /// belongs where the maker is.
    public func commands(_ ids: [String]? = nil) -> [DeskCommand] {
        guard let answer = read(parts: [], commands: ids) else { return [] }
        let rows = answer.commands ?? []
        guard let ids else { return rows }
        return ids.compactMap { id in rows.first { $0.id == id } }
    }
    /// What the last search did, from this step on. Nil when there is none to tell of.
    public func story(from step: Int) -> DeskStory? {
        decode(DeskAnswer.self, invoke("read", "{\"parts\":[],\"story\":\(step)}"))?.story
    }
    /// What would become of what has been written so far as a new theme entry.
    public func written(_ words: String) -> DeskWritten? {
        decode(DeskAnswer.self, invoke("read", "{\"parts\":[],\"written\":\(text(words))}"))?.written
    }

    private func read(parts: [DeskPart], commands: [String]?) -> DeskAnswer? {
        let names = parts.map { text($0.rawValue) }.joined(separator: ",")
        let have = parts.compactMap { part in versions[part.rawValue].map { "\(text(part.rawValue)):\($0)" } }
        let ids = commands.map(json) ?? "\"all\""
        let ask = "{\"parts\":[\(names)],\"have\":{\(have.joined(separator: ","))},\"commands\":\(ids)}"
        return decode(DeskAnswer.self, invoke("read", ask))
    }
    private func look() {
        guard program.isObject, !versions.isEmpty || isNew else { return }
        isNew = false
        guard let answer = read(parts: DeskPart.allCases.filter(shows.contains), commands: watches) else { return }
        let changed = answer.versions.filter { versions[$0.key] != $0.value }.keys
        versions.merge(answer.versions) { $1 }
        if let now = answer.puzzle { puzzle = now }
        if let now = answer.place { place = now }
        if let now = answer.hand { hand = now }
        if let now = answer.says { says = now }
        if let now = answer.autofill { autofill = now }
        if let now = answer.words { words = now }
        if let now = answer.clues { clues = now }
        if let now = answer.review { review = now }
        let rows = Dictionary((answer.commands ?? []).map { ($0.id, $0) }) { $1 }
        if rows != commands { commands = rows }
        onChange?(Set(changed.compactMap(DeskPart.init)))
    }

    // MARK: What comes back from outside

    /// The puzzle as another device left it. The undo steps end here, unless some come with it.
    public func take(document: String, history: String? = nil) {
        let steps = history.flatMap { $0.isEmpty ? nil : ",\"history\":\($0)" } ?? ""
        hear("document", "{\"document\":\(document)\(steps)}")
    }
    public func choose(typing: DeskTyping) { hear("choices", "{\"typing\":\(json(typing))}") }
    public func setEditable(_ editable: Bool) { hear("editable", editable ? "true" : "false") }

    private func hear(_ what: String, _ text: String) {
        call { _ = invoke("hear", what, text) }
    }
    private func hear(_ answer: BesideAnswer) {
        switch answer {
        case .filler(let text): hear("filler", text)
        case .definition(let text):
            struct Asked: Decodable { let letters: String }
            if let asked = decode(Asked.self, text) { lookingUp.remove(asked.letters) }
            hear("definition", text)
        case .stopped(let how):
            // Nothing it was asked comes back now.
            let asked = lookingUp
            lookingUp = []
            for letters in asked { hear("definition", "{\"letters\":\(text(letters))}") }
            hear("fillerStopped", how)
        }
    }

    /// What the program says to the app, as it says it.
    fileprivate func told(_ what: String, _ said: String) {
        switch what {
        case "changed": isNew = true
        case "save": isSaving = true
        case "filler": beside.tellFiller(said)
        case "fillerEnds": beside.end()
        case "define":
            lookingUp.insert(said)
            beside.lookUp(said)
        case "after":
            struct Timer: Decodable {
                let id: Int
                let ms: Double
            }
            guard let timer = decode(Timer.self, said) else { return }
            timers[timer.id] = timer.ms
            outside.after(timer.ms) { [weak self] in
                guard let self, timers.removeValue(forKey: timer.id) != nil else { return }
                hear("time", "\(timer.id)")
            }
        case "keep":
            struct Kept: Decodable {
                let key: String
                let value: String
            }
            if let kept = decode(Kept.self, said) { storage.keep(kept.key, kept.value) }
        case "show":
            struct Shown: Decodable {
                let panel: String
                let focus: String?
            }
            if let shown = decode(Shown.self, said) { toShow.append((shown.panel, shown.focus != nil)) }
        default: break
        }
    }

    // MARK: Calling

    /// One call and what follows from it. A promise of the program's is kept before a call returns, so
    /// what it told is all here.
    private func call(_ work: () -> Void) {
        depth += 1
        work()
        depth -= 1
        guard depth == 0 else { return }
        if isNew { look() }
        if isSaving {
            isSaving = false
            onSave?()
        }
        let shown = toShow
        toShow = []
        for one in shown { onShow?(one.panel, one.field) }
    }
    private func invoke(_ name: String, _ arguments: String...) -> String {
        let answer = program.invokeMethod(name, withArguments: arguments)
        return answer.map { $0.isString ? $0.toString() ?? "" : "" } ?? ""
    }
    /// The program's own answer to `read`, for a test.
    func raw(_ ask: String) -> String { invoke("read", ask) }

    private func decode<T: Decodable>(_ type: T.Type, _ text: String) -> T? {
        guard !text.isEmpty else { return nil }
        do { return try decoder.decode(type, from: Data(text.utf8)) } catch {
            onFault?("\(type): \(error)")
            return nil
        }
    }
    private func json(_ value: some Encodable) -> String {
        (try? JSONEncoder().encode(value)).map { String(decoding: $0, as: UTF8.self) } ?? "null"
    }
    private func text(_ value: String) -> String { json(value) }
}

/// The program keeps this for good, so this keeps nothing.
@MainActor
private final class DeskRelay {
    weak var to: StudioDesk?

    func outside(_ outside: DeskOutside, _ context: JSContext) -> JSValue {
        let tell: @convention(block) (String, String) -> Void = { what, text in
            MainActor.assumeIsolated { self.to?.told(what, text) }
        }
        let now: @convention(block) () -> Double = { MainActor.assumeIsolated { outside.now() } }
        let elapsed: @convention(block) () -> Double = { MainActor.assumeIsolated { outside.elapsed() } }
        let newId: @convention(block) () -> String = { MainActor.assumeIsolated { outside.newId() } }
        let newSeed: @convention(block) () -> Int = { MainActor.assumeIsolated { outside.newSeed() } }
        let made = JSValue(newObjectIn: context)!
        let given: [(String, Any)] = [
            ("tell", tell), ("now", now), ("elapsed", elapsed), ("newId", newId), ("newSeed", newSeed),
        ]
        for (name, block) in given { made.setObject(block, forKeyedSubscript: name as NSString) }
        return made
    }
}
