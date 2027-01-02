// The Studio's routes (PROTOCOL.md section 12c): the list, a puzzle made, opened, saved, put in the trash and taken out of
// it, the versions publishing keeps, and its editions. Twin of apps/ios StudioRoutes.swift.
//
// A 404 with no code is how the server answers an account without the feature, and how one older than this app answers any of
// these. No failure quotes what a maker wrote (INV-S11).

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.StudioEdition
import crossy.protocol.StudioEditions
import crossy.protocol.StudioOpened
import crossy.protocol.StudioPage
import crossy.protocol.StudioPuzzles
import crossy.protocol.StudioRow
import crossy.protocol.StudioSaved
import crossy.protocol.StudioVersion
import crossy.protocol.StudioVersionDocument
import crossy.protocol.StudioVersions
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.util.UUID

private const val PAGE = 100

private fun studio(
    method: String, vararg path: String, query: List<Pair<String, String>> = emptyList(), body: JsonElement? = null,
    headers: Map<String, String> = emptyMap(),
) = Endpoint(
    method, listOf("studio", "puzzles") + path, query, body?.toString()?.encodeToByteArray(), headers, secret = true,
)

/** Made from the revision, never from a received `ETag`, which a proxy may have weakened. */
private fun tagOf(revision: Int) = "\"r$revision\""

private fun pageFrom(cursor: String?) = listOfNotNull("limit" to "$PAGE", cursor?.let { "cursor" to it })

// MARK: The maker's puzzles

/** `GET /studio/puzzles`: most recently saved first, or the trash, most recently deleted first. */
internal suspend fun CrossyApiClient.studioPuzzles(isTrash: Boolean, cursor: String?): StudioPage<StudioRow> =
    send(studio("GET", query = pageFrom(cursor) + listOfNotNull(("trash" to "1").takeIf { isTrash })), StudioPuzzles)

/** `GET /studio/puzzles/{id}`. `known` is the revision this phone has, and null is the answer when it is still there. */
internal suspend fun CrossyApiClient.openStudioPuzzle(id: String, known: Int?): StudioOpened? =
    sendIfChanged(studio("GET", id, headers = unless(known?.let(::tagOf))), StudioOpened)?.first

/**
 * `PUT /studio/puzzles/{id}`. From a revision it is a save, refused when another landed first: `REVISION_MISMATCH`. From none
 * it is a puzzle the account does not have, by an id this phone made. Either can be sent again when its answer is lost.
 * `keepPrevious` keeps the copy a save replaces, for two that could not be merged.
 */
internal suspend fun CrossyApiClient.putStudioPuzzle(
    id: String, document: JsonObject, from: Int?, keepPrevious: Boolean = false,
): StudioSaved {
    val body = listOfNotNull("document" to document, ("keepPrevious" to JsonPrimitive("clash")).takeIf { keepPrevious })
    val condition = if (from == null) "If-None-Match" to "*" else "If-Match" to tagOf(from)
    return send(studio("PUT", id, body = JsonObject(body.toMap()), headers = mapOf(condition)), StudioSaved)
}

/** `DELETE /studio/puzzles/{id}`: to the trash, for 30 days. The same again when it is there. */
internal suspend fun CrossyApiClient.deleteStudioPuzzle(id: String) = sendNoContent(studio("DELETE", id))

/** `POST /studio/puzzles/{id}/undelete`: out of the trash. */
internal suspend fun CrossyApiClient.undeleteStudioPuzzle(id: String) = sendNoContent(studio("POST", id, "undelete"))

// MARK: Versions and editions

/** `GET /studio/puzzles/{id}/versions`, newest first. */
internal suspend fun CrossyApiClient.studioVersions(id: String, cursor: String?): StudioPage<StudioVersion> =
    send(studio("GET", id, "versions", query = pageFrom(cursor)), StudioVersions)

/** `GET /studio/puzzles/{id}/versions/{versionId}`: the puzzle as that version kept it. */
internal suspend fun CrossyApiClient.studioVersion(id: String, version: String): JsonElement =
    send(studio("GET", id, "versions", version), StudioVersionDocument)

/** `GET /studio/puzzles/{id}/editions`, latest first. */
internal suspend fun CrossyApiClient.studioEditions(id: String): List<StudioEdition> =
    send(studio("GET", id, "editions"), StudioEditions)

/**
 * `POST /studio/puzzles/{id}/editions`: publish what is saved at `revision`. `key` is one for each press of Publish, and the
 * same one when that press is sent again.
 */
internal suspend fun CrossyApiClient.publishStudioPuzzle(id: String, revision: Int, key: UUID): StudioEdition {
    val body = JsonObject(mapOf("revision" to JsonPrimitive(revision)))
    return send(studio("POST", id, "editions", body = body, headers = mapOf("Idempotency-Key" to "$key")), StudioEdition)
}

/** `POST /studio/puzzles/{id}/editions/{number}/withdraw`: no new room can start on it. It cannot be undone. */
internal suspend fun CrossyApiClient.withdrawStudioEdition(id: String, number: Int): StudioEdition =
    send(studio("POST", id, "editions", "$number", "withdraw"), StudioEdition)
