//
//  StudioTools.swift
//  Crossy
//
//  What a Debug build has under the Studio's list of puzzles: some to try things on, and a page that measures
//  how long the Studio takes on this phone: a press on the main thread, from the finger to the values a screen
//  draws, and what is asked of the filler, in a web view and in JavaScriptCore on a queue. Not in a Release
//  build, so its words are here and not in the catalogue.
//

#if DEBUG
import CrossyStudioDesk
import CrossyStudioUI
import Darwin
import SwiftUI
import UIKit

/// A puzzle that comes with a Debug build (apps/ios/scripts/studio-samples.json).
struct StudioSample: Identifiable {
    let id: String
    let about: String
    let document: String

    static let all: [StudioSample] = {
        guard let url = Bundle.main.url(forResource: "studio-samples", withExtension: "json"),
            let data = try? Data(contentsOf: url),
            let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
        else { return [] }
        return list.compactMap { sample in
            guard let id = sample["id"] as? String, let about = sample["about"] as? String, let document = sample["document"],
                let text = try? JSONSerialization.data(withJSONObject: document)
            else { return nil }
            return StudioSample(id: id, about: about, document: String(decoding: text, as: UTF8.self))
        }
    }()
}

/// Two sections for the foot of the list.
struct StudioTools: View {
    let door: StudioDoor
    /// To a puzzle that was just made.
    let open: (String) -> Void
    @State private var showsTimings = false

    var body: some View {
        Section {
            ForEach(StudioSample.all) { sample in
                Button(sample.about) { copy(sample) }.accessibilityIdentifier("sample-\(sample.id)")
            }
        } header: { Text(verbatim: "Samples") } footer: { Text(verbatim: "Only in a Debug build. A press makes a copy of your own.") }
        Section {
            Button("Timings on this phone") { showsTimings = true }.accessibilityIdentifier("timings")
        }
        .sheet(isPresented: $showsTimings) { NavigationStack { StudioTimings() } }
    }
    private func copy(_ sample: StudioSample) {
        Task { if let id = try? await door.home?.create(sample.document) { open(id) } }
    }
}

