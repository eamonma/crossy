//
//  CrosstopherLab.swift
//  Crossy
//
//  Crosstopher held still for review (evidence only; simctl cannot hold a moment):
//
//    -crosstopherLab asleep     Welcome as it appears, him asleep
//    -crosstopherLab waking     Welcome as he wakes, one eye opening toward the gold
//    -crosstopherLab watching   Welcome once he is awake, watching the gold
//    -crosstopherLab live       Welcome running its wake from launch, as shipped
//    -crosstopherLab lamp       the header mark, its lamp lit and out, at the bar's size
//                               and large (the mark waits for the owner to place it)
//
//  Add -appearance dark (any launch, the demo room's included) for the dark stills, and
//  -welcomeState failed|authenticating|unconfigured for Welcome's other states.
//

import CrossyUI
import SwiftUI

struct CrosstopherLab: View {
    static var mode: String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-crosstopherLab") else { return nil }
        return arguments.indices.contains(index + 1) ? arguments[index + 1] : "live"
    }

    /// `-appearance dark|light` on any launch (evidence only); nil follows the system.
    static var pinnedAppearance: ColorScheme? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-appearance"),
            arguments.indices.contains(index + 1)
        else { return nil }
        return arguments[index + 1] == "dark" ? .dark : arguments[index + 1] == "light" ? .light : nil
    }

    /// `-welcomeState failed|authenticating|unconfigured` (evidence only); ready otherwise.
    static var welcomeState: WelcomeState {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-welcomeState"),
            arguments.indices.contains(index + 1)
        else { return .ready }
        switch arguments[index + 1] {
        case "failed": return .failed
        case "authenticating": return .authenticating
        case "unconfigured": return .unconfigured
        default: return .ready
        }
    }

    let mode: String

    var body: some View {
        if mode == "lamp" {
            LampBench()
        } else {
            WelcomeScreen(
                state: Self.welcomeState, onContinueApple: {}, onContinueDiscord: {},
                onOpenLegal: { _ in }, heldMoment: WelcomeWake.Moment(rawValue: mode))
        }
    }
}

private struct LampBench: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        VStack(spacing: 48) {
            ForEach([RoomLampState.lit, .out], id: \.self) { lamp in
                VStack(spacing: 16) {
                    HStack(alignment: .bottom, spacing: 32) {
                        CrosstopherMark(lamp: lamp).frame(width: 24, height: 24)
                        CrosstopherMark(lamp: lamp).frame(width: 120, height: 120)
                    }
                    Text(verbatim: lamp == .lit ? "lit" : "out (reconnecting)")
                        .font(.system(size: 13, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(colorScheme == .dark ? Color(white: 0.07) : Color(white: 0.95))
    }
}
