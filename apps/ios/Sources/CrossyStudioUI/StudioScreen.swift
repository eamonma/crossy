// The Studio's one screen, laid out as the solving room is.
//
// The frame:
//  1. Top bar, the system's, with three things in it: back, the step and what is left in it, undo
//     (hold: redo). The same in every step and over any keyboard. The step is a menu of them all.
//  2. The grid, full width under the bar. A square changes size only under a pinch; what covers
//     the grid slides it. Whole, it rests below the bar; enlarged or moved, it goes on up behind
//     the bar's glass to the top of the screen, soft under the status bar.
//  3. One card under the grid, in one place in every step: two lines, the first naming what is
//     in hand and the second holding what can be done with it. On a keyboard it has more.
//  4. What is said takes the card's first line, which is words, and never the second, which is
//     buttons. It leaves with the next press. Nothing is pushed down and nothing is covered.
//  5. Fill: the room's own letter keys under the card, where the room has them, and a bottom row
//     of black square, previous entry, direction, next entry, Autofill, set apart from the letters.
//  6. Theme, Clues, Review: a system list to the bottom of the screen, going up behind the whole
//     card to the grid's lower edge. A step's main button stands on the ground at the list's
//     foot, where Fill has its bottom row.
//  7. Text is written on the card: the card stands on the system keyboard with nothing between
//     them, and the grid slides to keep the entry in sight.
//  8. A longer list (every word that fits, fixes) is a system sheet over the keys, which can be
//     pulled to the top. The grid and the card stay in sight and in use behind it.
//  9. One filled button at a time: Autofill, or what the card offers, or the button at the foot.
// 10. The grid's letters and black squares move toward where the puzzle has them (StudioInk), so
//     a change can be made halfway through another. With Reduce Motion they fade in place.
// 11. One scale for everything under the grid, the room's own: StudioLayout has the numbers.
//
// Learned from: the solving room (its bands, keys and glass), Numbers (a keyboard of its own for a
// cell, with the system's for text), Messages (the field's card rides on the keyboard, over the
// conversation), Pages and Numbers (undo in the top bar, redo under a hold), Maps (a list at two
// heights over what it is about), the system's text loupe (a glass that follows the finger).

#if os(iOS)
import CrossyCopy
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

