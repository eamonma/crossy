//
//  FixtureSlopPuzzles.swift
//  Crossy
//
//  Two puzzles for the offline walk through Slop (FixtureSlop.swift), made by Slop in its own trials. Clues and
//  black squares: there is no letter here to leak (INV-6).
//

#if DEBUG || SLOP_FRAMES
struct FixtureSlopPuzzle {
    let about: String
    let title: String
    let idea: String
    let mask: [String]
    let across: [(Int, String)]
    let down: [(Int, String)]

    static let small = FixtureSlopPuzzle(
        about: "a goose who keeps a hotel", title: "Honk for Service",
        idea: "A goose keeps a little hotel, and the answers mix the feathered with the front desk.",
        mask: ["...##....", "...#.....", ".........", "......###", "#...#...#", "###......", ".........", ".....#...", "....##..."],
        across: [
            (1, "Peron of Argentina"),
            (4, "Tonic partners"),
            (8, "No. on a business card"),
            (9, "Where the check-in line forms"),
            (10, "Clan member"),
            (12, "Reveal"),
            (13, "Unagi, at a sushi bar"),
            (14, "Hoppy craft beer, for short"),
            (17, "Coat's inside layer"),
            (20, "Disease's origin"),
            (23, "Says \"Scram!\" to"),
            (24, "Allen of \"Home Improvement\""),
            (25, "Pancake chain"),
            (26, "Okay"),
        ],
        down: [
            (1, "Caesar's rebuke"),
            (2, "Jules who created Captain Nemo"),
            (3, "Bee Gees' \"Stayin' ___\""),
            (4, "Little honker"),
            (5, "Big Blue"),
            (6, "LeBron's league"),
            (7, "Thesaurus abbr."),
            (9, "Romanian money"),
            (11, "Bag carrier in no hurry to leave"),
            (15, "Virtue ruined by bragging"),
            (16, "Musical that sings \"Tomorrow\""),
            (18, "It runs on an iPhone"),
            (19, "Where school dances are held"),
            (20, "Greek letter"),
            (21, "Spa sound"),
            (22, "As well"),
        ])

    static let large = FixtureSlopPuzzle(
        about: "a cheese heist", title: "Crime Against the Curds",
        idea: "A caper of crooks, plans and getaways, plotted among the shelves of a fromagerie.",
        mask: ["#....#...##....", "#........##....", ".........#.....", "....#.........#", "...#....#...###", "...#...#...#...", "##....##.......", ".......#.......", ".......##....##", "...#...#...#...", "###...#....#...", "#.........#....", ".....#.........", "....##........#", "....##...#....#"],
        across: [
            (1, "Fail to mention"),
            (5, "Pet rock, in its day"),
            (8, "Prom-goer"),
            (12, "Spite, served as a drink"),
            (14, "Babe of baseball"),
            (15, "Indoor work?"),
            (16, "Art no thief walks off with"),
            (17, "Camp beds"),
            (18, "Wizards"),
            (20, "Bill"),
            (21, "Garden party"),
            (22, "Fan"),
            (23, "Neither's partner"),
            (24, "Time span"),
            (25, "Commercials"),
            (26, "Blast"),
            (29, "Utah town for mountain bikers"),
            (31, "Monitor"),
            (33, "Pilots"),
            (36, "Sizes"),
            (37, "Start-up, e.g."),
            (38, "Field"),
            (39, "\"___ be my pleasure\""),
            (40, "Sprinted"),
            (41, "UFC sport, for short"),
            (42, "Victory"),
            (45, "Spell"),
            (46, "Sound"),
            (47, "Poehler of \"Parks and Recreation\""),
            (48, "Laura Dern's mother, also an actress"),
            (51, "Peg"),
            (52, "Ferber novel"),
            (53, "Shut-in"),
            (55, "Switchboard worker: Abbr."),
            (56, "Mint relative"),
            (57, "Allows"),
            (58, "IPA, e.g."),
            (59, "Nothing but"),
        ],
        down: [
            (1, "\"This can't be happening!\""),
            (2, "Brains behind the heist"),
            (3, "Food coma, in slang"),
            (4, "Lasso of TV"),
            (5, "Sizzling skillet order"),
            (6, "Love to pieces"),
            (7, "Student loan, e.g."),
            (8, "Have faith in"),
            (9, "Money in Madrid"),
            (10, "Greek H's"),
            (11, "Stanley Cup org."),
            (13, "Echo through the hall"),
            (15, "Desktop shortcut image"),
            (16, "Device baited with cheddar"),
            (19, "Unforeseen"),
            (21, "Starring"),
            (25, "Phone download"),
            (26, "It waits with the engine running"),
            (27, "Serve nobody touches"),
            (28, "Ave. crossers"),
            (30, "Feed grain"),
            (32, "\"For shame!\""),
            (33, "Video file extension"),
            (34, "Screen"),
            (35, "Yen fraction"),
            (41, "Butt in"),
            (43, "Skewer"),
            (44, "Russian \"no\""),
            (45, "Events with Ferris wheels"),
            (46, "Comic strip box"),
            (48, "Scoop"),
            (49, "\"Sure you did\""),
            (50, "Mona ___"),
            (51, "Place for a tire swing"),
            (52, "Do-re-mi note"),
            (54, "Unit of resistance"),
        ])

