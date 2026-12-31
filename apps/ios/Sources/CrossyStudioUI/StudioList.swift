// The Studio's first page: the puzzles a maker has on this phone and in their account, and those deleted
// lately.

#if os(iOS)
import CrossyCopy
import CrossyDesign
import CrossyStudioAccount
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

struct StudioList: View {
    let home: StudioHome
    /// What a Debug build has under the list.
    let tools: AnyView?
    @State private var creating = false
    @State private var gone: ShownPuzzle?
    @State private var asking: ShownPuzzle?
    @State private var problem: String?
    @Environment(\.studioPaint) private var paint
    @Environment(\.studioWays) private var ways

    var body: some View {
        List {
            Section {
                Button { creating = true } label: { Label(Copy.studio.list.new, systemImage: "plus").font(.body.weight(.semibold)) }
                    .foregroundStyle(paint.goldText).accessibilityIdentifier("new-puzzle")
                ForEach(home.kept) { p in
                    link(.puzzle(p.id)) { StudioPuzzleRow(StudioThumb(p.summary), line: Self.standing(p)) }
                        .accessibilityIdentifier("puzzle-\(p.id)")
                        .swipeActions {
                            Button(Copy.studio.list.delete, role: .destructive) { p.isPublished ? asking = p : delete(p) }
                        }
                        .swipeActions(edge: .leading) {
                            if p.canSaveToAccount { Button(Copy.studio.account.save) { save(p) }.tint(.indigo) }
                        }
                        .contextMenu {
                            if p.canSaveToAccount {
                                Button(Copy.studio.account.save, systemImage: "person.crop.circle.badge.plus") { save(p) }
                            }
                            Button(Copy.studioPublish.delete.confirm, systemImage: "trash", role: .destructive) { p.isPublished ? asking = p : delete(p) }
                        }
                }
                if home.isRead, home.kept.isEmpty { Text(Copy.studioPhone.list.empty).foregroundStyle(paint.quiet) }
                if !home.deleted.isEmpty {
                    link(.trash) {
                        LabeledContent(Copy.studio.trash.title, value: "\(home.deleted.count)")
                    }
                    .accessibilityIdentifier("trash")
                }
            } header: { Text(Copy.studioPhone.list.title) } footer: {
                if home.isRead, !home.isKeeping, !home.kept.isEmpty { Text(Copy.studio.list.kept) }
            }
            .listRowBackground(paint.surface)
            tools
        }
        .scrollContentBackground(.hidden).background(paint.canvas)
        .navigationTitle(Copy.studio.title).navigationBarTitleDisplayMode(.large)
        .sheet(isPresented: $creating) {
            StudioNew(home: home) { id in
                creating = false
                ways.puzzle(id)
            }
            .environment(\.studioPaint, paint)
        }
        .refreshable { if await !home.refresh() { problem = Copy.studio.list.unreachable } }
        .safeAreaInset(edge: .bottom) { undoBar }
        .animation(.easeOut(duration: 0.2), value: gone)
        .alert(problem ?? "", for: $problem) { _ in
            Button(Copy.studioPhone.ok, role: .cancel) {}
        }
        .alert(question, isPresented: isAsking, presenting: asking) { p in
            Button(Copy.studioPublish.delete.confirm, role: .destructive) { delete(p) }
            Button(Copy.studioPhone.withdrawAndDelete, role: .destructive) {
                Task { if await home.withdraw(p.id) { delete(p) } else { problem = Copy.studioPublish.delete.failed } }
            }
            Button(Copy.studioPublish.delete.cancel, role: .cancel) {}
        } message: { _ in Text(Copy.studioPublish.delete.body) }
    }

