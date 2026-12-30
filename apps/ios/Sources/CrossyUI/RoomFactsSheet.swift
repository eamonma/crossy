// The room-facts sheet (owner ruling 2026-07-10: the time pill is the room's
// facts; the tap-opened surface is a plain system sheet, 2026-07-12). A tap on
// the time pill mid-solve presents a small sheet, the ShareQRSheet register:
// the room's name, the live clock as the headline, the puzzle's facts, and (for
// the host) the end-game under a hairline, one confirm. The old inflate-from-the
// -pill morph (the PillInflation prototype: metaball / clean / overshoot) retired
// with this: the owner read it as ad-hoc goo, and a system sheet is the same
// verdict the players and share surfaces already earned (RosterMenu, ShareMenu).
//
// The sheet is a mid-solve surface only. At completion the pill seals and stands
// as the record (the frozen clock beside a check); the sheet does not auto-summon
// and a tap on a terminal pill does nothing (SolveScreen gates openFacts to
// ongoing). Post-game stats move to the clue-panel analysis surface, not here.
//
// The words and operations are pure (RoomFactsContent, FactsOperations); the
// clock ticks against `now` on the 1 Hz timeline, the bar clock's own arithmetic.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The sheet's headline clock, one pure rule (pinned): the server's stat leads
/// when it exists (stats arrive only with `gameCompleted`, PROTOCOL.md §6);
/// otherwise the ambient clock's value, which ticks against `now` while the
/// room runs and freezes at the terminal instant (ID-2), exactly the bar
/// clock's own arithmetic. The caller passes the HEADLINE stat seconds —
/// `Stats.headlineSolveSeconds`, active time first with the wall-clock
/// fallback (owner ruling, D29) — so the preference rule lives once, on the
/// stats twin.
public enum RoomFactsClock {
    public static func headline(
        solveTimeSeconds: Int?, firstFillAt: String?, completedAt: String?, now: Date
    ) -> String {
        if let solveTimeSeconds {
            return AmbientClock.display(seconds: solveTimeSeconds)
        }
        return AmbientClock.display(
            firstFillAt: firstFillAt, completedAt: completedAt, now: now)
    }
}

/// The sheet's words, derived once as plain strings so the view renders no
/// arithmetic (the StatsCardContent pattern). Mid-solve the label is the room's
/// name and the detail the puzzle's facts (title, byline, date). The sheet never
/// opens on a completed room (the pill seals instead), but one open when the game is
/// solved renders the completed words while it slides away (SolveScreen dismisses it
/// on the terminal transition, after the content has updated): the solved line over
/// the server's stats.
public struct RoomFactsContent: Equatable, Sendable {
    public let label: String
    public let detail: String?
    /// The room's check record while it runs ("Checked once" / "Checked N times",
    /// PROTOCOL.md §10, D27; design R10): a quiet, neutral line among the facts —
    /// no attribution, matching the wire event's missing `by`. Nil until the first
    /// accepted check. Mid-solve only: after completion the count freezes into
    /// `stats.checkCount`, whose display home is a future analysis-surface row.
    public let checkedLine: String?

    public init(label: String, detail: String?, checkedLine: String? = nil) {
        self.label = label
        self.detail = detail
        self.checkedLine = checkedLine
    }

    public static func make(
        roomName: String,
        puzzleTitle: String?,
        puzzleAuthor: String?,
        puzzleDate: String?,
        completed: Bool,
        totalEvents: Int?,
        participantCount: Int?,
        checkCount: Int = 0,
        sittingCount: Int? = nil
    ) -> RoomFactsContent {
        if completed {
            var parts: [String] = []
            if let totalEvents {
                parts.append(Copy.room.facts.entries(count: totalEvents))
            }
            if let participantCount {
                parts.append(Copy.room.facts.solvers(count: participantCount))
            }
            // The sitting count is context among the facts, never a second stat
            // (owner ruling, D29): the " · " grammar, only at two or more. One
            // sitting, or a frozen pre-D29 stats row (nil), reads exactly as today.
            if let sittingCount, sittingCount >= 2 {
                parts.append(Copy.analysis.stats.sittings(count: sittingCount))
            }
            // Solo or together by the frozen stats' writers (PROTOCOL.md §4), the only
            // count the sheet has.
            let company = CopyCompany(solverCount: nil, participantCount: participantCount)
            return RoomFactsContent(
                label: Copy.completion.solved(company: company.rawValue),
                detail: parts.isEmpty ? nil : parts.joined(separator: " · "))
        }
        // A room called by its puzzle's title does not say the title again under it.
        let facts = [puzzleTitle == roomName ? nil : puzzleTitle, puzzleAuthor, puzzleDate]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
        return RoomFactsContent(
            label: roomName,
            detail: facts.isEmpty ? nil : facts.joined(separator: " · "),
            checkedLine: Self.checkedLine(count: checkCount))
    }

