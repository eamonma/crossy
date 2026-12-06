// The clue bar and the clue browser as ONE glass surface (owner ruling 2026-07-10;
// SP-i1's melt): the bar's frame and corner radius interpolate with gesture
// progress into the browser panel and pour back down. The gesture discipline is the
// point (SP-i1's prototype spasmed because implicit animations retargeted per
// tick): while the finger is down, geometry tracks the finger DIRECTLY through
// GlassMorph with animations suppressed; the one animation runs on release, settle
// up or pour back (GlassSettle). No glassEffectID swap anywhere (it snaps), no
// system sheet (SP-i5: grow-then-swap, and it dims the room inert; this panel is a
// custom overlay and the grid stays live behind it).
//
// The bar's row IS the browser's pinned row: it rides the surface's top edge
// through the whole morph, so the melt needs no crossfade of the bar itself, only
// the list fading in beneath (GlassMorphContent). Chrome emphasis is achromatic
// (DESIGN.md §3); the one color the surface ever carries is a presence glint, a
// person passing beneath.
//
// 17.4 (design/solve/UX.md, "The clue list"): mid-solve the melt runs DOWN. The slot
// holds its top edge as the pinned header and the list unrolls over the keys, never
// over the board; the completed sheet still rises from the Analysis door. Every
// direction-sensitive rule (finger mapping, flick, the list's swipe dismissal) reads
// the morph's own `opensDownward`, so one gesture site serves both.

import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
@MainActor
struct ClueChrome: View {
    let ground: GridGround
    let morph: GlassMorph
    let current: ClueEntry?
    let acrossRows: [ClueBrowserList.Row]
    let downRows: [ClueBrowserList.Row]
    /// Teammates whose cursors sit under the bar's clue right now (glint inputs).
    let glintMarks: [PresenceMark]
    let chrome: RoomChromeModel
    /// Completion turns the browser into a tabbed surface (owner ruling
    /// 2026-07-13): the pinned row becomes the gold Analysis door, and the open
    /// panel carries a Clues/Analysis pair. False mid-solve, where the chrome is
    /// only ever the clue browser (there is no analysis until the room completes).
    let completed: Bool
    /// The analysis fetch's state, rendered in the Analysis tab: loading, absent,
    /// or the first-correct bundle (RoomAnalysis). Read only when `completed`.
    let analysisPhase: AnalysisModel.Phase
    /// The room's people, for the Analysis legend and moment cards (names and the
    /// roster colors). Same list the roster menu reads.
    let analysisMembers: [RosterMember]
    let selfUserId: String?
    /// The isolated solver on the settled record, or nil at the full record: the
    /// Analysis legend rows' selected state (CompletionModel.isolation).
    let isolatedSolverId: String?
    /// Isolate a solver from their legend row, or nil while isolation is
    /// unavailable (the bloom still playing): the rows render as the plain
    /// labels they always were then.
    let onIsolateSolver: ((String) -> Void)?
    /// The share card affordance's state machine (Wave 14.5), threaded into the
    /// Analysis header, or nil for a composition with no server card to mint.
    let shareCard: ShareCardModel?
    /// Report the "Share card" tap (AD-2: the app target owns the mint, PNG fetch, and
    /// activity sheet). Nil hides the affordance, so it and `shareCard` travel together.
    let onShareCard: (() -> Void)?
    /// Transient panels yield to intent (DESIGN.md §4): any touch on the clue
    /// chrome is intent, so the room dismisses an open roster or stats card
    /// through this while the touch still lands here. Fired by the surface's
    /// simultaneous tap and by the melt drag's first tick.
    let onDismissTransients: () -> Void
    let onJump: (ClueEntry) -> Void
    /// The clue slot's dress (design/solve/UX.md, Home Row): the device class picks
    /// the type step, and the run-in label column is fixed for the puzzle's life so
    /// the clue's first glyph has one position.
    let deviceClass: SolveDeviceClass
    /// The slot's type at the system text size, clamped at AX1 (SlotTypeScale): the
    /// same scale the layout built the slot's height from, so measure, draw and frame
    /// agree (design/solve/ACCESSIBILITY.md, A1).
    let slotType: SlotTypeScale
    let labelColumn: CGFloat
    /// The reader's type (a7): the open header's clue at the full requested size,
    /// unclamped, with its own run-in column at that size.
    let readerType: SlotTypeScale
    let readerLabelColumn: CGFloat
    /// The clue list's rows, numbers and section headers at the text size (a7).
    let listType: ClueListTypeScale
    /// An open rebus entry composes in the slot's own frame (the interim rebus rule:
    /// composing moves nothing); nil shows the clue.
    let rebusBuffer: String?
    /// The slot as VoiceOver's hub (SlotAccessibility, ACCESSIBILITY.md): the room's
    /// value and acts. Nil for a caller with none (the labs).
    var slotAccessibility: SlotAccessibility? = nil

