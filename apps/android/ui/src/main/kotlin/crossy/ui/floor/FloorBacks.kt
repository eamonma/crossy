// The backs of puzzles on the graphics chip, and the one in the hand put where the crystal looks at it, lit as the hand
// has turned it. On FloorShop's thread. Which are kept is FloorShelf's to say.

package crossy.ui.floor

import android.opengl.GLES30
import crossy.longplayer.Baked
import crossy.ui.floor.FloorKit.Name
import java.nio.ByteBuffer

internal class FloorBacks(private val kit: FloorKit) {
    /** Its two pictures, and its pin. */
    private class Kept(val shape: Int, val coat: Int, val pin: FloatArray?)

    private val kept = HashMap<Int, Kept>()

    /** What the crystal is given to look at, with smaller ones of itself, since its letters are fine. */
    val picture = texture(GLES30.GL_RGBA8, SIDE, SIDE, SIZES)
    private val sheet = glName(GLES30::glGenFramebuffers)

    /** The clay alone, for a back that is not there yet. */
    private val nothing = texture(GLES30.GL_RGBA8, 1, 1)

    init {
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, sheet)
        GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, picture, 0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, nothing)
        GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, 1, 1, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, bytes(4))
    }

    fun keep(id: Int, baked: Baked) {
        fun put(picture: ByteArray) = texture(GLES30.GL_RGBA8, baked.wide, baked.tall).also {
            GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, baked.wide, baked.tall, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, ByteBuffer.wrap(picture))
        }
        kept[id] = Kept(put(baked.shape), put(baked.coat), baked.pin)
    }
    fun drop(id: Int) {
        val one = kept.remove(id) ?: return
        GLES30.glDeleteTextures(2, intArrayOf(one.shape, one.coat), 0)
    }

    /** [id]: which back it is, null while that is the clay alone. [light]: FloorBackLight's numbers. */
    fun draw(id: Int?, light: FloatArray, vertices: Int) {
        val one = kept[id]
        val program = kit.program(Name.BACK)
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, sheet)
        GLES30.glViewport(0, 0, SIDE, SIDE)
        GLES30.glClearColor(0f, 0f, 0f, 0f)
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
        GLES30.glDisable(GLES30.GL_BLEND)
        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        GLES30.glUseProgram(program.id)
        GLES30.glUniform4fv(program.at("uBack"), light.size / 4, light, 0)
        val pin = one?.pin
        GLES30.glUniform3f(program.at("uPin"), pin?.get(0) ?: 0f, pin?.get(1) ?: 0f, pin?.get(2) ?: 0f)
        for ((unit, texture) in intArrayOf(one?.shape ?: nothing, one?.coat ?: nothing).withIndex()) {
            GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
        }
        GLES30.glBindVertexArray(vertices)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, picture)
        GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D)
    }

    /** What is in [picture], from the bottom row up. */
    fun read(): ByteBuffer = bytes(SIDE * SIDE * 4).also {
        GLES30.glBindFramebuffer(GLES30.GL_READ_FRAMEBUFFER, sheet)
        GLES30.glReadPixels(0, 0, SIDE, SIDE, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, it)
    }

    fun close() {
        for (id in kept.keys.toList()) drop(id)
        GLES30.glDeleteFramebuffers(1, intArrayOf(sheet), 0)
        GLES30.glDeleteTextures(2, intArrayOf(picture, nothing), 0)
    }

    companion object {
        const val SIDE = 1024
        private const val SIZES = 4
    }
}