    /// The R10 wording (check.count), natural casing, no zeros: nil before the first check.
    static func checkedLine(count: Int) -> String? {
        count < 1 ? nil : Copy.check.count(count: count)
    }

    /// What a room is called, as its lobby card reads (RoomCardModel.headline): its name, else its
    /// puzzle's title, else its grid's size (common.untitledRoom).
    public static func roomLabel(
        name: String?, puzzleTitle: String?, cols: Int, rows: Int
    ) -> String {
        [name, puzzleTitle]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty } ?? Copy.common.untitledRoom(cols: cols, rows: rows)
    }

    /// The sheet's spoken line: the label, the time, each puzzle fact and the check record,
    /// read as one list in a row (common.list.series). The visible " · " between the puzzle
    /// facts is a separator in code (copy-catalog.md §8), so each fact is its own part.
    public func spokenLine(time: String) -> String {
        var parts = [label, time]
        if let detail { parts += detail.components(separatedBy: " · ") }
        if let checkedLine { parts.append(checkedLine) }
        return CopyList.series(parts)
    }
}

/// The sheet's operations, derived once so the view renders no policy (the
/// RoomFactsContent pattern). Two rows can stand: the room check (any host or
/// solver, PROTOCOL.md §5, §10; D27) above the host's end-game (`POST
/// /games/{id}/abandon`, host only, PROTOCOL.md §12). Both take a confirm step
/// in the view; a participant offered neither sees facts alone, which is fine.
public struct FactsOperations: Equatable, Sendable {
    /// The check row's render facts (design R7): present means the row stands;
    /// enabled only when the grid is full, with the quiet remaining-cells hint
    /// teaching the gate below full.
    public struct Check: Equatable, Sendable {
        /// Playable cells still empty in SEQUENCED state (R9: overlays excluded,
        /// the server's own filledCount gate mirrored).
        public let emptyCells: Int

        public init(emptyCells: Int) {
            self.emptyCells = max(0, emptyCells)
        }

        /// The grid-full gate (PROTOCOL.md §5: checkPuzzle requires a full grid).
        public var isEnabled: Bool { emptyCells == 0 }

        /// The quiet trailing hint while the grid is short; nil at full. Inside
        /// the row's standard height, no extra slot (R7).
        public var hint: String? {
            emptyCells == 0 ? nil : Copy.check.emptySquares(count: emptyCells)
        }
    }

    /// The check row, hosts and solvers only, and only where the transport
    /// carries `checkPuzzle` (R8: the demo's loopback drops it, so the demo
    /// never grows the row). Nil renders nothing.
    public let check: Check?
    /// The host's destructive end-game, offered only to the host (the server
    /// refuses a non-host abandon anyway; the client simply does not show it).
    public let canEndGame: Bool

    public init(check: Check? = nil, canEndGame: Bool) {
        self.check = check
        self.canEndGame = canEndGame
    }

    /// The operations for the local participant. `isHost` gates the destructive
    /// end-game; the check row needs a live check-capable transport (R8), a
    /// playing seat (spectators never see it, PROTOCOL.md §5's host|solver), and
    /// carries the sequenced empty-cell count for its own enable gate (R9).
    public static func make(
        isHost: Bool, isSpectator: Bool, supportsCheck: Bool, emptyCells: Int
    ) -> FactsOperations {
        FactsOperations(
            check: supportsCheck && !isSpectator ? Check(emptyCells: emptyCells) : nil,
            canEndGame: isHost)
    }

    /// The empty set (a spectator non-host, or any state that offers no operations).
    public static let none = FactsOperations(check: nil, canEndGame: false)

    /// How many operation rows render, the sheet-height arithmetic's input.
    public var rowCount: Int {
        (check != nil ? 1 : 0) + (canEndGame ? 1 : 0)
    }

    /// Whether the sheet renders a hairline and any operation rows at all.
    public var hasAny: Bool { rowCount > 0 }
}

