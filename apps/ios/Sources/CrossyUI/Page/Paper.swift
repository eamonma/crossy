// The page somebody writes on, outside its board: the rings and the notes there, the lines through full clues, and a
// friend's ring where somebody asks. A loop round a clue asks about it, and the page says so as it closes. Anything else is
// a note, which nobody else is shown. The pen is the one that writes on the board (BoardPen), so that its tip is
// down on both at once.

import CrossyHand
import CrossyPen
import Observation
import SwiftUI

/// Whose page this is, and where it is kept.
public struct PageKept: Sendable {
    let shelf: PageShelf
    let game: String
    let account: String

    public init(shelf: PageShelf, game: String, account: String) {
        (self.shelf, self.game, self.account) = (shelf, game, account)
    }
}

@MainActor
@Observable
final class Paper: PenTaking {
    /// Whom to ask about a ringed clue is the room's to say, in its own menu.
    struct Asking: Equatable {
        let id = UUID()
        let clue: String
        /// Round the ring, in the window's points.
        let at: CGRect
    }

    /// Somebody's question, as a ring in their colour that fits the clue on this page.
    struct FriendsRing: Equatable, Identifiable {
        var id: String { "\(clue) \(person.userId)" }
        let clue: String
        let person: RosterMember
        var since: Double?
    }

    /// Ink on its way out.
    struct Fading: Identifiable {
        let id = UUID()
        let path: Path
    }

    private(set) var marks = PageMarks()
    private(set) var strikes = PageStrikes()
    private(set) var friends: [FriendsRing] = []
    /// The line under the pen.
    private(set) var line: PenStroke?
    private(set) var fading: [Fading] = []
    /// A ring that has just closed, until its menu is up.
    private(set) var taken: PageMark.ID?
    private(set) var asking: Asking?
    /// Somebody writes here and has never ringed a clue: the page says once what a ring is for.
    private(set) var saysWhatARingIs = false

    @ObservationIgnored private let hand: BoardPen
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var waiting: Task<Void, Never>?
    @ObservationIgnored private var saving: Task<Void, Never>?
    @ObservationIgnored private var kept: PageKept?

    // What the view tells of the page as it is now.
    @ObservationIgnored private(set) var page = PageNow.empty
    @ObservationIgnored var canAsk: (String) -> Bool = { _ in false }
    @ObservationIgnored var press: (String) -> Void = { _ in }

    /// The pen is up this long and the ring is whole: a second line may belong to it.
    private static let pause = 0.5
    private static let hasRinged = "page.hasRinged"
    static let fade = BoardPen.fade

    init(hand: BoardPen, defaults: UserDefaults = .standard) { (self.hand, self.defaults) = (hand, defaults) }

    func stands(_ page: PageNow) { self.page = page }

    // MARK: - The pen

    /// The tip is on the glass, here or on the board. A finger starts nothing here until it is up.
    var isPenDown: Bool { hand.isDown }

    func comesDown() {
        // A letter under way on the board is whole.
        hand.finish()
        hand.comesDown()
    }

    func goesUp() { hand.goesUp() }

    /// On a clue. In the white it is a dot, or the short bar of a letter.
    func takesPress(at point: (x: Double, y: Double)) -> Bool { page.clue(at: CGPoint(x: point.x, y: point.y))?.clue != nil }

    func draw(_ stroke: PenStroke?, _ phase: BoardPen.Phase) {
        guard hand.room.mayWrite() else {
            line = nil
            return
        }
        waiting?.cancel()
        line = phase == .drawing ? stroke : nil
        if phase == .lifted, let stroke { take(stroke) }
        if phase != .drawing, taken != nil { askSoon() }
    }

    func pressed(_ stroke: PenStroke) {
        line = nil
        if let point = stroke.points.first { finger(at: CGPoint(x: point.x, y: point.y)) }
        if taken != nil { askSoon() }
    }

    /// A press on a clue goes to it.
    func finger(at point: CGPoint) {
        if let clue = page.clue(at: point)?.clue { press(clue.id) }
    }

    private func take(_ stroke: PenStroke) {
        switch marks.take(stroke, on: page) {
        case .ring(let id, let clue):
            defaults.set(true, forKey: Self.hasRinged)
            saysWhatARingIs = false
            SolveHaptics.shared.play(.travelTick)
            taken = canAsk(clue) ? id : nil
        case .note:
            if !defaults.bool(forKey: Self.hasRinged), !saysWhatARingIs { saysWhatARingIs = true }
        case .rubbedOut(let gone):
            fadeOut(gone.values + [[stroke]])
            if let taken, gone[taken] != nil { self.taken = nil }
        }
        save()
    }

