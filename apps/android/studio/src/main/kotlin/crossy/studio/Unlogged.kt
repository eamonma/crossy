package crossy.studio

/**
 * Nothing of a puzzle that is not published reaches a log (INV-S11). One of these, printed alone or inside another value,
 * says what it is and not what is in it. A maker's words and letters come out through the fields, on purpose or not at all.
 */
abstract class Unlogged {
    final override fun toString(): String = "${this::class.simpleName}(not printed)"
}
