// The page a new puzzle is started on.

#if os(iOS)
import CrossyCopy
import CrossyDesign
import CrossyStudioAccount
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

/// Size, symmetry and theme entries.
struct StudioNew: View {
    let home: StudioHome
    let onMade: (String) -> Void
    @State private var size = "15"
    @State private var cols = 13
    @State private var rows = 13
    @State private var symmetry = "rotational"
    @State private var theme = ""
    @State private var failed = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.studioPaint) private var paint
    private let words = Copy.studio.create.self
    private func named(_ name: String, _ size: Int) -> String { "\(name), \(Copy.studio.list.size(cols: size, rows: size))" }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker(words.size, selection: $size) {
                        Text(named(words.daily, 15)).tag("15"); Text(named(words.sunday, 21)).tag("21"); Text(named(words.mini, 5)).tag("5")
                        Text(words.custom).tag("other")
                    }
                    .accessibilityIdentifier("size")
                    .onChange(of: size) { _, s in symmetry = s == "5" ? "none" : "rotational" }
                    if size == "other" {
                        Stepper(value: $cols, in: 3...25) { LabeledContent(words.cols, value: "\(cols)") }
                        Stepper(value: $rows, in: 3...25) { LabeledContent(words.rows, value: "\(rows)") }
                    }
                    Picker(words.symmetry, selection: $symmetry) { ForEach(StudioSymmetry.all, id: \.self) { Text(StudioSymmetry.name($0)).tag($0) } }
                } footer: { Text(words.symmetryHint) }
                Section {
                    TextField(words.themePlaceholder, text: $theme, axis: .vertical).lineLimit(3...8).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel(Copy.studio.panels.themeEntries.title).accessibilityIdentifier("new-theme")
                } header: { Text(words.theme) } footer: { Text(Copy.studioPhone.oneOnEachLine) }
            }
            .navigationTitle(words.title).navigationBarTitleDisplayMode(.inline)
            .alert(Copy.studio.list.failed, isPresented: $failed) { Button(Copy.studioPhone.ok, role: .cancel) {} }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(words.cancel) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button(Copy.studioPhone.create, action: make).accessibilityLabel(words.submit).accessibilityIdentifier("create") }
            }
        }
    }
    private func make() {
        let side = Int(size)
        let (c, r) = (side ?? cols, side ?? rows)
        let lines = theme.split(separator: "\n").map(String.init).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        let preset = size == "5" ? "mini" : size == "other" ? "custom" : "american"
        let new = DeskNewPuzzle(rows: r, cols: c, preset: preset, symmetry: symmetry, themeEntries: lines)
        guard let document = home.work()?.desk.create(new) else { return failed = true }
        Task {
            guard let id = try? await home.create(document) else { return failed = true }
            onMade(id)
        }
    }
}
#endif
