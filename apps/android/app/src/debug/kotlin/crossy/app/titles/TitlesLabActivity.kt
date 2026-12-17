// PROTOTYPE, debug builds only: the titles lab. The endgame's titles on Android in three directions
// (Curtain call, Place cards, Take a bow) across four surfaces (the end of the log, the phone in
// party mode while the TV runs the finale, the Rooms card, the share card), fed by the realistic
// rooms run through the titles engine (assets titles-proto/rooms.json). The twin of the iOS lab.
//
//   adb shell am start -n dev.crossy.android/crossy.app.titles.TitlesLabActivity \
//       --es direction curtain|cards|bow --es room five-quick --es surface log|party|rooms|share \
//       [--es viewer cy] [--ez still true] [--ef at 12.0] [--ez clean true]
//
// The reveal's Anvil (the web prototype's 1b.1): --es surface anvil --es scene tv|remote|later|solo
// [--ez faces true] [--ef delay 1.5]; --ez still true is Reduce Motion. Solo plays the solo daily,
// the other scenes a room of several. Glaze's porcelain tiles are on; --ez glaze false shows Anvil's
// flat squares.
//
// Without `clean`, a Lab chip opens the choices. Prototype strings sit inline and are marked.

package crossy.app.titles

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityColor
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyRuntime
import crossy.ui.toColor
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

enum class Direction(val label: String) { CURTAIN("Curtain call"), CARDS("Place cards"), BOW("Take a bow") }
enum class Surface(val label: String) { LOG("Log end"), PARTY("Party phone"), ROOMS("Rooms card"), SHARE("Share card"), ANVIL("Anvil") }

/** Prototype strings, not in the catalog. */
private object ProtoText {
    const val TAKING_A_BOW = "Taking a bow"
    const val EVERYONE = "Everyone"
    const val YOURE = "You're"
    const val ON_THE_TV = "On the TV · Credits"
}

/** One card of the bill, with its words said. */
data class ProtoCard(
    val id: Int,
    val kind: Kind,
    val people: List<Person>,
    val name: String,
    val detail: String,
    val cells: List<Int>,
    val at: Double?,
) {
    enum class Kind { ROOM, CREDIT, SHARED, BOWS }
    val said: String get() = (people.map { it.name } + name + detail).filter { it.isNotEmpty() }.joinToString(" ")
}

fun TitledRoom.cards(direction: Direction): List<ProtoCard> {
    val roomAt = if (direction == Direction.CARDS) Bill.RoomAt.FIRST else Bill.RoomAt.LAST
    return Bill.cards(titles, roomAt).mapIndexedNotNull { i, card ->
        when (card) {
            Bill.Card.Room -> titles.room?.let { r ->
                val n = TitleWords.say(r.name) ?: return@let null
                val d = TitleWords.say(r.detail) ?: return@let null
                ProtoCard(i, ProtoCard.Kind.ROOM, people, n, d, r.cells, r.atSeconds)
            }
            is Bill.Card.Person -> titles.credits[card.index].let { c ->
                val who = person(c.userId) ?: return@let null
                val n = TitleWords.say(c.name) ?: return@let null
                val d = TitleWords.say(c.detail) ?: return@let null
                ProtoCard(i, ProtoCard.Kind.CREDIT, listOf(who), n, d, c.cells, c.atSeconds)
            }
            is Bill.Card.Together -> titles.shared[card.index].let { s ->
                val who = s.userIds.mapNotNull { person(it) }
                if (who.size != s.userIds.size) return@let null
                val n = TitleWords.say(s.name) ?: return@let null
                val d = TitleWords.say(s.detail) ?: return@let null
                ProtoCard(i, ProtoCard.Kind.SHARED, who, n, d, s.cells, s.atSeconds)
            }
            Bill.Card.Bows -> titles.bows.mapNotNull { person(it) }.takeIf { it.isNotEmpty() }
                ?.let { ProtoCard(i, ProtoCard.Kind.BOWS, it, "", "", emptyList(), null) }
        }
    }
}

val TitledRoom.roomTitle: Pair<String, String>?
    get() = titles.room?.let { r ->
        val n = TitleWords.say(r.name) ?: return@let null
        val d = TitleWords.say(r.detail) ?: return@let null
        n to d
    }

class TitlesLabActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CopyRuntime.install(this)
        enableEdgeToEdge()
        val rooms = TitlesFixtures.read(assets.open("titles-proto/rooms.json").bufferedReader().readText())
        val i = intent
        val start = Choice(
            direction = Direction.entries.firstOrNull { it.name.lowercase() == i.getStringExtra("direction") } ?: Direction.CURTAIN,
            room = i.getStringExtra("room")?.takeIf { k -> rooms.any { it.key == k } } ?: rooms.first().key,
            surface = Surface.entries.firstOrNull { it.name.lowercase() == i.getStringExtra("surface") } ?: Surface.LOG,
            viewer = i.getStringExtra("viewer"),
            still = i.getBooleanExtra("still", false),
            anvil = Anvil.Options.read(
                i.getStringExtra("scene"),
                if (i.hasExtra("faces")) i.getBooleanExtra("faces", false) else null,
                if (i.hasExtra("glaze")) i.getBooleanExtra("glaze", true) else null,
            ),
        )
        val frozenAt = if (i.hasExtra("at")) i.getFloatExtra("at", 0f).toDouble() else null
        val clean = i.getBooleanExtra("clean", false)
        val delay = i.getFloatExtra("delay", 0f).toDouble()
        setContent {
            val ground = if (isSystemInDarkTheme()) GridGround.OBSERVATORY else GridGround.STUDIO
            CrossyTheme(ground) { TitlesLab(rooms, start, frozenAt, clean, ground, delay) }
        }
    }
}

data class Choice(
    val direction: Direction,
    val room: String,
    val surface: Surface,
    val viewer: String?,
    val still: Boolean,
    val anvil: Anvil.Options = Anvil.Options.read(null, null),
)

/** Whose phone it is by default: the last person with a credit, so a bow lands late in the reel. */
private fun defaultViewer(room: TitledRoom): String =
    room.cards(Direction.BOW).lastOrNull { it.kind == ProtoCard.Kind.CREDIT }?.people?.first()?.userId
        ?: room.people.first().userId

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun TitlesLab(rooms: List<TitledRoom>, start: Choice, frozenAt: Double?, clean: Boolean, ground: GridGround, delay: Double) {
    var choice by remember { mutableStateOf(start) }
    var open by remember { mutableStateOf(false) }
    var replay by remember { mutableIntStateOf(0) }
    val room = rooms.first { it.key == choice.room }
    val viewer = choice.viewer?.takeIf { v -> room.people.any { it.userId == v } } ?: defaultViewer(room)
    val p = Palette(ground)
    Box(Modifier.fillMaxSize().background(p.canvas).windowInsetsPadding(WindowInsets.safeDrawing)) {
        androidx.compose.runtime.key(choice, replay) {
            when (choice.surface) {
                Surface.LOG -> LogEnd(room, choice.direction, p, choice.still, viewer)
                Surface.PARTY -> Party(room, choice.direction, p, choice.still, viewer, frozenAt)
                Surface.ROOMS -> RoomsRail(room, rooms.first { it.titles.room == null && it.key != room.key }, choice.direction, p)
                Surface.SHARE -> ShareSurface(room, choice.direction, p)
                Surface.ANVIL -> {
                    // Solo plays the solo daily; every other scene a room of several.
                    val solo = choice.anvil.scene == Anvil.Scene.SOLO
                    val staged = when {
                        solo && room.people.size > 1 -> rooms.first { it.key == "solo-daily" }
                        !solo && room.people.size == 1 -> rooms.first { it.key == "five-quick" }
                        else -> room
                    }
                    val who = viewer.takeIf { v -> staged.people.any { it.userId == v } } ?: defaultViewer(staged)
                    AnvilStage(staged, choice.anvil.scene, who, p, choice.still, choice.anvil.faces, frozenAt, delay, choice.anvil.tiles)
                }
            }
        }
        if (!clean) {
            Text(
                "Lab",
                Modifier.align(Alignment.TopEnd).padding(top = 8.dp, end = 72.dp)
                    .clip(CircleShape).background(p.ink.copy(alpha = 0.08f)).clickable { open = true }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                color = p.ink, fontWeight = FontWeight.Bold, fontSize = 13.sp,
            )
        }
    }
    if (open) {
        ModalBottomSheet(onDismissRequest = { open = false }) {
            Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Direction", fontWeight = FontWeight.SemiBold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Direction.entries.forEach { d -> FilterChip(choice.direction == d, { choice = choice.copy(direction = d) }, { Text(d.label) }) }
                }
                Text("Surface", fontWeight = FontWeight.SemiBold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface.entries.forEach { s -> FilterChip(choice.surface == s, { choice = choice.copy(surface = s) }, { Text(s.label) }) }
                }
                if (choice.surface == Surface.ANVIL) {
                    Text("Anvil scene", fontWeight = FontWeight.SemiBold)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Anvil.Scene.entries.forEach { s ->
                            FilterChip(choice.anvil.scene == s, { choice = choice.copy(anvil = choice.anvil.copy(scene = s)) }, { Text(s.label) })
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Faces", Modifier.weight(1f))
                        Switch(choice.anvil.faces, { choice = choice.copy(anvil = choice.anvil.copy(faces = it)) })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Glaze", Modifier.weight(1f))
                        Switch(
                            choice.anvil.tiles == Anvil.Tiles.GLAZE,
                            { choice = choice.copy(anvil = choice.anvil.copy(tiles = if (it) Anvil.Tiles.GLAZE else Anvil.Tiles.FLAT)) },
                        )
                    }
                }
                Text("Room", fontWeight = FontWeight.SemiBold)
                rooms.forEach { r ->
                    FilterChip(choice.room == r.key, { choice = choice.copy(room = r.key, viewer = null) }, { Text(r.label) })
                }
                Text("Phone of", fontWeight = FontWeight.SemiBold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    room.people.forEach { who -> FilterChip(viewer == who.userId, { choice = choice.copy(viewer = who.userId) }, { Text(who.name) }) }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Reduce motion (still variant)", Modifier.weight(1f))
                    Switch(choice.still, { choice = choice.copy(still = it) })
                }
                FilterChip(false, { replay++; open = false }, { Text("Play the finale again") })
            }
        }
    }
}

