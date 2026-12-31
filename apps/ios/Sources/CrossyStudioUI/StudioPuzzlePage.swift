// One puzzle's page: opening it from the phone or the account, what to say when it does not open, and the
// top bar over it.

#if os(iOS)
import CrossyCopy
import CrossyDesign
import CrossyStudioAccount
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

/// One puzzle. The top bar is the same in every step: back, the step and undo.
struct StudioPuzzlePage: View {
    /// Why it is not on screen, and what can be done about that.
    private struct Trouble {
        let title: String
        var body: String?
        var button: String?
        var run: () async -> Void = {}
    }
    let home: StudioHome
    let id: String
    /// StudioHome closes it when it is left for good, and not for a room over it. It is still on screen while
    /// it goes.
    @State private var model: StudioModel?
    @State private var why: Trouble?
    /// It is taking long enough to say so.
    @State private var isSlow = false
    @Environment(\.studioPaint) private var paint
    @Environment(\.studioWays) private var ways
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        Group {
            if let model {
                StudioScreen(model: model)
                    .toolbar {
                        ToolbarItem(placement: .principal) { StudioSteps(model: model) }
                        ToolbarItem(placement: .topBarTrailing) { StudioUndo(model: model) }
                    }
                    .onChange(of: model.page.account, initial: true) { _, _ in say(model) }
                    .onChange(of: model.page.saving) { _, _ in say(model) }
                    .onChange(of: model.page.copyId) { _, _ in say(model) }
                    // Somebody else signed in, and an open puzzle is not theirs to see.
                    .onChange(of: model.page.isSomeoneElses) { _, isTheirs in if isTheirs { ways.back() } }
                    .alert(model.alert?.text ?? "", for: Bindable(model).alert) { now in
                        if let button = now.button { Button(button) { now.run?() } }
                        Button(Copy.studioPhone.ok, role: .cancel) {}
                    }
            } else if let why {
                ContentUnavailableView {
                    Label(why.title, systemImage: "exclamationmark.triangle")
                } description: {
                    if let body = why.body { Text(body) }
                } actions: {
                    if let button = why.button {
                        Button(button) { Task { await why.run() } }.buttonStyle(StudioCapsule(filled: true, height: 40)).accessibilityIdentifier("open-way")
                    }
                }
            } else {
                // The puzzle comes from the account, which can take a while. A moment is not worth a word.
                VStack(spacing: 12) {
                    ProgressView()
                    Text(Copy.studio.editor.loading).font(.subheadline).foregroundStyle(paint.quiet)
                }
                .opacity(isSlow ? 1 : 0).animation(.easeOut(duration: 0.2), value: isSlow)
                .accessibilityHidden(!isSlow)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .task {
                    try? await Task.sleep(for: .milliseconds(400))
                    if !Task.isCancelled { isSlow = true }
                }
            }
        }
        .background(paint.canvas.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await open() }
    }
    private func say(_ model: StudioModel) { model.sayAccount(isLarge: type >= .xxxLarge) }
    private func again() async {
        why = nil
        isSlow = false
        await open()
    }
    private func open() async {
        guard model == nil, why == nil else { return }
        defer {
            model?.ways = ways
            home.current = model
        }
        let words = Copy.studio.self
        let damaged = Trouble(title: words.damaged.title, body: words.damaged.body)
        switch await home.puzzles.open(id) {
        case .open(let puzzle):
            // The screen was left while the puzzle was on its way.
            guard !Task.isCancelled, home.isOn(id) else { return puzzle.close() }
            guard let desk = home.work()?.desk else {
                puzzle.close()
                return why = Trouble(title: words.list.failed, button: words.unreachable.action, run: again)
            }
            model = StudioModel(desk: desk, page: puzzle, home: home)
            if model == nil {
                puzzle.close()
                why = damaged
            }
        case .damaged: why = damaged
        case .madeByNewer: why = Trouble(title: words.newer.title)
        case .unreachable: why = unreachable
        case .notFound:
            guard let isDeleted = try? await home.puzzles.isDeleted(id) else { return why = unreachable }
            guard isDeleted else { return why = Trouble(title: Copy.studioPhone.notFound) }
            why = Trouble(title: words.deleted.title, button: words.gone.action) {
                do {
                    try await home.puzzles.restore(id)
                    await again()
                } catch { why = Trouble(title: StudioList.words(error), button: words.unreachable.action, run: again) }
            }
        case .failed: why = Trouble(title: words.list.failed, button: words.unreachable.action, run: again)
        }
    }
    private var unreachable: Trouble {
        let words = Copy.studio.unreachable.self
        return Trouble(title: words.title, body: words.body, button: words.action, run: again)
    }
}
#endif
