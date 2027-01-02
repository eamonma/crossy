// A layout for a wide window: where everything stands (WideWindow.swift), and what it puts beside the board. The room
// takes one from its environment. With none, and in a window the layout gives no places for, it is the phone's room.
//
// What a layout is given of the room is in parts, one for each thing that reads it. A list of clues takes `ClueLists`
// and nothing else of the room, and the clue takes `ClueHere`.

import CrossyDesign
import SwiftUI

@MainActor
struct WideArrangement {
    /// Nil for a window the phone's room suits better.
    let places: (WideWindow) -> WidePlaces?
    let beside: (BesideBoard) -> AnyView
    /// The layouts there are, for the menu in the room's bar and `\` on a keyboard. Nil where there is no choice.
    let offer: WideOffer?

    init(
        offer: WideOffer? = nil, places: @escaping (WideWindow) -> WidePlaces?,
        @ViewBuilder beside: @escaping (BesideBoard) -> some View
    ) {
        self.offer = offer
        self.places = places
        self.beside = { AnyView(beside($0)) }
    }

    func layout(in window: WideWindow) -> SolveLayout? {
        places(window).map { SolveLayout($0, in: window) }
    }
}

/// The layouts to choose from, as the room offers them.
@MainActor
struct WideOffer {
    struct One: Identifiable {
        let id: String
        let name: String
        let picture: WidePicture
    }

    let layouts: [One]
    let chosen: String
    let choose: (String) -> Void
    /// `\` on a keyboard.
    let flip: () -> Void
}

@MainActor
struct BesideBoard {
    let space: BesideSpace
    let clue: ClueHere
    let lists: ClueLists
}

/// The room there is, and how it looks.
struct BesideSpace: Equatable {
    let window: WideWindow
    let places: WidePlaces
    /// The board itself, where `places.board` is what it may take.
    let board: CGRect
    let type: SlotTypeScale
    let ground: GridGround
}

/// The clue you are on, and the one that crosses it at your square.
@MainActor
struct ClueHere {
    let yours: ClueEntry?
    let crossing: ClueEntry?
    /// Your square.
    let cell: Int
    let isAcross: Bool
    /// Somebody's line, or the room's, stands where your clue does for now.
    let isCovered: Bool
    /// How much of its place, at the end, has something small in it. Its words keep clear.
    let end: CGFloat
    /// Your clue, as a screen reader finds it.
    let slot: SlotAccessibility
    /// Take the clue that crosses.
    let turn: () -> Void
}

/// Every clue, and who is on it.
@MainActor
struct ClueLists {
    let across: [ClueBrowserList.Row]
    let down: [ClueBrowserList.Row]
    /// By the clue's id.
    let people: [String: [RosterMember]]
    let marks: [String: AskMark]
    let asking: ClueAsking?
    let jump: (ClueEntry) -> Void

    /// Everybody else who plays and is here, by the clue they are on.
    nonisolated static func people(_ members: [RosterMember], me: String?, clues: ClueBook) -> [String: [RosterMember]] {
        members.reduce(into: [:]) { found, one in
            guard one.userId != me, one.connected, !one.isSpectator, let at = one.cursor,
                let clue = clues.clue(at: at.cell, isAcross: at.isAcross)
            else { return }
            found[clue.id, default: []].append(one)
        }
    }
}

private struct WideArrangementKey: EnvironmentKey {
    static var defaultValue: WideArrangement? { nil }
}

extension EnvironmentValues {
    /// How a wide window arranges the room. Nil is the phone's room at every size.
    var wideArrangement: WideArrangement? {
        get { self[WideArrangementKey.self] }
        set { self[WideArrangementKey.self] = newValue }
    }
}