/** The ground's colours, and a person's. */
class Palette(val ground: GridGround) {
    val dark = ground == GridGround.OBSERVATORY
    val canvas = ground.tokens.canvas.toColor()
    val ink = ground.tokens.ink.toColor()
    val quiet = ink.copy(alpha = 0.62f)
    val cell = ground.board.cell.toColor()
    val block = ground.board.block.toColor()
    val line = ground.board.gridLine.toColor()
    val paper = if (dark) Color(0xFF1A1915) else Color(0xFFFAF8F0)
    fun of(c: IdentityColor): Color = (if (dark) c.darkGround else c.lightGround).toColor()
    fun of(p: Person): Color = of(p.color)
}

// MARK: - The board

enum class Wash { OWNERS, PLAIN, MOSAIC, PERSON }

@Composable
fun TitlesBoard(
    room: TitledRoom,
    p: Palette,
    modifier: Modifier = Modifier,
    wash: Wash = Wash.OWNERS,
    person: String? = null,
    lit: Set<Int> = emptySet(),
    litColor: Color? = null,
    dim: Float = 0f,
    letters: Boolean = true,
) {
    val measurer = rememberTextMeasurer()
    Canvas(modifier.aspectRatio(room.cols.toFloat() / room.rows)) {
        val side = min(size.width / room.cols, size.height / room.rows)
        val w = side * room.cols
        val h = side * room.rows
        val ox = (size.width - w) / 2
        val oy = (size.height - h) / 2
        fun tl(cell: Int) = Offset(ox + (cell % room.cols) * side, oy + (cell / room.cols) * side)
        val cs = Size(side, side)
        val tint = when (wash) { Wash.OWNERS -> if (p.dark) 0.2f else 0.16f; Wash.MOSAIC -> if (p.dark) 0.55f else 0.42f; else -> 0f }
        for (cell in 0 until room.rows * room.cols) {
            if (room.isBlock(cell)) { drawRect(p.block, tl(cell), cs); continue }
            drawRect(p.cell, tl(cell), cs)
            val owner = room.owners.getOrNull(cell) ?: -1
            if (owner >= 0) {
                val who = room.people[owner]
                if (tint > 0) drawRect(p.of(who).copy(alpha = tint), tl(cell), cs)
                if (wash == Wash.PERSON && who.userId == person) drawRect(p.of(who).copy(alpha = if (p.dark) 0.6f else 0.5f), tl(cell), cs)
            }
            if (cell in lit && litColor != null) drawRect(litColor.copy(alpha = if (p.dark) 0.42f else 0.3f), tl(cell), cs)
            if (dim > 0 && cell !in lit) drawRect(p.canvas.copy(alpha = dim), tl(cell), cs)
        }
        if (letters && side > 18) {
            val style = TextStyle(color = p.ink, fontSize = (side * 0.5f / density).sp, fontWeight = FontWeight.Medium)
            for (cell in 0 until room.rows * room.cols) {
                val ch = room.letters[cell] ?: continue
                val m = measurer.measure(ch.toString(), style)
                val o = tl(cell)
                drawText(m, topLeft = Offset(o.x + (side - m.size.width) / 2, o.y + (side - m.size.height) / 2))
            }
        }
        for (c in 1 until room.cols) drawLine(p.line, Offset(ox + c * side, oy), Offset(ox + c * side, oy + h), 1f)
        for (r in 1 until room.rows) drawLine(p.line, Offset(ox, oy + r * side), Offset(ox + w, oy + r * side), 1f)
        drawRect(p.line, Offset(ox, oy), Size(w, h), style = Stroke(2f))
        if (litColor != null) {
            val sw = max(4f, side * 0.1f)
            for (cell in lit) {
                val o = tl(cell)
                val c = cell % room.cols
                if (cell - room.cols !in lit) drawLine(litColor, o, Offset(o.x + side, o.y), sw)
                if (cell + room.cols !in lit) drawLine(litColor, Offset(o.x, o.y + side), Offset(o.x + side, o.y + side), sw)
                if (c == 0 || cell - 1 !in lit) drawLine(litColor, o, Offset(o.x, o.y + side), sw)
                if (c == room.cols - 1 || cell + 1 !in lit) drawLine(litColor, Offset(o.x + side, o.y), Offset(o.x + side, o.y + side), sw)
            }
        }
    }
}