    @State private var dragBase: CGFloat = 0
    @State private var isDragActive = false
    /// The swipe-down dismissal (sheet grammar): true while a downward drag on
    /// the open panel owns the melt. The list freezes for the takeover's life
    /// so surface and scroll never fight over one finger.
    @State private var dismissTakeover = false
    @State private var dismissBase: CGFloat = 0
    /// The drag's translation at takeover, subtracted out so the scrub starts
    /// at the finger with no jump (the decision distance never moves glass).
    @State private var dismissBaseTranslation: CGFloat = 0
    /// Whether the clue list rests at its top (ScrollGeometry, iOS 18+): the
    /// system-sheet arbitration fact. Opens true because the list opens at its
    /// top; on the macOS test host (no scroll geometry below 15) it simply
    /// stays true, and no gesture runs headlessly anyway.
    @State private var listAtTop = true
    /// Whether the clue list rests at its end: the mirrored arbitration fact for the
    /// list over the keys (17.4), which rolls back UP. Opens false: the list opens at
    /// the current clue, and only a reported end lets an upward drag take the surface.
    @State private var listAtEnd = false
    @State private var glint: GlintEvent?
    @State private var glintKey = 0
    @State private var glintSeen: Set<String> = []
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private struct GlintEvent: Equatable {
        let key: Int
        let color: CrossyDesign.RGBColor
    }

    var body: some View {
        let progress = chrome.meltProgress
        let frame = morph.frame(at: progress)
        let topRadius = morph.cornerRadius(at: progress)
        // The completed melt docks as a bottom sheet: its bottom corners flatten
        // into the phone's own edge as it opens (owner ask 2026-07-13), melting
        // from the rest capsule toward square with progress. Mid-solve (and at
        // rest) the surface is a uniform capsule/card, the bottom tracking the top.
        let bottomRadius =
            completed ? GlassMorph.lerp(morph.restCornerRadius, 0, progress) : topRadius
        let radii = RectangleCornerRadii(
            topLeading: topRadius, bottomLeading: bottomRadius,
            bottomTrailing: bottomRadius, topTrailing: topRadius)
        let shape = UnevenRoundedRectangle(cornerRadii: radii, style: .continuous)

        let header = headerHeight(at: progress)
        // The clear space between the reader's region and the list's (a7), arriving
        // with the list; the hairline sits in its middle.
        let gap = listGap * progress
        ZStack(alignment: .top) {
            browserList
                .opacity(GlassMorphContent.listOpacity(at: progress))
                .allowsHitTesting(progress >= 1)
                // The list clears the pinned row: the slot's constant height at
                // rest, the reader's region and the gap while the list is open
                // (17.4, a7). It never draws above its own top.
                .padding(.top, header + gap)
            if unrolls {
                // The header's floor while the list is open: one quiet hairline,
                // arriving with the list, in clear air on both sides.
                Rectangle()
                    .fill(Color(rgb: ground.tokens.ink).opacity(0.08))
                    .frame(height: 1)
                    .padding(.horizontal, 14)
                    .offset(y: header + gap / 2 - 0.5)
                    .opacity(GlassMorphContent.listOpacity(at: progress))
                    .allowsHitTesting(false)
            }
            pinnedRow(open: progress > 0.5, progress: progress, height: header)
        }
        .frame(width: frame.width, height: frame.height, alignment: .top)
        .clipShape(shape)
        .modifier(ChromeGlassSurface(cornerRadii: radii))
        .overlay {
            if let glint, progress < 0.1 {
                GlintSweep(color: glint.color, reduceMotion: reduceMotion)
                    .clipShape(shape)
                    .allowsHitTesting(false)
            }
        }
        .contentShape(shape)
        // Simultaneous, so the chevrons, the toggle, and the browser's rows
        // all keep firing while an open roster or stats card yields (DESIGN.md
        // §4: the touch dismisses AND lands, never one or the other).
        .simultaneousGesture(TapGesture().onEnded { onDismissTransients() })
        // The swipe-down dismissal (owner ask 2026-07-10): simultaneous, so
        // the list's scroll and the rows' taps stay live until the takeover
        // rule fires; PanelDismiss then arbitrates exactly as system sheets
        // do (drag anywhere while the list rests at its top; otherwise the
        // list scrolls, and a pull that runs the list into its top hands the
        // surface over mid-gesture).
        .simultaneousGesture(dismissDrag)
        // The slot's frame is a constant of the layout (Home Row): nothing here
        // breathes, so the only animation the surface ever runs is the melt's own
        // settle (SP-i1).
        .position(x: frame.midX, y: frame.midY)
        .onChange(of: glintMarks.map(\.userId)) { _, ids in
            glintChanged(ids)
        }
        .task(id: glint?.key) {
            guard glint != nil else { return }
            try? await Task.sleep(for: .milliseconds(750))
            glint = nil
        }
    }

    // MARK: The pinned row (the bar)

    /// The clue list over the keys (17.4): mid-solve the surface holds its top edge
    /// at the slot and unrolls down over the deck. The completed sheet still rises.
    private var unrolls: Bool { !completed && morph.opensDownward }

    /// The open header (17.4), which a7 made the reader: the slot's own height, or
    /// taller when the current clue at the reader's full size needs more, until the list
    /// would keep fewer than two rows; past that its lines scroll in a window of whole
    /// lines (ClueReader). Grows downward only, into the list's area. A rebus entry
    /// composes in the slot's frame and never grows it.
    private var readerHeader: ClueReader.Header? {
        guard unrolls, rebusBuffer == nil, let current else { return nil }
        return ClueReader.header(
            restHeight: morph.rest.height, panelHeight: morph.open.height,
            lineHeight: ClueSlotMeasure.lineHeight(fontSize: readerType.clue),
            lines: ClueSlotContent.readerLines(
                current, scale: readerType, labelColumn: readerLabelColumn,
                slotWidth: morph.rest.width),
            listRowLine: listType.rowLine)
    }

    private var openHeaderHeight: CGFloat { readerHeader?.height ?? morph.rest.height }