/// The facts sheet's pure geometry, pinned in tests (the ShareQRSheetLayout
/// discipline): the detent height is slot arithmetic, never font metrics, so the
/// sheet sizes to exactly its content.
enum RoomFactsSheetLayout {
    static let verticalPadding: CGFloat = 32
    static let horizontalPadding: CGFloat = 24
    static let labelHeight: CGFloat = 18
    static let labelGap: CGFloat = 10
    /// The headline: the timer as the sheet's largest fact (ID-2).
    static let headlineFontSize: CGFloat = 52
    static let timeHeight: CGFloat = 60
    static let detailGap: CGFloat = 10
    static let detailHeight: CGFloat = 18
    /// The checked-count facts line (R10), its own slot (R7: the formula counts
    /// every conditional honestly or the sheet clips).
    static let checkedLineGap: CGFloat = 10
    static let checkedLineHeight: CGFloat = 18
    /// The operations block: air, a hairline, air, then the rows (check above
    /// end-game). The check row's remaining-cells hint renders INSIDE the standard
    /// row height at the trailing edge — no extra slot (R7).
    static let operationsAirAbove: CGFloat = 22
    static let dividerHeight: CGFloat = 1
    static let operationsAirBelow: CGFloat = 14
    static let operationRowHeight: CGFloat = 44
    /// The multiplayer check row is the 48 pt hold-to-propose control, NOT a 44 pt list row
    /// (the Wave 15.10 fix: counting it as 44 clipped the sheet by ~25 pt with the hint
    /// standing). The view pins the control and hint to these exact heights so the detent
    /// arithmetic stays honest (R7).
    static let holdControlHeight: CGFloat = 48
    static let holdHintGap: CGFloat = 4
    static let holdHintHeight: CGFloat = 16

    /// The detent height. `holdCheckRow` swaps ONE of `operationRows` (the check row) from
    /// the standard row height to the hold control's honest slot; `holdHint` adds the
    /// remaining-cells hint's gap and line (R7: every conditional counted honestly, or the
    /// sheet clips). Both flags are inert when no rows stand.
    static func height(
        hasDetail: Bool, hasCheckedLine: Bool, operationRows: Int,
        holdCheckRow: Bool = false, holdHint: Bool = false, notify: CGFloat = 0
    ) -> CGFloat {
        let rowBlock: CGFloat
        if operationRows > 0 {
            let standardRows = CGFloat(operationRows - (holdCheckRow ? 1 : 0))
            rowBlock =
                operationsAirAbove + dividerHeight + operationsAirBelow
                + operationRowHeight * standardRows
                + (holdCheckRow ? holdControlHeight : 0)
                + (holdCheckRow && holdHint ? holdHintGap + holdHintHeight : 0)
        } else {
            rowBlock = 0
        }
        return verticalPadding * 2 + labelHeight + labelGap + timeHeight
            + (hasDetail ? detailGap + detailHeight : 0)
            + (hasCheckedLine ? checkedLineGap + checkedLineHeight : 0)
            + rowBlock
            + (notify > 0 ? notifyGap + notify : 0)
    }

    /// The reader's own switches, under everything else: Plain grid, and being told about clues
    /// (design/solve/ASKING.md A21). Their lines follow the text size, so their height is measured and not
    /// reckoned. Until it is, they are taken to be this high.
    static func switchesHeight(measured: CGFloat, plainGrid: Bool, mute: Bool) -> CGFloat {
        let least: CGFloat = (plainGrid ? operationRowHeight : 0) + (mute ? 60 : 0)
        return least == 0 ? 0 : max(measured, least)
    }
    static let notifyGap: CGFloat = 14
}

