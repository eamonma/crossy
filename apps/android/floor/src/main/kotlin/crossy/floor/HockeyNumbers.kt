// Every number of air hockey the platforms have to agree on (air-hockey.json), as this module reads them. The file is
// packages/air-hockey's own, copied whole, and nothing here says one of them again. What each means is in
// vectors/air-hockey/README.md and design/crews/AIR-HOCKEY.md.

package crossy.floor

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.DoubleArraySerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json

/** From the least to the most. Written as a list of the two. */
@Serializable(with = SpanSerializer::class)
internal class Span(val least: Double, val most: Double)

private object SpanSerializer : KSerializer<Span> {
    private val two = DoubleArraySerializer()
    override val descriptor: SerialDescriptor = two.descriptor
    override fun serialize(encoder: Encoder, value: Span) = two.serialize(encoder, doubleArrayOf(value.least, value.most))
    override fun deserialize(decoder: Decoder): Span = two.deserialize(decoder).let { (least, most) -> Span(least, most) }
}

@Serializable
internal class HockeyNumbers(
    val steps: Double, val rink: Rink, val glass: Glass, val mallet: Mallet, val match: Match, val mind: Mind, val ways: Map<String, Way>, val plays: Map<String, String>, val door: Door,
) {
    @Serializable
    class Rink(
        val halfWidth: Double, val halfLength: Double, val corner: Double, val gap: Double, val post: Double, val open: Double, val goes: Double, val tuned: Double, val perPlace: Double,
        val serve: Double,
    )

    @Serializable
    class Glass(val radius: Double, val fastest: Double, val drag: Double, val grip: Double, val wall: Double, val mallet: Double, val slips: Slips)

    @Serializable
    class Slips(val least: Double, val most: Double, val share: Double)

    @Serializable
    class Mallet(val radius: Double, val fastest: Double, val evens: Double)

    @Serializable
    class Match(
        val wins: Int, val tooLong: Double, val rests: Double, val between: Double, val falls: Double, val comes: Double, val deep: Double, val past: Double, val near: Double, val far: Double,
    )

    @Serializable
    class Mind(
        val looks: Double, val runs: Int, val runSteps: Double, val toward: Double, val away: Double, val round: Double, val waits: Double, val sees: Double, val draws: Double,
        val through: Double, val slowest: Double, val gives: Double, val push: Double, val eases: Eases, val sharp: Sharp, val soft: Soft,
    )

    @Serializable
    class Eases(val from: Int, val over: Int, val most: Double)

    @Serializable
    class Sharp(val notices: Double, val wrong: Double)

    @Serializable
    class Soft(val aims: Double, val hard: Double, val stays: Double)

    @Serializable
    class Way(
        /** How far out from its own goal it waits. */
        val home: Double,
        /** How much of the glass's way across it goes along with while it waits, and at most how far. */
        val follows: Follows,
        /** It never stands still in front of its goal: it leans one way or the other, so far and for so long. */
        val leans: Span, val leansFor: Span,
        /** Seconds before it sees that a shot has been played. */
        val notices: Span,
        /** How fast it goes home, across to save, and round behind the glass to hit that. */
        val homeward: Double, val across: Double, val behind: Double,
        /** A glass that comes faster than this is saved, and a slower one is hit back at once. */
        val savesOver: Double,
        /** How far off it may be about where a glass will cross, for each 1,000 of its speed; and one that comes off a wall. */
        val wrong: Wrong,
        /** How hard it hits. */
        val hard: Span,
        /** How often it plays off the left wall and off the right one, or [takesTurns] with them. */
        val banks: Banks, val takesTurns: Boolean,
        /** How far off the middle of the goal it aims. */
        val aims: Span,
        /** How far out it comes for a glass that lies there, and after how many seconds it comes further. */
        val reach: Double, val patience: Double,
        /** Seconds it stays where a shot has taken it. */
        val staysOut: Double,
        /** How often it does a lesser thing that somebody might have done, and leaves a good shot. */
        val lesser: Double,
    )

    @Serializable
    class Follows(val share: Double, val most: Double)

    @Serializable
    class Wrong(val straight: Double, val banked: Double)

    @Serializable
    class Banks(val left: Double, val right: Double)

    @Serializable
    class Door(val flick: Flick, val pieces: FloatArray, val stands: Float, val ahead: Float)

    @Serializable
    class Flick(val least: Float, val share: Float, val over: Double)

    companion object {
        val own: HockeyNumbers =
            checkNotNull(HockeyNumbers::class.java.getResourceAsStream("air-hockey.json")) { "the numbers are not in the app" }
                .use { Json { ignoreUnknownKeys = true }.decodeFromString(serializer(), it.reader().readText()) }
    }
}