    /// The clear space under the reader, the hairline in its middle (a7). Over the keys
    /// only; the completed sheet keeps its own register.
    private var listGap: CGFloat {
        guard unrolls else { return 0 }
        return readerHeader?.listGap ?? ClueReader.listGap(rowLine: listType.rowLine)
    }

    private var readerScrolls: Bool { readerHeader?.scrolls ?? false }

    /// The pinned row's height at a progress: the slot's at rest, walking to the open
    /// header's with the melt so the words settle as the list unrolls.
    private func headerHeight(at progress: CGFloat) -> CGFloat {
        GlassMorph.lerp(morph.rest.height, openHeaderHeight, progress)
    }

    private func pinnedRow(open: Bool, progress: CGFloat, height: CGFloat) -> some View {
        Group {
            if completed {
                completedPinnedRow(progress: progress)
            } else {
                cluePinnedRow(open: open, height: height)
            }
        }
        // The row is the slot's constant frame at rest (Home Row): one height per
        // device class, whatever the clue. Open over the keys it may grow downward
        // to show the clue in full (17.4); its top edge never moves.
        .frame(height: height)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        // High priority or the row's buttons win the touch and the melt never
        // scrubs (a plain .gesture ranks BELOW child gestures; owner device
        // finding 2026-07-10). The 12 pt floor keeps taps flowing to the
        // buttons (the chevrons, the door, the tab segment), and the row alone
        // carries the drag so the open panel's list scrolls freely beneath it. A
        // reader whose clue scrolls (a7) gives its vertical drags to its own lines;
        // the tap, a row tap and the list's own drag still close the panel.
        .highPriorityGesture(meltDrag, including: open && readerScrolls ? .subviews : .all)
    }

