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
        import SwiftUI

        public struct FloorLabScreen: View {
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
            @State private var laid: FloorLaid?
            @Environment(\.gridGround) private var ground
            @Environment(\.colorScheme) private var scheme

            public init() {}

            private var isDark: Bool { light == .phone ? scheme == .dark : light == .night }

            public var body: some View {
                FloorScreen(
                    laid: laid, chairs: FloorFixture.chairs, ground: GridGround(theme: ground.theme, dark: isDark),
                    showsTimes: $showsTimes, isCalmed: isCalm
                )
                .overlay(alignment: .top) { bar }
                .preferredColorScheme(light == .phone ? nil : isDark ? .dark : .light)
                .task(id: count) {
                    let count = count
                    let made = await Task.detached { FloorLaid(FloorFixture.puzzles(count)) }.value
                    if !Task.isCancelled { laid = made }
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