struct StudioScreen: View {
    @Bindable var model: StudioModel
    @State private var zoom = StudioZoom()
    @State private var brush = StudioBrush()
    @State private var rebus = false
    /// The screen with no keyboard on it, which is what everything is measured by, and the room
    /// under it for the home indicator.
    @State private var screen = CGSize.zero
    @State private var foot: CGFloat = 0
    /// The room over the screen for the status bar and the top bar.
    @State private var head: CGFloat = 0
    /// One line of the card, and its second line's controls, at the person's text size.
    @ScaledMetric(relativeTo: .subheadline) private var line: CGFloat = 20
    /// Two short lines of what is said, and the controls under them.
    private var cardLeast: CGFloat { min(100, line * 2 + 32) }
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceTransparency) private var opaque
    @Environment(\.colorSchemeContrast) private var contrast
    /// The top bar's glass is see-through. With Reduce Transparency or Increase Contrast it is
    /// not, and the grid ends at the bar's lower edge as it used to.
    private var clear: Bool { !opaque && contrast != .increased }

    var body: some View {
        // This one follows a keyboard, for the card. Everything else is measured by the screen
        // without one, and the grid only slides.
        GeometryReader { geo in
            let full = screen == .zero ? geo.size : screen
            let layout = StudioLayout(size: full, cols: model.view.cols, rows: model.view.rows, cardLeast: cardLeast)
            let up = model.step != .fill && full.height - geo.size.height > 40
            let card = cardHeight(layout, up)
            // A card on the system's keyboard stands as far above it as the card stands above the keys.
            let top = up ? min(layout.card.minY, geo.size.height - card - (model.step == .review ? 150 : layout.cardToKeys)) : layout.card.minY
            ZStack(alignment: .topLeading) {
                StudioBoard(
                    model: model, zoom: zoom, brush: brush,
                    room: StudioRoom(cols: model.view.cols, rows: model.view.rows, size: layout.grid.size),
                    cover: max(0, layout.grid.maxY - (top - layout.gridToCard)),
                    // Glass has something behind it only where glass is drawn as glass.
                    over: clear ? head + layout.grid.minY : 0
                )
                .offset(y: layout.grid.minY)
                // What rides over the grid has the ground under it, soft at its upper edge.
                StudioGround(color: paint.canvas, shown: top < layout.card.minY - 1)
                    .frame(width: full.width, height: full.height + foot + 200)
                    .offset(y: top - layout.gridToCard - 6)
                    .allowsHitTesting(false)
                // The keys, or a list. A list that a keyboard sends away goes where it stands: only
                // Review's stays, under its card.
                let lifted = up && model.step == .review
                under(layout, up: up, bottom: up ? geo.size.height : full.height + foot, top: lifted ? top + card : layout.card.maxY)
                    .frame(width: full.width, alignment: .top)
                    .offset(y: lifted ? top + card : layout.card.maxY)
                StudioCard(
                    model: model, height: card, tall: up && model.step != .review,
                    onWords: { model.showsWords = true }
                )
                .frame(height: card)
                .padding(.horizontal, StudioLayout.inset)
                .frame(width: full.width, alignment: .top)
                .offset(y: top)
            }
            .frame(width: full.width, height: full.height, alignment: .topLeading)
        }
        .background {
            GeometryReader { geo in
                Color.clear.onChange(of: geo.size, initial: true) { _, s in
                    screen = s
                    foot = geo.safeAreaInsets.bottom
                    head = geo.safeAreaInsets.top
                    zoom.still = still
                    zoom.open(model.id, StudioRoom(cols: model.view.cols, rows: model.view.rows, size: StudioLayout(size: s, cols: model.view.cols, rows: model.view.rows, cardLeast: cardLeast).grid.size), model.inHand)
                }
            }
            .ignoresSafeArea(.keyboard)
        }
        .onChange(of: still, initial: true) { _, s in
            zoom.still = s
            model.ink.still = s
        }
        .onChange(of: model.inHand) { _, hand in zoom.follow(hand) }
        .background(paint.canvas.ignoresSafeArea())
        .modifier(StudioRebus(model: model, open: $rebus))
        .sheet(isPresented: $model.showsWords) {
            StudioWordSheet(model: model) { model.showsWords = false }
            // The list opens over the keys. The grid stays in sight and in use behind it, until
            // the list is pulled to the top.
            .presentationDetents([.height(overKeys), .large])
            .presentationBackgroundInteraction(.enabled(upThrough: .height(overKeys)))
            .presentationDragIndicator(.visible)
        }
        .onChange(of: model.step) { _, _ in
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
            UISelectionFeedbackGenerator().selectionChanged()
        }
        .sensoryFeedback(.selection, trigger: model.entryIndex) { _, _ in !model.isBusy }
    }

    /// As tall as the keys and what is under them: a list at this height leaves the grid and the
    /// card in sight.
    private var overKeys: CGFloat {
        guard screen != .zero else { return 340 }
        let layout = StudioLayout(size: screen, cols: model.view.cols, rows: model.view.rows, cardLeast: cardLeast)
        // A sheet's height is counted from over the home indicator. The list starts where the keys do.
        return max(240, screen.height - layout.card.maxY - layout.cardToKeys)
    }

    /// The card is two lines in every step. On a keyboard it has more, for what the words being
    /// written need: where a theme entry fits, what an answer means, and what the keyboard's own
    /// bar would hold.
    private func cardHeight(_ layout: StudioLayout, _ up: Bool) -> CGFloat {
        guard up, model.step == .clues || model.step == .theme, !model.isAsking else { return layout.card.height }
        // Clues: a second line for the clue, a line for what the answer means, and a line of buttons.
        return layout.card.height + (model.step == .clues ? line * (type.isAccessibilitySize ? 1 : 2) + 28 : line + 6)
    }

    // MARK: Under the card

    @ViewBuilder private func under(_ layout: StudioLayout, up: Bool, bottom: CGFloat, top: CGFloat) -> some View {
        ZStack(alignment: .top) {
            switch model.step {
            case .fill:
                StudioFillDeck(model: model, layout: layout) { rebus = true }
                    .padding(.top, layout.cardToKeys)
                    // Under the sheet of words the keys would show at its corners.
                    .opacity(model.showsWords ? 0 : 1).animation(.easeOut(duration: 0.2), value: model.showsWords)
                    .transition(swap)
            case .theme:
                if !up {
                    StudioThemeList(model: model, layout: layout, foot: foot)
                        .frame(height: max(0, bottom - top + layout.listReach)).padding(.top, -layout.listReach)
                        .transition(model.step == .theme ? .opacity : swap)
                }
            case .clues:
                if !up, !model.isAsking {
                    StudioClueList(model: model, layout: layout, foot: foot) { model.writing = true }
                        .frame(height: max(0, bottom - top + layout.listReach)).padding(.top, -layout.listReach)
                        .transition(model.step == .clues ? .opacity : swap)
                }
            case .review:
                StudioReview(model: model, layout: layout, foot: up ? 0 : foot)
                    .frame(height: max(0, bottom - top + layout.listReach)).padding(.top, -layout.listReach)
                    .transition(swap)
            }
        }
        .frame(maxWidth: .infinity, alignment: .top)
        .animation(still ? .easeOut(duration: 0.18) : .spring(response: 0.34, dampingFraction: 1), value: model.step)
        // A list leaves for a keyboard, and comes back, through the ground and not at once.
        .animation(.easeOut(duration: up ? 0.14 : 0.24), value: up)
    }
    /// What is under the card changes places with what was there: up from a little below, and
    /// with Reduce Motion only through each other.
    private var swap: AnyTransition {
        still ? .opacity : .asymmetric(
            insertion: .opacity.combined(with: .offset(y: 18)).combined(with: .scale(scale: 0.985, anchor: .top)),
            removal: .opacity)
    }
}

