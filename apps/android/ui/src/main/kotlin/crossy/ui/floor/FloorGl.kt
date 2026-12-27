// The few things OpenGL ES asks for by hand: a context to draw with and the screen to draw on (EGL), a compiled
// program, a shape in the chip's memory, and somewhere to draw with smooth edges. Each belongs to the one thread that
// has the context.

package crossy.ui.floor

import android.opengl.EGL14
import android.opengl.EGL15
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.min

/** What a floor is drawn with could not be made, and why. */
internal class FloorWrong(why: String) : Exception(why)

internal class FloorEgl {
    enum class Swapped { SEEN, SURFACE_GONE, CONTEXT_LOST }

    private val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    private val config: EGLConfig
    private val context: EGLContext

    /** One point nobody sees, so that there is always something to be current on. */
    private val nowhere: EGLSurface
    private var window: EGLSurface? = null

    /** The screen itself smooths edges, four samples to a point, and nothing has to be copied to it. */
    val isSmooth: Boolean

    init {
        if (display == EGL14.EGL_NO_DISPLAY || !EGL14.eglInitialize(display, IntArray(2), 0, IntArray(2), 1)) wrong("no display")
        val smooth = choose(samples = 4)
        config = smooth ?: choose(samples = 0) ?: wrong("no config")
        isSmooth = smooth != null
        context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0)
        if (context == EGL14.EGL_NO_CONTEXT) wrong("no context")
        nowhere = EGL14.eglCreatePbufferSurface(display, config, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
        if (!EGL14.eglMakeCurrent(display, nowhere, nowhere, context)) wrong("not current")
    }
    private fun wrong(what: String): Nothing = throw FloorWrong("EGL: $what, 0x${Integer.toHexString(EGL14.eglGetError())}")

    private fun choose(samples: Int): EGLConfig? {
        val wants = intArrayOf(
            EGL14.EGL_RENDERABLE_TYPE, EGL15.EGL_OPENGL_ES3_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT,
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_DEPTH_SIZE, 24,
            EGL14.EGL_SAMPLE_BUFFERS, if (samples > 0) 1 else 0, EGL14.EGL_SAMPLES, samples, EGL14.EGL_NONE,
        )
        val found = arrayOfNulls<EGLConfig>(1)
        val count = IntArray(1)
        val isFound = EGL14.eglChooseConfig(display, wants, 0, found, 0, 1, count, 0)
        return found[0].takeIf { isFound && count[0] > 0 }
    }

    /** Draw on this from now on, or on nothing. False when it cannot be drawn on. */
    fun aim(surface: Surface?): Boolean {
        EGL14.eglMakeCurrent(display, nowhere, nowhere, context)
        window?.let { EGL14.eglDestroySurface(display, it) }
        window = null
        if (surface == null || !surface.isValid) return surface == null
        val made = runCatching { EGL14.eglCreateWindowSurface(display, config, surface, intArrayOf(EGL14.EGL_NONE), 0) }.getOrNull()
        if (made == null || made == EGL14.EGL_NO_SURFACE) return false
        if (!EGL14.eglMakeCurrent(display, made, made, context)) {
            EGL14.eglMakeCurrent(display, nowhere, nowhere, context)
            EGL14.eglDestroySurface(display, made)
            return false
        }
        window = made
        return true
    }
    val size: Pair<Int, Int>
        get() {
            val out = IntArray(2)
            EGL14.eglQuerySurface(display, window ?: return 0 to 0, EGL14.EGL_WIDTH, out, 0)
            EGL14.eglQuerySurface(display, window, EGL14.EGL_HEIGHT, out, 1)
            return out[0] to out[1]
        }

    /** What was drawn goes to the screen. */
    fun swap(): Swapped {
        if (EGL14.eglSwapBuffers(display, window ?: return Swapped.SURFACE_GONE)) return Swapped.SEEN
        return if (EGL14.eglGetError() == EGL14.EGL_CONTEXT_LOST) Swapped.CONTEXT_LOST else Swapped.SURFACE_GONE
    }