    /// The clue slot's rest content mid-solve (Home Row): all text, the label run in
    /// at a fixed position (previous and next moved to the deck's verb row). A tap
    /// opens the browser; the whole row melts open into it. While a rebus entry is
    /// open the slot shows the entry instead, in the same frame.
    private func cluePinnedRow(open: Bool, height: CGFloat? = nil) -> some View {
        let slotSize = CGSize(width: morph.rest.width, height: height ?? morph.rest.height)
        return Button(action: toggle) {
            ZStack {
                if let rebusBuffer {
                    RebusSlotContent(
                        ground: ground, tag: current?.tag, buffer: rebusBuffer,
                        slotType: slotType, labelColumn: labelColumn
                    )
                    .transition(.opacity)
                } else {
                    ClueSlotContent(
                        ground: ground, current: current, deviceClass: deviceClass,
                        slotType: slotType, labelColumn: labelColumn, slotSize: slotSize,
                        // Open over the keys, the header is the reader: the clue in
                        // full at the full text size (a7); at rest the slot keeps
                        // its own clamped steps.
                        expanded: open && unrolls,
                        readerType: readerType, readerLabelColumn: readerLabelColumn,
                        reader: open && unrolls ? readerHeader : nil
                    )
                    .transition(.opacity)
                }
            }
            .frame(width: slotSize.width, height: slotSize.height, alignment: .topLeading)
            // The reader never draws below its own region (a7): the list starts under
            // the hairline, and no glyph of either crosses it.
            .clipped()
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.16), value: rebusBuffer == nil)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .modifier(
            SlotAccessibilityModifier(slot: slotAccessibility, listOpen: open, toggleList: toggle))
    }

    /// The completed pinned row (owner ruling 2026-07-13): the gold Analysis door
    /// at rest, crossfading into the Clues/Analysis segmented control as the panel
    /// opens. The door "becomes" the tabs (the owner's words); both ride the
    /// surface's top edge, so the melt needs no separate header row.
    private func completedPinnedRow(progress: CGFloat) -> some View {
        ZStack {
            // The rest content follows the active tab (owner ruling 2026-07-13):
            // the gold Analysis door on the Analysis tab, the plain clue bar on the
            // Clues tab, so collapsing while browsing clues shows the clue, not the
            // door. Both crossfade into the segmented control as the panel opens.
            Group {
                if chrome.analysisTab == .clues {
                    cluePinnedRow(open: false)
                } else {
                    analysisDoor
                        .padding(.horizontal, 10)
                }
            }
            .opacity(1 - Double(min(1, progress * 1.4)))
            .allowsHitTesting(progress < 0.5)

            tabSegment
                .padding(.horizontal, 10)
                .opacity(Double(max(0, progress * 1.4 - 0.4)))
                .allowsHitTesting(progress > 0.5)
        }
    }

    /// The gold door: the finished bar's affordance into the analysis (the web's
    /// completed clue bar), shown at rest on the Analysis tab. A tap melts the panel
    /// open there.
    private var analysisDoor: some View {
        Button {
            chrome.analysisTab = .analysis
            settle(open: true)
        } label: {
            HStack(spacing: 10) {
                Text(verbatim: "ANALYSIS")
                    .font(.system(size: 12, weight: .semibold))
                    .tracking(1.4)
                    .foregroundStyle(Color(rgb: AnalysisPalette.goldText(ground)))
                Spacer(minLength: 0)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color(rgb: AnalysisPalette.gold(ground)))
            }
            // A little more air inside the capsule than the row's own inset
            // (owner device finding 2026-07-13).
            .padding(.horizontal, 8)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: "See the analysis"))
    }

    /// The Clues/Analysis segmented control, shown once the panel is open: a single
    /// Liquid Glass thumb that slides between the tabs (GlassSegmentedTabs, the
    /// matchedGeometry slide). The active tab writes RoomChromeModel.analysisTab,
    /// remembered across a dismiss-and-reopen; the gold dot marks Analysis when it
    /// is not the tab showing.
    private var tabSegment: some View {
        AnalysisTabPicker(
            selection: Binding(
                get: { chrome.analysisTab },
                set: { chrome.analysisTab = $0 }))
            // The poured-open sheet is full width, so hold the segmented control
            // off the rounded top corners; the pinned row's own inset is tuned
            // for the rest capsule, not the full-bleed sheet.
            .padding(.horizontal, 12)
    }

    // MARK: The browser list

    private var browserList: some View {
        // One ScrollView for both tabs, so the swipe dismissal's edge-of-list
        // arbitration (ListEdgeReporter -> PanelDismiss) works the same whichever
        // tab shows. The Analysis tab appears only once the room is completed; mid-
        // solve this is always the clue sections.
        ScrollViewReader { proxy in
            scrollingList
                // Over the keys (17.4) the list keeps its open height for the whole
                // melt, so the surface unrolls over a list already in place, and the
                // scroll to the current clue lands in its final viewport.
                .frame(
                    height: unrolls ? max(0, morph.open.height - openHeaderHeight - listGap) : nil)
                // The list never draws above its own top: the hairline and the reader
                // stay clear of it (a7).
                .clipped()
                .onChange(of: chrome.meltProgress > 0) { _, opening in
                    if opening { scrollToCurrent(proxy) }
                }
                .onAppear {
                    if chrome.meltProgress > 0 { scrollToCurrent(proxy) }
                }
        }
    }

    /// The list opens at your clue (17.4): its row centred where the list allows, in
    /// the current direction's section. No scroll animation: the list is still
    /// invisible when this runs (it fades in late), so it arrives already there.
    private func scrollToCurrent(_ proxy: ScrollViewProxy) {
        guard !completed || chrome.analysisTab == .clues,
            let id = ClueBrowserList.openingRowId(across: acrossRows, down: downRows)
        else { return }
        var transaction = Transaction()
        transaction.animation = nil
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            proxy.scrollTo(id, anchor: .center)
        }
    }

    private var scrollingList: some View {
        ScrollView {
            if completed, chrome.analysisTab == .analysis {
                AnalysisPanel(
                    phase: analysisPhase,
                    members: analysisMembers,
                    selfUserId: selfUserId,
                    ground: ground,
                    isolatedSolverId: isolatedSolverId,
                    onIsolateSolver: onIsolateSolver,
                    shareCard: shareCard,
                    onShareCard: onShareCard)
            } else {
                // Not lazy: a lazy stack lays out rows on estimated heights, and at large
                // text sizes the estimate misses by whole rows, so the list opened a row
                // off your clue (a7). A puzzle's clues are a few hundred short rows at
                // most; measuring them all is what makes the opening scroll exact.
                VStack(alignment: .leading, spacing: 0) {
                    section(title: ClueSpeech.directionName(isAcross: true), rows: acrossRows)
                    section(title: ClueSpeech.directionName(isAcross: false), rows: downRows)
                }
                .padding(.bottom, 14)
            }
        }
        .scrollIndicators(.hidden)
        // The completed sheet's frame overshoots the safe-area bottom by
        // sheetBottomBleed so the display's corners clip it (SolveScreen's melt
        // geometry), which puts the viewport's bottom edge off-screen. Margin
        // the content by the same bleed so fully-scrolled content lands at the
        // safe-area bottom instead of under the home indicator. Mid-solve the
        // panel's bottom is anchored on-screen, so no margin then.
        .contentMargins(
            .bottom, completed ? ChromeLayout.sheetBottomBleed : 0, for: .scrollContent)
        // The takeover freezes the list (isScrollEnabled off cancels a live
        // pan), so once the surface owns the finger the scroll never fights it.
        .scrollDisabled(dismissTakeover)
        .modifier(ListEdgeReporter(listAtTop: $listAtTop, listAtEnd: $listAtEnd))
        // The fade starts at the list's own top, under the hairline, and is deep enough
        // to dissolve a row at the list's type (a7).
        .modifier(SoftTopEdge(enabled: unrolls, depth: max(18, (listType.rowLine * 0.6).rounded())))
    }

    @ViewBuilder
    private func section(title: String, rows: [ClueBrowserList.Row]) -> some View {
        Text(verbatim: title.uppercased())
            // The list scales fully with the text size (a7; ClueListTypeScale).
            .font(.system(size: listType.header, weight: .semibold))
            .tracking(1.2)
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .padding(.horizontal, 18)
            .padding(.top, 12)
            .padding(.bottom, 4)
            // A heading, so VoiceOver's headings rotor jumps between Across and Down.
            .accessibilityLabel(Text(verbatim: title))
            .accessibilityAddTraits(.isHeader)
        ForEach(rows) { row in
            browserRow(row)
        }
    }

    private func browserRow(_ row: ClueBrowserList.Row) -> some View {
        Button {
            onJump(row.clue)
            settle(open: false)
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: "\(row.clue.number)")
                    .font(.system(size: listType.number, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .frame(width: listType.numberColumn, alignment: .trailing)
                // Styled clue prose when the clue carries runs, plain otherwise
                // (byte-identical to the old verbatim). The base size and weight match
                // the .font below, so italic and bold stay relative to this row's font
                // and sub/sup shrink within it; sub/sup line-height containment lives in
                // the mapper, so a tight list row never grows.
                Text(
                    clueProse: row.clue, size: listType.row,
                    weight: row.isCurrent ? .semibold : .regular
                )
                .font(.system(size: listType.row, weight: row.isCurrent ? .semibold : .regular))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .multilineTextAlignment(.leading)
                // Over the keys the reader above IS the current clue, in full (a7).
                // From xLarge its own row only marks the place, one line, so the list
                // does not spend its scarce rows repeating it; at Large and below it
                // reads in full, as 17.4 shipped it.
                .lineLimit(unrolls && row.isCurrent ? listType.currentRowLineLimit : nil)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(
                // Achromatic emphasis (DESIGN.md §3): the current word leans on
                // weight and a quiet ink wash, the crossing word on half of one,
                // and a clue the current one names on a fainter rung still.
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(Color(rgb: ground.tokens.ink).opacity(
                        row.isCurrent
                            ? 0.10 : row.isCrossing ? 0.05 : row.isReferenced ? 0.03 : 0))
                    .padding(.horizontal, 8)
            )
            .opacity(row.isDimmed ? 0.4 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(
            Text(
                verbatim: ClueSpeech.listRow(
                    number: row.clue.number, isAcross: row.clue.isAcross, clue: row.clue.text)))
    }

    // MARK: The gesture (the discipline)

    private var meltDrag: some Gesture {
        // Global space, and nothing else: the default .local space belongs to
        // the very view this drag resizes, so a still finger reads a changing
        // translation as the surface grows and the melt oscillates (the spasm
        // the owner hit on device, 2026-07-10; distinct from SP-i1's animation
        // retargeting). Only translation deltas and velocity are consumed, so
        // global is safe under any safe-area or layout inset.
        DragGesture(minimumDistance: 12, coordinateSpace: .global)
            .onChanged { value in
                if !isDragActive {
                    isDragActive = true
                    // A finger catching a settle mid-flight owns progress from
                    // wherever the surface actually is.
                    chrome.meltTouched()
                    dragBase = chrome.meltProgress
                    chrome.isMeltDragging = true
                    // The drag's first tick is intent (DESIGN.md §4): an open
                    // roster or stats card pours back as the finger takes the
                    // surface, so panels stay mutually exclusive.
                    onDismissTransients()
                }
                // Finger down: geometry tracks the finger directly. Animations are
                // suppressed on the interpolating property, so nothing can retarget
                // mid-gesture (the SP-i1 failure mode).
                var transaction = Transaction()
                transaction.animation = nil
                withTransaction(transaction) {
                    chrome.meltProgress = morph.progress(
                        draggedBy: value.translation.height, from: dragBase)
                }
            }
            .onEnded { value in
                isDragActive = false
                chrome.isMeltDragging = false
                settle(
                    open: GlassSettle.settlesOpen(
                        progress: chrome.meltProgress,
                        upwardVelocity: morph.openingVelocity(
                            verticalVelocity: value.velocity.height)))
            }
    }

    /// The swipe-down dismissal's drag (owner ask 2026-07-10, the sheet
    /// grammar). Same disciplines as the melt drag above: the room's named
    /// space, never .local (this drag resizes the very surface it rides, and a
    /// local-space still finger would read the moving frame as translation and
    /// spasm; the named ancestor never resizes, and it is the space the chrome
    /// frames are reported in, so the start location classifies against the
    /// pinned row directly); raw writes in a nil-animation transaction while
    /// the finger is down (SP-i1); the one animation on release. The takeover
    /// rule itself is pure (PanelDismiss): only a fully open panel, only below
    /// the pinned row (the row keeps its own bidirectional drag), only while
    /// the list rests at its top, only pulling down. Until it fires the drag
    /// is a bystander, so the list scrolls exactly as before, and a pull that
    /// runs the list into its top takes the surface mid-gesture, which is how
    /// system sheets hand off.
    private var dismissDrag: some Gesture {
        DragGesture(
            minimumDistance: PanelDismiss.takeoverDistance,
            coordinateSpace: .named(ChromeLayout.roomSpace)
        )
        .onChanged { value in
            if !dismissTakeover {
                guard
                    PanelDismiss.takes(
                        progress: chrome.meltProgress,
                        startY: value.startLocation.y,
                        headerMaxY: morph.open.minY + openHeaderHeight + listGap,
                        listAtTop: listAtTop,
                        listAtEnd: listAtEnd,
                        opensDownward: unrolls,
                        translation: value.translation)
                else { return }
                dismissTakeover = true
                chrome.meltTouched()
                chrome.isMeltDragging = true
                dismissBase = chrome.meltProgress
                dismissBaseTranslation = value.translation.height
                // The takeover is intent (DESIGN.md §4): any open card pours
                // back as the finger takes the surface.
                onDismissTransients()
            }
            var transaction = Transaction()
            transaction.animation = nil
            withTransaction(transaction) {
                chrome.meltProgress = morph.progress(
                    draggedBy: value.translation.height - dismissBaseTranslation,
                    from: dismissBase)
            }
        }
        .onEnded { value in
            guard dismissTakeover else { return }
            dismissTakeover = false
            chrome.isMeltDragging = false
            settle(
                open: GlassSettle.settlesOpen(
                    progress: chrome.meltProgress,
                    upwardVelocity: morph.openingVelocity(
                        verticalVelocity: value.velocity.height)))
        }
    }

    /// The one animation, on release or tap: settle up or pour back, the model's
    /// hand-stepped walk so progress stays the single geometry truth (no SwiftUI
    /// animation ever touches it). Reduce Motion takes the crossfade-not-movement
    /// rule (DESIGN.md §7) to its limit for a geometry morph: a cut.
    private func settle(open: Bool) {
        chrome.settleMelt(open: open, animated: !reduceMotion)
    }

    private func toggle() {
        settle(open: chrome.meltProgress < 0.5)
    }

    // MARK: The glint

    /// A teammate's cursor slid under the bar's clue: one brief specular in their
    /// color (DESIGN.md §4). Fires on entry only, so a parked cursor glints once.
    private func glintChanged(_ ids: [String]) {
        let now = Set(ids)
        let entered = now.subtracting(glintSeen)
        glintSeen = now
        guard let comer = entered.sorted().first,
            let mark = glintMarks.first(where: { $0.userId == comer })
        else { return }
        glintKey += 1
        glint = GlintEvent(key: glintKey, color: mark.color)
    }
}

// MARK: - The list's resting fact

/// Reports whether the clue list rests at its top or its end, the swipe
/// dismissal's arbitration facts (PanelDismiss): the rising completed sheet reads
/// the top, the list over the keys (17.4) the end. ScrollGeometry arrived with
/// iOS 18/macOS 15; below that floor the facts hold their initial values, which
/// only the macOS 14 test host ever sees (SolveScreen itself is iOS 18+), and no
/// gesture runs headlessly there.
@available(iOS 17.0, macOS 14.0, *)
private struct ListEdgeReporter: ViewModifier {
    @Binding var listAtTop: Bool
    @Binding var listAtEnd: Bool

    private struct Edges: Equatable {
        let top: Bool
        let end: Bool
    }

    func body(content: Content) -> some View {
        if #available(iOS 18.0, macOS 15.0, *) {
            content.onScrollGeometryChange(for: Edges.self) { geometry in
                let offset = geometry.contentOffset.y
                let maxOffset =
                    geometry.contentSize.height + geometry.contentInsets.bottom
                    - geometry.containerSize.height
                return Edges(
                    top: offset <= geometry.contentInsets.top + 1,
                    end: offset >= maxOffset - 1)
            } action: { _, edges in
                listAtTop = edges.top
                listAtEnd = edges.end
            }
        } else {
            content
        }
    }
}

/// The list over the keys opens mid-list (17.4), so rows scroll up under the pinned
/// header: they dissolve over the list's top few points instead of being sliced at the
/// hairline. (The system's soft scroll edge does not reach a list inside a custom
/// glass panel, so this is a plain alpha mask, the same on every OS.)
@available(iOS 17.0, macOS 14.0, *)
private struct SoftTopEdge: ViewModifier {
    let enabled: Bool
    /// 18 pt at Large, deeper as the list's type grows (a7).
    var depth: CGFloat = 18

    func body(content: Content) -> some View {
        content.mask {
            VStack(spacing: 0) {
                LinearGradient(
                    colors: [.black.opacity(enabled ? 0 : 1), .black],
                    startPoint: .top, endPoint: .bottom
                )
                .frame(height: depth)
                Rectangle()
            }
        }
    }
}

// MARK: - The slot's words (Home Row)

/// The clue slot's words (design/solve/UX.md): the label runs in at the start of the
/// first line in a fixed column, so the clue's first glyph has one screen position for
/// the puzzle's life; the text gets the rest of the width. The type is chosen by real
/// measurement (ClueSlotType over ClueSlotMeasure): two lines at the clue size, or one
/// step to the step size and three lines on compact and standard phones, three lines at
/// the clue size on large ones (15 and 13 pt at the default text size; SlotTypeScale
/// otherwise). The step is a crossfade; the frame never changes. A clue that still does not
/// fit fades at its tail. The lines the clue actually takes are centred in the slot
/// (ClueSlotType.topInset), so a one-word clue sits in the middle, not at the top.
@available(iOS 17.0, macOS 14.0, *)
struct ClueSlotContent: View {
    let ground: GridGround
    let current: ClueEntry?
    let deviceClass: SolveDeviceClass
    let slotType: SlotTypeScale
    let labelColumn: CGFloat
    let slotSize: CGSize
    /// The open header, the reader (a7): the clue in full at the reader's type, every
    /// line, centred in the header's own height. False is the slot at rest.
    var expanded: Bool = false
    /// The reader's type and run-in column: the full requested size, unclamped.
    var readerType: SlotTypeScale = .large
    var readerLabelColumn: CGFloat = 0
    /// The reader's region while the list is open (ClueReader): when it scrolls, its
    /// lines run in a window of whole lines. Nil at rest.
    var reader: ClueReader.Header? = nil

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// The reader's line count: the clue at the reader's clue size, at the slot's text
    /// width and the reader's run-in indent.
    static func readerLines(
        _ clue: ClueEntry, scale: SlotTypeScale, labelColumn: CGFloat, slotWidth: CGFloat
    ) -> Int {
        ClueSlotMeasure.lineCount(
            clue.text, fontSize: scale.clue, width: max(0, slotWidth - horizontalPadding * 2),
            firstLineIndent: labelColumn)
    }

    /// A clue's measured line counts at both sizes, at the slot's text width and the
    /// run-in indent: the one measure the slot's steps and the open header share.
    static func measuredLines(
        _ clue: ClueEntry, scale: SlotTypeScale, labelColumn: CGFloat, slotWidth: CGFloat
    ) -> (regular: Int, small: Int) {
        let width = max(0, slotWidth - horizontalPadding * 2)
        let regular = ClueSlotMeasure.lineCount(
            clue.text, fontSize: scale.clue, width: width, firstLineIndent: labelColumn)
        // Where the two sizes meet (xSmall) one measure serves both.
        guard scale.step != scale.clue else { return (regular, regular) }
        return (
            regular,
            ClueSlotMeasure.lineCount(
                clue.text, fontSize: scale.step, width: width, firstLineIndent: labelColumn)
        )
    }

    /// The slot's side air: the text column is the slot's width less this twice.
    static let horizontalPadding: CGFloat = 16

    private var textWidth: CGFloat {
        max(0, slotSize.width - Self.horizontalPadding * 2)
    }

    /// The clue's measured line counts at both sizes, at the slot's text width and
    /// run-in indent.
    private var measured: (regular: Int, small: Int) {
        guard let current else { return (1, 1) }
        return Self.measuredLines(
            current, scale: slotType, labelColumn: labelColumn, slotWidth: slotSize.width)
    }

    /// The step the words take and the lines they show: the reader's every line when
    /// expanded, the slot's clamped steps at rest.
    private var stepAndLines: (step: ClueSlotType.Step, shown: Int) {
        if expanded {
            let lines =
                current.map {
                    Self.readerLines(
                        $0, scale: readerType, labelColumn: readerLabelColumn,
                        slotWidth: slotSize.width)
                } ?? 1
            return (ClueSlotType.readerStep(scale: readerType, lines: lines), lines)
        }
        let measured = measured
        let step = ClueSlotType.step(
            for: deviceClass, scale: slotType, linesAtRegular: measured.regular,
            linesAtSmall: measured.small)
        return (
            step,
            ClueSlotType.shownLines(
                step: step, scale: slotType, linesAtRegular: measured.regular,
                linesAtSmall: measured.small)
        )
    }

    var body: some View {
        let type = expanded ? readerType : slotType
        let column = expanded ? readerLabelColumn : labelColumn
        let (step, shown) = stepAndLines
        let lineHeight = ClueSlotMeasure.lineHeight(fontSize: step.fontSize)
        let topPad = ClueSlotType.topInset(
            slotHeight: slotSize.height, lineHeight: lineHeight, lines: shown)
        ZStack(alignment: .topLeading) {
            if let reader, reader.scrolls {
                // The reader past what the panel can give: every line, scrolling in a
                // window of whole lines with the reader's air above and below it, so at
                // rest it ends on a line. The window's last line dims toward its foot,
                // the cue for more, until the clue's end is in view.
                ReaderWindow(lines: reader.visibleLines, lineHeight: lineHeight) {
                    words(step: step, lineHeight: lineHeight, type: type, column: column)
                        .padding(.leading, Self.horizontalPadding)
                        .frame(width: slotSize.width, alignment: .leading)
                }
                .frame(width: slotSize.width, height: reader.window)
                .padding(.top, max(0, (slotSize.height - reader.window) / 2))
                .id(step)
                .transition(.opacity)
            } else {
                words(step: step, lineHeight: lineHeight, type: type, column: column)
                    .padding(.top, topPad)
                    .padding(.leading, Self.horizontalPadding)
                    // One identity per step, so a step change crossfades (the frame
                    // holds) while clue changes within a step swap in place.
                    .id(step)
                    .transition(.opacity)
            }
        }
        .frame(width: slotSize.width, height: slotSize.height, alignment: .topLeading)
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.18), value: step)
    }

    @ViewBuilder
    private func words(
        step: ClueSlotType.Step, lineHeight: CGFloat, type: SlotTypeScale, column: CGFloat
    ) -> some View {
        let labelColumn = column
        ZStack(alignment: Alignment(horizontal: .leading, vertical: .firstTextBaseline)) {
            if let current {
                Text(verbatim: current.tag)
                    .font(.system(size: type.tag, weight: .semibold))
                    .tracking(ClueSlotMeasure.labelTracking)
                    .monospacedDigit()
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                // The run-in: a clear spacer the label column wide opens the first
                // line, then the clue's styled prose (plain when it has no runs).
                Text(
                    "\(Text(Self.spacer(width: labelColumn)))\(Text(clueProse: current, size: step.fontSize, weight: .medium))"
                )
                // The very font the measurer lays out with, so the step the slot
                // picks and the lines it draws come from one face (a `.system` font
                // takes SwiftUI's own size-specific tracking, which CoreText's
                // measure does not see).
                .font(Font(ClueSlotMeasure.font(size: step.fontSize)))
                .kerning(ClueSlotMeasure.tracking(fontSize: step.fontSize))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .fixedSize(horizontal: false, vertical: true)
                .frame(width: textWidth, alignment: .leading)
            } else {
                Text(verbatim: "No word here")
                    .font(.system(size: type.clue, weight: .medium))
                    .foregroundStyle(Color(rgb: ground.tokens.number))
            }
        }
        .frame(
            width: textWidth, height: lineHeight * CGFloat(step.lineLimit), alignment: .topLeading
        )
        .clipped()
        .mask { TailFade(lines: step.lineLimit, lineHeight: lineHeight, fades: step.overflows) }
        .accessibilityHidden(true)
    }

    /// A transparent inline image of a fixed width: the label column's room on the
    /// first line, measured in points, never in characters.
    static func spacer(width: CGFloat) -> Image {
        Image(size: CGSize(width: max(0, width), height: 1)) { _ in }
    }
}

