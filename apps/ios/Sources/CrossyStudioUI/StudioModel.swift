// One open puzzle on this phone: the desk that works on it, the letters on their
// way to where the desk has them, where the puzzle is kept, and the step on screen. What a press does,
// whether it can, what is said and where the cursor goes are the desk's (packages/studio-desk).

#if os(iOS)
import CrossyCopy
import CrossyStudio
import CrossyStudioAccount
import CrossyStudioDesk
import Foundation
import Observation
import SwiftUI
import UIKit

typealias StudioStep = DeskStep
extension DeskStep: Identifiable {
    public var id: String { rawValue }
    var title: String {
        switch self {
        case .theme: Copy.studio.layouts.theme.name
        case .fill: Copy.studio.layouts.fill.name
        case .clues: Copy.studio.layouts.clues.name
        case .review: Copy.studio.layouts.review.name
        }
    }
}

/// Something said on the card or in an alert, with a button of its own.
struct StudioMessage: Equatable {
    var text: String
    var button: String?
    var run: (@MainActor () -> Void)?
    static func == (a: Self, b: Self) -> Bool { a.text == b.text && a.button == b.button }
}

enum StudioHaptic {
    /// A square was set. `partner`: another one followed.
    @MainActor static func set(partner: Bool) {
        let one = UIImpactFeedbackGenerator(style: .rigid)
        one.impactOccurred(intensity: 0.8)
        guard partner else { return }
        Task {
            try? await Task.sleep(for: .milliseconds(70))
            UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 0.7)
        }
    }
    @MainActor static func refuse() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    @MainActor static func done() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    /// A whole word went into the grid, or was accepted: the room's word thud.
    @MainActor static func word() { UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 1) }
    /// Autofill began.
    @MainActor static func begin() { UIImpactFeedbackGenerator(style: .medium).impactOccurred(intensity: 0.7) }
    /// Autofill's last letter is in the grid.
    @MainActor static func landed() { UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 0.9) }
}

@MainActor @Observable
final class StudioModel {
    let desk: StudioDesk
    /// The grid's letters and black squares on their way to where the puzzle has them.
    let ink = StudioInk()
    let id: String
    /// The puzzle as it is saved on the phone and kept in step with its maker's account.
    let page: OpenPuzzle
    let publishing: OpenPublishing

    private(set) var view: StudioView
    private(set) var step: StudioStep
    /// The list of words that fit is open, and a clue is being written.
    var showsWords = false
    var writing = false
    var alert: StudioMessage?
    /// What the account last had to say, until the next press.
    private(set) var notice: StudioMessage?
    /// Where the screens go for these. Set by the page the puzzle is on.
    @ObservationIgnored var ways = StudioWays()

    @ObservationIgnored private let puzzles: MakerPuzzles
    @ObservationIgnored private var place: StudioSpot
    /// Squares a hand pressed in the change being made: their matching squares follow a moment later.
    @ObservationIgnored private var touched: Set<Int> = []
    /// The step of autofill's story the grid has been told of. Nil: none is being played.
    @ObservationIgnored private var told: Int?
    @ObservationIgnored private var clashes = 0
    /// What was last said about the account, so it is said once.
    @ObservationIgnored private var saidOfAccount: String?
    @ObservationIgnored private var saidOfCopy: String?
    @ObservationIgnored private var isClosed = false

    /// Nil when the desk cannot read it.
    init?(desk: StudioDesk, page: OpenPuzzle, home: StudioHome) {
        let kept = StudioSpot.read(page.id)
        let at = kept.map { StudioDesk.Place(cursor: $0.cursor, direction: $0.dir) }
        let opened = desk.open(
            id: page.id, document: page.document.json.text, history: page.history ?? "", at: at, typing: StudioRig.typing, draws: true)
        guard opened == .open, let puzzle = desk.puzzle else { return nil }
        self.desk = desk
        self.page = page
        id = page.id
        puzzles = home.puzzles
        publishing = home.publishing(for: page)
        view = StudioView(puzzle)
        place = StudioSpot.read(page.id, opensOn: puzzle.firstStep.rawValue)
        step = StudioStep(rawValue: place.step) ?? puzzle.firstStep
        ink.open(view)
        desk.onChange = { [weak self] in self?.changed($0) }
        desk.onSave = { [weak self] in self?.save() }
        desk.onShow = { [weak self] in self?.show($0, $1) }
        look()
        page.editor = self
    }

    // MARK: Where the maker is