    fun close() {
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        window?.let { EGL14.eglDestroySurface(display, it) }
        window = null
        EGL14.eglDestroySurface(display, nowhere)
        EGL14.eglDestroyContext(display, context)
        EGL14.eglReleaseThread()
        // The display is the whole app's, and is not ended here.
    }
}

/** A compiled program, and where its own numbers go. */
internal class FloorProgram(source: FloorShaders.Source, samplers: List<String>) {
    val id: Int = GLES30.glCreateProgram()

    init {
        val halves = listOf(GLES30.GL_VERTEX_SHADER to source.vertex, GLES30.GL_FRAGMENT_SHADER to source.fragment).map { (kind, text) ->
            val shader = GLES30.glCreateShader(kind)
            GLES30.glShaderSource(shader, text)
            GLES30.glCompileShader(shader)
            if (asked(shader, GLES30.GL_COMPILE_STATUS, GLES30::glGetShaderiv) == 0) {
                val why = GLES30.glGetShaderInfoLog(shader)
                GLES30.glDeleteShader(shader)
                throw FloorWrong("${if (kind == GLES30.GL_VERTEX_SHADER) "vertex" else "fragment"}: $why")
            }
            shader.also { GLES30.glAttachShader(id, it) }
        }
        GLES30.glLinkProgram(id)
        halves.forEach(GLES30::glDeleteShader)
        if (asked(id, GLES30.GL_LINK_STATUS, GLES30::glGetProgramiv) == 0) {
            val why = GLES30.glGetProgramInfoLog(id)
            GLES30.glDeleteProgram(id)
            throw FloorWrong("link: $why")
        }
        val page = GLES30.glGetUniformBlockIndex(id, "Page")
        if (page != GLES30.GL_INVALID_INDEX) GLES30.glUniformBlockBinding(id, page, 0)
        GLES30.glUseProgram(id)
        for ((unit, name) in samplers.withIndex()) GLES30.glUniform1i(at(name), unit)
    }
    fun at(name: String): Int = GLES30.glGetUniformLocation(id, name)

    private fun asked(of: Int, what: Int, ask: (Int, Int, IntArray, Int) -> Unit) = IntArray(1).also { ask(of, what, it, 0) }[0]
}

internal fun glName(make: (Int, IntArray, Int) -> Unit): Int = IntArray(1).also { make(1, it, 0) }[0]
internal fun glLimit(name: Int): Int = IntArray(1).also { GLES30.glGetIntegerv(name, it, 0) }[0]
internal fun glHas(extension: String): Boolean = extension in GLES30.glGetString(GLES30.GL_EXTENSIONS).orEmpty().split(' ')
internal fun floats(count: Int): FloatBuffer = ByteBuffer.allocateDirect(count * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
internal fun bytes(count: Int): ByteBuffer = ByteBuffer.allocateDirect(count).order(ByteOrder.nativeOrder())

/** A flat picture nothing is in yet. */
internal fun texture(format: Int, wide: Int, high: Int, levels: Int = 1, isSmooth: Boolean = true): Int {
    val id = glName(GLES30::glGenTextures)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, id)
    GLES30.glTexStorage2D(GLES30.GL_TEXTURE_2D, levels, format, wide, high)
    dress(GLES30.GL_TEXTURE_2D, levels > 1, isSmooth)
    return id
}

/** A stack of square ones, each with smaller ones of itself. */
internal fun stack(format: Int, side: Int, layers: Int): Int {
    val id = glName(GLES30::glGenTextures)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D_ARRAY, id)
    GLES30.glTexStorage3D(GLES30.GL_TEXTURE_2D_ARRAY, levels(side), format, side, side, layers)
    dress(GLES30.GL_TEXTURE_2D_ARRAY, hasLevels = true, isSmooth = true)
    return id
}
internal fun levels(side: Int): Int = 32 - Integer.numberOfLeadingZeros(side)

