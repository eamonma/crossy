// The floor with no crew, for a hand to try at every count (debug builds only). Open it on a phone with the link
// crossy://debug?floor=1 (paste it in Notes and tap it); =0, or the button at the top left, goes back to the app.
// Three fingers, tapped anywhere on the floor, show how long its frames take, and hide that again.

#if DEBUG
    import Foundation

    public enum FloorLab {
        /// The UserDefaults key the link sets.
        public static let key = "debug.floor"
        private static let parameter = "floor"

        /// `crossy://debug?floor=1` turns the lab on, `=0` off. Other links pass by.
        public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
            guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else { return }
            switch items.last(where: { $0.name == parameter })?.value {
            case "1": defaults.set(true, forKey: key)
            case "0": defaults.removeObject(forKey: key)
            default: break
            }
        }
    }

    #if os(iOS)
        import CrossyProtocol
        import SwiftUI

        public struct FloorLabScreen: View {
            private struct Opened: Identifiable {
                let id: String
            }
            private enum Light: String, CaseIterable {
                case phone = "As the phone"
                case day = "Day"
                case night = "Night"
            }
            @AppStorage(FloorLab.key) private var isOn = false
            @AppStorage("debug.floor.count") private var count = 25
            @AppStorage("debug.floor.light") private var light = Light.night
            @AppStorage("debug.floor.times") private var showsTimes = false
            @AppStorage("debug.floor.calm") private var isCalm = false
            /// The lab's own, so that nothing of a person's is touched.
            @State private var hockey: CrewHockey = {
                let hockey = CrewHockey()
                hockey.belongs(to: "lab")
                return hockey
            }()
            @State private var laid: FloorLaid?
            @State private var tiles: [Int: CrewTile] = [:]
            /// The puzzle whose room would be open.
            @State private var opened: Opened?
            @Environment(\.gridGround) private var ground
            @Environment(\.colorScheme) private var scheme

            @State private var visit = 0
            @State private var isTuning = false

            public init() {}

            private var isDark: Bool { light == .phone ? scheme == .dark : light == .night }

            public var body: some View {
                FloorScreen(
                    laid: laid, tiles: tiles, words: FloorWords(people: FloorFixture.people, you: FloorFixture.you),
                    chairs: FloorChair.of(FloorFixture.people, you: FloorFixture.you),
                    ground: GridGround(theme: ground.theme, dark: isDark), name: "The lab's crew",
                    onOpen: { opened = Opened(id: CrewWords.puzzle($0.face)) }, showsTimes: $showsTimes, isCalmed: isCalm,
                    hockey: FloorHockeyWay(keeps: hockey, crewId: "lab"), isCovered: opened != nil
                )
                .overlay(alignment: .top) { if !hockey.isPlaying { bar } }
                .id(visit)
                .preferredColorScheme(light == .phone ? nil : isDark ? .dark : .light)
                .task(id: count) {
                    let count = count
                    let made = await Task.detached {
                        let answer = FloorFixture.answer(count)
                        return (FloorLaid(stones: answer.stones, tiles: answer.tiles), answer.tiles)
                    }.value
                    if !Task.isCancelled { (laid, tiles) = made }
                }
                .sheet(isPresented: $isTuning) { RingsPanel() }
                .fullScreenCover(item: $opened) { name in
                    // A stand-in, so that going in and coming back can be tried.
                    VStack(spacing: 16) {
                        Text(verbatim: name.id).font(.title.bold())
                        Text(verbatim: "Its own room opens here.").foregroundStyle(.secondary)
                        Button { opened = nil } label: { Text(verbatim: "Back to the floor").frame(minHeight: 44) }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }

            private var bar: some View {
                HStack {
                    Button { isOn = false } label: {
                        Image(systemName: "chevron.left").font(.title3.weight(.semibold)).frame(width: 48, height: 48)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel(Text(verbatim: "Close the lab"))
                    Spacer()
                    Menu {
                        Picker(selection: $count) {
                            ForEach(FloorFixture.counts, id: \.self) { n in
                                Text(verbatim: n == 1 ? "1 puzzle" : "\(n) puzzles").tag(n)
                            }
                        } label: {
                            Text(verbatim: "Puzzles")
                        }
                        Picker(selection: $light) {
                            ForEach(Light.allCases, id: \.self) { Text(verbatim: $0.rawValue).tag($0) }
                        } label: {
                            Text(verbatim: "Light")
                        }
                        Toggle(isOn: $showsTimes) { Text(verbatim: "Frame times") }
                        Toggle(isOn: $isCalm) { Text(verbatim: "Reduce Motion") }
                        Button { isTuning = true } label: { Text(verbatim: "Month numbers") }
                        Button {
                            UserDefaults.standard.removeObject(forKey: FloorSurface.monthSeenKey)
                            visit += 1
                        } label: {
                            Text(verbatim: "Forget the first month seen")
                        }
                        // As on a phone that has never had any.
                        Button {
                            hockey.forget("lab")
                            hockey.belongs(to: "lab")
                            visit += 1
                        } label: {
                            Text(verbatim: "Forget the mallets")
                        }
                    } label: {
                        Text(verbatim: "\(count)").font(.title3.weight(.semibold).monospacedDigit())
                            .frame(minWidth: 48, minHeight: 48).contentShape(Rectangle())
                    }
                    .accessibilityLabel(Text(verbatim: "Lab settings"))
                }
                .foregroundStyle(.primary)
                .padding(.horizontal, 12)
            }
        }
    #endif
#endif
