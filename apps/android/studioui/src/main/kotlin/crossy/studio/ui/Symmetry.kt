package crossy.studio.ui

import crossy.ui.copy.Copy

/** Which squares turn black together, by the desk's names, in the order a maker reads them. */
internal val SYMMETRIES = listOf("rotational", "leftRight", "upDown", "quarterTurn", "diagonal", "antiDiagonal", "none")

internal fun symmetryName(symmetry: String): String {
    val words = Copy.studio.symmetry
    return when (symmetry) {
        "rotational" -> words.rotational
        "leftRight" -> words.leftRight
        "upDown" -> words.upDown
        "quarterTurn" -> words.quarterTurn
        "diagonal" -> words.diagonal
        "antiDiagonal" -> words.antiDiagonal
        else -> words.none
    }
}