/// The grid and the hands on it. A pinch redraws only the drawing inside it.
private struct StudioBoard: View {
    let model: StudioModel
    let zoom: StudioZoom
    let brush: StudioBrush
    let room: StudioRoom
    let cover: CGFloat
    /// How far the drawing goes on over the grid's window, under the top bar to the screen's top.
    /// The window itself, and everything the camera counts by, stays under the bar.
    let over: CGFloat
    /// Where the theme entry in hand was as a finger took it.
    @State private var dragFrom: DeskAt?
    @State private var areaFrom: Int?
    @State private var grabbed = CGPoint.zero
    /// The finger that aims, for the lens. This view never reads where the finger is.
    @State private var aim = StudioAim()
    @Environment(\.studioPaint) private var paint
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        var marks = model.gridMarks
        marks.ghosts = brush.ghosts
        let aiming = model.isDrawingBlack || model.hand != nil
        return Color.clear
        .frame(width: room.size.width, height: room.size.height)
        .background(alignment: .bottom) {
            // An enlarged grid goes on up under the top bar, as a map does. Hands stay in the window.
            StudioSheetOfGrid(
                zoom: zoom,
                drawing: StudioZoomedCanvas(zoom: zoom, id: model.id, room: room, puzzle: model.view, marks: marks, paint: paint, ink: model.ink, still: still, over: over),
                cover: cover, over: over
            )
            .frame(width: room.size.width, height: room.size.height + over)
        }
        .modifier(StudioSquaresSpoken(model: model, frame: zoom.resting ?? StudioFrame(.whole(in: room)), size: room.size, all: true))
        .overlay {
            StudioHands(
                model: model, aims: aiming,
                onTap: { p in
                    guard !model.isBusy, let s = zoom.frame.square(at: p, model.view.cols, model.view.rows) else { return }
                    let wasAsking = model.isAsking
                    model.press(.square(s))
                    // The name is in the clue, and the clue goes on being written.
                    if wasAsking { model.isAsking ? StudioHaptic.refuse() : (model.writing = true) }
                },
                onAim: { state, p in
                    if let hand = model.hand { return slide(hand, state, p, zoom.frame) }
                    brush.aim(state, p, zoom.frame, model)
                    if let t = brush.target { aim.move(p, t) } else { aim.end() }
                },
                onHold: { _ in if model.hand == nil { brush.hold(model) } },
                onDrag: { state, start, p in
                    guard !model.isBusy else { return }
                    let (cols, rows, frame) = (model.view.cols, model.view.rows, zoom.frame)
                    if model.isSelecting {
                        let to = frame.nearest(to: p, cols, rows)
                        if state != .cancelled, to != areaFrom { model.press(.area(anchor: frame.nearest(to: start, cols, rows), focus: to)) }
                        areaFrom = state == .began || state == .moved ? to : nil
                        return
                    }
                    // A finger drawn over the grid carries the cursor, with the lens over it.
                    let s = frame.nearest(to: p, cols, rows)
                    if state == .began || state == .moved { aim.move(p, s) } else { aim.end() }
                    if state == .ended, !model.view.blocks.contains(s) { model.goTo(s) }
                },
                zoom: zoom,
                menu: { p in
                    let frame = zoom.frame
                    guard !model.isAsking, !model.isBusy, let s = frame.square(at: p, model.view.cols, model.view.rows) else { return nil }
                    if !model.area.contains(s) { model.goTo(s) }
                    let squares = model.area.isEmpty ? model.entry?.squares ?? [s] : Array(model.area)
                    let around = squares.map { frame.rect($0, model.view.cols) }.reduce(frame.rect(s, model.view.cols)) { $0.union($1) }
                    return (model.menu(), around)
                })
        }
        .overlay(alignment: .topLeading) {
            // Squares large enough to press need no lens; the square itself is marked.
            if aim.on, zoom.frame.w >= StudioLensPlace.largest {
                let r = zoom.frame.rect(aim.square, model.view.cols)
                Rectangle().stroke(paint.gold, lineWidth: 3).frame(width: r.width, height: r.height)
                    .offset(x: r.minX, y: r.minY)
                    .animation(still ? nil : .spring(response: 0.17, dampingFraction: 0.84), value: aim.square)
                    .allowsHitTesting(false)
            }
        }
        .background {
            StudioLensWindow(layer: StudioLensLayer(aim: aim, model: model, zoom: zoom, marks: marks, paint: paint, still: still))
                .frame(width: room.size.width, height: room.size.height)
        }
        .onDisappear { aim.end() }
    }
    private func slide(_ hand: DeskHand, _ state: StudioTouch, _ p: CGPoint, _ frame: StudioFrame) {
        if state == .began {
            dragFrom = hand.to
            grabbed = p
        }
        guard let from = dragFrom else { return }
        var (row, col) = (from.row, from.col)
        // A second finger landed, so the first one was not sliding the entry.
        if state != .cancelled {
            col += Int(((p.x - grabbed.x) / frame.w).rounded())
            row += Int(((p.y - grabbed.y) / frame.h).rounded())
        }
        if (row, col) != (hand.to.row, hand.to.col) { model.press(.hold(row: row, col: col)) }
        if state == .ended || state == .cancelled { dragFrom = nil }
    }
}
#endif
