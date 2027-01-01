// Who is on a board, and whom a show means by a name.

import CrossyProtocol

struct Actor: Sendable {
    enum Kind: Sendable { case letter, square, cell, prop, board }

    let kind: Kind
    /// Which square of the grid, row by row, or which prop.
    let n: Int
    /// Among all of them. A tremble and a blink go by it, so that no two are alike.
    let number: Int
    /// Its middle, or a prop's own 0 0.
    let home: StagePlace
    /// What is between a place as an event says it and the actor's middle there.
    let middle: Double
    let letter: String
}

struct Cast: Sendable {
    let all: [Actor]
    let cols: Int
    private let named: [String: Int]
    private let answers: [String: [Int]]

    /// `rows` are the solved grid, a letter for each square and `#` for a black one.
    init(_ rows: [String], _ show: StageShow) {
        let rows = rows.map { $0.map(String.init) }
        let cols = rows.first?.count ?? 0
        var all: [Actor] = []
        var named: [String: Int] = [:]
        func add(_ kind: Actor.Kind, _ n: Int, _ name: String, _ place: StagePlace, _ letter: String = "") {
            let middle = kind == .prop || kind == .board ? 0 : 0.5
            named[name] = all.count
            all.append(
                Actor(
                    kind: kind, n: n, number: all.count, home: StagePlace(place.x + middle, place.y + middle),
                    middle: middle, letter: letter))
        }
        for (r, row) in rows.enumerated() {
            for (c, letter) in row.enumerated() {
                let (n, place) = (r * cols + c, StagePlace(Double(c), Double(r)))
                if letter == "#" {
                    add(.square, n, "square \(r) \(c)", place)
                } else {
                    add(.cell, n, "cell \(r) \(c)", place)
                    add(.letter, n, "letter \(r) \(c)", place, letter)
                }
            }
        }
        for (n, prop) in show.props.enumerated() { add(.prop, n, prop.id, prop.at) }
        add(.board, 0, "board", StagePlace(0, 0))
        self.all = all
        self.cols = cols
        self.named = named
        answers = Self.answers(rows, cols)
    }

    /// The unbroken runs of two letters or more, across and then down, each as its letters and its squares.
    private static func answers(_ rows: [[String]], _ cols: Int) -> [String: [Int]] {
        var found: [String: [Int]] = [:]
        func read(_ squares: [Int]) {
            var (run, letters): ([Int], String) = ([], "")
            func end() {
                if run.count > 1, found[letters] == nil { found[letters] = run }
                (run, letters) = ([], "")
            }
            for n in squares {
                let (r, c) = (n / cols, n % cols)
                let letter = c < rows[r].count ? rows[r][c] : "#"
                if letter == "#" {
                    end()
                } else {
                    run.append(n)
                    letters += letter
                }
            }
            end()
        }
        for r in rows.indices { read((0..<cols).map { r * cols + $0 }) }
        for c in 0..<cols { read(rows.indices.map { $0 * cols + c }) }
        return found
    }

    /// Nobody, for a name that is on no board like this one.
    func named(_ name: String) -> [Int] {
        if let one = named[name] { return [one] }
        let words = name.split(separator: " ").map(String.init)
        let kind: Actor.Kind? =
            switch words.first {
            case "letters": .letter
            case "squares": .square
            case "cells": .cell
            default: nil
            }
        guard let kind else { return [] }
        let like = all.filter { $0.kind == kind }
        if words.count == 1 { return like.map(\.number) }
        if words.count == 3, words[1] == "of" {
            return (answers[words[2]] ?? []).compactMap { at in like.first { $0.n == at }?.number }
        }
        guard words.count == 4, let n = Int(words[3]) else { return [] }
        return like.filter { (words[2] == "row" ? $0.n / cols : $0.n % cols) == n }.map(\.number)
    }
}
