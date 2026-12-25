// The signed-in account's own plan (PROTOCOL.md section 12f). A full account's alone. Twin of apps/ios
// PlanRoutes.swift.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.Usage

/** `GET /me/usage`: the caller's plan, and what is left of each thing that is counted. */
public suspend fun CrossyApiClient.usage(): Usage = send(Endpoint("GET", listOf("me", "usage")), Usage)

/** `DELETE /me/usage/card`: the card that says the plan is now Deluxe has been closed. */
public suspend fun CrossyApiClient.closePlanCard() {
    sendNoContent(Endpoint("DELETE", listOf("me", "usage", "card")))
}
