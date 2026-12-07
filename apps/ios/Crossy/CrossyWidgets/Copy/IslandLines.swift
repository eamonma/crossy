//
//  IslandLines.swift
//  CrossyWidgets
//
//  The Live Activity's words for one render: what the room line and the counts say for a
//  content-state. The fold in CrossyWidgets.swift reads these; CrossyWidgetCopyTests pins them
//  over every vectors/live-activity case. The words come from the catalog (copy/liveActivity.yaml,
//  copy/completion.yaml) through WidgetCopy.swift, generated beside this file into the widget
//  extension's own bundle (docs/design/copy-catalog.md §6).
//
//  This folder compiles into the widget extension through the CrossyWidgets synchronized
//  group, and into the CrossyWidgetCopy SwiftPM target for the host tests.
//

import CrossyProtocol

enum IslandLines {
    /// Whether progress is hidden: before the first push (the content-state carries no cluster
    /// yet) or with no grid (total 0). The frozen attributes cluster renders then, with no
    /// counts, ring or meter.
    static func progressHidden(_ state: IslandContentState) -> Bool {
        state.pucks.isEmpty || state.total == 0
    }

    /// The room line: a solved room says so, in the together form for every solve (the
    /// content-state says the room is solved, not who solved it); an ongoing or abandoned room
    /// keeps its name.
    static func roomLine(_ state: IslandContentState, roomName: String) -> String {
        state.status == .completed ? Copy.completion.solved(company: "together") : roomName
    }

    /// The counts ("34 of 78"), or nil when progress is hidden.
    static func counts(_ state: IslandContentState) -> String? {
        progressHidden(state)
            ? nil : Copy.liveActivity.progress(filled: state.filled, total: state.total)
    }
}