/// The reader's scrolling window (a7): exactly `lines` whole lines tall, clipped to
/// itself, its last line dimming toward its foot until the clue's end scrolls into view.
/// Below iOS 18 (only the macOS 14 test host) the end is never reported and the cue
/// simply stands.
@available(iOS 17.0, macOS 14.0, *)
private struct ReaderWindow<Content: View>: View {
    let lines: Int
    let lineHeight: CGFloat
    @ViewBuilder let content: Content

    @State private var atTop = true
    @State private var atEnd = false

    var body: some View {
        ScrollView(.vertical) { content }
            .scrollIndicators(.automatic)
            .modifier(ListEdgeReporter(listAtTop: $atTop, listAtEnd: $atEnd))
            .mask {
                // The window's last line dims toward its foot while more follows: a cue
                // that reads whatever the line's length, completing inside the window.
                VStack(spacing: 0) {
                    Rectangle().frame(height: lineHeight * CGFloat(max(0, lines - 1)))
                    LinearGradient(
                        colors: [.black, .black.opacity(atEnd ? 1 : 0.2)],
                        startPoint: .top, endPoint: .bottom
                    )
                    .frame(height: lineHeight)
                    Spacer(minLength: 0)
                }
            }
            .clipped()
    }
}

/// The fade at the tail of a clue that does not fit: every line opaque but the last,
/// whose trailing stretch fades out. Opaque everywhere when the clue fits.
private struct TailFade: View {
    let lines: Int
    let lineHeight: CGFloat
    let fades: Bool

