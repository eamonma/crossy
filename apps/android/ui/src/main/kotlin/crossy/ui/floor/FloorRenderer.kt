// Draws the floor in OpenGL ES 3. The puzzles are painted once, on the phone's graphics chip, and a frame is a few rows
// of numbers for each thing that is there (FloorNumbers). The scene is drawn first, and the crystal over it, which is
// given that scene to look at. Nothing here knows of a view, so the picture on the crew's page and the tests draw with
// it too. All of it is on FloorShop's thread. The twin of iOS FloorRenderer.

package crossy.ui.floor

import android.opengl.GLES30
import crossy.floor.FloorHockey
import crossy.floor.V3
import crossy.longplayer.Baked
import crossy.ui.floor.FloorKit.Name
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

internal class FloorRenderer(private val shop: FloorShop) {
    private val kit = shop.kit

    /** How many puzzles' colours the chip has room for. */
    val layers = min(FloorNumbers.LAYERS, glLimit(GLES30.GL_MAX_ARRAY_TEXTURE_LAYERS))

    private var puzzles: List<FloorPuzzle?> = emptyList()
    private var isUnpainted = false

    /** Squares of puzzles there is no room for, which come before the others. */
    private var skipped = 0
    private var squares = 0
    private var field = 0
    private var blocks = 0
    private val pictures = stack(GLES30.GL_RGBA8, FloorPicture.SIDE, KINDS)
    private var arePicturesFresh = false

    /** The backs of puzzles in the hand, once there is one. */
    private var backs: FloorBacks? = null

    /** The puzzle in the hand, square on, for the crystal to look at. */
    private var board: FloorSheet? = null
    private var scene: FloorSheet? = null

    /** What the crystal does with the sun. One point of nothing until that can be drawn. */
    private var caustic = texture(GLES30.GL_RGBA8, 1, 1)
    private var net: FloorSheet? = null
    private var meshes = 0
    private var isBare = true

    /** The sun it was last worked out for. */
    private var causticFor = V3.ZERO

    private val pages = IntArray(3).also { GLES30.glGenBuffers(3, it, 0) }
    private val rows = glName(GLES30::glGenBuffers)
    private val nothing = glName(GLES30::glGenVertexArrays)
    private val arrays = HashMap<Name, Int>()
    private val page = floats(FloorNumbers.PAGE)
    private var packed = floats(4096)
    private val layerSheet = glName(GLES30::glGenFramebuffers)

