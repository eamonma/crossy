// A JVM stand-in for Android's Resources over the generated English string resources, so plain
// JUnit tests read the same text a device shows in English (docs/design/copy-catalog.md,
// "Android"). It maps R ids to names by reflection, reads res/values/copy_*.xml, undoes aapt2's
// escapes, and formats like Resources.getString(id, args): java.util.Formatter in the locale.
// English plural rules only (one for 1, other otherwise); the device uses ICU's.

package crossy.ui.copy

import crossy.ui.R
import java.io.File
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

object EnglishCopy : CopyResolver {
    /** Gradle runs unit tests from the module directory. */
    private val values = File("src/main/res/values")

    private val strings = mutableMapOf<String, String>()
    private val plurals = mutableMapOf<String, Map<String, String>>()

    init {
        val files = values.listFiles { f -> f.name.startsWith("copy_") && f.name.endsWith(".xml") }.orEmpty()
        check(files.isNotEmpty()) { "no generated copy resources under ${values.absolutePath}" }
        val builder = DocumentBuilderFactory.newInstance().newDocumentBuilder()
        for (file in files.sortedBy { it.name }) {
            val root = builder.parse(file).documentElement
            val children = root.childNodes
            for (i in 0 until children.length) {
                val node = children.item(i) as? Element ?: continue
                val name = node.getAttribute("name")
                when (node.tagName) {
                    "string" -> strings[name] = unescape(node.textContent)
                    "plurals" -> {
                        val items = node.getElementsByTagName("item")
                        plurals[name] =
                            (0 until items.length).associate {
                                val item = items.item(it) as Element
                                item.getAttribute("quantity") to unescape(item.textContent)
                            }
                    }
                }
            }
        }
    }

    private val stringNames: Map<Int, String> = idsOf(R.string::class.java)
    private val pluralNames: Map<Int, String> = idsOf(R.plurals::class.java)

    fun install() = CopyRuntime.install(this)

    override fun string(id: Int): String {
        val name = stringNames[id] ?: error("no string resource with id $id")
        return strings[name] ?: error("string $name is not in a generated copy_*.xml")
    }

    override fun format(id: Int, args: Array<out Any>): String = String.format(Locale.US, string(id), *args)

    override fun plural(id: Int, count: Int, args: Array<out Any>): String {
        val name = pluralNames[id] ?: error("no plurals resource with id $id")
        val forms = plurals[name] ?: error("plurals $name is not in a generated copy_*.xml")
        val text = forms[if (count == 1) "one" else "other"] ?: forms.getValue("other")
        return String.format(Locale.US, text, *args)
    }

    private fun idsOf(type: Class<*>): Map<Int, String> =
        type.fields.associate { it.getInt(null) to it.name }

    /** aapt2's string rules: backslash escapes, unquoted whitespace runs collapse to one space,
     *  and a double-quoted run is kept verbatim. Entities were already decoded by the parser. */
    private fun unescape(raw: String): String {
        val out = StringBuilder()
        var quoted = false
        var i = 0
        while (i < raw.length) {
            val c = raw[i]
            when {
                c == '\\' && i + 1 < raw.length -> {
                    val next = raw[i + 1]
                    when (next) {
                        'n' -> out.append('\n')
                        't' -> out.append('\t')
                        'u' -> {
                            out.append(raw.substring(i + 2, i + 6).toInt(16).toChar())
                            i += 4
                        }
                        else -> out.append(next)
                    }
                    i += 2
                    continue
                }
                c == '"' -> quoted = !quoted
                c.isWhitespace() && !quoted -> {
                    if (out.isNotEmpty() && out.last() != ' ') out.append(' ')
                }
                else -> out.append(c)
            }
            i++
        }
        return if (quoted) out.toString() else out.toString().trim()
    }
}