    private func askSoon() {
        waiting?.cancel()
        waiting = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.pause))
            guard !Task.isCancelled, let self, let mark = self.marks.all.first(where: { $0.id == self.taken }),
                let clue = mark.ringed, let box = self.marks.places(on: self.page)[mark.id]?.frame
            else { return }
            self.asking = Asking(clue: clue, at: box)
            // The words stay until the menu has come up over them.
            try? await Task.sleep(for: .seconds(0.4))
            if !Task.isCancelled { self.taken = nil }
        }
    }

    private func fadeOut(_ drawings: [[PenStroke]]) {
        let going = drawings.map { Fading(path: PagePath.ink($0)) }
        fading += going
        Task {
            try? await Task.sleep(for: .seconds(Self.fade + 0.05))
            fading.removeAll { one in going.contains { $0.id == one.id } }
        }
    }

    // MARK: - Kept on this iPad

    /// The page as it was left.
    func open(_ kept: PageKept?) async {
        guard let kept, kept.game != self.kept?.game || kept.account != self.kept?.account else { return }
        self.kept = kept
        let before = await kept.shelf.marks(game: kept.game, account: kept.account)
        guard self.kept?.game == kept.game else { return }
        marks.add(before)
    }

    private func save() {
        saving?.cancel()
        saving = Task { [weak self] in
            try? await Task.sleep(for: .seconds(0.8))
            if !Task.isCancelled { self?.keep() }
        }
    }

    /// Before the room, or the app, is out of sight.
    func leaves() {
        guard saving != nil else { return }
        keep()
    }

    private func keep() {
        saving?.cancel()
        saving = nil
        guard let kept else { return }
        let all = marks.all
        Task { await kept.shelf.keep(all, game: kept.game, account: kept.account) }
    }

    // MARK: - What the room has

    private var now: Double { ProcessInfo.processInfo.systemUptime }

    func follow(_ letters: [Int: PageStrikes.Letter], clues: ClueBook, isStill: Bool) {
        strikes.follow(letters, clues: clues, at: isStill ? nil : now)
    }

    func follow(_ asks: [String: AskMark], isStill: Bool) {
        let had = Dictionary(friends.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        friends = asks.sorted { $0.key < $1.key }.flatMap { clue, mark in
            mark.shown.map { person in
                let ring = FriendsRing(clue: clue, person: person, since: isStill ? nil : now)
                return had[ring.id].map { FriendsRing(clue: clue, person: person, since: $0.since) } ?? ring
            }
        }
    }

    /// Something is being drawn by itself.
    var isMoving: Bool { strikes.isMoving || friends.contains { $0.since != nil } }

    func settle() {
        let now = now
        if strikes.isMoving { strikes.settle(before: now - 2) }
        for at in friends.indices where friends[at].since.map({ now - $0 > 1.2 }) ?? false { friends[at].since = nil }
    }
}

/// A hand's lines as shapes to fill.
enum PagePath {
    /// The widths are of a pen on a square this large: a note's is the board's own, and a line through a clue is finer.
    static let (note, friend, strike) = (PageMarks.unit, 32.0, 20.0)

    static func ink(_ strokes: [PenStroke], unit: Double = note) -> Path {
        Hand(drawing: strokes.moved(by: 0, 0, scale: 1 / unit)).path().applying(.init(scaleX: unit, y: unit))
    }

    /// As much of a line as has been drawn, from 0 to 1.
    static func ink(_ stroke: PenStroke, unit: Double, shown: Double) -> Path {
        guard shown < 1 else { return ink([stroke], unit: unit) }
        let count = max(2, Int(Double(stroke.points.count) * shown))
        return ink([PenStroke(began: 0, points: Array(stroke.points.prefix(count)))], unit: unit)
    }
}

private struct PageKeptKey: EnvironmentKey {
    static var defaultValue: PageKept? { nil }
}

extension EnvironmentValues {
    /// Where what is written on this room's page is kept. Nil keeps it for as long as the room is open.
    public var pageKept: PageKept? {
        get { self[PageKeptKey.self] }
        set { self[PageKeptKey.self] = newValue }
    }
}