    private var at: DeskPlace { desk.place ?? .start }
    var cursor: Int { at.cursor }
    var dir: StudioDir { at.direction }
    var entryIndex: Int? { at.entry }
    var entry: StudioEntry? { at.entry.flatMap { view.entries.indices.contains($0) ? view.entries[$0] : nil } }
    var isDrawingBlack: Bool { at.tool == .blackSquares }
    var area: Set<Int> { Set(at.area ?? []) }
    var isSelecting: Bool { at.selecting }
    /// The clue being written waits for an entry's name: the next entry pressed is named in it.
    var isAsking: Bool { at.asking != nil }
    var hand: DeskHand? { desk.hand }

    /// Autofill is at work where the grid is filled, and the grid is given over to it. Clues go on being
    /// written, and Review read, whatever it does.
    var isBusy: Bool { isWorking && (step == .fill || step == .theme) }
    /// Autofill is at work, or its letters are still arriving.
    private var isWorking: Bool { desk.autofill?.run.map { $0.status == .working || !$0.placed } ?? false }
    func wordsLeft(_ i: Int) -> Int? { desk.autofill?.survey.flatMap { i < $0.words.count ? $0.words[i] : nil } }
    func isStuck(_ i: Int) -> Bool { wordsLeft(i) == 0 }

    // MARK: What is said

    /// What the last press came to: a refusal, or news. What is so for now has places of its own.
    var said: StudioMessage? {
        guard let one = desk.says.first(where: { $0.kind != .now }) else { return notice }
        return StudioMessage(text: one.text, button: one.way) { [weak self] in self?.press(.way(one.key)) }
    }
    /// What is so for now and can only be put right in the grid: why it cannot be filled.
    var trouble: String? { desk.says.first { $0.kind == .now && $0.way == nil }?.text }
    /// What autofill is doing, or what the grid is asked for.
    var standing: DeskSaying? { desk.says.first { $0.kind == .now && $0.way != nil } }
    /// Autofill has ended, and what it said of that is still so and has not been read past.
    var hasEnded: Bool {
        guard let run = desk.autofill?.run, run.status == .ended, run.placed, !run.stale else { return false }
        return desk.says.contains { $0.kind == .news }
    }

    // MARK: Pressing

    /// Everything a hand does goes through here. News is about what was just done, so the card lets go of it
    /// at the press after.
    @discardableResult
    func press(_ press: DeskPress) -> DeskPressed {
        guard !isClosed else { return .nothing }
        let old = desk.says.filter { $0.kind == .news }.map(\.key)
        let known = Set(desk.says.map(\.key))
        let before = view, at = entryIndex
        notice = nil
        touched = Self.squares(press, cursor)
        let answer = desk.press(press)
        touched = []
        for key in old where desk.says.contains(where: { $0.key == key }) { desk.press(.dismiss(key)) }
        feel(press, answer, before, at)
        for one in desk.says where one.kind != .now && !known.contains(one.key) {
            AccessibilityNotification.Announcement(one.text).post()
        }
        return answer
    }
    @discardableResult
    func run(_ command: String) -> DeskPressed { press(.command(command)) }

    private static func squares(_ press: DeskPress, _ cursor: Int) -> Set<Int> {
        switch press {
        case .draw(_, let squares): Set(squares)
        case .key(".", _), .command("blackSquares.add"), .command("blackSquares.remove"): [cursor]
        case .square(let square): [square]
        default: []
        }
    }
    private func feel(_ press: DeskPress, _ answer: DeskPressed, _ before: StudioView, _ at: Int?) {
        if answer.refused != nil { return StudioHaptic.refuse() }
        let blacks = view.blocks.symmetricDifference(before.blocks).count
        switch press {
        case .command("hand.place"): StudioHaptic.set(partner: blacks > 0)
        case .command("fill.accept"), .command("fill.acceptAll"), .command("fill.acceptArea"), .word:
            if answer.changed { StudioHaptic.word() }
        case .command("history.undo"), .command("history.redo"): break
        // The letter that completes an entry lands a little harder, as in the room.
        case .key:
            if blacks > 0 { return StudioHaptic.set(partner: blacks > 1) }
            guard let at, before.entries[at].letters == nil, view.entries.indices.contains(at) else { return }
            if view.entries[at].letters != nil { StudioHaptic.word() }
        default: if blacks > 0 { StudioHaptic.set(partner: blacks > 1) }
        }
    }