    init {
        GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
        // A new texture holds whatever was there before it.
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, caustic)
        GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, 1, 1, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, bytes(4))
    }

    // What is there

    /** The people's colours have changed. */
    fun dress() {
        isUnpainted = true
    }

    /** Every puzzle, in the plan's order, null for one with no colours yet. */
    fun lay(all: List<FloorPuzzle?>) {
        val shown = all.drop(FloorNumbers.blankBelow(all.size, layers))
        if (shown.size != puzzles.size || field == 0) {
            GLES30.glDeleteTextures(2, intArrayOf(field, blocks), 0)
            field = stack(GLES30.GL_RGBA8, FIELD, max(1, shown.size))
            blocks = stack(GLES30.GL_R8, BLOCKS, max(1, shown.size))
        }
        puzzles = shown
        skipped = all.take(all.size - shown.size).sumOf { it?.squares?.size ?: 0 }
        val high = max(1, (all.sumOf { it?.squares?.size ?: 0 } + WIDE - 1) / WIDE)
        val numbers = ByteBuffer.allocateDirect(WIDE * high * 4).order(ByteOrder.nativeOrder())
        val shorts = numbers.asShortBuffer()
        var first = 0
        for (puzzle in all) {
            if (puzzle == null) continue
            for ((i, who) in puzzle.squares.withIndex()) {
                shorts.put((first + i) * 2, who.toShort())
                shorts.put((first + i) * 2 + 1, -1)
            }
            for ((i, cell) in puzzle.order.withIndex()) shorts.put((first + cell) * 2 + 1, i.toShort())
            first += puzzle.squares.size
        }
        GLES30.glDeleteTextures(1, intArrayOf(squares), 0)
        squares = texture(GLES30.GL_RG16UI, WIDE, high, isSmooth = false)
        GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, WIDE, high, GLES30.GL_RG_INTEGER, GLES30.GL_UNSIGNED_SHORT, numbers)
        isUnpainted = true
    }

    /** An animal's picture: red, green, blue and how much of it there is, already mixed, from the top. */
    fun add(layer: Int, picture: ByteBuffer) {
        if (layer >= KINDS) return
        val side = FloorPicture.SIDE
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D_ARRAY, pictures)
        GLES30.glTexSubImage3D(GLES30.GL_TEXTURE_2D_ARRAY, 0, 0, 0, layer, side, side, 1, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, picture.duplicate().rewind())
        arePicturesFresh = true
    }

    /** A back that has been baked, by the number it is known by from now on. */
    fun keep(id: Int, baked: Baked) = backs().keep(id, baked)
    fun drop(id: Int) = backs().drop(id)
    private fun backs() = backs ?: FloorBacks(kit).also { backs = it }

    /** The back alone, as the crystal is given it to look at, to be read back (from the bottom row up). */
    fun readBack(id: Int?, light: FloatArray): ByteBuffer = backs().run {
        draw(id, light, nothing)
        read()
    }

    // A frame

    /** Draws the floor as it stands on the screen, or as a picture to be read back (from the bottom row up). */
    fun draw(now: FloorNumbers, wide: Int, high: Int, onScreen: Boolean): FloorSheet {
        val scene = scene?.takeIf { it.wide == wide && it.high == high } ?: run {
            this.scene?.close()
            this.scene = null
            FloorSheet(wide, high, GLES30.GL_RGBA8, hasDepth = true).also { this.scene = it }
        }
        val rink = kit.rink?.takeIf { kit.hasIce }
        send(now)
        paint()
        // Under an even light the glass gathers none, and that is not worked out for each step on the way there.
        if (!now.isEven) gather(now)
        // A chip that cannot draw what is on a back draws the clay it is made of.
        val back = backs?.takeIf { now.isUp && now.isOver && kit.has(Name.BACK) }
        if (back != null) back.draw(now.back, now.backLight, nothing) else if (now.isUp) drawBoard(now)

        read(0)
        scene.take()
        begin()
        bind(0, GLES30.GL_TEXTURE_2D, caustic)
        GLES30.glDepthMask(false)
        whole(Name.GROUND)
        GLES30.glEnable(GLES30.GL_BLEND)
        flat(Name.SHADE, now.shades, shadesAt)
        GLES30.glDisable(GLES30.GL_BLEND)
        GLES30.glDepthMask(true)
        // A puzzle that goes fades, and the ground is seen through it.
        if (now.fades) GLES30.glEnable(GLES30.GL_BLEND)
        slabs(now.slabs, slabsAt)
        GLES30.glDisable(GLES30.GL_BLEND)
        if (rink != null) {
            GLES30.glEnable(GLES30.GL_BLEND)
            if (now.isIced) sheet(Name.ICE)
            GLES30.glDepthMask(false)
            flat(Name.SHADE, now.onIce, onIceAt)
            GLES30.glDepthMask(true)
            GLES30.glDisable(GLES30.GL_BLEND)
        }
        solids(now)
        if (rink != null) rink(now, rink)
        GLES30.glDepthMask(false)
        GLES30.glEnable(GLES30.GL_BLEND)
        bind(0, GLES30.GL_TEXTURE_2D_ARRAY, pictures)
        flat(Name.THROWN, now.thrown, thrownAt)
        flat(Name.FIGURE, now.figures, figuresAt)
        GLES30.glDisable(GLES30.GL_BLEND)
        scene.settle()

        val isDirect = onScreen && shop.egl.isSmooth
        if (isDirect) {
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
            GLES30.glViewport(0, 0, wide, high)
        } else {
            scene.take()
        }
        begin()
        GLES30.glDepthMask(false)
        bind(0, GLES30.GL_TEXTURE_2D, scene.picture)
        whole(Name.COPY)
        bind(1, GLES30.GL_TEXTURE_2D, back?.picture ?: board?.picture ?: scene.picture)
        val iced = rink?.takeIf { now.isIced }
        if (iced != null) {
            // What is under the ice is not seen, and what stands before the glass is.
            GLES30.glDepthMask(true)
            GLES30.glColorMask(false, false, false, false)
            sheet(Name.LID)
            GLES30.glColorMask(true, true, true, true)
        }
        crystal()
        if (now.isUp && now.isOver) plate()
        if (iced != null) {
            read(2)
            bind(0, GLES30.GL_TEXTURE_2D, caustic)
            rink(now, iced)
            GLES30.glDepthMask(false)
        }
        // Whoever stands before the crystal, or on it, is not behind the glass.
        GLES30.glEnable(GLES30.GL_BLEND)
        bind(0, GLES30.GL_TEXTURE_2D_ARRAY, pictures)
        flat(Name.FIGURE, now.inFront, inFrontAt)
        if (iced != null && now.isVeiled) {
            GLES30.glDisable(GLES30.GL_DEPTH_TEST)
            whole(Name.VEIL)
            GLES30.glEnable(GLES30.GL_DEPTH_TEST)
        }
        GLES30.glDisable(GLES30.GL_BLEND)
        GLES30.glDepthMask(true)
        if (isDirect) GLES30.glInvalidateFramebuffer(GLES30.GL_FRAMEBUFFER, 1, intArrayOf(GLES30.GL_DEPTH), 0) else scene.settle(onScreen)
        val error = GLES30.glGetError()
        if (error != GLES30.GL_NO_ERROR) throw FloorWrong("GL 0x${Integer.toHexString(error)}")
        return scene
    }

    private fun begin() {
        GLES30.glDisable(GLES30.GL_DITHER)
        GLES30.glFrontFace(GLES30.GL_CCW)
        GLES30.glDisable(GLES30.GL_CULL_FACE)
        GLES30.glEnable(GLES30.GL_DEPTH_TEST)
        GLES30.glDepthFunc(GLES30.GL_LESS)
        GLES30.glDepthMask(true)
        GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA)
        GLES30.glClearColor(0f, 0f, 0f, 0f)
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)
    }
    private fun bind(unit: Int, kind: Int, id: Int) {
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit)
        GLES30.glBindTexture(kind, id)
    }

    // The numbers, sent

    private var shadesAt = 0
    private var slabsAt = 0
    private var heldAt = 0
    private var solidsAt = 0
    private var thrownAt = 0
    private var figuresAt = 0
    private var inFrontAt = 0
    private var rinkAt = 0
    private var onIceAt = 0

    private fun send(now: FloorNumbers) {
        fun page(which: Int, numbers: FloatArray) {
            page.rewind()
            page.put(numbers).rewind()
            GLES30.glBindBuffer(GLES30.GL_UNIFORM_BUFFER, pages[which])
            GLES30.glBufferData(GLES30.GL_UNIFORM_BUFFER, numbers.size * 4, page, GLES30.GL_DYNAMIC_DRAW)
        }
        page(0, now.page)
        if (now.isUp) page(1, now.board)
        if (now.isIced) {
            // The same once more for what is drawn over the glass: of the wall no more than stands over the ice.
            page.put(FloorNumbers.LOW, FloorHockey.ICE)
            GLES30.glBindBuffer(GLES30.GL_UNIFORM_BUFFER, pages[2])
            GLES30.glBufferData(GLES30.GL_UNIFORM_BUFFER, now.page.size * 4, page.rewind(), GLES30.GL_DYNAMIC_DRAW)
        }
        val parts = arrayOf(now.shades, now.slabs, now.held, now.solids, now.thrown, now.figures, now.inFront, now.rink, now.onIce)
        val all = parts.sumOf { it.count * it.wide }
        if (packed.capacity() < all) packed = floats(all + 4096)
        packed.clear()
        val at = IntArray(parts.size) { i ->
            (packed.position() * 4).also { packed.put(parts[i].numbers, 0, parts[i].count * parts[i].wide) }
        }
        shadesAt = at[0]
        slabsAt = at[1]
        heldAt = at[2]
        solidsAt = at[3]
        thrownAt = at[4]
        figuresAt = at[5]
        inFrontAt = at[6]
        rinkAt = at[7]
        onIceAt = at[8]
        packed.flip()
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, rows)
        // The old ones are let go of whole, since the chip may still be reading them.
        GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, all * 4, packed, GLES30.GL_STREAM_DRAW)
        read(0)
    }

    /** Which of the two pages the shaders read. */
    private fun read(which: Int) = GLES30.glBindBufferBase(GLES30.GL_UNIFORM_BUFFER, 0, pages[which])

    // Drawing one kind of thing

    private fun whole(name: Name) {
        GLES30.glUseProgram(kit.program(name).id)
        GLES30.glBindVertexArray(nothing)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
    }

    /** The corners of a shape, if there is one, and a row for each time it is drawn. */
    private fun aim(name: Name, solid: FloorSolid?, wide: Int, at: Int) {
        GLES30.glUseProgram(kit.program(name).id)
        GLES30.glBindVertexArray(arrays.getOrPut(name) { glName(GLES30::glGenVertexArrays) })
        if (solid != null) {
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, solid.corners)
            for ((place, size, from) in CORNER) {
                GLES30.glEnableVertexAttribArray(place)
                GLES30.glVertexAttribPointer(place, size, GLES30.GL_FLOAT, false, 7 * 4, from)
            }
        }
        if (wide == 0) return
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, rows)
        for (i in 0 until wide / 4) {
            GLES30.glEnableVertexAttribArray(3 + i)
            GLES30.glVertexAttribPointer(3 + i, 4, GLES30.GL_FLOAT, false, wide * 4, at + i * 16)
            GLES30.glVertexAttribDivisor(3 + i, 1)
        }
    }
    private fun flat(name: Name, part: FloorPart, at: Int) {
        if (part.count == 0) return
        aim(name, null, part.wide, at)
        GLES30.glDrawArraysInstanced(GLES30.GL_TRIANGLE_STRIP, 0, 4, part.count)
    }
    private fun slabs(part: FloorPart, at: Int) {
        if (part.count == 0 || field == 0) return
        aim(Name.SLAB, kit.slab, part.wide, at)
        bind(1, GLES30.GL_TEXTURE_2D_ARRAY, field)
        bind(2, GLES30.GL_TEXTURE_2D_ARRAY, blocks)
        bind(3, GLES30.GL_TEXTURE_2D_ARRAY, pictures)
        bind(4, GLES30.GL_TEXTURE_2D, squares)
        GLES30.glEnable(GLES30.GL_CULL_FACE)
        GLES30.glDrawArraysInstanced(GLES30.GL_TRIANGLES, 0, kit.slab.count, part.count)
        GLES30.glDisable(GLES30.GL_CULL_FACE)
    }
    private fun solids(now: FloorNumbers) {
        val row = now.solids.wide * 4
        val bell = 1 + now.chairs
        val bells = if (now.hasBell) 1 else 0
        for ((solid, from, count) in listOf(
            Triple(kit.table, 0, 1), Triple(kit.chair, 1, now.chairs), Triple(kit.foot, bell, bells), Triple(kit.dome, bell + 1, bells),
            Triple(kit.button, bell + 2, bells),
        )) {
            if (count == 0) continue
            aim(Name.SOLID, solid, now.solids.wide, solidsAt + from * row)
            GLES30.glDrawArraysInstanced(GLES30.GL_TRIANGLES, 0, solid.count, count)
        }
    }

    /** The ice, or what is only in the way in its place. */
    private fun sheet(name: Name) {
        GLES30.glUseProgram(kit.program(name).id)
        GLES30.glBindVertexArray(nothing)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4)
    }

    /** The wall, its posts and the two mallets, as much of them as there is. */
    private fun rink(now: FloorNumbers, rink: FloorKit.Rink) {
        val row = now.rink.wide * 4
        val walls = if (now.hasWall) 1 else 0
        fun solid(solid: FloorSolid, from: Int, count: Int) {
            aim(Name.SOLID, solid, now.rink.wide, rinkAt + from * row)
            GLES30.glDrawArraysInstanced(GLES30.GL_TRIANGLES, 0, solid.count, count)
        }
        var from = walls
        if (now.posts > 0) solid(rink.post, from, now.posts)
        from += now.posts
        if (now.hasFar) solid(if (now.isFlat) rink.flat else rink.mallet, from++, 1)
        if (now.hasNear) solid(rink.mallet, from, 1)
        if (!now.hasWall) return
        val high = kit.program(Name.WALL).let { program -> program.at("uHigh") }
        fun wall(solid: FloorSolid, heights: FloatArray) {
            aim(Name.WALL, solid, now.rink.wide, rinkAt)
            GLES30.glUniform4fv(high, heights.size / 4, heights, 0)
            GLES30.glDrawArraysInstanced(GLES30.GL_TRIANGLES, 0, solid.count, 1)
        }
        wall(rink.wall, now.high)
        if (now.hasGaps) wall(rink.gaps, now.gaps)
    }
    private fun crystal() {
        GLES30.glEnable(GLES30.GL_CULL_FACE)
        val fine = kit.crystal.fine
        for ((name, from, to) in listOf(
            Triple(Name.GEM, 0, fine.first), Triple(Name.GEM, fine.last + 1, kit.crystal.count),
            Triple(if (kit.has(Name.EDGE)) Name.EDGE else Name.GEM, fine.first, fine.last + 1),
        )) {
            if (to <= from) continue
            aim(name, kit.crystal, 0, 0)
            GLES30.glDrawArrays(GLES30.GL_TRIANGLES, from, to - from)
        }
        GLES30.glDisable(GLES30.GL_CULL_FACE)
    }

    /** The back of what the crystal holds, over all of it: it is the nearest thing to whoever has turned it. What the screen
     *  itself lets through stays none. */
    private fun plate() {
        GLES30.glEnable(GLES30.GL_CULL_FACE)
        GLES30.glEnable(GLES30.GL_BLEND)
        GLES30.glBlendFuncSeparate(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA, GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA)
        aim(Name.GEM, kit.plate, 0, 0)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, kit.plate.count)
        GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA)
        GLES30.glDisable(GLES30.GL_BLEND)
        GLES30.glDisable(GLES30.GL_CULL_FACE)
    }

    /** The puzzle in the hand by itself, square on and evenly lit, for the crystal to look at. */
    private fun drawBoard(now: FloorNumbers) {
        val board = board ?: FloorSheet(BOARD, BOARD, GLES30.GL_RGBA8, hasDepth = true).also { board = it }
        read(1)
        board.take()
        begin()
        bind(0, GLES30.GL_TEXTURE_2D, caustic)
        slabs(now.held, heldAt)
        board.settle()
    }

    // Made once, or again when something has changed

    /** The puzzles in their people's colours, all of them again when those change. */
    private fun paint() {
        if (isUnpainted && field != 0) {
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, layerSheet)
            GLES30.glDisable(GLES30.GL_DEPTH_TEST)
            GLES30.glDisable(GLES30.GL_CULL_FACE)
            GLES30.glDisable(GLES30.GL_BLEND)
            GLES30.glBindVertexArray(nothing)
            bind(0, GLES30.GL_TEXTURE_2D, squares)
            for ((name, stack, side) in listOf(Triple(Name.FIELD, field, FIELD), Triple(Name.BLOCKS, blocks, BLOCKS))) {
                val program = kit.program(name)
                val row = program.at("uRow")
                GLES30.glUseProgram(program.id)
                GLES30.glUniform1f(program.at("uSide"), side.toFloat())
                GLES30.glViewport(0, 0, side, side)
                var first = skipped
                for ((i, puzzle) in puzzles.withIndex()) {
                    if (puzzle == null) continue
                    GLES30.glFramebufferTextureLayer(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, stack, 0, i)
                    GLES30.glUniform4i(row, first, puzzle.stone.cols, puzzle.stone.rows, 0)
                    GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
                    first += puzzle.squares.size
                }
                GLES30.glBindTexture(GLES30.GL_TEXTURE_2D_ARRAY, stack)
                GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D_ARRAY)
                bind(0, GLES30.GL_TEXTURE_2D, squares)
            }
            isUnpainted = false
        }
        if (arePicturesFresh) {
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D_ARRAY, pictures)
            GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D_ARRAY)
            arePicturesFresh = false
        }
    }

    /** The light the crystal gathers, worked out again when the sun has moved. It is by far the dearest thing here while
     *  the phone is tipped, and by night, when there is only a moon, it is seen least. */
    private fun gather(now: FloorNumbers) {
        if (!kit.gathers || (!isBare && (now.sun - causticFor).long < if (now.isDark) 0.02f else 0.005f)) return
        causticFor = now.sun
        val format = if (isBright) GLES30.GL_RGBA16F else GLES30.GL_RGBA8
        val net = net ?: FloorSheet(CAUSTIC, CAUSTIC, format, hasDepth = false).also { net = it }
        if (isBare) {
            GLES30.glDeleteTextures(1, intArrayOf(caustic), 0)
            caustic = texture(format, CAUSTIC, CAUSTIC)
            isBare = false
        }
        net.take()
        begin()
        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        GLES30.glEnable(GLES30.GL_BLEND)
        GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE)
        fun lit(name: Name) = kit.program(name).also {
            GLES30.glUseProgram(it.id)
            GLES30.glUniform4f(it.at("uSun"), now.sun.x, now.sun.y, now.sun.z, 0f)
        }
        lit(Name.KEPT)
        whole(Name.KEPT)
        // More light than there is comes together in places, which eight bits of each colour cannot hold.
        if (isBright) {
            GLES30.glUniform2i(lit(Name.CAUSTIC).at("uCount"), MESHES, CAUSTIC)
            GLES30.glBindVertexArray(nothing)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, mesh())
            GLES30.glDrawElementsInstanced(GLES30.GL_TRIANGLES, MESHES * MESHES * 6, GLES30.GL_UNSIGNED_INT, 0, 3)
        }
        GLES30.glDisable(GLES30.GL_BLEND)
        net.settle()
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, layerSheet)
        GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, caustic, 0)
        GLES30.glViewport(0, 0, CAUSTIC, CAUSTIC)
        bind(0, GLES30.GL_TEXTURE_2D, net.picture)
        whole(Name.SOFT)
        GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, 0, 0)
    }

    /** The chip can draw into numbers past one. */
    private val isBright: Boolean =
        glHas("GL_EXT_color_buffer_half_float") || glHas("GL_EXT_color_buffer_float") || glLimit(GLES30.GL_MAJOR_VERSION) * 10 + glLimit(GLES30.GL_MINOR_VERSION) >= 32

    private fun mesh(): Int {
        if (meshes != 0) return meshes
        val corners = ByteBuffer.allocateDirect(MESHES * MESHES * 6 * 4).order(ByteOrder.nativeOrder())
        val down = MESHES + 1
        for (y in 0 until MESHES) for (x in 0 until MESHES) {
            val a = y * down + x
            for (corner in intArrayOf(a, a + 1, a + down, a + 1, a + down + 1, a + down)) corners.putInt(corner)
        }
        corners.rewind()
        meshes = glName(GLES30::glGenBuffers)
        GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, meshes)
        GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, corners.capacity(), corners, GLES30.GL_STATIC_DRAW)
        return meshes
    }

    /** Lets go of what is as large as the screen. It is made again with the next frame. */
    fun rest() {
        scene?.close()
        scene = null
    }
    fun close() {
        rest()
        board?.close()
        net?.close()
        backs?.close()
        GLES30.glDeleteTextures(5, intArrayOf(squares, field, blocks, pictures, caustic), 0)
        GLES30.glDeleteBuffers(5, pages + intArrayOf(rows, meshes), 0)
        GLES30.glDeleteFramebuffers(1, intArrayOf(layerSheet), 0)
        val all = arrays.values.toIntArray() + nothing
        GLES30.glDeleteVertexArrays(all.size, all, 0)
    }

    private companion object {
        const val KINDS = 28
        const val WIDE = 1024
        const val FIELD = 48
        const val BLOCKS = 64
        const val BOARD = 768

        /** The picture of the crystal's light, and the meshes along a side of the net it is made of. */
        const val CAUSTIC = 320
        const val MESHES = 160

        /** Where a corner's numbers go: the shader's place, how many, and from which byte. */
        val CORNER = listOf(Triple(0, 3, 0), Triple(1, 3, 12), Triple(2, 1, 24))
    }
}
