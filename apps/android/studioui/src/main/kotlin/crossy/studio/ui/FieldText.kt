package crossy.studio.ui

/**
 * The words in a field that the desk has too. What is typed goes to the desk, and comes back a moment later, when more may have
 * been typed already: what comes back of that changes nothing. Anything else the desk says is its own, such as an undo or a
 * clue that was tidied, and it replaces what is in the field.
 */
internal class FieldText(text: String) {
    var text = text
        private set
    private val sent = ArrayDeque<String>()

    fun typed(text: String) {
        this.text = text
        sent += text
    }

    /** True: the field is to show `text` now. */
    fun heard(text: String): Boolean {
        val mine = sent.indexOf(text)
        if (mine >= 0) {
            repeat(mine + 1) { sent.removeFirst() }
            return false
        }
        if (text == this.text) return false
        sent.clear()
        this.text = text
        return true
    }
}