    var body: some View {
        VStack(spacing: 0) {
            Rectangle().frame(height: lineHeight * CGFloat(max(0, lines - 1)))
            if fades {
                LinearGradient(
                    stops: [
                        .init(color: .black, location: 0),
                        .init(color: .black, location: 0.55),
                        .init(color: .clear, location: 1),
                    ],
                    startPoint: .leading, endPoint: .trailing
                )
                .frame(height: lineHeight)
            } else {
                Rectangle().frame(height: lineHeight)
            }
            Spacer(minLength: 0)
        }
    }
}

/// The rebus entry composing in the clue slot's frame (the interim rebus rule,
/// design/solve/UX.md): the buffer as it grows with an ink caret, the tag in the label
/// column, vertically centred. Committed as one value by the deck's rebus key. No glass
/// of its own: it rides the slot's (glass never stacks, DESIGN.md §4).
@available(iOS 17.0, macOS 14.0, *)
struct RebusSlotContent: View {
    let ground: GridGround
    let tag: String?
    let buffer: String
    /// The entry follows the text size like the clue (Body: 17 pt at the default),
    /// clamped at AX1 with it; the caret grows with the type.
    let slotType: SlotTypeScale
    let labelColumn: CGFloat

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            Text(verbatim: tag ?? "")
                .font(.system(size: slotType.tag, weight: .semibold))
                .tracking(ClueSlotMeasure.labelTracking)
                .monospacedDigit()
                .foregroundStyle(Color(rgb: ground.tokens.number))
                .frame(width: labelColumn, alignment: .leading)
            HStack(spacing: 3) {
                if buffer.isEmpty {
                    Text(verbatim: "Rebus")
                        .font(.system(size: slotType.rebus, weight: .medium))
                        .foregroundStyle(Color(rgb: ground.tokens.number))
                } else {
                    Text(verbatim: buffer)
                        .font(.system(size: slotType.rebus, weight: .semibold))
                        .tracking(1.2)
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                }
                RoundedRectangle(cornerRadius: 1)
                    .fill(Color(rgb: ground.tokens.ink))
                    .frame(width: 2, height: (slotType.rebus * 19 / 17).rounded())
                    .alignmentGuide(.firstTextBaseline) {
                        $0[.bottom] - (slotType.rebus * 4 / 17).rounded()
                    }
            }
        }
        .padding(.horizontal, ClueSlotContent.horizontalPadding)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityHidden(true)
    }
}

