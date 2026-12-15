//
//  LiveActivityLab.swift
//  Crossy
//
//  The Quarters Live Activity, stepped by hand on a phone (Debug only). It starts the REAL
//  activity (SolveActivityAttributes, the shipping widget) with a fixture room and walks it
//  through a join, half, three quarters, the finish and the end from the foreground with
//  Activity.update, no APNs. The wake is the real one too: before each step the lab seeds the
//  game's wake memory with the step before it, and the widget's own IslandWake decides the beat,
//  so every tap on a step plays that step's beat again. "Another activity" takes the island so
//  this one shows minimal.
//
//  One thing here is the lab's, not the product's: after a beat it sends one more update when
//  the beat's length has run, so the island renders and he falls asleep on time. The server
//  sends no such render today; in a real room he sleeps on the next push instead.
//
//  Open it with the launch argument -liveActivityLab, or on a phone with the link
//  crossy://debug?liveActivityLab=1 (=0, or Close, goes back to the app).
//

#if DEBUG
import ActivityKit
import CrossyProtocol
import SwiftUI

struct LiveActivityLab: View {
    /// The UserDefaults key the debug link sets; also usable as a launch argument.
    nonisolated static let key = "debug.liveActivityLab"
    nonisolated private static let parameter = "liveActivityLab"
    private static let gameId = "live-activity-lab"

    /// Launched straight into the lab.
    nonisolated static var launched: Bool {
        ProcessInfo.processInfo.arguments.contains("-liveActivityLab")
    }

    /// `-liveActivityLabHold`: no sleep render after a beat, so the island keeps the awake frame
    /// until the next step (the stills walk, LiveActivityStills, on a slow machine).
    nonisolated static var holding: Bool {
        ProcessInfo.processInfo.arguments.contains("-liveActivityLabHold")
    }

    /// `crossy://debug?liveActivityLab=1` turns the lab on, `=0` off. Other links pass by.
    static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return }
        switch items.last(where: { $0.name == parameter })?.value {
        case "1": defaults.set(true, forKey: key)
        case "0": defaults.removeObject(forKey: key)
        default: break
        }
    }

    @State private var step = LiveActivityLabStep.idle
    @State private var activity: Activity<SolveActivityAttributes>?
    @State private var room = LiveActivityLabStep.idle.room(at: Date())
    @State private var failure: String?
    @State private var busy = true
    @State private var sleeper: Task<Void, Never>?
    @State private var other: Activity<SolveActivityAttributes>?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(LiveActivityLabStep.allCases, id: \.self) { event in
                        Button { send(event) } label: {
                            HStack {
                                Image(
                                    systemName: event == step && failure == nil
                                        ? "checkmark.circle.fill" : "circle")
                                Text(verbatim: event.rawValue)
                                Spacer()
                                if let beat = event.beat {
                                    Text(verbatim: "\(Int(beat.seconds))s").foregroundStyle(.secondary)
                                }
                            }
                            .padding(.vertical, 5)
                        }
                        .disabled(event == .ended && activity == nil)
                    }
                } footer: {
                    if let failure {
                        Text(verbatim: failure).foregroundStyle(.red)
                    } else if step == .ended {
                        Text(verbatim: "Activity ended. Choose any step to start again.")
                    } else {
                        Text(
                            verbatim:
                                "\(room.filled) of \(room.total) filled, \(room.pucks.count) solvers. Hold the island to expand it; lock the phone for the banner. After a beat the lab sends one more update so he sleeps on time; a real room waits for its next push."
                        )
                    }
                }
                Section {
                    Toggle(isOn: Binding(get: { other != nil }, set: { setOther($0) })) {
                        Text(verbatim: "Another activity")
                    }
                } footer: {
                    Text(
                        verbatim:
                            "Starts a second activity that takes the island, so this room's shows minimal. It stands in for another app's."
                    )
                }
                Button(step == .ended ? "Restart" : "Next") {
                    send(step == .ended ? .idle : step.next)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
            }
            .navigationTitle(Text(verbatim: "Live Activity"))
            .toolbar {
                if !Self.launched {
                    Button("Close") { UserDefaults.standard.removeObject(forKey: Self.key) }
                }
            }
            .disabled(busy)
            .task {
                guard activity == nil, busy else { return }
                for old in Activity<SolveActivityAttributes>.activities {
                    await old.end(nil, dismissalPolicy: .immediate)
                }
                await apply(.idle)
            }
        }
    }

    private func send(_ event: LiveActivityLabStep) {
        guard !busy else { return }
        busy = true
        Task { await apply(event) }
    }

    private func apply(_ event: LiveActivityLabStep) async {
        defer { busy = false }
        failure = nil
        sleeper?.cancel()
        if event == .ended {
            await activity?.end(nil, dismissalPolicy: .immediate)
            activity = nil
            step = .ended
            return
        }
        let now = Date()
        let snapshot = event.room(at: now)
        // Every tap plays its step's beat: the game starts over as if the person had left at the
        // step before, so the widget's own IslandWake sees exactly this step happen.
        let store = IslandWakeStore()
        store.forget(game: Self.gameId)
        store.seed(game: Self.gameId, state: (event.previous ?? event).room(at: now), at: now)
        // The stale date a server push carries (thirty minutes), fresh on every update so the
        // sleep render below is a new content and the island draws it.
        let content = ActivityContent(state: snapshot, staleDate: now.addingTimeInterval(30 * 60))
        if let activity, [.active, .stale].contains(activity.activityState) {
            await activity.update(content)
        } else {
            do {
                activity = try Activity.request(
                    attributes: SolveActivityAttributes(
                        firstFillAt: now.addingTimeInterval(-854), roomName: "Sunday Mini",
                        pucks: [], gameId: Self.gameId),
                    content: content)
            } catch {
                failure = "Couldn’t start the activity. \(error.localizedDescription)"
                return
            }
        }
        room = snapshot
        step = event
        if let beat = event.beat, !Self.holding {
            scheduleSleep(after: beat.seconds, state: snapshot)
        }
    }

    /// The second activity: a quiet room at a higher relevance, so the system gives it the
    /// island's compact slot and this room's activity goes minimal.
    private func setOther(_ on: Bool) {
        let current = other
        other = nil
        Task {
            await current?.end(nil, dismissalPolicy: .immediate)
            guard on else { return }
            let now = Date()
            let state = IslandContentState(
                pucks: [
                    IslandPuck(initial: "R", red: 229, green: 160, blue: 147, connected: true),
                    IslandPuck(initial: "T", red: 214, green: 178, blue: 92, connected: true),
                ],
                filled: 40, total: 100)
            other = try? Activity.request(
                attributes: SolveActivityAttributes(
                    firstFillAt: now.addingTimeInterval(-300), roomName: "Another room", pucks: [],
                    gameId: "\(Self.gameId)-other"),
                content: ActivityContent(state: state, staleDate: nil, relevanceScore: 100))
        }
    }

    /// The render the server does not send: once the beat has run, update with the same room so
    /// the island draws again and he is asleep.
    private func scheduleSleep(after seconds: TimeInterval, state: IslandContentState) {
        sleeper = Task {
            try? await Task.sleep(for: .seconds(seconds + 0.5))
            guard !Task.isCancelled, let activity else { return }
            await activity.update(
                ActivityContent(state: state, staleDate: Date().addingTimeInterval(30 * 60)))
        }
    }
}
#endif