/// The facts sheet: a short system sheet in the ShareQRSheet register (a fixed
/// detent, the drag indicator, the room's canvas to the safe area). Chrome stays
/// achromatic (§3): the sheet carries no color, only weight, and the one
/// destructive action shows its red in the system confirm dialog, never the body.
/// The 1 Hz timeline keeps the headline honest while the room runs.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct RoomFactsSheet: View {
    let ground: GridGround
    let content: RoomFactsContent
    /// Already gated by the caller: the check row and the host's end-game
    /// mid-solve, `.none` otherwise.
    let operations: FactsOperations
    let solveTimeSeconds: Int?
    let firstFillAt: String?
    let completedAt: String?
    /// Check the puzzle for the room (PROTOCOL.md §5, §10; D27). Confirmed here
    /// first, then reported; the caller re-derives the grid-full gate at the
    /// confirm tap (design R2) and owns the send.
    let onCheckPuzzle: () -> Void
    /// End the game (host abandon). Confirmed here first, then reported.
    let onEndGame: () -> Void
    /// Solo rooms keep the plain confirm dialog (there is no room to interpose on the
    /// auto-pass); a multiplayer room proposes through a hold-to-propose control that opens
    /// the vote (PROTOCOL.md §10, D32; Wave 15.5). Defaults true so existing callers are
    /// unchanged.
    var soloRoom: Bool = true
    /// The reader's own switch, on when the room is muted. Nil offers none.
    var muted: Binding<Bool>? = nil
    /// The reader's own switch for the maker's pictures (Pictures/). Nil offers none.
    var plainGrid: Binding<Bool>? = nil

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var switchesHeight: CGFloat = 0
    @State private var confirmingCheck = false
    @State private var confirmingEnd = false

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { Color(rgb: ground.tokens.number) }

    var body: some View {
        sheetBody
            #if os(iOS)
                .presentationDetents([
                    .height(
                        RoomFactsSheetLayout.height(
                            hasDetail: content.detail != nil,
                            hasCheckedLine: content.checkedLine != nil,
                            operationRows: operations.rowCount,
                            // The multiplayer check row is the 48 pt hold control, counted
                            // honestly with its hint (R7; the Wave 15.10 clip fix).
                            holdCheckRow: !soloRoom && operations.check != nil,
                            holdHint: !soloRoom && operations.check?.hint != nil,
                            notify: RoomFactsSheetLayout.switchesHeight(
                                measured: switchesHeight, plainGrid: plainGrid != nil, mute: muted != nil)))
                ])
                .presentationDragIndicator(.visible)
            #endif
    }

    private var sheetBody: some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            factsBody(now: timeline.date)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        .confirmationDialog(
            Copy.room.endGame.title,
            isPresented: $confirmingEnd,
            titleVisibility: .visible
        ) {
            // The one destructive confirm (EXPERIENCE.md: abandon, one confirm,
            // plainly worded). The system dialog owns the red; the sheet body
            // stays achromatic (DESIGN.md §3).
            Button(Copy.room.endGame.confirm, role: .destructive, action: onEndGame)
            Button(Copy.room.endGame.cancel, role: .cancel) {}
        } message: {
            Text(verbatim: Copy.room.endGame.body)
        }
    }

    private func factsBody(now: Date) -> some View {
        let time = RoomFactsClock.headline(
            solveTimeSeconds: solveTimeSeconds,
            firstFillAt: firstFillAt, completedAt: completedAt, now: now)
        return VStack(alignment: .leading, spacing: 0) {
            facts(time: time)
            if operations.hasAny {
                operationBlock()
            }
            if muted != nil || plainGrid != nil {
                Color.clear.frame(height: RoomFactsSheetLayout.notifyGap)
                VStack(alignment: .leading, spacing: 0) {
                    if let plainGrid {
                        switchRow(Copy.solve.plainGrid, isOn: plainGrid)
                            .frame(minHeight: RoomFactsSheetLayout.operationRowHeight)
                    }
                    if let muted { muteSwitch(muted) }
                }
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { switchesHeight = $0 }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, RoomFactsSheetLayout.verticalPadding)
        .padding(.horizontal, RoomFactsSheetLayout.horizontalPadding)
    }

    // MARK: Facts (the label, the headline time, the quiet detail)

    private func facts(time: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            // Natural casing: the uppercased small-caps register read wrong on
            // device (owner ruling 2026-07-10).
            Text(verbatim: content.label)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(quiet)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(height: RoomFactsSheetLayout.labelHeight, alignment: .leading)
            Color.clear.frame(height: RoomFactsSheetLayout.labelGap)
            Text(verbatim: time)
                .font(.system(
                    size: RoomFactsSheetLayout.headlineFontSize, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(ink)
                .frame(height: RoomFactsSheetLayout.timeHeight, alignment: .leading)
            if let detail = content.detail {
                Color.clear.frame(height: RoomFactsSheetLayout.detailGap)
                Text(verbatim: detail)
                    .font(.system(size: 15, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(quiet)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(
                        height: RoomFactsSheetLayout.detailHeight, alignment: .leading)
            }
            if let checkedLine = content.checkedLine {
                // The check record (R10): quiet and neutral, no attribution
                // (the wire event carries no `by`, D27).
                Color.clear.frame(height: RoomFactsSheetLayout.checkedLineGap)
                Text(verbatim: checkedLine)
                    .font(.system(size: 15, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(quiet)
                    .lineLimit(1)
                    .frame(
                        height: RoomFactsSheetLayout.checkedLineHeight,
                        alignment: .leading)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: content.spokenLine(time: time)))
    }

    private func muteSwitch(_ isOn: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            switchRow(Copy.asking.mute.mute, isOn: isOn)
            Text(verbatim: Copy.asking.mute.footer)
                .font(.footnote)
                .foregroundStyle(quiet)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func switchRow(_ name: String, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: isOn) {
            Text(verbatim: name)
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(ink)
        }
        .toggleStyle(.ink)
    }

    // MARK: Operations (only what the API already supports, §12)

    private func operationBlock() -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.frame(height: RoomFactsSheetLayout.operationsAirAbove)
            // A deterministic one-point hairline, not a system Divider: the
            // sheet's detent height is pinned arithmetic (RoomFactsSheetLayout),
            // and a hairline's scale-dependent height would unpin it.
            Rectangle()
                .fill(quiet.opacity(0.28))
                .frame(maxWidth: .infinity)
                .frame(height: RoomFactsSheetLayout.dividerHeight)
            Color.clear.frame(height: RoomFactsSheetLayout.operationsAirBelow)
            if let check = operations.check {
                checkRow(check)
            }
            if operations.canEndGame {
                operationRow(
                    Copy.room.endGame.action, systemImage: "xmark.circle",
                    action: { confirmingEnd = true })
            }
        }
    }

    /// The check row (PROTOCOL.md §5, §10; D27), above end-game: enabled only on
    /// a full grid, teaching the gate below full with the quiet remaining-cells
    /// hint at the trailing edge, inside the standard row height (R7). The
    /// confirm is the end-game register exactly but non-destructive (D27: the
    /// client interposes the one confirmation; the command is the confirmed
    /// intent) — plain tint, no red.
    @ViewBuilder
    private func checkRow(_ check: FactsOperations.Check) -> some View {
        if soloRoom {
            soloCheckRow(check)
        } else {
            // Multiplayer: press-and-hold to propose the room vote (PROTOCOL.md §10, D32; Wave
            // 15.5). The vote is the ceremony now, so there is no confirm dialog; releasing
            // early cancels, the completed hold opens the vote for the room to decide.
            // Heights are pinned to the layout constants so the detent arithmetic is honest
            // (R7; the Wave 15.10 clip fix).
            VStack(spacing: RoomFactsSheetLayout.holdHintGap) {
                HoldToProposeButton(
                    title: Copy.check.action, ground: ground, reduceMotion: reduceMotion,
                    enabled: check.isEnabled, onPropose: onCheckPuzzle)
                    .frame(height: RoomFactsSheetLayout.holdControlHeight)
                if let hint = check.hint {
                    Text(verbatim: hint)
                        .font(.system(size: 13, weight: .medium))
                        .monospacedDigit()
                        .foregroundStyle(quiet)
                        .frame(height: RoomFactsSheetLayout.holdHintHeight)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
            }
        }
    }

    /// The solo Check control: the plain confirm dialog (there is no room to interpose on the
    /// auto-pass, so a solo client keeps a confirmation step, PROTOCOL.md §10 client guidance).
    private func soloCheckRow(_ check: FactsOperations.Check) -> some View {
        Button(action: { confirmingCheck = true }) {
            HStack(spacing: 12) {
                Image(systemName: "checkmark.circle")
                    .font(.system(size: 16))
                    .frame(width: 24)
                Text(verbatim: Copy.check.action)
                    .font(.system(size: 16, weight: .medium))
                Spacer(minLength: 0)
                if let hint = check.hint {
                    Text(verbatim: hint)
                        .font(.system(size: 13, weight: .medium))
                        .monospacedDigit()
                        .foregroundStyle(quiet)
                }
            }
            .foregroundStyle(check.isEnabled ? ink : quiet)
            .frame(maxWidth: .infinity)
            .frame(height: RoomFactsSheetLayout.operationRowHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!check.isEnabled)
        .confirmationDialog(
            Copy.check.confirm.title,
            isPresented: $confirmingCheck,
            titleVisibility: .visible
        ) {
            Button(Copy.check.confirm.action, action: onCheckPuzzle)
            Button(Copy.check.confirm.cancel, role: .cancel) {}
        } message: {
            // Word-for-word the web dialog's body: the permanence disclosure (D27's
            // permanent count) reaches every platform the same way.
            Text(verbatim: Copy.check.confirm.body)
        }
    }

    private func operationRow(
        _ title: String, systemImage: String, action: @escaping () -> Void
    ) -> some View {
        // Achromatic like all chrome (DESIGN.md §3): the destructive row reads in
        // ink too, and the red lives in the system confirm dialog.
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 16))
                    .frame(width: 24)
                Text(verbatim: title)
                    .font(.system(size: 16, weight: .medium))
                Spacer(minLength: 0)
            }
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity)
            .frame(height: RoomFactsSheetLayout.operationRowHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
