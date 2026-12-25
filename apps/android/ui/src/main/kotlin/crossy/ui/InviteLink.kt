// The invite link's two directions, pure and JVM-testable (iOS CrossyUI twins:
// InviteCodeEntry, InviteScan, ShareInvite; PROTOCOL.md §12 "Invite links"; web
// #225, iOS #226). Emit builds the canonical short link the web and iOS clients
// emit; parse digests any recognized form back to the bare code. The host arrives
// as data (the composition root reads BuildConfig.INVITE_HOST) so this module
// pulls in no Android config and its tests run headless. URL parsing rides
// java.net.URI, never android.net.Uri, for the same reason: the :ui unit tests are
// plain JVM (useJUnitPlatform), where android.net.Uri is an unmocked stub.

package crossy.ui

import crossy.protocol.GameStatus
import crossy.ui.copy.Copy
import java.net.URI
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** The read-aloud invite alphabet, mirrored for entry (iOS InviteCodeEntry, via
 *  apps/api/src/games/invite-code.ts: 8 characters from [2-9A-HJ-NP-Z], no 0/1/I/O).
 *  The server owns lookup normalization (ASCII-only uppercase, INV-1; PROTOCOL.md
 *  §12); this mirror only keeps the field honest while typing. Casing is bytewise
 *  ASCII, never locale-aware and never Unicode case mapping (INV-1). */
object InviteCode {
    /** Mirror of INVITE_ALPHABET (apps/api/src/games/invite-code.ts), pinned by test. */
    const val ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

    /** Mirror of INVITE_CODE_LENGTH. */
    const val LENGTH = 8

    /** What the field keeps of raw input: ASCII-uppercased bytewise, filtered to the
     *  alphabet, capped at [LENGTH]. A pasted code with spaces or hyphens survives; a
     *  glyph outside the alphabet (0, 1, I, O included) cannot be part of any code and
     *  is dropped rather than sent to fail server-side. */
    fun sanitize(raw: String): String {
        val kept = StringBuilder()
        for (ch in raw) {
            // ASCII a-z to A-Z by arithmetic (INV-1: bytewise, no locale, no Unicode
            // case mapping); every other scalar is compared as-is.
            val upper = if (ch.code in 0x61..0x7A) (ch.code - 0x20).toChar() else ch
            if (upper !in ALPHABET) continue
            kept.append(upper)
            if (kept.length == LENGTH) break
        }
        return kept.toString()
    }

    /** A sanitized code ready to send: exactly eight alphabet characters. */
    fun isComplete(code: String): Boolean =
        code.length == LENGTH && code.all { it in ALPHABET }
}

/** The scanned or pasted invite's digest (iOS InviteScan). A payload in the wild
 *  carries one of these shapes: the canonical short link the web and iOS apps emit
 *  (`crossy.ing/{CODE}`, a single path segment that IS the code), an old
 *  query-carried share link (`?code=...`), the §12 unfurl link (`/g/{code}`), or a
 *  bare read-aloud code. All digest to the code, the only thing `POST /games/join`
 *  wants (PROTOCOL.md §12), or null when the payload names no room. Casing folds
 *  through InviteCode (bytewise ASCII, INV-1); the server still owns lookup
 *  normalization. */
object InviteScan {
    /** The invite code a payload carries, or null. Strict on bare codes: after
     *  dropping cosmetic separators (spaces, hyphens) the whole payload must BE the
     *  code, since sanitize alone would happily fish eight valid glyphs out of
     *  arbitrary prose and join a room nobody named. */
    fun parse(payload: String): String? {
        val trimmed = payload.trim()
        if (trimmed.isEmpty()) return null

        val stripped = trimmed.filter { it != ' ' && it != '-' }
        val sanitized = InviteCode.sanitize(trimmed)
        if (InviteCode.isComplete(sanitized) && stripped.length == InviteCode.LENGTH) {
            return sanitized
        }

        val uri = runCatching { URI(trimmed) }.getOrNull() ?: return null

        // The share-link form: any URL whose query names a code (`?code=...`). The
        // parameter is explicit intent, so sanitize is enough; a garbage value is a
        // garbage link, never a fall-through to another parse.
        uri.rawQuery?.let { query ->
            val raw = query.split("&")
                .map { it.split("=", limit = 2) }
                .firstOrNull { it[0] == "code" }
                ?.getOrNull(1)
            if (raw != null) {
                val candidate = InviteCode.sanitize(raw)
                return if (InviteCode.isComplete(candidate)) candidate else null
            }
        }

        // Path forms. An opaque URI (no path) yields no segments, so a scheme-only
        // payload never reaches the branches below.
        val segments = (uri.path ?: "").split("/").filter { it.isNotEmpty() }

        // The unfurl form: /g/{code} (§12, the one public route).
        if (segments.size == 2 && segments[0] == "g") {
            val candidate = InviteCode.sanitize(segments[1])
            if (InviteCode.isComplete(candidate) && segments[1].length == InviteCode.LENGTH) {
                return candidate
            }
        }

        // The short-link form: crossy.ing/{CODE}, a single path segment that IS the
        // code. Host-agnostic and shape-gated like the /g/ branch: only a segment
        // that already reads as a valid code matches, so a non-code route
        // (`/puzzles`) falls through to null. The raw-length guard rejects a
        // separator-padded tail (`/AB23CD450`) that only shrinks to eight after
        // dropping glyphs no code can contain.
        if (segments.size == 1) {
            val candidate = InviteCode.sanitize(segments[0])
            if (InviteCode.isComplete(candidate) && segments[0].length == InviteCode.LENGTH) {
                return candidate
            }
        }
        return null
    }
}

