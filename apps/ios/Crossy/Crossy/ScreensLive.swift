//
//  ScreensLive.swift
//  Crossy
//
//  The room's TV calls and camera for Show on a TV (PROTOCOL.md §12b), as the composition root
//  answers them (AD-2): the three calls ride the bearer-authed REST client, and the scanner is
//  Join's own capture session (CameraScan), so one camera path and one permission serve both.
//

import AVFoundation
import CrossyAPI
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

extension ScreensScanner {
    /// The rear camera reading QR codes, asking for it the first time (the simulator has none and
    /// resolves denied, so the sheet shows the field under Join's one plain sentence).
    @MainActor
    static var camera: ScreensScanner {
        ScreensScanner(
            authority: { await CameraScanAuthority.resolve() },
            view: { intake in AnyView(CameraScanView(onScan: intake)) })
    }
}

extension ScreensModel {
    /// A room's TVs as the composition root wires them: this member and the roster's names from
    /// the room's store.
    @MainActor
    static func live(store: GameStore, port: any ScreensPort) -> ScreensModel {
        ScreensModel(
            port: port,
            me: { store.selfUserId },
            nameOf: { id in store.participants.first { $0.userId == id }?.displayName },
            scanner: .camera)
    }
}
