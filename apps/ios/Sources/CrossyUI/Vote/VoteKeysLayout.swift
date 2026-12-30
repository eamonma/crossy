// Where everything of the two keys is (VoteLayer.swift): the people of the vote, the frames, and the shape of a key.

import CrossyDesign
import SwiftUI

/// One person of the vote, as the keys draw them.
struct Voter: Equatable, Identifiable {
    let member: RosterMember
    /// Already with the reader's own answer in it, before the room has said it back.
    let ballot: ElectorBallot
    let isMe: Bool
    let isAsker: Bool
    var id: String { member.userId }

    static func == (a: Voter, b: Voter) -> Bool {
        a.id == b.id && a.ballot == b.ballot && a.isMe == b.isMe && a.isAsker == b.isAsker
    }
}

/// Where everything of it is. Pure: a box, the people and whether sides are seen, and out come frames. The
/// reader's own three places are the same for the vote's whole life, whoever else is where, so that nothing
/// moves under a finger.
struct VoteKeysLayout: Equatable {
    struct Spot: Equatable {
        let at: CGPoint
        let size: CGFloat
        /// Still to answer.
        var isPale = false
    }

    let box: CGSize
    let header: CGRect
    /// The question's words, clear of the asker's face.
    let words: CGRect
    let keep: CGRect
    let check: CGRect
    let socket: CGRect
    /// The middle of what is left of each key beside the socket: the word stands on it and the seat under it.
    let keepMiddle: CGFloat
    let checkMiddle: CGFloat
    let seats: VoteFaceSeats
    /// Whether the socket has the room to say whose it is.
    let saysYou: Bool
    /// Everybody but the reader.
    private(set) var faces: [String: Spot] = [:]

    static let gap: CGFloat = 8

    init(_ people: [Voter], in box: CGSize, isLarge: Bool, showsSides: Bool, hasLetters: Bool = false) {
        self.box = box
        let hasMe = people.contains { $0.isMe }
        let asker = people.first { $0.isAsker }
        // The asker stands beside the question until everybody is on their side.
        let askerLeads = !isLarge && !showsSides && asker != nil && asker?.isMe == false
        let line: CGFloat = isLarge ? min(74, box.height * 0.35) : 48
        header = CGRect(x: 0, y: 0, width: box.width, height: line)
        let lead: CGFloat = askerLeads ? 54 : 2
        words = CGRect(x: lead, y: 0, width: box.width - lead - (hasLetters ? 56 : 2), height: line)

        let others = people.filter { !$0.isMe }
        // Its room is kept for the vote's whole life, so that no key changes size under a thumb.
        let hasRow = others.count > 1
        let d = hasRow ? min(30, (box.width - CGFloat(others.count - 1) * 5) / CGFloat(others.count)) : 0
        let top = line + (hasRow ? d + 12 : 8)
        let size = CGSize(width: (box.width - Self.gap) / 2, height: box.height - top)
        keep = CGRect(x: 0, y: top, width: size.width, height: size.height)
        check = CGRect(x: size.width + Self.gap, y: top, width: size.width, height: size.height)

        // One level for the face, under the words, in the socket and on either key.
        let radius: CGFloat = size.height < 118 ? 18.5 : 23
        let label: CGFloat = isLarge ? 38 : 34
        let free = CGRect(x: 0, y: top + label, width: 0, height: size.height - label - 8)
        let wanted = min(free.midY, box.height - 6 - 18 - radius)
        let level = max(top + label + radius, wanted)
        saysYou = level + radius + 18 <= box.height - 5
        let half = radius + 7
        socket = CGRect(
            x: box.width / 2 - half, y: level - half, width: half * 2,
            height: half * 2 + (saysYou ? 13 : 0))
        let bite = hasMe ? half - Self.gap / 2 : 0
        keepMiddle = (keep.maxX - bite) / 2
        checkMiddle = check.minX + bite + (check.width - bite) / 2
        seats = VoteFaceSeats(
            socket: CGPoint(x: box.width / 2, y: level), keep: CGPoint(x: keepMiddle, y: level),
            check: CGPoint(x: checkMiddle, y: level), radius: radius, half: half,
            bounds: CGRect(
                x: radius + 4, y: top + radius + 4, width: box.width - radius * 2 - 8,
                height: size.height - radius * 2 - 8))

        if askerLeads, let asker { faces[asker.id] = Spot(at: CGPoint(x: 22, y: line / 2), size: 44) }
        let row = others.filter { !(askerLeads && $0.isAsker) && (!showsSides || !$0.ballot.hasVoted) }
        for (i, one) in row.enumerated() {
            let step = min(d + 7, row.count > 1 ? (box.width - d) / CGFloat(row.count - 1) : d)
            let x = box.width / 2 + (CGFloat(i) - CGFloat(row.count - 1) / 2) * step
            faces[one.id] = Spot(at: CGPoint(x: x, y: line + d / 2 + 4), size: d, isPale: !one.ballot.hasVoted)
        }

        guard showsSides else { return }
        for (isKeep, chose) in [(true, ElectorBallot.rejected), (false, .approved)] {
            let here = others.filter { $0.ballot == chose }
            let (left, right) = isKeep ? (keep.minX, keep.maxX - bite) : (check.minX + bite, check.maxX)
            gather(
                here, from: left + 9, to: right - (isKeep ? 5 : 9), middle: isKeep ? keepMiddle : checkMiddle,
                seat: hasMe ? radius : 0, rows: free, level: level)
        }
    }

