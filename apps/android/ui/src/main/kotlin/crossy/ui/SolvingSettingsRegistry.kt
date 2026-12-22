// Android's Solving registry (vectors/settings/solving.json; its README says what adding a setting
// takes). One entry per setting Android carries, binding the manifest's id to its stored key and its
// SolvingPrefs field, and the page's groups in order with their demos. The Solving page renders from
// here and NavigationSettingsStore loads and saves through it, so a new setting is one entry. The
// app's SolvingSettingsRegistryTests pins it to the manifest; SolvingSettingsRegistryCopyTests pins
// each copy key to the text its accessor reads.
//
// It lives in :ui because the page renders it (AAD-2: the page sees plain values); the stored keys
// are plain strings, and the store in :app reads and writes them through [SolvingStorage]. Stored
// keys and values never change once shipped: a choice a person already made survives.

package crossy.ui

import crossy.ui.copy.Copy.settings.solving as S

/** A catalog key and the generated accessor that reads it. */
class CopyRef(val key: String, val text: () -> String)

/** The demo that leads a group, by the manifest's name. */
enum class SolvingDemo(val id: String) { ROUTE("route"), CLUE_HOP("clueHop"), SWIPE_PAD("swipePad"), MAKE_ROOM("makeRoom") }

/** One section of the page. */
class SolvingGroup(val id: String, val title: CopyRef, val demo: SolvingDemo?, val footer: CopyRef? = null)

/** Where the store keeps the settings: booleans and strings by key (SharedPreferences in the app). */
interface SolvingStorage {
    fun getBoolean(key: String, default: Boolean): Boolean
    fun putBoolean(key: String, value: Boolean)
    fun getString(key: String, default: String?): String?
    fun putString(key: String, value: String)
}

sealed interface SolvingSetting {
    /** The manifest's id. */
    val id: String
    val group: SolvingGroup
    val title: CopyRef
    /** The SharedPreferences key. */
    val storedKey: String
    /** The demo that replays when this setting changes, or null. */
    val replays: SolvingDemo?

    /** [into] with this setting read from [from]; an absent or unrecognized value keeps [into]'s. */
    fun load(into: SolvingPrefs, from: SolvingStorage): SolvingPrefs

    /** Write this setting's value in [prefs] to [to]. */
    fun save(prefs: SolvingPrefs, to: SolvingStorage)

    /** Whether [a] and [b] hold the same value for this setting. */
    fun same(a: SolvingPrefs, b: SolvingPrefs): Boolean
}

/** A switch, stored as a boolean. */
class SwitchSetting(
    override val id: String,
    override val group: SolvingGroup,
    override val title: CopyRef,
    val on: CopyRef,
    val off: CopyRef,
    override val storedKey: String,
    override val replays: SolvingDemo?,
    val read: (SolvingPrefs) -> Boolean,
    val write: (SolvingPrefs, Boolean) -> SolvingPrefs,
) : SolvingSetting {
    override fun load(into: SolvingPrefs, from: SolvingStorage): SolvingPrefs =
        write(into, from.getBoolean(storedKey, read(into)))

    override fun save(prefs: SolvingPrefs, to: SolvingStorage) = to.putBoolean(storedKey, read(prefs))

    override fun same(a: SolvingPrefs, b: SolvingPrefs): Boolean = read(a) == read(b)
}

class ChoiceOption(val value: String, val label: CopyRef, val explanation: CopyRef? = null)

/** How a choice is stored: a boolean (true is [whenTrue]) or a string per option value. */
sealed interface ChoiceStorage {
    data class Flag(val whenTrue: String, val whenFalse: String) : ChoiceStorage
    data class Text(val stored: Map<String, String>) : ChoiceStorage
}