    private var question: String { Copy.studioPublish.delete.title(title: asking.map(Self.title) ?? "") }
    private var isAsking: Binding<Bool> { Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }) }
    private func link(_ page: StudioPage, @ViewBuilder _ label: () -> some View) -> some View {
        NavigationLink(value: ways.link(page), label: label)
    }

    /// What was just deleted, and the way back.
    @ViewBuilder private var undoBar: some View {
        if let p = gone {
            HStack(spacing: 12) {
                Text(Copy.studio.list.deleted(title: Self.title(p))).font(.subheadline).foregroundStyle(paint.ink).lineLimit(2)
                Spacer(minLength: 6)
                Button(Copy.studio.actions.undo) {
                    gone = nil
                    attempt { try await home.puzzles.restore(p.id) }
                }
                .buttonStyle(StudioCapsule())
                .accessibilityLabel(Copy.studio.trash.restoreNamed(title: Self.title(p))).accessibilityIdentifier("undo-delete")
            }
            .padding(.leading, 18).padding(.trailing, 10).padding(.vertical, 9)
            .studioChromeGlass(cornerRadius: 26)
            .padding(.horizontal, 16).padding(.bottom, 8)
            .transition(.opacity)
            .task(id: p.id) {
                AccessibilityNotification.Announcement(Copy.studio.list.deleted(title: Self.title(p))).post()
                try? await Task.sleep(for: .seconds(UIAccessibility.isVoiceOverRunning ? 30 : 8))
                if !Task.isCancelled { gone = nil }
            }
        }
    }

    static func title(_ p: ShownPuzzle) -> String { p.summary.title.isEmpty ? Copy.studio.list.untitled : p.summary.title }
    /// Its size, and where it stands when there is something to say.
    private static func standing(_ p: ShownPuzzle) -> String {
        let size = StudioThumb(p.summary).size
        let words = Copy.studio.list.self
        let note = p.canSaveToAccount || p.isGoneFromAccount ? words.goneFromAccount : p.isPublished ? words.published : nil
        return [size, note].compactMap(\.self).joined(separator: "\n")
    }

    // MARK: What the list does

    private func attempt(_ work: @escaping @MainActor () async throws -> Void) {
        Task {
            do { try await work() } catch {
                problem = Self.words(error)
            }
        }
    }
    static func words(_ error: any Error) -> String {
        let words = Copy.studio.list.self
        return error is AccountUnreachable ? words.unreachable : error is AccountFull ? words.full : words.failed
    }
    private func delete(_ p: ShownPuzzle) {
        attempt {
            try await home.puzzles.remove(p.id)
            gone = p
        }
    }
    private func save(_ p: ShownPuzzle) { attempt { try await home.puzzles.saveToAccount(p.id) } }
}

/// Puzzles deleted in the last 30 days.
struct StudioTrash: View {
    let home: StudioHome
    @State private var problem: String?
    @Environment(\.studioPaint) private var paint
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        List(home.deleted) { p in
            HStack {
                StudioPuzzleRow(StudioThumb(p.summary), line: Copy.studio.trash.left(days: Self.days(p)))
                Spacer()
                Button(Copy.studio.trash.restore) {
                    Task {
                        do {
                            try await home.puzzles.restore(p.id)
                            if home.deleted.count <= 1 { dismiss() }
                        } catch { problem = StudioList.words(error) }
                    }
                }
                .buttonStyle(StudioCapsule())
                .accessibilityLabel(Copy.studio.trash.restoreNamed(title: StudioList.title(p))).accessibilityIdentifier("restore-\(p.id)")
            }
            .listRowBackground(paint.surface)
        }
        .scrollContentBackground(.hidden).background(paint.canvas)
        .navigationTitle(Copy.studio.trash.title).navigationBarTitleDisplayMode(.inline)
        .alert(problem ?? "", for: $problem) { _ in
            Button(Copy.studioPhone.ok, role: .cancel) {}
        }
    }
    private static func days(_ p: ShownPuzzle) -> Int {
        let day = 86_400_000.0
        let gone = Date().timeIntervalSince1970 * 1000 - Double(p.deletedAt ?? 0)
        return max(1, 30 - Int(gone / day))
    }
}

private struct StudioPuzzleRow: View {
    let g: StudioThumb
    let line: String
    init(_ g: StudioThumb, line: String) { (self.g, self.line) = (g, line) }
    @Environment(\.studioPaint) private var paint
    var body: some View {
        HStack(spacing: 12) {
            Canvas { c, size in
                let w = size.width / CGFloat(max(g.cols, g.rows, 1))
                c.fill(Path(CGRect(x: 0, y: 0, width: w * CGFloat(g.cols), height: w * CGFloat(g.rows))), with: .color(Color(rgb: paint.board.cell)))
                for (i, k) in g.squares.enumerated() where k != 0 {
                    let r = CGRect(x: CGFloat(i % g.cols) * w, y: CGFloat(i / g.cols) * w, width: w, height: w)
                    c.fill(Path(r), with: .color(k == 1 ? Color(rgb: paint.board.block) : paint.gold.opacity(0.45)))
                }
                c.stroke(Path(CGRect(origin: .zero, size: size)), with: .color(paint.line), lineWidth: 1)
            }
            .frame(width: 48, height: 48).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(g.title.isEmpty ? Copy.studio.list.untitled : g.title).font(.body.weight(.semibold)).foregroundStyle(paint.ink)
                Text(line.isEmpty ? g.size : line).font(.footnote).foregroundStyle(paint.quiet)
            }
        }
    }
}
struct StudioThumb {
    var cols = 0, rows = 0, title = "", squares: [Int] = [], percent = 0
    var size: String { "\(Copy.studio.list.size(cols: cols, rows: rows)), \(Copy.studio.list.filled(percent: "\(percent)"))" }
    init(_ summary: PuzzleSummary) {
        (cols, rows, title) = (summary.cols, summary.rows, summary.title)
        squares = Array(repeating: 0, count: cols * rows)
        for i in summary.filled where i < squares.count { squares[i] = 2 }
        for i in summary.blocks where i < squares.count { squares[i] = 1 }
        percent = summary.openSquares == 0 ? 0 : summary.filled.count * 100 / summary.openSquares
    }
}
#endif