    /// Either side of the reader's seat, as big as lets everybody stand there, in whole rows.
    private mutating func gather(
        _ here: [Voter], from left: CGFloat, to right: CGFloat, middle: CGFloat, seat: CGFloat, rows free: CGRect,
        level: CGFloat
    ) {
        guard !here.isEmpty else { return }
        let gap: CGFloat = 4
        let sides: [(from: CGFloat, to: CGFloat)] = seat == 0
            ? [(left, right)] : [(left, middle - seat - 5), (middle + seat + 5, right)]
        let groups = sides.indices.map { side in
            here.enumerated().filter { $0.offset % sides.count == side }.map(\.element)
        }
        var size: CGFloat = 40
        func columns(_ side: (from: CGFloat, to: CGFloat)) -> Int { max(1, Int((side.to - side.from + gap) / (size + gap))) }
        func fits() -> Bool {
            zip(sides, groups).allSatisfy { side, group in
                guard size <= side.to - side.from else { return false }
                let lines = (group.count + columns(side) - 1) / columns(side)
                return CGFloat(lines) * (size + gap) - gap <= free.height
            }
        }
        while size > 12, !fits() { size -= 1 }
        for (side, group) in zip(sides, groups) where !group.isEmpty {
            let across = min(columns(side), group.count)
            let lines = (group.count + across - 1) / across
            let tall = CGFloat(lines) * (size + gap) - gap
            let mid = min(max(level, free.minY + tall / 2), free.maxY - tall / 2)
            for (i, one) in group.enumerated() {
                let line = i / across
                let inLine = line == lines - 1 ? group.count - line * across : across
                faces[one.id] = Spot(
                    at: CGPoint(
                        x: (side.from + side.to) / 2 + (CGFloat(i % across) - CGFloat(inLine - 1) / 2) * (size + gap),
                        y: mid + (CGFloat(line) - CGFloat(lines - 1) / 2) * (size + gap)),
                    size: size)
            }
        }
    }
}

/// A key with a bite out of the edge it shares, where the socket is.
struct VoteKeyShape: InsettableShape {
    /// The whole socket, in the key's own points. Nil for somebody who has no answer to give.
    let socket: CGRect?
    var inset: CGFloat = 0

    func inset(by amount: CGFloat) -> VoteKeyShape { VoteKeyShape(socket: socket, inset: inset + amount) }

    func path(in rect: CGRect) -> Path {
        let key = Path(roundedRect: rect.insetBy(dx: inset, dy: inset), cornerRadius: 20 - inset, style: .continuous)
        guard let socket else { return key }
        let hole = socket.insetBy(dx: -inset, dy: -inset)
        return key.subtracting(Path(roundedRect: hole, cornerRadius: hole.width / 2, style: .continuous))
    }
}