private fun dress(kind: Int, hasLevels: Boolean, isSmooth: Boolean) {
    val near = if (isSmooth) GLES30.GL_LINEAR else GLES30.GL_NEAREST
    GLES30.glTexParameteri(kind, GLES30.GL_TEXTURE_MIN_FILTER, if (hasLevels) GLES30.GL_LINEAR_MIPMAP_LINEAR else near)
    GLES30.glTexParameteri(kind, GLES30.GL_TEXTURE_MAG_FILTER, near)
    GLES30.glTexParameteri(kind, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
    GLES30.glTexParameteri(kind, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
}

/** Somewhere to draw with several samples to a point, and the picture that comes of it. */
internal class FloorSheet(val wide: Int, val high: Int, format: Int, hasDepth: Boolean, samples: Int = 4) {
    /** What was drawn, once it is [settle]d. */
    val picture = texture(format, wide, high)
    private val one = glName(GLES30::glGenFramebuffers)
    private val many = glName(GLES30::glGenFramebuffers)
    private val kept = ArrayList<Int>()
    private val loose = if (hasDepth) intArrayOf(GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_DEPTH_ATTACHMENT) else intArrayOf(GLES30.GL_COLOR_ATTACHMENT0)

    init {
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, one)
        GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, picture, 0)
        check("one")
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, many)
        val most = min(samples, IntArray(1).also { GLES30.glGetInternalformativ(GLES30.GL_RENDERBUFFER, format, GLES30.GL_SAMPLES, 1, it, 0) }[0])
        keep(format, GLES30.GL_COLOR_ATTACHMENT0, most)
        if (hasDepth) keep(GLES30.GL_DEPTH_COMPONENT24, GLES30.GL_DEPTH_ATTACHMENT, most)
        check("many")
    }
    private fun keep(format: Int, where: Int, samples: Int) {
        val id = glName(GLES30::glGenRenderbuffers)
        GLES30.glBindRenderbuffer(GLES30.GL_RENDERBUFFER, id)
        GLES30.glRenderbufferStorageMultisample(GLES30.GL_RENDERBUFFER, samples, format, wide, high)
        GLES30.glFramebufferRenderbuffer(GLES30.GL_FRAMEBUFFER, where, GLES30.GL_RENDERBUFFER, id)
        kept += id
    }
    private fun check(which: String) {
        val now = GLES30.glCheckFramebufferStatus(GLES30.GL_FRAMEBUFFER)
        if (now != GLES30.GL_FRAMEBUFFER_COMPLETE) throw FloorWrong("sheet $wide by $high, $which: 0x${Integer.toHexString(now)}")
    }

    /** Draw here from now on, over whatever was. */
    fun take() {
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, many)
        GLES30.glViewport(0, 0, wide, high)
        // Said first, so that a chip that draws a tile at a time reads none of the last frame back.
        GLES30.glInvalidateFramebuffer(GLES30.GL_FRAMEBUFFER, loose.size, loose, 0)
    }

    /** The samples come together: into [picture], or into the screen. Neither they nor the depth are kept. */
    fun settle(onScreen: Boolean = false) {
        GLES30.glBindFramebuffer(GLES30.GL_READ_FRAMEBUFFER, many)
        GLES30.glBindFramebuffer(GLES30.GL_DRAW_FRAMEBUFFER, if (onScreen) 0 else one)
        GLES30.glBlitFramebuffer(0, 0, wide, high, 0, 0, wide, high, GLES30.GL_COLOR_BUFFER_BIT, GLES30.GL_NEAREST)
        GLES30.glInvalidateFramebuffer(GLES30.GL_READ_FRAMEBUFFER, loose.size, loose, 0)
    }

    /** What is in [picture], from the bottom row up. */
    fun read(): ByteBuffer = bytes(wide * high * 4).also {
        GLES30.glBindFramebuffer(GLES30.GL_READ_FRAMEBUFFER, one)
        GLES30.glReadPixels(0, 0, wide, high, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, it)
    }

    fun close() {
        GLES30.glDeleteFramebuffers(2, intArrayOf(one, many), 0)
        GLES30.glDeleteRenderbuffers(kept.size, kept.toIntArray(), 0)
        GLES30.glDeleteTextures(1, intArrayOf(picture), 0)
    }
}
