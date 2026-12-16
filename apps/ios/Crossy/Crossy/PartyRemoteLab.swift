//
//  PartyRemoteLab.swift
//  Crossy
//
//  The endgame's remote on a phone, with no backend and no launch arguments (Debug only). A
//  plain list of the remote's states; each opens a finished room over a stand-in that plays the
//  session's part with a paired TV (RoomStandIn), and the room's own back button comes back here.
//  The remote on screen is the real one: play, pause, the arrows, a drag on the log, stepping out
//  and back, Play from here and the TV menu all work against the stand-in.
//
//  Open it on a phone with the link crossy://debug?partyRemote=1 (paste it in Safari or Notes and
//  tap it); =0, or Close the lab, goes back to the app.
//

#if DEBUG
import CrossyUI
import SwiftUI

struct PartyRemoteLab: View {
    @AppStorage(RoomStandInLab.key) private var on = false
    @State private var open: RoomStandInLab.State?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(RoomStandInLab.State.allCases) { state in
                        Button {
                            open = state
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: Self.title(state))
                                    .font(.title3.weight(.semibold))
                                    .foregroundStyle(.primary)
                                Text(verbatim: Self.hint(state))
                                    .font(.body)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 12)
                            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                } footer: {
                    Text(
                        verbatim:
                            "A finished room with a TV paired, offline. The room's back button returns here."
                    )
                }
                Section {
                    Button(role: .destructive) {
                        on = false
                    } label: {
                        Text(verbatim: "Close the lab")
                            .font(.title3.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                    }
                }
            }
            .navigationTitle(Text(verbatim: "Party remote"))
            .fullScreenCover(item: $open) { state in
                NavigationStack {
                    DemoRoomView(arguments: state.arguments, onBack: { open = nil })
                        .modifier(RoomNavBarChrome())
                }
            }
        }
    }

    private static func title(_ state: RoomStandInLab.State) -> String {
        switch state {
        case .following: "Following"
        case .mover: "Someone else moves it"
        case .out: "Out"
        case .outOfDate: "Out of date"
        case .watchingOff: "Watching together off"
        case .noTV: "No TV"
        case .shown: "A word on the TV"
        }
    }

    private static func hint(_ state: RoomStandInLab.State) -> String {
        switch state {
        case .following: "The room plays and the TV paces it. Play, pause and the arrows drive it."
        case .mover: "Another member plays and pauses the room every couple of seconds."
        case .out: "Tap any row of the log to step out, then try both ways back."
        case .outOfDate: "The room is on another build's rows: only Play from here is offered."
        case .watchingOff: "Tap the TV in the bar, then turn off Watching together."
        case .noTV: "The link is wired but no TV is paired: today's endgame, sending nothing."
        case .shown: "Another member has a word up on the TV. Tap the line to open it, then Close."
        }
    }
}
#endif
