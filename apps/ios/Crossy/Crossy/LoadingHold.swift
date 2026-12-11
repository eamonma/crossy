//
//  LoadingHold.swift
//  Crossy
//
//  -holdLoading <ms> (evidence only): hold the Rooms and Puzzles first pages for that
//  long, so the lists' loading state (docs/design/loading.md) stands still for a capture
//  or a device eye, on any backend. The web's ?holdLoading=<ms> twin. Only the first
//  page waits; paging, joins and starts pass straight through. Seed the remembered shape
//  on the same launch line through the argument domain, for instance
//  `-loading.rooms.live 4 -loading.rooms.solved 1 -loading.puzzles 5`.
//

import CrossyUI

enum LoadingHold {
    /// The hold from the launch line, nil when absent or not a whole number of ms.
    static var milliseconds: Int? {
        LaunchFacts.value("holdLoading").flatMap(Int.init).flatMap { $0 > 0 ? $0 : nil }
    }

    static func wrap(_ rooms: any RoomsProviding) -> any RoomsProviding {
        guard let milliseconds else { return rooms }
        return HeldRooms(inner: rooms, milliseconds: milliseconds)
    }

    static func wrap(_ puzzles: any PuzzlesProviding) -> any PuzzlesProviding {
        guard let milliseconds else { return puzzles }
        return HeldPuzzles(inner: puzzles, milliseconds: milliseconds)
    }
}

@MainActor
private struct HeldRooms: RoomsProviding {
    let inner: any RoomsProviding
    let milliseconds: Int

    func loadPage(before: String?) async -> Result<RoomsPage, ArrivalFailure> {
        if before == nil { try? await Task.sleep(for: .milliseconds(milliseconds)) }
        return await inner.loadPage(before: before)
    }

    func join(code: String) async -> Result<String, ArrivalFailure> {
        await inner.join(code: code)
    }
}

@MainActor
private struct HeldPuzzles: PuzzlesProviding {
    let inner: any PuzzlesProviding
    let milliseconds: Int

    func loadPage(before: String?) async -> Result<PuzzlesPage, ArrivalFailure> {
        if before == nil { try? await Task.sleep(for: .milliseconds(milliseconds)) }
        return await inner.loadPage(before: before)
    }

    func startGame(puzzleId: String) async -> Result<String, ArrivalFailure> {
        await inner.startGame(puzzleId: puzzleId)
    }
}