    /// A command with a button on screen can run.
    func can(_ command: String) -> Bool { desk.commands[command].map { $0.reason == nil } ?? false }
    func undo() { run("history.undo") }
    func redo() { run("history.redo") }
    /// Several letters for the square in hand.
    func rebus(_ letters: String) {
        guard run("fill.rebus").refused == nil else { return }
        for letter in letters { press(.key(String(letter))) }
        press(.key("Enter"))
    }
    /// To a square, without turning when the cursor is there already.
    func goTo(_ square: Int) {
        if square != cursor { press(.square(square)) }
    }
    func turn() { run("select.switch") }

    // MARK: The steps

    func go(_ next: StudioStep) {
        guard next != step else { return }
        letGo()
        // How autofill ended is for where the grid is filled.
        if next == .clues || next == .review {
            for one in desk.says where one.kind == .news { desk.press(.dismiss(one.key)) }
        }
        step = next
        place.step = next.rawValue
        keepPlace()
        writing = false
        showsWords = false
        look()
        // Clues opens on a clue to write, unless one is in hand.
        let isWriting = entry?.letters != nil && entry?.clue == nil
        if next == .clues, !isWriting, view.entries.contains(where: { $0.letters != nil && $0.clue == nil }) {
            press(.nextClue)
        }
    }
    /// What belongs to the step being left stays there.
    private func letGo() {
        if hand != nil { run("hand.cancel") }
        if isAsking { press(.key("Escape")) }
        if isDrawingBlack { run("tool.select") }
        if at.area != nil { run("select.none") }
    }
    func left(_ step: StudioStep) -> Int {
        switch step {
        case .theme: view.left.theme ?? 0
        case .fill: view.left.fill
        case .clues: view.left.clues
        case .review: view.left.review
        }
    }

    /// The commands with a button in each step. Menus ask as they open.
    private static let always = ["history.undo", "history.redo", "autofill.stop", "fill.acceptAll", "fill.clearAll", "autofill.longer"]
    private static let own: [StudioStep: [String]] = [
        .theme: ["autofill.build", "hand.cancel", "hand.turn", "hand.place"],
        .fill: [
            "autofill.grid", "fill.accept", "autofill.area", "fill.clearArea", "select.none", "select.switch",
        ],
        .clues: [], .review: [],
    ]
    /// Have the desk tell what this step shows, and no more: each costs a moment at every letter.
    private func look() {
        var parts: Set<DeskPart> = [.puzzle, .place, .hand, .says, .autofill]
        if step == .fill { parts.insert(.words) }
        if step == .clues { parts.insert(.clues) }
        if step == .review { parts.insert(.review) }
        desk.shows = parts
        desk.watches = Self.always + (Self.own[step] ?? [])
        desk.press(.listWords(limit: step == .fill ? 40 : nil))
    }
    private func show(_ panel: String, _ field: Bool) {
        if panel == "fill" {
            go(.fill)
            showsWords = true
        } else {
            go(.clues)
            if field { writing = true }
        }
    }

    // MARK: What the desk tells

    private func changed(_ parts: Set<DeskPart>) {
        let run = desk.autofill?.run
        let begins = told == nil && run?.status == .working && run?.kind == .fill
        // Letters that were waiting go in before another search begins, and what a search was drawing goes
        // before the letters it left are drawn.
        if !begins, parts.contains(.autofill) { follow(run) }
        if parts.contains(.puzzle), let puzzle = desk.puzzle {
            let next = StudioView(puzzle)
            ink.took(next, cursor: cursor, entry: entrySquares(next), touched: touched)
            view = next
        }
        if begins { follow(run) }
        if parts.contains(.place), place.cursor != cursor || place.dir != dir {
            place.cursor = cursor
            place.dir = dir
            keepPlace()
        }
    }
    private func entrySquares(_ view: StudioView) -> [Int] {
        entryIndex.flatMap { view.entries.indices.contains($0) ? view.entries[$0].squares : nil } ?? []
    }

