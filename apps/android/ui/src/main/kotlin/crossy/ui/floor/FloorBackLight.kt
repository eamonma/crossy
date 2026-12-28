// The light on the back of a puzzle in the hand (design/crews/LONG-PLAYER.md, "The light"). It is given the two pictures
// that were baked of it, and where the lights are as the puzzle itself has them: turned, its light turns, and that is what
// makes it a thing. The same arithmetic as apps/web/src/crews/floor/back/shader.ts and undersides.ts, line for line.

package crossy.ui.floor

import crossy.floor.FloorCamera
import crossy.floor.Quat
import crossy.floor.V2
import crossy.floor.V3
import crossy.longplayer.Numbers
import kotlin.math.max

internal object FloorBackLight {
    /** Ten rows of four, in the order the shader names them. */
    const val NUMBERS = 40

    /** How much of its picture the longer side of a puzzle takes: nearly all, and room for a smooth edge. */
    const val SHARE = 0.98f

    /** [turn]: how the crystal has the puzzle. [size]: its back's sides, whatever they are measured in. [there]: how far its back has come up on the clay. */
    fun fill(to: FloatArray, turn: Quat, isDark: Boolean, size: V2, there: Float) {
        // The puzzle's own right, up and out, as whoever looks at its back has them.
        val right = turn.act(V3(-1f, 0f, 0f))
        val up = turn.act(V3(0f, 1f, 0f))
        val out = turn.act(V3(0f, 0f, -1f))
        var at = 0
        fun put(x: Float, y: Float, z: Float, w: Float = 0f) {
            to[at++] = x
            to[at++] = y
            to[at++] = z
            to[at++] = w
        }
        fun asIt(v: V3) = put(right.dot(v), up.dot(v), out.dot(v))
        fun asReader(v: List<Double>) = V3(v[0].toFloat(), v[1].toFloat(), v[2].toFloat()).unit
            .let { FloorCamera.RIGHT * it.x + FloorCamera.UP * it.y + FloorCamera.NEAR * it.z }
        fun plain(v: List<Double>, w: Float = 0f) = put(v[0].toFloat(), v[1].toFloat(), v[2].toFloat(), w)
        val light = Numbers.light
        val lit = if (isDark) light.night else light.day
        asIt(asReader(light.sun))
        asIt(asReader(light.key))
        asIt(asReader(light.bar))
        asIt(FloorCamera.NEAR)
        asIt(V3(0f, 0f, 1f))
        plain(lit.sun, if (isDark) 1f else 0f)
        plain(lit.sky)
        plain(lit.earth)
        val clay = Numbers.colours(isDark).clay
        put(clay[0] / 255f, clay[1] / 255f, clay[2] / 255f, there)
        val longer = max(size.x, size.y)
        put(size.x / longer, size.y / longer, size.x / longer * SHARE, size.y / longer * SHARE)
    }