// MARK: - The specular sweep

/// The glint: a soft band of the player's color crossing the glass once. Subtle
/// and cheap: one gradient, one animation, gone in under a second. Reduce Motion
/// swaps the sweep for a still fade (DESIGN.md §7).
@available(iOS 17.0, macOS 14.0, *)
private struct GlintSweep: View {
    let color: CrossyDesign.RGBColor
    let reduceMotion: Bool

    @State private var phase: CGFloat = -0.45
    @State private var still: Double = 0

    var body: some View {
        GeometryReader { proxy in
            if reduceMotion {
                Color(rgb: color)
                    .opacity(still)
                    .onAppear {
                        withAnimation(.easeIn(duration: 0.2)) { still = 0.16 }
                        withAnimation(.easeOut(duration: 0.45).delay(0.25)) { still = 0 }
                    }
            } else {
                LinearGradient(
                    colors: [
                        Color(rgb: color).opacity(0),
                        Color(rgb: color).opacity(0.30),
                        Color(rgb: color).opacity(0),
                    ],
                    startPoint: .leading, endPoint: .trailing
                )
                .frame(width: proxy.size.width * 0.45)
                .offset(x: proxy.size.width * phase)
                .onAppear {
                    withAnimation(.easeOut(duration: 0.65)) { phase = 1.0 }
                }
            }
        }
    }
}