    /// The search tells what it did step by step, and the grid plays that: close behind a search that is
    /// running, and over a moment once it has ended. The letters go into the puzzle when the last of them is
    /// in the grid.
    private func follow(_ run: DeskAutofill.Run?) {
        guard let run, run.status == .working || !run.placed else {
            // It is over with nothing left to draw, or was let go.
            if told != nil {
                told = nil
                ink.drop()
                ink.took(view, cursor: cursor, entry: [], touched: [])
            }
            return
        }
        guard run.kind == .fill else {
            if run.status == .ended { desk.press(.placed) }
            return
        }
        if told == nil {
            let scope = run.squares.map(Set.init)
            let again = view.suggested.filter { scope?.contains($0) ?? true }
            let own = Set(view.letters.indices.filter { !view.letters[$0].isEmpty && !again.contains($0) })
            let story = desk.story(from: 0)
            told = story?.next ?? 0
            // Some of it was told before: it goes on from where it stopped.
            ink.begin(cols: view.cols, own: own, again: again, story, goesOn: (story?.next ?? 0) > 0 && run.status == .working)
            StudioHaptic.begin()
        } else if ink.isSearching, let story = desk.story(from: told ?? 0) {
            told = story.next
            ink.tell(story)
        }
        guard run.status == .ended, ink.isSearching else { return }
        ink.end { [weak self] in
            guard let self, told != nil else { return }
            told = nil
            desk.press(.placed)
            StudioHaptic.landed()
        }
    }

    // MARK: Keeping it

    /// The page keeps the undo steps by itself, once the hand is still and on leaving.
    private func save() {
        if let next = StudioHome.document(desk.document()) { page.changed(to: next) }
    }
    private func keepPlace() { place.keep(id) }
    func close() {
        guard !isClosed else { return }
        desk.finish()
        publishing.close()
        page.close()
        isClosed = true
        ink.drop()
        desk.close()
    }

    // MARK: The account

    /// Something between this puzzle and the account that the maker should know, or can do something
    /// about. Nil when it is saved, or will be by itself.
    var accountTrouble: StudioMessage? {
        let words = Copy.studio.account.self
        if case .failed(let why) = page.saving, why != .gone {
            let text = why == .full ? Copy.studio.storage.full : Copy.studioPhone.notSaved
            return StudioMessage(text: text, button: Copy.studio.storage.retry) { [page] in Task { await page.save() } }
        }
        switch page.account?.status {
        case .notSignedIn:
            return StudioMessage(text: words.signIn, button: Copy.studioPublish.cannot.signIn) { [weak self] in self?.signIn() }
        case .deleted:
            return StudioMessage(text: words.deleted, button: Copy.studio.gone.action) { [page] in Task { await page.restore() } }
        case .gone:
            return StudioMessage(text: words.gone, button: words.save) { [weak self] in self?.saveToAccount() }
        case .tooNew: return StudioMessage(text: words.newer)
        case .refused(.tooLarge): return StudioMessage(text: words.tooLarge)
        case .refused(.tooMany):
            return StudioMessage(text: words.tooMany, button: Copy.studio.storage.retry) { [page] in Task { await page.save() } }
        case .refused(.other): return StudioMessage(text: words.refused)
        default: return nil
        }
    }
    func signIn() { ways.signIn(id) }
    func saveToAccount() {
        Task { [id, puzzles] in
            do { try await puzzles.saveToAccount(id) } catch {
                notice = StudioMessage(text: error is AccountFull ? Copy.studio.list.full : Copy.studio.list.failed)
            }
        }
    }
    /// Say it once, on the card, when it starts. It stays in Review for as long as it is so.
    /// `isLarge`: the text is too large for the card's lines, so an alert says it.
    func sayAccount(isLarge: Bool) {
        func say(_ message: StudioMessage) {
            if isLarge { alert = message } else { notice = message }
            AccessibilityNotification.Announcement(message.text).post()
        }
        if let copy = page.copyId, copy != saidOfCopy {
            saidOfCopy = copy
            say(StudioMessage(text: Copy.studio.kept.body, button: Copy.studio.kept.action) { [weak self] in self?.ways.puzzle(copy) })
        }
        if let now = page.account?.clashes, now > clashes {
            clashes = now
            say(StudioMessage(text: Copy.studio.account.clash))
        }
        let now = accountTrouble
        guard now?.text != saidOfAccount else { return }
        if now == nil, notice?.text == saidOfAccount { notice = nil }
        saidOfAccount = now?.text
        if let now { say(now) }
    }

    // MARK: Publishing

    var publishView: PublishView {
        let document = page.document
        return publishing.view(errors: check(document, derive(document)), print: printOf(document))
    }
    func publish() {
        press(.leaveClue)
        Task {
            await publishing.publish()
            if publishing.stop == nil { StudioHaptic.done() } else { StudioHaptic.refuse() }
        }
    }
}

extension StudioModel: OpenInStudio {}
extension StudioModel: PuzzleEditor {
    /// Changes from another device are in the puzzle. The grid stays where it is, and so do the cursor and
    /// the step. The desk lets go of a search that was for the grid as it was.
    func took(_ document: StudioDocument) { desk.take(document: document.json.text) }
    var steps: String { desk.history() }
}
#endif