    const val VERTEX = """
uniform vec4 uBack[10]; out vec2 vU;
void main() { vec2 c = corner(gl_VertexID); vU = c * .5 + .5; gl_Position = vec4(c * uBack[9].zw, 0., 1.); }
"""
    val FRAGMENT = """
in vec2 vU; out vec4 colour;
uniform sampler2D uShape; uniform sampler2D uCoat;
uniform vec4 uBack[10]; uniform vec3 uPin;
#define SUN uBack[0].xyz
#define KEY uBack[1].xyz
#define BAR uBack[2].xyz
#define VIEW uBack[3].xyz
#define UP uBack[4].xyz
#define SUNLIGHT uBack[5].xyz
#define BY_NIGHT uBack[5].w
#define SKY uBack[6].xyz
#define EARTH uBack[7].xyz
#define CLAY uBack[8].xyz
#define THERE uBack[8].w    // the clay alone until what was baked is there
#define SIZE uBack[9].xy    // its sides, the longer 1
// Where in what was baked a point is, from the middle.
vec2 on(vec2 p) { return vec2(.5) + p / SIZE * vec2(1., -1.); }
float highAt(vec2 u) { return (texture(uShape, u).b * 255. / float(${Numbers.baked.high.times}) - float(${Numbers.baked.high.under})) * .001 * THERE; }
vec3 rooted(vec3 c) { c = max(c, 0.); return sqrt(c / (1. + max(max(c.r, max(c.g, c.b)) - .92, 0.) * .75)); }
vec3 round_(vec3 r) {
  vec3 c = mix(EARTH * .7, SKY * 1.25, smoothstep(.1, .9, .5 + .5 * dot(r, UP)));
  return c + SKY * 1.6 * smoothstep(.55, .95, dot(r, BAR));
}
// What of its own hills stands between a point and the sun.
float sunlit(vec2 p, float h) {
  float s = 1.; vec2 way = SUN.xy / max(SUN.z, .12);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  for (int i = 0; i < 16; i++) {
    float k = (float(i) + .35 + j) / 16.; k = k * k * .05 + .0006;
    s = min(s, 1. - smoothstep(-.0004 - k * .10, .0009 + k * .05, highAt(on(p + way * k)) - (h + k)));
  }
  return s;
}
void main() {
  vec2 p = (vU - .5) * SIZE, u = on(p);
  vec4 shape = texture(uShape, u) * 255., coat = texture(uCoat, u);
  vec2 lean = (shape.rg - 128.) / float(${Numbers.baked.facing}) * THERE;
  vec3 n = vec3(lean, sqrt(max(0., 1. - dot(lean, lean))));
  float open = mix(1., min(shape.a / float(${Numbers.baked.open.times}), 1.15), THERE);
  vec3 c = mix(CLAY, coat.rgb, THERE); float sheen = mix(float(${Numbers.sheen.clay}), coat.a, THERE);
  float gloss = min(1., sheen * 2.), wheel = max(0., sheen * 2. - 1.);
  float px = fwidth(p.x);
  float metal = uPin.z > 0. ? (1. - smoothstep(uPin.z - px, uPin.z + px, length(p - vec2(uPin.x, -uPin.y)))) * THERE : 0.;
  float shone = sunlit(p, highAt(u));
  vec3 a = c * c, sun = SUNLIGHT * shone;
  // The lights are near enough that they are not the same from one side of it to the other.
  vec3 v = normalize(VIEW - vec3(p * .42, 0.)), r = reflect(-v, n), h = normalize(SUN + v);
  float nh = max(dot(n, h), 0.), nl = dot(n, SUN);
  vec3 e = a * (mix(EARTH, SKY, .5 + .5 * dot(n, UP)) * open + sun * max(0., (nl + .06) / 1.06));
  float f = .035 + .55 * pow(1. - clamp(dot(n, v), 0., 1.), 5.);
  e += gloss * (1. - metal) * (round_(r) * f * open + sun * (pow(nh, 220.) * .32 + pow(nh, 40.) * .035));
  if (wheel > .01) {
    // Turned on a wheel, the light goes round it in two fans.
    float d = max(length(p), 1e-4); vec3 t = vec3(-p.y, p.x, 0.) / d;
    float a1 = dot(t, normalize(KEY + VIEW)), a2 = dot(t, h);
    float fan = pow(max(1. - a1 * a1, 0.), 420.), wide = pow(max(1. - a2 * a2, 0.), 26.);
    float bright = max(a.r, max(a.g, a.b));
    e += wheel * smoothstep(.02, .09, d) * (sun * (fan * .17 + wide * .06) + SKY * fan * .10) * mix(vec3(1.), a * 2.2, max(metal, step(.03, bright)));
  }
  if (metal > .01) {
    // Matt brass takes the room in its own colour, and has no glint.
    float up = .5 + .5 * dot(r, UP), bar = smoothstep(.1, .97, dot(r, BAR));
    vec3 m = e * .30 + a * (SKY * mix(.12, .95, up * up) + SUNLIGHT * mix(.3, 1., shone) * (bar * bar * .62 + pow(max(nl, 0.), 2.) * .42))
      * mix(1., 1.5, BY_NIGHT) * open * open;
    e = mix(e, m, metal);
  }
  float corner_ = float(${Numbers.slab.corner / 1000}); vec2 q = abs(p) - SIZE * .5 + corner_;
  float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - corner_;
  colour = vec4(rooted(e), 1. - smoothstep(-px, 0., edge));
}
"""
}
