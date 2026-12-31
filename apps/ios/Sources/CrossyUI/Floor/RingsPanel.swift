// The numbers of a month in the light (FloorRings.Numbers), to be settled by a hand on a phone. Debug builds only: from
// the lab's menu, or three fingers tapped on a crew's own floor. It stands over the lower half, and the floor above it can
// still be touched. Copy numbers puts them on the clipboard as they are to be written down.

#if DEBUG && os(iOS)
    import CrossyFloor
    import SwiftUI
    import UIKit

    struct RingsPanel: View {
        /// The UserDefaults key they are kept under. Nothing there is the numbers as they are built.
        static let key = "debug.rings"
        @AppStorage(key) private var tuned = ""
        @Environment(\.dismiss) private var dismiss

        static func read(_ tuned: String) -> FloorRings.Numbers {
            (try? JSONDecoder().decode(FloorRings.Numbers.self, from: Data(tuned.utf8))) ?? .own
        }
        private static func write(_ numbers: FloorRings.Numbers) -> String {
            let coder = JSONEncoder()
            coder.outputFormatting = [.prettyPrinted, .sortedKeys]
            return (try? coder.encode(numbers)).map { String(decoding: $0, as: UTF8.self) } ?? ""
        }
        /// The way to it, under the frame times.
        struct Way: View {
            let action: () -> Void
            var body: some View {
                Button(action: action) { Text(verbatim: "Month numbers").frame(minHeight: 44) }
                    .buttonStyle(.borderedProminent).padding(.horizontal, 12)
            }
        }
        private typealias Path = WritableKeyPath<FloorRings.Numbers, Float>

        var body: some View {
            NavigationStack {
                List {
                    Section {
                        row("Slower than, points a second", \.slow, 40...500)
                        row("Slow for, seconds", \.slowFor, 0.02...0.8)
                        row("Resting for, seconds", \.rest, 0.4...1.2)
                        row("Thrown over, points a second", \.fast, 200...1600)
                        Toggle(isOn: bind(\.isLifted)) { Text(verbatim: "The crystal has to be lifted") }
                    } header: { Text(verbatim: "The crystal") }
                    Section {
                        row("Slower than, turns a second", \.rimSlow, 0.1...3)
                        row("Thrown over, turns a second", \.rimFast, 0.5...5)
                    } header: { Text(verbatim: "The rim") }
                    Section {
                        row("Another month after, seconds", \.changes, 0...0.5)
                        row("Stays, seconds", \.lingers, 0...3)
                        row("Comes in, seconds", \.comes, 0.05...1)
                        row("Goes in, seconds", \.goes, 0.05...1)
                        row("Name, points", \.name, 20...80)
                    } header: { Text(verbatim: "The month") }
                    Section {
                        row("Other puzzles, day", \.others.day, 0...1)
                        row("Other puzzles, night", \.others.night, 0...1)
                        row("Ground, day", \.ground.day, 0...1)
                        row("Ground, night", \.ground.night, 0...1)
                        row("Its puzzles, day", \.month.day, 0.5...2)
                        row("Its puzzles, night", \.month.night, 0.5...2)
                        row("Its puzzles besides, day", \.even.day, 0...1)
                        row("Its puzzles besides, night", \.even.night, 0...1)
                    } header: { Text(verbatim: "Light") }
                    Section {
                        row("Times as fast is slow", \.firstSlow, 1...4)
                        row("Stays, seconds", \.firstLingers, 0...5)
                    } header: { Text(verbatim: "The first time") }
                }
                .navigationTitle(Text(verbatim: "Month numbers"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { tuned = "" } label: { Text(verbatim: "Reset") }.disabled(Self.read(tuned) == .own)
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { UIPasteboard.general.string = Self.write(Self.read(tuned)) } label: { Text(verbatim: "Copy numbers") }
                    }
                }
            }
            .presentationDetents([.height(300), .large])
            .presentationBackgroundInteraction(.enabled(upThrough: .height(300)))
            .presentationContentInteraction(.scrolls)
        }

        private func bind<Value>(_ path: WritableKeyPath<FloorRings.Numbers, Value>) -> Binding<Value> {
            Binding {
                Self.read(tuned)[keyPath: path]
            } set: { value in
                var numbers = Self.read(tuned)
                numbers[keyPath: path] = value
                tuned = Self.write(numbers)
            }
        }
        private func row(_ name: String, _ path: Path, _ range: ClosedRange<Float>) -> some View {
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(verbatim: name)
                    Spacer()
                    Text(verbatim: Self.read(tuned)[keyPath: path].formatted(.number.precision(.significantDigits(1...3)))).monospacedDigit()
                        .foregroundStyle(Self.read(tuned)[keyPath: path] == FloorRings.Numbers.own[keyPath: path] ? .secondary : .primary)
                }
                Slider(value: bind(path), in: range).accessibilityLabel(Text(verbatim: name))
            }
        }
    }
#endif