    /// Patterns tried on the way.
    static let tried9: [[String]] = [
        ["##...#...", "##.......", ".........", "...##...#", "....#....", "#...##...", ".........", ".......##", "...#...##"],
        ["...###...", ".....#...", ".....#...", "##.......", "#...#...#", ".......##", "...#.....", "...#.....", "...###..."],
        ["...##....", "...##....", "....#....", "#........", "###...###", "........#", "....#....", "....##...", "....##..."],
        ["...##....", "...#.....", "...#.....", "...#...##", "#.......#", "##...#...", ".....#...", ".....#...", "....##..."],
        ["....##...", ".....#...", ".....#...", "#........", "###...###", "........#", "...#.....", "...#.....", "...##...."],
        ["....##...", "....##...", "....#....", "#........", "###...###", "........#", "....#....", "...##....", "...##...."],
    ]
    static let tried15: [[String]] = [
        ["....###...#....", "....###...#....", ".....##........", "##...#........#", ".......#...#...", "...##.....#....", "......#........", "#....#...#....#", "........#......", "....#.....##...", "...#...#.......", "#........#...##", "........##.....", "....#...###....", "....#...###...."],
        ["....###....#...", "....#..........", "....#..........", "...#....##....#", "#......#....###", "#....#.........", "#....##....#...", ".....#...#.....", "...#....##....#", ".........#....#", "###....#......#", "#....##....#...", "..........#....", "..........#....", "...#....###...."],
        ["...###...##...#", "....#....#.....", "....#..........", "##.....#...#...", "..........#...#", ".....#...#....#", "...#....#.....#", "...#...#...#...", "#.....#....#...", "#....#...#.....", "#...#..........", "...#...#.....##", "..........#....", ".....#....#....", "#...##...###..."],
        ["###...#...#...#", "..........#....", "..........#....", "...###.........", "...#...#...#...", "##..........###", "......#...#....", ".....#...#.....", "....#...#......", "###..........##", "...#...#...#...", ".........###...", "....#..........", "....#..........", "#...#...#...###"],
        ["#...#...###....", "....#...#......", "....#..........", "...#........###", ".......#......#", "###...#....#...", ".....#....#....", "...............", "....#....#.....", "...#....#...###", "#......#.......", "###........#...", "..........#....", "......#...#....", "....###...#...#"],
        ["##...#....##...", ".....#....##...", "...............", "....#....#....#", "........#......", "###.......#....", "##...##....#...", "#......#......#", "...#....##...##", "....#.......###", "......#........", "#....#....#....", "...............", "...##....#.....", "...##....#...##"],
    ]
}
#endif
