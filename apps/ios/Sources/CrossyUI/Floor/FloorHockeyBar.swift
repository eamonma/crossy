// Air hockey over the floor: how a crew's table comes to have any, what the animals are called and how they play, and
// all that is written while a match is on, which is the score and the way out.

import CrossyCopy
import CrossyFloor
import Foundation

/// Air hockey at one crew's table.
struct FloorHockeyWay {
    /// What the phone keeps of it for whoever this is.
    let keeps: CrewHockey
    let crewId: String
    /// The rink is what they came for, and comes up by itself.
    var isAsked = false
}

enum FloorHockeyWords {
    private typealias C = Copy.crews.hockey

    struct Way: Equatable {
        struct Animal: Equatable {
            let kind: String
            let name: String
        }
        let name: String
        let animals: [Animal]
    }
    /// The animals of a crew, by the title each stands for, sorted by how they play and then by name. One this build has
    /// no name for is left out.
    static func players(_ kinds: [String]) -> [Way] {
        [(HockeyStyle.steady, C.steady), (.keeper, C.keeper), (.attacker, C.attacker), (.banker, C.banker)].compactMap { style, name in
            let animals = kinds.filter { HockeyStyle.of($0) == style }
                .compactMap { kind in animal(kind).map { Way.Animal(kind: kind, name: $0) } }
                .sorted { $0.name < $1.name }
            return animals.isEmpty ? nil : Way(name: name, animals: animals)
        }
    }
    static func animal(_ kind: String) -> String? {
        switch EndgameAnimals.kinds[kind]?.animal {
        case "bee": C.animals.bee
        case "butterfly": C.animals.butterfly
        case "camel": C.animals.camel
        case "cat": C.animals.cat
        case "caterpillar": C.animals.caterpillar
        case "chicks": C.animals.chicks
        case "crab": C.animals.crab
        case "dachshund": C.animals.dachshund
        case "goose": C.animals.goose
        case "hare": C.animals.hare
        case "hen": C.animals.hen
        case "horse": C.animals.horse
        case "hound": C.animals.hound
        case "ladybird": C.animals.ladybird
        case "octopus": C.animals.octopus
        case "owl": C.animals.owl
        case "parrot": C.animals.parrot
        case "peacock": C.animals.peacock
        case "pelican": C.animals.pelican
        case "penguin": C.animals.penguin
        case "pig": C.animals.pig
        case "ram": C.animals.ram
        case "roadrunner": C.animals.roadrunner
        case "snail": C.animals.snail
        case "squirrel": C.animals.squirrel
        case "tortoise": C.animals.tortoise
        case "whale": C.animals.whale
        case "zebra": C.animals.zebra
        default: nil
        }
    }
    /// Whoever has the far end. On a floor with no animal the mallet plays by itself.
    static func other(_ kind: String?) -> String { kind.flatMap(animal) ?? C.nobody }
    static func spoken(_ now: FloorSight.Hockey) -> String {
        C.score(mine: now.score.mine, animal: other(now.kind), theirs: now.score.theirs)
    }
}

#if os(iOS) || os(macOS)
    import SwiftUI

    struct FloorHockeyBar: View {
        let now: FloorSight.Hockey
        let onLeave: () -> Void
        @Environment(\.colorScheme) private var scheme

        var body: some View {
            HStack(spacing: 18) {
                Button(action: onLeave) {
                    Text(verbatim: Copy.crews.hockey.leave).font(.subheadline.weight(.semibold)).modifier(OnPlate(isDark: scheme == .dark))
                        .frame(minWidth: 48, minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(CrewPressStyle())
                .accessibilityLabel(Text(verbatim: Copy.crews.hockey.leaveSpoken))
                Spacer(minLength: 0)
                HStack(spacing: 14) {
                    side(Copy.crews.you, now.score.mine, leads: now.hasWon == true)
                    side(FloorHockeyWords.other(now.kind), now.score.theirs, leads: now.hasWon == false)
                }
                .modifier(OnPlate(isDark: scheme == .dark))
                .frame(minHeight: 44)
                .allowsHitTesting(false)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: FloorHockeyWords.spoken(now)))
            }
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .padding(.horizontal, 14)
            .onChange(of: now.score) { AccessibilityNotification.Announcement(FloorHockeyWords.spoken(now)).post() }
        }

        private struct OnPlate: ViewModifier {
            let isDark: Bool
            func body(content: Content) -> some View {
                content.foregroundStyle(Color(white: 0.08)).padding(.horizontal, 14).frame(minHeight: 34)
                    .background { FloorPlate(isDark: isDark, side: 3) }
            }
        }
        /// Whoever has won has their name as dark as their score.
        private func side(_ name: String, _ score: Int, leads: Bool) -> some View {
            HStack(spacing: 6) {
                Text(verbatim: name).font(.subheadline.weight(leads ? .semibold : .regular)).opacity(leads ? 1 : 0.74)
                Text(verbatim: "\(score)").font(.headline).monospacedDigit()
            }
            .lineLimit(1)
        }
    }
#endif
