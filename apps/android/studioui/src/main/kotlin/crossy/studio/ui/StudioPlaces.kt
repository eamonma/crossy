package crossy.studio.ui

import crossy.studio.account.KeptWords
import crossy.studio.desk.DeskDirection
import crossy.studio.desk.DeskStep
import crossy.studio.desk.PuzzleToOpen

/** Where a puzzle was left: the step and the cursor. Kept on this phone and never sent. */
internal data class StudioPlace(val step: DeskStep, val at: PuzzleToOpen.At)

internal class StudioPlaces(private val words: KeptWords) {
    fun read(id: String): StudioPlace? {
        val (step, cursor, direction) = words.read()[PLACE + id]?.split(' ')?.takeIf { it.size == 3 } ?: return null
        return StudioPlace(
            DeskStep.entries.firstOrNull { it.name == step } ?: return null,
            PuzzleToOpen.At(
                cursor.toIntOrNull() ?: return null, DeskDirection.entries.firstOrNull { it.name == direction } ?: return null,
            ),
        )
    }

    fun keep(id: String, place: StudioPlace) =
        words.keep(PLACE + id, "${place.step.name} ${place.at.cursor} ${place.at.direction.name}")

    private companion object {
        const val PLACE = "place/"
    }
}