/** The room's shareable invite link (iOS ShareInvite): the canonical short form the
 *  web app emits, `https://{host}/{code}`, the invite code as the sole capability a
 *  new visitor needs to self-join. No gameId, no query, no name: a member gets the
 *  room from GET /games/{id}, and no receiving surface reads anything but the code
 *  off the link (InviteScan digests only the code). The host arrives from
 *  configuration (BuildConfig.INVITE_HOST, default crossy.ing per api #222). A null
 *  or empty code means there is nothing to share yet. */
object ShareInvite {
    fun url(host: String, code: String?): String? {
        if (code.isNullOrEmpty()) return null
        return "https://$host/$code"
    }
}

/** Which link the share sheet passes on (iOS SolvedShareLink). While the room plays, and once a
 *  host ended it, that is the room's invite link. Once the room is solved it is the solve's public
 *  share link (`/s/{token}`, PROTOCOL.md §12, Share links): the invite link's preview is fixed
 *  generic copy ("You're invited") that never reads board state, so a finished room shared by its
 *  invite link reads as an invitation to a game that is over.
 *
 *  [mint] returns the share link (`POST /games/{id}/share`, idempotent server-side) or throws. The
 *  first solved Copy link, Share… or QR mints and the link is kept for the room's life; rows that
 *  ask while it is out wait for that one request. A failed mint passes on the invite link, which
 *  still opens the room, now finished; the failure is not kept, so the next tap asks again.
 *  Cancellation propagates. */
class SolvedShareLink(private val mint: suspend () -> String) {
    private var minted: String? = null
    private val one = Mutex()

    suspend fun link(status: GameStatus, room: String): String {
        if (status != GameStatus.COMPLETED) return room
        minted?.let { return it }
        return one.withLock {
            minted?.let { return@withLock it }
            try {
                mint().also { minted = it }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                room
            }
        }
    }
}

/** The share sheet's one link (iOS ShareMenuLink): Copy link copies it, Share… sends it, the QR
 *  holds it, so the three cannot drift. The room's invite while it plays or after a host ended it;
 *  once solved, the solve's share link through [SolvedShareLink], or the invite if that link can't
 *  be made. With no mint (the demo room) it is the invite. The words follow the room: a solved
 *  room's sheet speaks of the finished puzzle, not of joining. */
class ShareSheetLink(
    val invite: String,
    val status: GameStatus,
    private val solvedLink: SolvedShareLink?,
) {
    val solved: Boolean get() = status == GameStatus.COMPLETED

    /** The URL every row passes on. */
    suspend fun url(): String = solvedLink?.link(status, invite) ?: invite

    /** What the system's share sheet says over the link: the title of the invite's own page. A solve's link has none. */
    val previewTitle: String? get() = if (solved) null else Copy.join.link.title

    /** The QR tile's spoken label. */
    val qrLabel: String get() = if (solved) Copy.room.share.solved.qr else Copy.room.share.qr

    /** The line under the QR tile. */
    val qrHint: String get() = if (solved) Copy.room.share.solved.qrHint else Copy.room.share.qrHint

    /** The name Android gives the copied link. */
    val clipboardLabel: String
        get() = if (solved) Copy.room.share.solved.clipboardLabel else Copy.room.share.clipboardLabel
}