struct StudioTimings: View {
    struct Row: Identifiable {
        let name: String
        var web = "", core = ""
        var id: String { name }
    }
    @State private var rows: [Row] = []
    @State private var running = false
    var body: some View {
        List {
            Section {
                Button(running ? "Measuring…" : "Measure") { Task { await measure() } }.disabled(running)
                    .font(.body.weight(.semibold)).accessibilityIdentifier("measure")
            } footer: {
                Text("Takes about a minute. Each number is the middle one of several runs, in milliseconds.\(Self.simulated ? " This is a simulator, so these are the Mac’s numbers." : "")")
            }
            if !rows.isEmpty {
                Section {
                    Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 9) {
                        GridRow { Text(""); Text("Web view"); Text("JavaScriptCore") }.font(.caption).foregroundStyle(.secondary)
                        ForEach(rows) { r in
                            GridRow {
                                Text(r.name).font(.footnote)
                                Text(r.web).font(.footnote.monospacedDigit()).accessibilityIdentifier("web-\(r.name)")
                                Text(r.core).font(.footnote.monospacedDigit()).accessibilityIdentifier("core-\(r.name)")
                            }
                        }
                    }
                }
                Section {
                    ShareLink("Share the timings", item: text)
                    Button("Copy the timings") { UIPasteboard.general.string = text }
                }
            }
        }
        .navigationTitle("Timings").navigationBarTitleDisplayMode(.inline)
    }
    private static var simulated: Bool {
        #if targetEnvironment(simulator)
        true
        #else
        false
        #endif
    }
    private var text: String {
        var u = utsname()
        uname(&u)
        let model = withUnsafeBytes(of: &u.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        return (["\(model), iOS \(UIDevice.current.systemVersion)\(Self.simulated ? ", simulator" : "")", "what | web view | JavaScriptCore"]
            + rows.map { "\($0.name) | \($0.web) | \($0.core)" }).joined(separator: "\n")
    }

    private func put(_ name: String, _ core: Bool, _ value: String) {
        if !rows.contains(where: { $0.name == name }) { rows.append(Row(name: name)) }
        let i = rows.firstIndex { $0.name == name }!
        if core { rows[i].core = value } else { rows[i].web = value }
        // Also in the log, so a run can be read from outside.
        print("studio timing | \(core ? "core" : "web") | \(name) | \(value)")
    }

    private func measure() async {
        running = true
        rows = []
        UIApplication.shared.isIdleTimerDisabled = true
        defer {
            running = false
            UIApplication.shared.isIdleTimerDisabled = false
        }
        let samples = StudioSample.all
        let files = StudioFiles.built(into: .main)
        func document(_ id: String) -> String { samples.first { $0.id == id }!.document }
        /// A desk of its own beside this, with no puzzle of the maker's anywhere near it.
        func desk(_ beside: any BesideDesk) -> StudioDesk {
            StudioDesk(files: files, beside: beside, storage: Forgets())!
        }

        // What a press costs, with what each step shows kept up to date.
        let bench = desk(Nobody())
        let steps: [(String, Set<DeskPart>)] = [("in Fill", [.words]), ("in Clues", [.clues]), ("in Review", [.review]), ("the grid alone", [])]
        for (id, size) in [("filled-15", "15 by 15"), ("filled-21", "21 by 21")] {
            _ = bench.open(id: "timings", document: document(id))
            for (name, part) in steps {
                bench.shows = Set([.puzzle, .place, .hand, .says, .autofill]).union(part)
                bench.watches = ["history.undo", "history.redo", "autofill.grid", "fill.accept", "fill.acceptAll", "fill.clearAll"]
                put("One letter typed \(name), \(size)", true, Self.time(15) { i in
                    bench.press(.square(i % 4))
                } of: { i in bench.press(.key(i / 4 % 2 == 0 ? "Q" : "J")) })
            }
            bench.shows = [.puzzle, .place, .hand, .says, .autofill, .clues]
            bench.press(.entry(0))
            put("One letter of a clue, \(size)", true, Self.time(15) { _ in } of: { i in bench.press(.writeClue(String(repeating: "a", count: i + 1))) })
        }
        let start = Date()
        _ = desk(Nobody()).open(id: "timings", document: document("filled-15"))
        put("The desk, from nothing to a puzzle", true, Self.ms(Date().timeIntervalSince(start) * 1000))

        for core in [false, true] {
            let web = core ? nil : WebBeside(files: files)
            let window = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
            if let web { window?.insertSubview(web.view, at: 0) }
            defer { web?.view.removeFromSuperview() }
            let before = Self.memory()
            let desk = desk(web ?? QueueBeside(files: files))
            var from = Date()
            func since() -> Double { Date().timeIntervalSince(from) * 1000 }
            _ = desk.open(id: "timings", document: document("pattern-15"))
            await wait(desk) { desk.autofill?.words.status == .ready }
            put("Word list, from nothing to a grid checked", core, Self.ms(since()))
            put("The app’s memory for the word list", core, "\(Int((Self.memory() - before).rounded())) MB")

            desk.shows.insert(.words)
            desk.press(.listWords(limit: 40))
            var first: [Double] = [], all: [Double] = []
            let opens = (desk.puzzle?.entries ?? []).indices.filter { desk.puzzle?.entries[$0].letters == nil }
            for i in opens.prefix(12) {
                from = Date()
                desk.press(.entry(i))
                await wait(desk) { desk.words?.entry == i && (desk.words?.list.isEmpty == false || desk.words?.status == "done") }
                first.append(since())
                await wait(desk) { desk.words?.status == "done" }
                all.append(since())
            }
            put("Words that fit, the first ones", core, Self.middle(first))
            put("Words that fit, 40 tried for a whole fill", core, Self.middle(all))
            desk.press(.listWords(limit: nil))
            desk.shows.remove(.words)

            put("Autofill a corner, 15 by 15", core, await fills(desk, 7) {
                desk.press(.area(anchor: 9, focus: 6 * 15 + 14))
                return "autofill.area"
            })
            put("Autofill 15 by 15 around 3 theme entries", core, await fills(desk, 7) {
                desk.press(.command("select.none"))
                return "autofill.grid"
            })
            _ = desk.open(id: "timings", document: document("pattern-21"))
            await wait(desk) { desk.autofill?.survey != nil }
            put("Autofill an empty 21 by 21", core, await fills(desk, 3) { "autofill.grid" })
            _ = desk.open(id: "timings", document: document("theme-15"))
            await wait(desk) { desk.autofill?.survey != nil }
            put("Build a 15 by 15 around 3 theme entries", core, await fills(desk, 3) { "autofill.build" })
            put("The app’s memory after the searches", core, "\(Int((Self.memory() - before).rounded())) MB")
            desk.close()
        }
    }
    /// From the press to the letters in the puzzle, with what was put in taken back before the next.
    private func fills(_ desk: StudioDesk, _ runs: Int, _ prepare: () -> String) async -> String {
        var all: [Double] = [], filled = 0
        for _ in 0..<runs {
            let command = prepare()
            let from = Date()
            desk.press(.command(command))
            await wait(desk) { desk.autofill?.run?.status == .ended && desk.autofill?.run?.placed == true }
            all.append(Date().timeIntervalSince(from) * 1000)
            if desk.autofill?.run?.ending == "filled" { filled += 1 }
            desk.press(.command("history.undo"))
        }
        return Self.middle(all) + (filled == runs ? "" : " (\(filled) of \(runs) filled)")
    }
    private func wait(_ desk: StudioDesk, until isSo: @escaping () -> Bool) async {
        if isSo() { return }
        await withCheckedContinuation { go in
            desk.onChange = { _ in
                guard isSo() else { return }
                desk.onChange = nil
                go.resume()
            }
        }
    }
    private static func time(_ count: Int, before: (Int) -> Void, of press: (Int) -> Void) -> String {
        middle((0..<count).map { i in
            before(i)
            let from = Date()
            press(i)
            return Date().timeIntervalSince(from) * 1000
        })
    }
    /// The app's own memory, as Xcode's gauge counts it, in megabytes.
    private static func memory() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let ok = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        return ok == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : 0
    }
    /// Nothing is asked and nothing is kept.
    private final class Nobody: BesideDesk {
        var heard: ((BesideAnswer) -> Void)?
        func tellFiller(_ text: String) {}
        func lookUp(_ letters: String) {}
        func end() {}
    }
    private final class Forgets: DeskStorage {
        let kept: [String: String] = [:]
        func keep(_ key: String, _ value: String) {}
    }
    private static func ms(_ v: Double) -> String { v < 10 ? String(format: "%.1f", v) : String(Int(v.rounded())) }
    private static func middle(_ all: [Double]) -> String { all.isEmpty ? "" : ms(all.sorted()[all.count / 2]) }
}
#endif