/** One of a few options, read and written as the manifest's option value. */
class ChoiceSetting(
    override val id: String,
    override val group: SolvingGroup,
    override val title: CopyRef,
    val options: List<ChoiceOption>,
    override val storedKey: String,
    private val storage: ChoiceStorage,
    override val replays: SolvingDemo?,
    val read: (SolvingPrefs) -> String,
    val write: (SolvingPrefs, String) -> SolvingPrefs,
) : SolvingSetting {
    override fun load(into: SolvingPrefs, from: SolvingStorage): SolvingPrefs {
        val value = when (storage) {
            is ChoiceStorage.Flag -> if (from.getBoolean(storedKey, read(into) == storage.whenTrue)) storage.whenTrue else storage.whenFalse
            is ChoiceStorage.Text -> {
                val raw = from.getString(storedKey, null)
                storage.stored.entries.firstOrNull { it.value == raw }?.key ?: read(into)
            }
        }
        return write(into, value)
    }

    override fun save(prefs: SolvingPrefs, to: SolvingStorage) = when (storage) {
        is ChoiceStorage.Flag -> to.putBoolean(storedKey, read(prefs) == storage.whenTrue)
        is ChoiceStorage.Text -> to.putString(storedKey, storage.stored.getValue(read(prefs)))
    }

    override fun same(a: SolvingPrefs, b: SolvingPrefs): Boolean = read(a) == read(b)
}

object SolvingSettingsRegistry {
    val withinWord = SolvingGroup("withinWord", CopyRef("settings.solving.group.withinWord") { S.group.withinWord }, SolvingDemo.ROUTE)
    val betweenClues = SolvingGroup("betweenClues", CopyRef("settings.solving.group.betweenClues") { S.group.betweenClues }, SolvingDemo.CLUE_HOP)
    val touch = SolvingGroup(
        "touch",
        CopyRef("settings.solving.group.touch") { S.group.touch },
        SolvingDemo.SWIPE_PAD,
        footer = CopyRef("settings.solving.swipe.footer") { S.swipe.footer },
    )
    val board = SolvingGroup("board", CopyRef("settings.solving.board.title") { S.board.title }, SolvingDemo.MAKE_ROOM)

    /** The page's sections, in order. */
    val groups: List<SolvingGroup> = listOf(withinWord, betweenClues, touch, board)

