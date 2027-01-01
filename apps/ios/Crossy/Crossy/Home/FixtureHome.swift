//
//  FixtureHome.swift
//  Crossy
//
//  Made-up rooms for the offline walk (-i3Fixture -i3SignedIn), with the people FixtureCrews has in them, so that a
//  home with crews and rooms can be looked at whole. Without `-i3Rooms` the walk has the rooms it always had.
//
//    -i3Rooms some       a dozen: in progress, solved and ended, from alone to twelve people, one with a long name
//    -i3Rooms none       none
//    -i3Rooms one        one
//    -i3Rooms <n>        so many, read fifty at a time
//    -i3Rooms leaving    as `some`, and the second has gone from the second reading on
//    -i3Rooms offline    as `some` at first, and no connection from the second reading on
//

import CrossyUI
import Foundation

@MainActor
enum FixtureHome {
    private static let asked = LaunchFacts.value("i3Rooms")
    private static var readings = 0
    private static let each = 50

    /// A page of them, or nil for the walk's usual rooms.
    static func page(before: String?) -> Result<RoomsPage, ArrivalFailure>? {
        guard let asked else { return nil }
        if before == nil { readings += 1 }
        if asked == "offline", readings > 1 { return .failure(.offline) }
        var rooms: [RoomCardModel]
        switch asked {
        case "none": rooms = []
        case "one": rooms = Array(some.prefix(1))
        default: rooms = Int(asked).map(many) ?? some
        }
        if asked == "leaving", readings > 1 { rooms.remove(at: 1) }
        let from = before.flatMap(Int.init) ?? 0
        return .success(
            RoomsPage(
                rooms: Array(rooms.dropFirst(from).prefix(each)),
                nextBefore: from + each < rooms.count ? "\(from + each)" : nil))
    }

    // MARK: Making rooms up

    private static let people = [
        ("fixture-user-01", "Ada Lovelace"), ("maya", "Maya Lindqvist"), ("theo", "Theo Adeyemi"), ("priya", "Priya Raman"),
        ("lena", "Lena Fischer"), ("jun", "Jun Ito"), ("bea", "Bea Costa"), ("sam", "Sam Reyes"), ("ines", "Ines Duarte"),
        ("ravi", "Ravi Patel"), ("wes", "Wes Clarke"), ("dot", "Dot Moreau"),
    ]

    private enum State { case live, solved, ended }

    private static let fifteen = [
        ".......##......", ".......#.......", ".......#.......", "...#.....##....", "....##....##...",
        ".....##....#...", "......#.....###", "#......#......#", "###.....#......", "...#....##.....",
        "...##....##....", "....##.....#...", ".......#.......", ".......#.......", "......##.......",
    ]
    private static let nine = [
        "...##....", "....#....", "....#....", "##.....#.", "...#.#...", ".#.....##", "....#....", "....#....", "....##...",
    ]
    private static let five = ["..#..", ".....", "#...#", ".....", "..#.."]
    private static let twentyOne = [
        ".....#.....#....#....", ".....#.....#....#....", ".....#.....#....#....", "##......#.....#....##",
        "......##.....#....#..", "....#.....#.....#....", "...#.....#.....#.....", "##.....#....#.....#..",
        ".....#.....#.....#...", "....#.....#.....#....", "##.....#.....#.....##", "....#.....#.....#....",
        "...#.....#.....#.....", "..#.....#....#.....##", ".....#.....#.....#...", "....#.....#.....#....",
        "..#....#.....##......", "##....#.....#......##", "....#....#.....#.....", "....#....#.....#.....",
        "....#....#.....#....",
    ]

    private static func room(
        _ id: String, _ name: String?, _ title: String, _ mask: [String], with others: Range<Int>, hoursAgo: Double,
        _ state: State = .live
    ) -> RoomCardModel {
        let time = Date(timeIntervalSinceNow: -hoursAgo * 3600).ISO8601Format()
        let members = ([people[0]] + others.map { people[$0] }).enumerated().map { at, one in
            RoomCardMember(userId: one.0, name: one.1, avatarUrl: nil, isHost: at == 0, isSpectator: false)
        }
        return RoomCardModel(
            gameId: id, name: name, puzzleTitle: title, rows: mask.count, cols: mask[0].count, mask: mask,
            memberCount: members.count, createdBy: people[0].0,
            createdAt: Date(timeIntervalSinceNow: -(hoursAgo + 30) * 3600).ISO8601Format(),
            completedAt: state == .solved ? time : nil, abandonedAt: state == .ended ? time : nil, lastActivityAt: time,
            members: members, inviteCode: "TUESDAY1")
    }

    private static let some = [
        room("home-tuesday", "Tuesday evening", "A door left ajar", fifteen, with: 1..<6, hoursAgo: 0.1),
        room("home-long", "The Thursday Night Crossword Association", "Crossed wires", fifteen, with: 1..<4, hoursAgo: 0.7),
        room("home-nine", "Lunch in the park", "Ducks in a row", nine, with: 1..<3, hoursAgo: 2),
        room("home-twelve", "Everybody at once", "The long table", twentyOne, with: 1..<12, hoursAgo: 3),
        room("home-alone", "Coffee mini", "Monday mini", five, with: 0..<0, hoursAgo: 5),
        room("home-untitled", nil, "Themeless Saturday", fifteen, with: 2..<4, hoursAgo: 26),
        room("home-solved-1", "Friday lunch", "Small hours", fifteen, with: 1..<4, hoursAgo: 28, .solved),
        room("home-solved-2", "Sunday call", "The Stumper", twentyOne, with: 2..<5, hoursAgo: 90, .solved),
        room("home-solved-3", nil, "Second breakfast", nine, with: 1..<2, hoursAgo: 240, .solved),
        room("home-solved-4", "Rain delay", "Under the weather", fifteen, with: 5..<8, hoursAgo: 500, .solved),
        room("home-ended", "Called early", "A door left ajar", nine, with: 1..<3, hoursAgo: 700, .ended),
    ]

    private static func many(_ count: Int) -> [RoomCardModel] {
        (0..<count).map { at in
            let others = 1 + at % 7
            return room(
                "home-\(at)", "Room \(at + 1)", "Puzzle \(at + 1)", [fifteen, nine, five][at % 3], with: 1..<(1 + others),
                hoursAgo: Double(at) * 3 + 0.2, at % 4 == 0 || at < 3 ? .live : at % 31 == 0 ? .ended : .solved)
        }
    }
}
