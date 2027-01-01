// The local cursor's owner (roadmap I2b): one observable that CrossyGridView
// consumes as render input and the deck and grid gestures drive. The store
// deliberately holds no local selection (it mirrors the server actor; selection
// never crosses the wire), so it lives here, and every transition delegates to
// InputActions, whose navigation flows through the store ring into the engine's
// vectored rules. Board facts arrive through injected closures (the INV-10 rendered
// composite and the terminal freeze), so tests drive the model without a store;
// the GameStore binding is the one convenience initializer.
//
// It also holds the rebus entry (design/solve/REBUS.md), which is always on the cursor's
// square while it is open. Every way the cursor leaves writes the entry first and then
// moves (R13); an unchanged or empty entry writes nothing (R14, R16); a frozen room closes
// it without writing (R17). Nothing of an entry reaches the wire until it is written.

import CrossyStore
import Observation

@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class SelectionModel {
    /// The cursor: a cell and a solving axis, always on a playable cell.
    public private(set) var selection: GridSelection

    /// The rebus entry in flight, on the cursor's square; nil when none is open.
    public private(set) var rebus: RebusEntry?

    /// Bumped once for each letter refused at the cap (R9). The room turns each bump into
    /// a light error haptic, a shake and the spoken `full` line.
    public private(set) var rebusRefusals = 0

    /// Bumped once for each rebus entry written. The room retires the first-time line on
    /// the first (R25).
    public private(set) var rebusWrites = 0

    /// Pencil mode (D33): letters typed while it is on write pencil. Local to this device
    /// and this room, off every time a room opens, and never persisted: a remembered mode
    /// is the "why are all my letters grey" bug. The model is built once per room.
    public private(set) var isPencilOn = false

    private var puzzle: GridPuzzle
    /// A square's rendered value (INV-10's composite), nil when it is empty.
    @ObservationIgnored private let renderValue: (Int) -> String?
    @ObservationIgnored private let isFrozen: () -> Bool
    /// Places a value: the cell, the value, whether it is pencil (D33), and the hand it was written in (D54).
    @ObservationIgnored private let sendPlace: (Int, String, Bool, String?) -> Void
    @ObservationIgnored private let sendClear: (Int) -> Void
    /// The person's navigation settings, read fresh on every keystroke so a change in
    /// Settings applies live to the open room (personal-settings slice 1). It arrives as
    /// a closure over the app's local store; the default reproduces the pre-slice behavior.
    @ObservationIgnored private let navigationPrefs: () -> BoardNavigation.NavigationPrefs

    public init(
        puzzle: GridPuzzle,
        renderValue: @escaping (Int) -> String?,
        isFrozen: @escaping () -> Bool,
        sendPlace: @escaping (Int, String, Bool, String?) -> Void,
        sendClear: @escaping (Int) -> Void,
        navigationPrefs: @escaping () -> BoardNavigation.NavigationPrefs = { .default }
    ) {
        self.puzzle = puzzle
        self.renderValue = renderValue
        self.isFrozen = isFrozen
        self.sendPlace = sendPlace
        self.sendClear = sendClear
        self.navigationPrefs = navigationPrefs
        self.selection = InputActions.initialSelection(puzzle)
    }

    /// The store binding: values read the INV-10 rendered composite (sequenced state
    /// painted with the overlay), the freeze reads the terminal status, and
    /// mutations go through the store's command path. Navigation prefs arrive as a
    /// closure the composition root supplies over the app's local settings store; the
    /// default keeps the pre-slice behavior for callers that pass none.
    public convenience init(
        store: GameStore, puzzle: GridPuzzle,
        navigationPrefs: @escaping () -> BoardNavigation.NavigationPrefs = { .default }
    ) {
        self.init(
            puzzle: puzzle,
            renderValue: { store.renderValue($0) },
            isFrozen: { store.status != .ongoing },
            sendPlace: { store.placeLetter(cell: $0, value: $1, pencil: $2, hand: $3) },
            sendClear: { store.clearCell(cell: $0) },
            navigationPrefs: navigationPrefs)
    }

    public var isRebusActive: Bool { rebus != nil }

    /// The room's REST geometry replacing the construction stand-in (the one-host
    /// arrival, DESIGN.md §4): the live room builds this model ONCE over a 1x1
    /// placeholder so the view's `@State` pin holds a single instance for the
    /// room's whole life, then re-targets it here when the real grid arrives. The
    /// cursor restarts at the new puzzle's initial cell (a stand-in cursor means
    /// nothing on the real grid) and an open rebus entry closes without writing (the
    /// board going away, R17; impossible pre-board, but the rule is total).
    public func retarget(puzzle: GridPuzzle) {
        self.puzzle = puzzle
        rebus = nil
        isPencilOn = false
        selection = InputActions.initialSelection(puzzle)
    }

    // MARK: - Intents

    /// A deck key. In a rebus entry, letters grow it, Backspace trims it (and closes it
    /// when it is already empty), and the Rebus key is Done. Outside one, letters and
    /// Backspace follow the vectored rules and the Rebus key opens an entry.
    ///
    /// `invertsPencil` writes one letter in the other mode (a hardware Shift held while
    /// typing, D33) and leaves the mode as it was. Inside an entry it means nothing: the
    /// entry is one value in one mode (R11).
    public func press(_ key: DeckKey, invertsPencil: Bool = false) {
        if let entry = rebus {
            press(key, in: entry)
            return
        }
        switch key {
        case .letter(let character):
            apply(InputActions.letter(env(), character), pencil: isPencilOn != invertsPencil)
        case .backspace:
            apply(InputActions.backspace(env()))
        case .rebus:
            openRebus()
        }
    }

    /// One step of a held Backspace (design/solve/UX.md, 17.6; KeyRepeat feeds it): the
    /// tap's rules, never crossing into the previous word. In a rebus entry it trims the
    /// entry and stops at empty, never closing it (a fresh press does, R15). Returns
    /// whether the step changed anything; false ends the repeat.
    public func repeatBackspace() -> Bool {
        if let entry = rebus {
            guard !entry.letters.isEmpty, let next = entry.backspace() else { return false }
            rebus = next
            return true
        }
        guard let effect = InputActions.heldBackspace(env()) else { return false }
        apply(effect)
        return true
    }

    /// A grid tap through I2a's closure: move the cursor, or toggle direction on
    /// the selected cell; blocks are ignored. A tap on the composing square keeps the
    /// entry's value to add to it, never turning the cursor (R18); a tap anywhere else
    /// writes the entry and then moves (R13).
    public func tap(cell: Int) {
        if let entry = rebus, cell == entry.cell {
            keepRebus()
            return
        }
        guard let next = InputActions.tap(env(), cell: cell) else { return }
        leaveRebus()
        selection = next
    }

    /// A clue-browser jump (the web's clueClick, via ClueBrowserList.jumpTarget):
    /// land on the given cell with the given axis, unconditionally. Blocks and
    /// out-of-range cells are refused (a malformed clue must not strand the
    /// cursor); an open rebus entry is written first (R13).
    public func jump(to target: GridSelection) {
        guard target.cell >= 0, target.cell < puzzle.cellCount,
            !puzzle.blocks.contains(target.cell)
        else { return }
        leaveRebus()
        selection = target
    }

    /// A grid swipe or a verb key: along the solving direction is next/previous word,
    /// across it toggles (root DESIGN.md §5). An open rebus entry is written first (R13).
    public func swipe(_ intent: SwipeIntent) {
        leaveRebus()
        switch intent {
        case .nextWord:
            apply(InputActions.nextWord(env()))
        case .previousWord:
            apply(InputActions.previousWord(env()))
        case .toggleDirection:
            apply(InputActions.toggleDirection(env()))
        }
    }

    /// A hardware arrow (HardwareKeyMap): one square along the axis, or a toggle across
    /// it. An open rebus entry is written first (R13).
    public func arrow(isAcross: Bool, forward: Bool) {
        leaveRebus()
        apply(InputActions.arrow(env(), isAcross: isAcross, forward: forward))
    }

    /// Hardware Space (HardwareKeyMap): clear and advance inside the word. Inside a rebus
    /// entry it does nothing (R11).
    public func space() {
        guard rebus == nil else { return }
        apply(InputActions.space(env()))
    }

    /// The pencil key and the hardware `.` (D33): flip the mode for the letters that follow.
    /// An open rebus entry shows the change at once and is written in the new mode (R11).
    public func togglePencil() {
        isPencilOn.toggle()
    }

    // MARK: - By hand (Pen/)

    /// A letter written in a square, in its hand. It is a letter as a key's is: a frozen room takes none, and in the
    /// square of an open rebus entry it is the entry's next letter and has no hand, since a hand is of one letter. The
    /// cursor stays where the pen is. `isGuess` is the mode the letter was written in, the room's own where nil (D33).
    public func write(cell: Int, value: Character, hand: String?, isGuess: Bool? = nil) {
        guard !isFrozen(), cell >= 0, cell < puzzle.cellCount, !puzzle.blocks.contains(cell) else { return }
        if let entry = rebus, entry.cell == cell {
            press(.letter(value), in: entry)
        } else {
            sendPlace(cell, String(value), isGuess ?? isPencilOn, hand)
        }
    }

    /// A square scribbled out: what is in it goes, and an entry open on it closes unwritten.
    public func rubOut(cell: Int) {
        guard !isFrozen() else { return }
        if rebus?.cell == cell { rebus = nil }
        if renderValue(cell) != nil { sendClear(cell) }
    }

    // MARK: - The rebus entry

    /// The Rebus key, Escape or Insert (R1, R3): open an entry on the cursor's square,
    /// holding its value selected (R5). Only while the room is ongoing (R4).
    public func openRebus() {
        guard rebus == nil, !isFrozen() else { return }
        rebus = RebusEntry.open(cell: selection.cell, value: renderValue(selection.cell))
    }

    /// A tap on the lens or the composing square (R18): keep the value and add to it.
    public func keepRebus() {
        rebus = rebus?.kept()
    }

    /// Done, Return and Escape (R12): write the entry and step on exactly as a typed letter
    /// in its square would. An entry that writes nothing closes with the cursor in place
    /// (R14, R16).
    public func commitRebus() {
        guard let entry = rebus else { return }
        rebus = nil
        guard !isFrozen(), let write = entry.write else { return }
        rebusWrites += 1
        apply(InputActions.rebus(env(), write.value), pencil: isPencilOn)
    }

    /// The room completing or ending, a seat becoming a spectator, the board going away
    /// (R17): close the entry without writing.
    public func closeRebus() {
        rebus = nil
    }

    private func press(_ key: DeckKey, in entry: RebusEntry) {
        switch key {
        case .letter(let character):
            switch entry.typing(character) {
            case .grew(let next): rebus = next
            case .full: rebusRefusals += 1
            case .ignored: break
            }
        case .backspace:
            rebus = entry.backspace()
        case .rebus:
            commitRebus()
        }
    }

    /// Every move away writes the entry first, then moves (R13): no typing advance, the
    /// move is the move. A frozen room writes nothing (R17).
    private func leaveRebus() {
        guard let entry = rebus else { return }
        rebus = nil
        guard !isFrozen(), let write = entry.write else { return }
        rebusWrites += 1
        sendPlace(write.cell, write.value, isPencilOn, nil)
    }

    // MARK: - Plumbing

    private func env() -> InputEnv {
        InputEnv(
            puzzle: puzzle,
            filled: Set((0..<puzzle.cellCount).filter { renderValue($0) != nil }),
            selection: selection,
            frozen: isFrozen(),
            navigationPrefs: navigationPrefs())
    }

    /// `pencil` styles the effect's place; navigation never reads it (a pencil letter fills
    /// a square like ink, D33), so the input transforms stay pencil-blind.
    private func apply(_ effect: InputEffect, pencil: Bool = false) {
        for mutation in effect.mutations {
            switch mutation {
            case .place(let cell, let value):
                sendPlace(cell, value, pencil, nil)
            case .clear(let cell):
                sendClear(cell)
            }
        }
        selection = effect.selection
    }
}