    /** Every setting Android carries, in page order (group by group). */
    val all: List<SolvingSetting> = listOf(
        SwitchSetting(
            id = "skipFilledInWord",
            group = withinWord,
            title = CopyRef("settings.solving.skipFilled.title") { S.skipFilled.title },
            on = CopyRef("settings.solving.skipFilled.on") { S.skipFilled.on },
            off = CopyRef("settings.solving.skipFilled.off") { S.skipFilled.off },
            storedKey = "nav.skipFilledInWord",
            replays = SolvingDemo.ROUTE,
            read = { it.skipFilledInWord },
            write = { p, on -> p.copy(skipFilledInWord = on) },
        ),
        ChoiceSetting(
            id = "endOfWord",
            group = withinWord,
            title = CopyRef("settings.solving.endOfWord.title") { S.endOfWord.title },
            options = listOf(
                ChoiceOption(
                    "firstBlank",
                    CopyRef("settings.solving.endOfWord.firstBlank") { S.endOfWord.firstBlank },
                    CopyRef("settings.solving.endOfWord.firstBlankExplanation") { S.endOfWord.firstBlankExplanation },
                ),
                ChoiceOption(
                    "nextClue",
                    CopyRef("settings.solving.endOfWord.nextClue") { S.endOfWord.nextClue },
                    CopyRef("settings.solving.endOfWord.nextClueExplanation") { S.endOfWord.nextClueExplanation },
                ),
            ),
            storedKey = "nav.endOfWordIsNextClue",
            storage = ChoiceStorage.Flag(whenTrue = "nextClue", whenFalse = "firstBlank"),
            replays = SolvingDemo.ROUTE,
            read = { if (it.endOfWordIsNextClue) "nextClue" else "firstBlank" },
            write = { p, v -> p.copy(endOfWordIsNextClue = v == "nextClue") },
        ),
        SwitchSetting(
            id = "spaceSwitchesDirection",
            group = withinWord,
            title = CopyRef("settings.solving.space.title") { S.space.title },
            on = CopyRef("settings.solving.space.on") { S.space.on },
            off = CopyRef("settings.solving.space.off") { S.space.off },
            storedKey = "nav.spaceSwitchesDirection",
            replays = null,
            read = { it.spaceSwitchesDirection },
            write = { p, on -> p.copy(spaceSwitchesDirection = on) },
        ),
        SwitchSetting(
            id = "skipFinishedClues",
            group = betweenClues,
            title = CopyRef("settings.solving.skipFinished.title") { S.skipFinished.title },
            on = CopyRef("settings.solving.skipFinished.on") { S.skipFinished.on },
            off = CopyRef("settings.solving.skipFinished.off") { S.skipFinished.off },
            storedKey = "nav.skipFinishedClues",
            replays = SolvingDemo.CLUE_HOP,
            read = { it.skipFinishedClues },
            write = { p, on -> p.copy(skipFinishedClues = on) },
        ),
        SwitchSetting(
            id = "backspaceIntoPreviousWord",
            group = betweenClues,
            title = CopyRef("settings.solving.backspace.title") { S.backspace.title },
            on = CopyRef("settings.solving.backspace.on") { S.backspace.on },
            off = CopyRef("settings.solving.backspace.off") { S.backspace.off },
            storedKey = "nav.backspaceIntoPreviousWord",
            replays = SolvingDemo.CLUE_HOP,
            read = { it.backspaceIntoPreviousWord },
            write = { p, on -> p.copy(backspaceIntoPreviousWord = on) },
        ),
        ChoiceSetting(
            id = "swipeSensitivity",
            group = touch,
            title = CopyRef("settings.solving.swipe.title") { S.swipe.title },
            options = listOf(
                ChoiceOption("relaxed", CopyRef("settings.solving.swipe.relaxed") { S.swipe.relaxed }),
                ChoiceOption("standard", CopyRef("settings.solving.swipe.standard") { S.swipe.standard }),
                ChoiceOption("precise", CopyRef("settings.solving.swipe.precise") { S.swipe.precise }),
            ),
            storedKey = "input.swipeSensitivity",
            // Stored as the enum case name, as it shipped.
            storage = ChoiceStorage.Text(SwipeSensitivity.entries.associate { it.manifestValue to it.name }),
            replays = null,
            read = { it.swipeSensitivity.manifestValue },
            write = { p, v -> p.copy(swipeSensitivity = SwipeSensitivity.entries.first { it.manifestValue == v }) },
        ),
        SwitchSetting(
            id = "makeRoom",
            group = board,
            title = CopyRef("settings.solving.board.makeRoom.title") { S.board.makeRoom.title },
            on = CopyRef("settings.solving.board.makeRoom.on") { S.board.makeRoom.on },
            off = CopyRef("settings.solving.board.makeRoom.off") { S.board.makeRoom.off },
            storedKey = "board.makeRoom",
            // The switch moves its picture itself, at once (MakeRoomPicture); nothing replays.
            replays = null,
            read = { it.makesRoom },
            write = { p, on -> p.copy(makesRoom = on) },
        ),
        SwitchSetting(
            id = "outlinedBoardMarks",
            group = board,
            title = CopyRef("settings.solving.board.outline.title") { S.board.outline.title },
            on = CopyRef("settings.solving.board.outline.on") { S.board.outline.on },
            off = CopyRef("settings.solving.board.outline.off") { S.board.outline.off },
            storedKey = "board.outlinedMarks",
            replays = null,
            read = { it.outlinedMarks },
            write = { p, on -> p.copy(outlinedMarks = on) },
        ),
    )

    fun group(id: String): SolvingGroup = groups.first { it.id == id }

    /** The settings in one group, in order. */
    fun settingsIn(group: SolvingGroup): List<SolvingSetting> = all.filter { it.group === group }

    /** Every setting read from [storage] over the Android defaults. */
    fun load(storage: SolvingStorage): SolvingPrefs = all.fold(SolvingPrefs.DEFAULT) { p, s -> s.load(p, storage) }
}

/** The manifest's name for a preset ("relaxed", "standard", "precise"). */
val SwipeSensitivity.manifestValue: String get() = name.lowercase()