// MARK: - Shared pieces

@Composable
fun Dot(color: Color, size: Dp = 9.dp) = Box(Modifier.size(size).clip(CircleShape).background(color))

@Composable
fun NameTag(who: Person, p: Palette, size: Int = 15) = Row(verticalAlignment = Alignment.CenterVertically) {
    Dot(p.of(who), (size * 0.6).dp)
    Spacer(Modifier.width(6.dp))
    Text(who.name, color = p.of(who), fontSize = size.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
fun TopBar(room: TitledRoom, p: Palette) = Row(
    Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Text("←", Modifier.padding(16.dp), color = p.ink, fontSize = 22.sp)
    Text(room.headline, Modifier.weight(1f), color = p.ink, fontSize = 20.sp, fontWeight = FontWeight.Medium)
}

/** The room's bar: the reaction key and the transport, as Android's endgame floats them. */
@Composable
fun Bar(label: String, p: Palette, modifier: Modifier = Modifier, symbol: String = "❚❚") = Row(
    modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Box(Modifier.size(52.dp).shadow(2.dp, CircleShape).clip(CircleShape).background(p.cell), contentAlignment = Alignment.Center) {
        Text("☺", color = p.ink, fontSize = 22.sp)
    }
    Spacer(Modifier.width(8.dp))
    Row(
        Modifier.weight(1f).height(52.dp).shadow(2.dp, RoundedCornerShape(26.dp)).clip(RoundedCornerShape(26.dp))
            .background(p.cell).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        Text(symbol, color = p.ink, fontSize = 14.sp)
    }
}

private fun clock(s: Double) = TitleWords.clockDigits(s)

// MARK: - The end of the log

@Composable
fun LogEnd(room: TitledRoom, direction: Direction, p: Palette, still: Boolean, viewer: String) {
    val cards = remember(room, direction) { room.cards(direction) }
    val people = cards.filter { it.kind != ProtoCard.Kind.ROOM }
    var chosen by remember { mutableStateOf(people.firstOrNull { c -> c.people.any { it.userId == viewer } } ?: people.firstOrNull()) }
    Column(Modifier.fillMaxSize()) {
        TopBar(room, p)
        Box(Modifier.fillMaxWidth().heightIn(max = 300.dp).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
            when (direction) {
                Direction.CARDS -> {
                    val c = chosen
                    val color = c?.people?.firstOrNull()?.let { p.of(it) }
                    TitlesBoard(room, p, wash = Wash.PLAIN, lit = c?.cells?.toSet() ?: emptySet(), litColor = color, dim = if (c == null) 0f else 0.35f)
                    if (c != null) PinOn(room, c, p, still)
                }
                else -> TitlesBoard(room, p)
            }
        }
        if (direction == Direction.CARDS) room.roomTitle?.let { (n, d) ->
            Column(Modifier.padding(start = 12.dp, top = 8.dp)) {
                Text(n, color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif)
                Text(d, color = p.quiet, fontSize = 13.sp)
            }
        }
        Box(Modifier.weight(1f).clipToBounds()) {
            val scroll = rememberScrollState()
            LaunchedEffect(direction) { if (direction != Direction.BOW) scroll.scrollTo(scroll.maxValue) }
            Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
                MarginRow(clock(room.finishSeconds)) {
                    Text(Copy.endgame.log.finished, color = p.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                }
                when (direction) {
                    Direction.CURTAIN -> CurtainBlock(cards, p)
                    Direction.CARDS -> people.forEach { c ->
                        val on = c.id == chosen?.id
                        Box(Modifier.alpha(if (on) 1f else 0.5f).clickable { chosen = c }) {
                            MarginRow(c.at?.let(::clock) ?: "", marker = if (on) p.of(c.people.first()) else null) { CreditText(c, p, 22) }
                        }
                    }
                    Direction.BOW -> BowPager(room, cards, p)
                }
                Spacer(Modifier.height(96.dp))
            }
            Bar(Copy.endgame.log.finished, p, Modifier.align(Alignment.BottomCenter), symbol = "▶")
        }
    }
}

/** Paper's row: a time hung in the margin, the words past it. */
@Composable
fun MarginRow(time: String, marker: Color? = null, content: @Composable () -> Unit) = Row(Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
    Text(time, Modifier.width(51.dp).padding(top = 4.dp), color = Color.Gray, fontSize = 13.sp, textAlign = TextAlign.End)
    Box(Modifier.width(22.dp).height(if (marker != null) 64.dp else 1.dp), contentAlignment = Alignment.TopCenter) {
        if (marker != null) Box(Modifier.width(3.dp).height(64.dp).background(marker))
    }
    Box(Modifier.weight(1f).padding(end = 20.dp)) { content() }
}

@Composable
fun CreditText(c: ProtoCard, p: Palette, size: Int) = Column {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { c.people.forEach { NameTag(it, p, 13) } }
    Text(c.name.ifEmpty { ProtoText.TAKING_A_BOW }, color = p.ink, fontSize = size.sp, fontWeight = FontWeight.SemiBold,
        fontFamily = if (c.kind == ProtoCard.Kind.ROOM) FontFamily.Serif else FontFamily.Default)
    if (c.detail.isNotEmpty()) Text(c.detail, color = p.quiet, fontSize = 15.sp)
}

@Composable
fun CurtainBlock(cards: List<ProtoCard>, p: Palette) = Column(
    Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 18.dp),
    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(30.dp),
) {
    Box(Modifier.width(36.dp).height(1.dp).background(p.ink.copy(alpha = 0.25f)))
    cards.filter { it.kind != ProtoCard.Kind.ROOM }.forEach { c -> CurtainCredit(c, p, 1f) }
    cards.firstOrNull { it.kind == ProtoCard.Kind.ROOM }?.let { r ->
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(top = 18.dp)) {
            Text(r.name, color = p.ink, fontSize = 32.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif, textAlign = TextAlign.Center, lineHeight = 38.sp)
            Text(r.detail, color = p.quiet, fontSize = 15.sp, textAlign = TextAlign.Center)
        }
    }
}

