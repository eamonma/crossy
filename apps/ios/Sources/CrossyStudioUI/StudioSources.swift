// Who wrote the definitions and under what license. The two CC BY licenses ask for this wherever their text is
// shown, so it stands at the end of the clues, whose card shows what an answer means. The twin of
// apps/web/src/studio/definitions/DefinitionSources.tsx.

#if os(iOS)
import CrossyCopy
import SwiftUI

struct StudioSources: View {
    @State private var isOpen = false
    @State private var showsLicenses = false
    @Environment(\.studioPaint) private var paint

    /// Proper names, the same in every language.
    private struct Credit: Identifiable {
        let id: String, site: String, license: String, terms: String, about: String
    }
    private static var credits: [Credit] {
        let words = Copy.studioClues.sources.self
        return [
            Credit(
                id: "Open English WordNet", site: "https://en-word.net/", license: "CC BY 4.0",
                terms: "https://creativecommons.org/licenses/by/4.0/", about: words.wordnet),
            Credit(
                id: "Wiktionary", site: "https://en.wiktionary.org/", license: "CC BY-SA 4.0",
                terms: "https://creativecommons.org/licenses/by-sa/4.0/", about: words.wiktionary),
            Credit(
                id: "Wikidata", site: "https://www.wikidata.org/", license: "CC0 1.0",
                terms: "https://creativecommons.org/publicdomain/zero/1.0/", about: words.wikidata),
        ]
    }

    var body: some View {
        DisclosureGroup(Copy.studioClues.sources.title, isExpanded: $isOpen) {
            ForEach(Self.credits) { row($0) }
            Button(Copy.studioClues.sources.full) { showsLicenses = true }.foregroundStyle(paint.ink)
        }
        .font(.subheadline).foregroundStyle(paint.quiet).tint(paint.quiet)
        .accessibilityIdentifier("definition-sources")
        .sheet(isPresented: $showsLicenses) { StudioLicenses() }
    }
    private func row(_ credit: Credit) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let site = URL(string: credit.site) {
                Link(credit.id, destination: site).foregroundStyle(paint.ink)
            }
            Text(credit.about).font(.footnote).foregroundStyle(paint.quiet)
            if let terms = URL(string: credit.terms) {
                Link(Copy.studioClues.sources.license(name: credit.license), destination: terms)
                    .font(.footnote).foregroundStyle(paint.ink)
            }
        }
        // Each link is pressed for itself, and not the row.
        .buttonStyle(.borderless)
    }
}

/// Every license in full, as it came.
private struct StudioLicenses: View {
    @State private var text = ""
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView {
                Text(verbatim: text).font(.footnote).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading).padding()
            }
            .navigationTitle(Copy.studioClues.sources.title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(Copy.studioControls.bar.done) { dismiss() } } }
        }
        .task {
            let file = Bundle.main.url(forResource: "studio-licenses", withExtension: "txt")
            text = file.flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        }
    }
}
#endif
