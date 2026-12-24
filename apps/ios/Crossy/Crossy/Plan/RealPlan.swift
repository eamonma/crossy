//
//  RealPlan.swift
//  Crossy
//
//  The plan's port over the section 12f routes. The client owns the wire, CrossyUI the screens.
//

import CrossyAPI
import CrossyProtocol
import CrossyUI

struct RealPlan: PlanPort {
    let api: CrossyAPIClient

    func usage() async -> Usage? { try? await api.usage() }
    func closeCard() async -> Bool { (try? await api.closePlanCard()) != nil }
}