/** One credit as the end of a film sets it; a pair's title between their two names. */
@Composable
fun CurtainCredit(c: ProtoCard, p: Palette, scale: Float) = Column(horizontalAlignment = Alignment.CenterHorizontally) {
    when {
        c.kind == ProtoCard.Kind.CREDIT -> {
            NameTag(c.people[0], p, (15 * scale).toInt())
            Text(c.name, color = p.ink, fontSize = (28 * scale).sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, lineHeight = (32 * scale).sp)
        }
        c.kind == ProtoCard.Kind.SHARED && c.people.size == 2 && c.name.length <= 18 -> {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                NameTag(c.people[0], p, (15 * scale).toInt())
                Text(c.name, color = p.ink, fontSize = (22 * scale).sp, fontWeight = FontWeight.SemiBold)
                NameTag(c.people[1], p, (15 * scale).toInt())
            }
        }
        c.kind == ProtoCard.Kind.BOWS -> {
            Text(ProtoText.TAKING_A_BOW.uppercase(), color = p.quiet, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.6.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { c.people.forEach { NameTag(it, p, (15 * scale).toInt()) } }
        }
        else -> {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { c.people.forEach { NameTag(it, p, (15 * scale).toInt()) } }
            Text(c.name, color = p.ink, fontSize = (28 * scale).sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        }
    }
    if (c.detail.isNotEmpty()) Text(c.detail, color = p.quiet, fontSize = (15 * scale).sp, textAlign = TextAlign.Center)
}

/** A title pinned to the board beside the squares it names. */
@Composable
fun PinOn(room: TitledRoom, c: ProtoCard, p: Palette, still: Boolean, label: Boolean = true) {
    var box by remember { mutableStateOf(Size.Zero) }
    val density = LocalDensity.current
    Box(Modifier.fillMaxSize().onSizeChanged { box = Size(it.width.toFloat(), it.height.toFloat()) }) {
        if (box.width > 0 && c.cells.isNotEmpty()) {
            val side = min(box.width / room.cols, box.height / room.rows)
            val ox = (box.width - side * room.cols) / 2
            val oy = (box.height - side * room.rows) / 2
            val rows = c.cells.map { it / room.cols }
            val cols = c.cells.map { it % room.cols }
            val above = rows.min() > 1
            val x = ox + (cols.min() + cols.max() + 1) / 2f * side
            val y = oy + if (above) rows.min() * side - with(density) { 40.dp.toPx() } else (rows.max() + 1) * side + with(density) { 6.dp.toPx() }
            val half = with(density) { 90.dp.toPx() }
            val appear by animateFloatAsState(1f, tween(if (still) 150 else 320), label = "pin")
            Row(
                Modifier.offset { IntOffset((x - half).coerceIn(0f, box.width - 2 * half).toInt(), y.toInt()) }
                    .alpha(appear).shadow(6.dp, CircleShape).clip(CircleShape).background(p.cell)
                    .border(1.5.dp, p.of(c.people.first()).copy(alpha = 0.7f), CircleShape)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                c.people.forEach { Dot(p.of(it)) }
                if (label) {
                    Spacer(Modifier.width(6.dp))
                    Text(c.name.ifEmpty { c.people.joinToString { it.name } }, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

@Composable
fun BowPager(room: TitledRoom, cards: List<ProtoCard>, p: Palette) {
    val stage = cards.filter { it.kind != ProtoCard.Kind.ROOM }
    val closing = cards.firstOrNull { it.kind == ProtoCard.Kind.ROOM }
    val pager = rememberPagerState { stage.size + 1 }
    HorizontalPager(pager, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 28.dp), pageSpacing = 12.dp) { i ->
        if (i < stage.size) BowCard(room, stage[i], p, together = false) else BowCard(room, closing, p, together = true)
    }
}

@Composable
fun BowCard(room: TitledRoom, c: ProtoCard?, p: Palette, together: Boolean) {
    val lead = if (together) null else c?.people?.firstOrNull()
    Column(
        Modifier.fillMaxWidth().height(300.dp).clip(RoundedCornerShape(22.dp)).background(p.cell)
            .border(1.dp, p.line, RoundedCornerShape(22.dp)),
    ) {
        Box(Modifier.fillMaxWidth().height(5.dp).background(lead?.let { p.of(it) } ?: Color.Transparent))
        Column(Modifier.padding(16.dp)) {
            Box(Modifier.fillMaxWidth().height(140.dp), contentAlignment = Alignment.Center) {
                when {
                    together -> TitlesBoard(room, p, wash = Wash.MOSAIC, letters = false)
                    c?.kind == ProtoCard.Kind.CREDIT -> TitlesBoard(room, p, wash = Wash.PERSON, person = lead?.userId, letters = false)
                    c?.kind == ProtoCard.Kind.SHARED -> TitlesBoard(room, p, wash = Wash.PLAIN, lit = c.cells.toSet(), litColor = lead?.let { p.of(it) }, letters = false)
                    else -> TitlesBoard(room, p, Modifier.alpha(0.6f), wash = Wash.PLAIN, letters = false)
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                (if (together) room.people else c?.people.orEmpty()).forEach { NameTag(it, p, 13) }
            }
            Text(
                when {
                    together -> c?.name ?: ProtoText.EVERYONE
                    c?.kind == ProtoCard.Kind.BOWS -> ProtoText.TAKING_A_BOW
                    else -> c?.name.orEmpty()
                },
                color = p.ink, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, maxLines = 2,
                fontFamily = if (together) FontFamily.Serif else FontFamily.Default,
            )
            c?.detail?.takeIf { it.isNotEmpty() }?.let { Text(it, color = p.quiet, fontSize = 15.sp, maxLines = 2) }
        }
    }
}

// MARK: - The phone in party mode, during the TV's finale

private const val LEAD = 0.8
private const val GLOW = 2.4
private const val OPENING = 1.2
private const val REST = 5.0

@Composable
fun Party(room: TitledRoom, direction: Direction, p: Palette, still: Boolean, viewer: String, frozenAt: Double?) {
    val cards = remember(room, direction) { room.cards(direction) }
    val slots = remember(cards) { Reel.schedule(cards.map { it.said }) }
    var t by remember { mutableDoubleStateOf(frozenAt ?: 0.0) }
    LaunchedEffect(frozenAt) {
        if (frozenAt != null) return@LaunchedEffect
        val begin = withFrameNanos { it }
        val loop = Reel.length(slots) + OPENING + REST
        while (true) withFrameNanos { t = ((it - begin) / 1e9) % loop }
    }
    fun mine(c: ProtoCard) = c.kind != ProtoCard.Kind.ROOM && c.people.any { it.userId == viewer }
    val reelT = t - OPENING
    val tvUp = Reel.up(reelT, slots)
    val next = (tvUp ?: -1) + 1
    // Your own card reaches your phone a beat before the TV shows it.
    val early = next < cards.size && mine(cards[next]) && reelT >= slots[next].start - LEAD
    val up = if (early) next else tvUp
    val card = up?.let { cards[it] }
    val me = room.person(viewer)
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            TopBar(room, p)
            Box(Modifier.fillMaxWidth().heightIn(max = 330.dp).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                when (direction) {
                    Direction.CURTAIN -> {
                        val closing = card?.kind == ProtoCard.Kind.ROOM
                        val a by animateFloatAsState(if (up == null) 1f else if (closing) 0.4f else 0.28f, tween(if (still) 150 else 600), label = "house")
                        TitlesBoard(room, p, Modifier.alpha(a), wash = if (closing) Wash.MOSAIC else Wash.OWNERS, letters = !closing)
                        if (closing && card != null) Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
                            Text(card.name, color = p.ink, fontSize = 30.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif, textAlign = TextAlign.Center, lineHeight = 36.sp)
                            Text(card.detail, color = p.quiet, fontSize = 15.sp, textAlign = TextAlign.Center)
                        }
                    }
                    Direction.CARDS -> {
                        val placed = up?.let { cards.take(it + 1) }.orEmpty().filter { it.kind != ProtoCard.Kind.ROOM }
                        val isRoom = card?.kind == ProtoCard.Kind.ROOM
                        TitlesBoard(room, p, wash = Wash.PLAIN, lit = if (isRoom) emptySet() else card?.cells?.toSet().orEmpty(),
                            litColor = card?.people?.firstOrNull()?.let { p.of(it) }, dim = if (card == null || isRoom) 0f else 0.3f)
                        placed.forEach { c -> PinOn(room, c, p, still, label = c.id == card?.id) }
                    }
                    Direction.BOW -> when (card?.kind) {
                        ProtoCard.Kind.CREDIT -> TitlesBoard(room, p, wash = Wash.PERSON, person = card.people.first().userId)
                        ProtoCard.Kind.SHARED -> TitlesBoard(room, p, wash = Wash.PLAIN, lit = card.cells.toSet(), litColor = p.of(card.people.first()), dim = 0.3f)
                        ProtoCard.Kind.ROOM -> TitlesBoard(room, p, wash = Wash.MOSAIC)
                        else -> TitlesBoard(room, p, Modifier.alpha(if (up == null) 1f else 0.6f), wash = Wash.PLAIN)
                    }
                }
            }
            if (direction == Direction.CARDS) room.roomTitle?.let { (n, d) ->
                Column(Modifier.padding(start = 12.dp, top = 8.dp)) {
                    Text(n, color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif)
                    Text(d, color = p.quiet, fontSize = 13.sp)
                }
            }
            if (direction == Direction.CURTAIN) {
                // The programme in your lap: what the TV has rolled, the newest in ink.
                val rolled = up?.let { cards.take(it + 1) }.orEmpty().filter { it.kind != ProtoCard.Kind.ROOM }.takeLast(4)
                Column(Modifier.padding(top = 12.dp)) {
                    rolled.forEachIndexed { i, c ->
                        val newest = i == rolled.lastIndex
                        Box(Modifier.alpha(if (newest) 1f else 0.42f + 0.1f * i)) {
                            MarginRow("") { CreditText(if (newest) c else c.copy(detail = ""), p, if (newest) 22 else 17) }
                        }
                    }
                }
            } else {
                Crossfade(card, animationSpec = tween(if (still) 150 else 450), label = "strip") { c ->
                    if (c != null && (c.kind != ProtoCard.Kind.ROOM || direction == Direction.BOW)) {
                        Box(Modifier.padding(start = 73.dp, end = 20.dp, top = 14.dp)) { CreditText(c, p, 22) }
                    }
                }
            }
        }
        Bar(ProtoText.ON_THE_TV, p, Modifier.align(Alignment.BottomCenter))
        if (direction == Direction.BOW && card != null && mine(card) && me != null) {
            YourBow(card, me, p, still)
        }
        if (!still && me != null) {
            val x = (t / GLOW).coerceIn(0.0, 1.0)
            val s = if (x < 1) sin(x * PI).toFloat() else 0f
            if (s > 0.01f) Box(
                Modifier.fillMaxSize().alpha(s * 0.8f).border(14.dp, p.of(me).copy(alpha = 0.7f), RoundedCornerShape(36.dp)),
            )
        }
    }
}

/** At your own bow the phone floods with your colour; under Reduce Motion, a band of it. */
@Composable
fun YourBow(card: ProtoCard, me: Person, p: Palette, still: Boolean) {
    val fg = if (still) p.ink else Color.White
    Box(
        Modifier.fillMaxSize().background(if (still) p.canvas else p.of(me)),
        contentAlignment = Alignment.Center,
    ) {
        if (still) Box(Modifier.fillMaxWidth().height(8.dp).background(p.of(me)).align(Alignment.TopCenter))
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(32.dp)) {
            Text(ProtoText.YOURE, color = fg.copy(alpha = 0.85f), fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            Text(card.name, color = fg, fontSize = 38.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, lineHeight = 42.sp)
            Spacer(Modifier.height(8.dp))
            Text(card.detail, color = fg.copy(alpha = 0.85f), fontSize = 17.sp, textAlign = TextAlign.Center)
        }
    }
}

// MARK: - Rooms and the share card

@Composable
fun RoomsRail(room: TitledRoom, other: TitledRoom, direction: Direction, p: Palette) = Column(Modifier.fillMaxSize().padding(top = 8.dp)) {
    Text("Rooms", Modifier.padding(horizontal = 20.dp), color = p.ink, fontSize = 32.sp, fontWeight = FontWeight.Bold)
    Spacer(Modifier.height(14.dp))
    Text("Recently solved", Modifier.padding(horizontal = 20.dp), color = p.ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
    Spacer(Modifier.height(10.dp))
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        TitledCard(room, direction, p, "12 min ago")
        TitledCard(other, direction, p, "Yesterday")
    }
}

@Composable
fun TitledCard(room: TitledRoom, direction: Direction, p: Palette, age: String) {
    val title = room.roomTitle
    Column(
        Modifier.width(274.dp).clip(RoundedCornerShape(18.dp)).background(p.paper)
            .border(1.dp, Color(0x6BB49252), RoundedCornerShape(18.dp)),
    ) {
        if (direction == Direction.BOW) Row(Modifier.fillMaxWidth().height(6.dp)) { room.people.forEach { Box(Modifier.weight(1f).height(6.dp).background(p.of(it))) } }
        Row(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(11.dp)) {
            Column {
                TitlesBoard(room, p, Modifier.size(58.dp), wash = if (direction == Direction.CARDS) Wash.MOSAIC else Wash.PLAIN, letters = false)
                if (direction != Direction.BOW) Row(Modifier.width(58.dp).height(3.dp)) { room.people.forEach { Box(Modifier.weight(1f).height(3.dp).background(p.of(it))) } }
            }
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                if (direction == Direction.BOW && title != null) {
                    Text(title.first, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 2)
                    Text(room.headline, color = p.quiet, fontSize = 12.sp)
                } else {
                    Text(room.headline, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    if (direction == Direction.CURTAIN && title != null) {
                        Text(title.first, color = p.ink, fontSize = 15.sp, fontFamily = FontFamily.Serif, fontStyle = androidx.compose.ui.text.font.FontStyle.Italic, maxLines = 2)
                    }
                }
                Text("Finished $age", color = p.quiet, fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy((-4).dp)) {
                    room.people.take(4).forEach { who ->
                        Box(Modifier.size(22.dp).clip(CircleShape).background(p.of(who)).border(1.5.dp, p.paper, CircleShape), contentAlignment = Alignment.Center) {
                            Text(who.name.take(1), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        if (direction == Direction.CARDS && title != null) {
            Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp).height(1.dp).background(p.line))
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Text(title.first, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif, maxLines = 1)
                Text(title.second, color = p.quiet, fontSize = 12.sp, maxLines = 1)
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp).height(1.dp).background(p.line))
        Text("▶  ${Copy.rooms.card.replay}", Modifier.padding(12.dp).clip(CircleShape).background(p.ink.copy(alpha = 0.08f)).padding(horizontal = 10.dp, vertical = 6.dp),
            color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun ShareSurface(room: TitledRoom, direction: Direction, p: Palette) = Column(
    Modifier.fillMaxSize().background(p.cell.copy(alpha = 0.6f)), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
) {
    val title = room.roomTitle
    val muted = p.ink.copy(alpha = 0.58f)
    Column(Modifier.width(330.dp).height(495.dp).shadow(14.dp, RoundedCornerShape(10.dp)).clip(RoundedCornerShape(10.dp)).background(p.canvas).padding(24.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(12.dp).background(p.block))
            Box(Modifier.size(12.dp).background(Color(0xFFD9A43A)))
            Spacer(Modifier.width(6.dp))
            Text("Crossy", color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.weight(1f))
            Text("Dec 17, 2026", color = muted, fontSize = 8.sp)
        }
        Spacer(Modifier.height(12.dp))
        if (direction == Direction.BOW && title != null) {
            Text(title.first, color = p.ink, fontSize = 19.sp, fontFamily = FontFamily.Serif, maxLines = 1)
            Text(room.headline, color = muted, fontSize = 9.sp)
        } else {
            Text(room.headline, color = p.ink, fontSize = 18.sp, fontFamily = FontFamily.Serif)
            Text("${room.cols} × ${room.rows}", color = muted, fontSize = 9.sp)
        }
        Spacer(Modifier.height(8.dp))
        TitlesBoard(room, p, Modifier.fillMaxWidth(), wash = Wash.MOSAIC, letters = false)
        if (direction == Direction.CARDS && title != null) {
            Spacer(Modifier.height(6.dp))
            Text(title.first, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif)
            Text(title.second, color = muted, fontSize = 8.sp)
        }
        if (direction == Direction.BOW) Row(Modifier.fillMaxWidth().padding(top = 8.dp).height(3.dp)) { room.people.forEach { Box(Modifier.weight(1f).height(3.dp).background(p.of(it))) } }
        Spacer(Modifier.weight(1f))
        Row(Modifier.fillMaxWidth()) {
            listOf(clock(room.finishSeconds) to "TIME", room.letters.count { it != null }.toString() to "SQUARES", room.people.size.toString() to if (room.people.size == 1) "SOLVER" else "SOLVERS")
                .forEach { (v, l) ->
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(v, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text(l, color = muted, fontSize = 6.5.sp, letterSpacing = 0.8.sp)
                    }
                }
        }
        Spacer(Modifier.weight(1f))
        if (direction == Direction.CURTAIN && title != null) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(title.first, color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif)
                Text(title.second, color = muted, fontSize = 8.sp)
            }
        } else if (direction == Direction.BOW) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
                room.people.forEach { Text(it.name, color = p.of(it), fontSize = 9.sp, fontWeight = FontWeight.SemiBold) }
            }
        }
    }
    Spacer(Modifier.height(14.dp))
    Text("The server's portrait card, drawn at a third of its size. The room title only.", Modifier.padding(horizontal = 32.dp), color = p.quiet, fontSize = 12.sp, textAlign = TextAlign.Center)
}
