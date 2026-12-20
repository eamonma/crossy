//
//  ScreensLive.swift
//  Crossy
//
//  The room's TV calls and camera for Show on a TV (PROTOCOL.md §12b), as the composition root
//  answers them (AD-2): the three calls ride the bearer-authed REST client, and the camera is
//  Join's own capture session (CameraScan), so one camera path and one permission serve both.
//

import CrossyAPI
import CrossyDesign
import CrossyProtocol
import CrossyStore
import CrossyUI
import SwiftUI

/// `/games/{id}/screens` over the REST client. A refusal passes on the API's stable code; any
/// other failure (offline, a non-envelope answer) passes on none, which the sheet reads as failed.
struct LiveScreensPort: ScreensPort {
    let api: CrossyAPIClient
    let gameId: String

    func redeem(code: String) async -> ScreensCall {
        do {
            _ = try await api.pairScreen(gameId: gameId, code: code)
            return .done
        } catch let error as CrossyAPIError {
            return .refused(code: error.apiCodeString)
        } catch {
            return .refused(code: nil)
        }
    }

    func list() async -> [ScreenSeatView]? {
        try? await api.listScreens(gameId: gameId).screens
    }

    func disconnect(seatId: String) async -> Bool {
        (try? await api.disconnectScreen(gameId: gameId, seatId: seatId)) != nil
    }
}

extension ScreensModel {
    /// A room's TVs as the composition root wires them: this member, their colour and the
    /// roster's names from the room's store, the camera Join uses, and the room's own way of
    /// saying a TV is on its way.
    @MainActor
    static func live(
        store: GameStore, port: any ScreensPort, onConnected: @escaping @MainActor () -> Void
    ) -> ScreensModel {
        ScreensModel(
            port: port,
            me: { store.selfUserId },
            nameOf: { id in store.participants.first { $0.userId == id }?.displayName },
            options: { store.status == .ongoing ? store.screenOptions : nil },
            setOptions: { openClues, joinCode in
                store.setScreenOptions(openClues: openClues, joinCode: joinCode)
            },
            myColor: { Self.color(of: store.selfUserId, in: store) },
            camera: .rear,
            onConnected: onConnected)
    }

    /// A member's colour as the board draws it: the roster's wire colour, else the id's hash.
    @MainActor
    static func color(of userId: String?, in store: GameStore) -> IdentityColor? {
        guard let userId else { return nil }
        guard let own = store.participants.first(where: { $0.userId == userId }) else {
            return IdentityRoster.color(for: userId)
        }
        return GridPresence.rosterColor(wireColor: own.color, userId: userId)
    }
}
