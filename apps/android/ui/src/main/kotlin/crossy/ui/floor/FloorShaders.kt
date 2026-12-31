// The floor's shaders, as text the phone's graphics chip compiles when the floor first comes up. They are iOS
// FloorShaders in OpenGL ES 3's words, line for line where the two languages allow, so the two floors are one: what is
// changed there is changed here. The website's are nearest in grammar (apps/web/src/crews/floor/shaders.ts).
//
// One light for everything: a sun or a moon, the sky and what it is reflected from, the lamp in the crystal, and
// whatever stands between. Colours are lit squared, near enough to how light adds, and rooted at the end.

package crossy.ui.floor

import crossy.floor.FloorShapes
import crossy.longplayer.Numbers

internal object FloorShaders {
    /** How far the picture of the crystal's light goes, in the crystal's own radii. */
    private const val ACROSS = 7

    private const val HEAD = """#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp usampler2D;
"""

    /** One frame's numbers, the same for every program. FloorNumbers fills it in this order. */
    const val PAGE = """
layout(std140) uniform Page {
  mat4 view;
  vec4 eye;                      // where it is, and how far a thing one across is when a point large
  vec4 right, up, near;
  vec4 see;                      // the screen in points, and where the table's middle is on it
  vec4 sun, sunColour, sky, earth;   // sun.w: by night. sky.w: how much colours shine by themselves
  vec4 lamp, lampColour;         // where, and how far it reaches
  vec4 table;                    // its top's middle, and how far that goes
  vec4 gem;                      // its foot's middle, and its radius
  vec4 glow;                     // the light in it, and how much it throws on the floor
  vec4 turn;                     // how it is turned
  vec4 holds;                    // how much of a puzzle is in it, which way that faces, how dark the floor is, half its back's picture
  vec4 picture;                  // the one all the squares make: its middle and size on the screen
  vec4 shows;                    // how much of it there is, its layer, and the front in the hand over the front as it is
  vec4 ground, far, shade, paper, block, clay, notch, seat;
  vec4 people[13];
  vec4 chairs[12];               // which way each stands from the table's middle
  vec4 chairColours[12];
  vec4 count;                    // chairs
  // Air hockey (FloorHockeyShader)
  vec4 rink;                     // half its sides, the round of its corners, and how much ice there is
  vec4 goal;                     // half a gap, how high the wall is, how deep a goal, and how much all has faded
  vec4 score;                    // the light in the goal just scored in: less than nothing for the near one
  vec4 mark;                     // how far aside the glass's shade falls (x), how low the wall is drawn (y), how much quieter the
                                 // puzzles are under the ice (z), and how even the light over the rink is (w)
  vec4 fence;                    // the middle of the rink as it is drawn, and how much larger than its own size
} page;
"""

    private const val SUMS = """
vec2 corner(int i) { return vec2((i & 1) != 0 ? 1. : -1., (i & 2) != 0 ? 1. : -1.); }
float lot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 turned(vec4 q, vec3 v) { vec3 t = 2. * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
// smoothstep, also for one that goes down.
float sm(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float sat(float x) { return clamp(x, 0., 1.); }
float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
"""

    // The light

    private const val LIGHT = """
uniform sampler2D uCaustic;
/// How much of the sun is left at a point near the crystal, from (u, v) in the picture.
vec3 gathered(vec2 away, float radius, float share) {
  vec2 u = away / (radius * $ACROSS.) + .5;
  if (share < .001 || any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) return vec3(1.);
  vec2 e = smoothstep(vec2(0.), vec2(.06), u) * smoothstep(vec2(0.), vec2(.06), 1. - u);
  vec4 c = textureLod(uCaustic, u, 0.);
  vec3 k = clamp(1. - min(1., c.a) * .9 + c.rgb, 0., 4.);
  k += max(k - 1., 0.) * 1.3;
  return mix(vec3(1.), k, share * e.x * e.y);
}
vec3 sunAt(vec3 p) {
  vec3 s = vec3(1.);
  if (page.table.w > 0.) {
    float t = (page.table.z - p.z) / max(page.sun.z, .12);
    vec2 q = p.xy + page.sun.xy * t - page.table.xy;
    float soft = (.05 + .4 * max(t, 0.)) * page.table.w;
    s *= 1. - mix(.72, .5, page.sun.w) * step(.005, t) * (1. - sm(page.table.w - soft, page.table.w + soft, length(q)));
  }
  return s * gathered(p.xy - page.gem.xy, page.gem.w, page.glow.w);
}
"""
    private const val AROUND = """
vec3 around(vec3 r) {
  vec3 c = mix(page.earth.xyz * .7, page.sky.xyz * 1.25, sm(.1, .9, .5 + .5 * r.z));
  // Under one lamp there is only that above, and the room round about is dark: it is that which clear glass shows at its
  // rim, where it bends the most.
  float even = page.mark.w;
  c *= mix(1., .04 + .96 * sm(.25, .9, r.z), even);
  return c + page.sky.xyz * mix(1.6, .5, even) * sm(.62, .92, dot(r, normalize(page.sun.xyz + vec3(-.2, 0., .85))));
}
vec3 seen(vec3 c) {
  c = max(c, 0.);
  return sqrt(c / (1. + max(max(c.r, max(c.g, c.b)) - .92, 0.) * .75));
}
/// The floor behind a puzzle in the hand is darker.
vec3 dimmed(vec3 c) { return c * (1. - page.holds.z); }
"""
    private const val LIT = """
vec3 lit(vec3 p, vec3 n, vec3 a, float gloss) {
  vec3 v = normalize(page.eye.xyz - p), r = reflect(-v, n);
  float nl = dot(n, page.sun.xyz);
  vec3 sun = nl > -.2 ? sunAt(p) * page.sunColour.xyz : page.sunColour.xyz;
  vec3 c = a * (mix(page.earth.xyz, page.sky.xyz, .5 + .5 * n.z) + sun * max(0., (nl + .12) / 1.12));
  float f = .035 + .55 * pow(1. - sat(dot(n, v)), 5.);
  float rs = max(dot(r, page.sun.xyz), 0.);
  // A large soft lamp has no glint of its own on the glaze.
  c += gloss * (around(r) * f + sun * (pow(rs, 420.) * 1.5 + pow(rs, 34.) * .055) * (1. - page.mark.w));
  vec3 l = page.lamp.xyz - p; float d = length(l); l /= d;
  float away = d / page.lamp.w, k = 1. / (1. + 5.5 * away * away) * sm(2.1, .5, away);
  float ln = max(dot(n, l), 0.), rl = max(dot(r, l), 0.);
  c += page.lampColour.xyz * k * (a * (ln * .86 + .14) + gloss * (pow(rl, 70.) * .5 + pow(rl, 9.) * .05));
  return c;
}
"""

    /** A program's two halves. */
    class Source(val vertex: String, val fragment: String)

    private fun source(vertex: String, fragment: String) = Source(HEAD + PAGE + SUMS + vertex, HEAD + PAGE + SUMS + fragment)

    /** Over everything. `vP` goes down the screen from the top left, and `vT` up a texture from its first row. */
    private const val FULL = """
out vec2 vP; out vec2 vT;
void main() {
  vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(q * 2. - 1., .9998, 1.); vP = vec2(q.x, 1. - q.y); vT = q;
}
"""

    // The ground

    private const val GROUND = """
/// The ground at a point of the screen, in the phone's points.
vec3 groundAt(vec2 p) {
  float r = length((p - page.see.zw) * vec2(1., 1.08)) / (max(page.see.x, page.see.y) * .66);
  vec3 c = mix(page.ground.xyz, page.far.xyz, sm(.1, 1.25, r));
  vec2 q = (p - page.see.xy / 2.) / page.eye.w;
  vec3 d = page.right.xyz * q.x - page.up.xyz * q.y - page.near.xyz;
  vec3 g = page.eye.xyz + d * ((-.074 - page.eye.z) / min(d.z, -.01));
  vec3 l = page.sky.xyz + page.sunColour.xyz * page.sun.z;
  l += mix(.62, .2, page.sun.w) * (gathered(g.xy - page.gem.xy, page.gem.w, page.glow.w) - 1.);
  vec3 to = page.lamp.xyz - g; float n = length(to) / page.lamp.w;
  l += page.lampColour.xyz / (1. + 5.5 * n * n) * sm(2.1, .5, n) * (.14 + .86 * normalize(to).z);
  c = sqrt(max(dimmed(c * c * l), 0.));
  return min(c, 1.);
}
"""
    val ground = source(FULL, LIGHT + AROUND + GROUND + """
in vec2 vP; out vec4 colour;
void main() {
  vec2 p = vP * page.see.xy;
  colour = vec4(groundAt(p) + (lot(p) - .5) / 200., 1.);
}
""")

    // A slab

    /** Which square of which puzzle, for whoever reads them: who placed it and when. */
    private const val SQUARES = """
uniform usampler2D uSquares;
uvec2 squareAt(int i) { return texelFetch(uSquares, ivec2(i & 1023, i >> 10), 0).rg; }
"""
    val slab = source("""
layout(location = 0) in vec3 aPlace; layout(location = 1) in vec3 aWay; layout(location = 2) in float aPart;
layout(location = 3) in vec4 iAt;      // and how far its colours have come
layout(location = 4) in vec4 iTurn;
layout(location = 5) in vec4 iSize;    // wide, high, its layer or -1, how much of its colour it keeps
layout(location = 6) in vec4 iMore;    // how large, how much of it is filled in, how far that has settled, of how many
layout(location = 7) in vec4 iLight;   // the light behind it: how strong, and where. Whether it is part of the floor
layout(location = 8) in vec4 iRow;     // its first square among everybody's, its own columns and rows, how much is there
layout(location = 9) in vec4 iMonth;   // how much light it has while one month shows (FloorRings), and what it has for being of that
out vec2 vOn; out vec3 vWay; out vec3 vPlace; flat out float vPart; flat out vec3 vX; flat out vec3 vY;
flat out vec4 vSize; flat out float vPainted; flat out vec3 vMiddle; flat out vec4 vMore; flat out vec4 vLight; flat out vec4 vRow; flat out vec2 vMonth;
// The one slab, cut to its own size: its corners and its edge stay as they are.
float cut(float v, float w) {
  float a = abs(v), h = w * .5 - .05;
  return sign(v) * (a <= .45 ? a / .45 * h : h + a - .45);
}
void main() {
  vOn = vec2(cut(aPlace.x, iSize.x), cut(aPlace.y, iSize.y));
  vPlace = turned(iTurn, vec3(vOn, aPlace.z) * iMore.x) + iAt.xyz;
  vWay = turned(iTurn, aWay);
  vMiddle = iAt.xyz; vMore = iMore; vLight = iLight; vRow = iRow; vMonth = iMonth.xy;
  vX = turned(iTurn, vec3(1., 0., 0.)); vY = turned(iTurn, vec3(0., 1., 0.));
  vSize = iSize; vPart = aPart; vPainted = iAt.w;
  gl_Position = page.view * vec4(vPlace, 1.);
  if (iLight.w > .5 && vPlace.z > 0.) {
    // Whatever stands on the floor stands over every puzzle, however far one turns over while it plays.
    vec4 low = page.view * vec4(vPlace.xy, vPlace.z * .06, 1.);
    gl_Position.z = low.z / low.w * gl_Position.w;
  }
}
""", LIGHT + AROUND + LIT + SQUARES + """
in vec2 vOn; in vec3 vWay; in vec3 vPlace; flat in float vPart; flat in vec3 vX; flat in vec3 vY;
flat in vec4 vSize; flat in float vPainted; flat in vec3 vMiddle; flat in vec4 vMore; flat in vec4 vLight; flat in vec4 vRow; flat in vec2 vMonth;
uniform sampler2DArray uField; uniform sampler2DArray uBlocks; uniform sampler2DArray uPictures;
out vec4 colour;
void main() {
  vec3 n = normalize(vWay), c = page.clay.xyz; float gloss = .05, shine = 0.;
  vec2 uv = vec2(vOn.x, -vOn.y) / vSize.xy + .5;
  vec2 wide = fwidth(vOn) * 15.;
  vec2 size = round(vSize.xy * 15.), fill = 1. - .03 / vSize.xy;
  vec2 b = (uv - .5) / fill + .5;
  float layer = max(vSize.z, 0.);
  // Read before any branch, since how large a point is here is worked out from the points beside it.
  vec4 field = texture(uField, vec3(b, layer)) * .8;
  float share = texture(uBlocks, vec3(b, layer)).r;
  if (vPart < .5) {
    gloss = 1.; c = page.paper.xyz;
    // The glaze stands a little proud in the middle of each slab.
    vec2 q = uv - .5; n = normalize(n + (vX * q.x - vY * q.y) * .075);
  }
  if (vPart > 1.5) gloss = .15;
  if (vPart < .5 && vSize.z >= 0.) {
    vec2 g = b * size, fw = max(wide / fill, 1e-4);
    float pw = max(fw.x, fw.y);
    float inside = (1. - sm(-.7, .7, box((b - .5) * size, size * .5, 0.) / pw)) * vPainted;
    float away = length(page.lamp.xyz - vPlace) / page.lamp.w;
    float wake = max(vSize.w, 1. - sm(.25, 1.25, away));
    // Close to, a black square has its own sharp edge; from afar, its share of each point.
    vec2 h = g - .5, f0 = floor(h), k = clamp((h - f0 - .5) / fw + .5, 0., 1.);
    float crisp = 0.;
    if (pw < .75) for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec2 q = (clamp(f0 + vec2(float(i), float(j)), vec2(0.), size - 1.) + .5) / size;
      crisp += step(.5, textureLod(uBlocks, vec3(q, layer), 0.).r) * (i == 0 ? 1. - k.x : k.x) * (j == 0 ? 1. - k.y : k.y);
    }
    float dark = mix(crisp, share, sm(.3, .75, pw)) * inside;
    vec3 face = page.paper.xyz * (1. - field.a) + field.rgb;
    float tint = field.a;
    if (vMore.z < .999) {
      // While it is played each square is its own, as it was placed, and the newest are the brightest.
      vec3 own = vec3(0.); float in_ = 0.;
      for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
        ivec2 q = ivec2(clamp(f0 + vec2(float(i), float(j)), vec2(0.), size - 1.));
        uvec2 s = squareAt(int(vRow.x) + q.y * int(vRow.y) + q.x);
        if (s.x > 12u) continue;
        float behind = vMore.y * vMore.w - float(s.y) - .5;
        float a = step(0., behind) * (mix(.52, .66, page.sun.w) + .40 * sat(1. - behind / 9.) * (1. - vMore.z));
        a *= (i == 0 ? 1. - k.x : k.x) * (j == 0 ? 1. - k.y : k.y);
        own += page.people[s.x].xyz * a; in_ += a;
      }
      face = mix(page.paper.xyz * (1. - in_) + own, face, vMore.z);
      tint = mix(in_, tint, vMore.z);
    }
    face = mix(page.paper.xyz, face, wake);
    if (pw < .16) {
      vec2 l = abs(fract(g - .5) - .5) / fw;
      face *= 1. - (1. - sat(min(l.x, l.y))) * .10 * sm(.16, .07, pw);
    }
    // From far off a board is one glazed stone, and its black squares are under the glaze.
    float full = pow(wake, .8);
    dark *= mix(1., .66, sm(.22, .5, pw));
    // Under the ice the glass has to be the darkest thing, and black squares are most of what there is to see.
    dark *= 1. - page.mark.z * mix(.62, .35 + .25 * page.mark.w, page.sun.w);
    face = mix(face, mix(page.paper.xyz * mix(.86, .74, page.sun.w), page.block.xyz, full), dark * mix(.3, 1., full));
    c = mix(page.paper.xyz, face, inside);
    shine = tint * (1. - dark) * inside * wake;
    if (page.shows.x > .001 && vLight.w > .5) {
      // Every square of the crew's a square of one picture.
      vec2 m = (floor(clamp(uv * size, vec2(0.), size - .001)) + .5) / size;
      vec2 on = vec2(m.x - .5, .5 - m.y) * vSize.xy * vMore.x;
      vec4 s = page.view * vec4(vMiddle + vX * on.x + vY * on.y, 1.);
      vec2 u = (s.xy / s.w - page.picture.xy) / page.picture.zw * vec2(.5, -.5) + .5;
      vec4 t = all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.))) ? textureLod(uPictures, vec3(u, page.shows.y), .6) : vec4(0.);
      float turns = sm(0., .16, page.shows.x * 1.16 - lot(floor(uv * size) + vSize.z * 17.));
      float is_ = turns * step(.5, t.a);
      vec3 white = pow(max(t.rgb / max(t.a, .01), 0.), vec3(1.5)) * mix(vec3(1.), vec3(.9, .95, 1.05), page.sun.w);
      vec2 l = abs(fract(uv * size - .5) - .5);
      white *= 1. - .10 * (1. - sm(0., .10, min(l.x, l.y)));
      c = mix(c * (1. - .42 * turns), white, is_);
      shine = mix(shine * (1. - .3 * turns), .9 * page.sun.w, is_);
    }
  }
  vec3 a = c * c;
  vec3 e = lit(vPlace, n, a, gloss) + a * shine * page.sky.w;
  vec2 q = uv - .5;
  if (vLight.x > .001 && vPart < .5) {
    // Held before a light, the clay is thin enough to see it through.
    q = uv - vLight.yz;
    float hot = exp(-dot(q, q) / .028), far = exp(-dot(q, q) / .17);
    vec3 clear = mix(vec3(1., .95, .86), vec3(1.), .4);
    vec3 paper = a / max(dot(page.paper.xyz * page.paper.xyz, vec3(.333)), .02);
    vec3 tone = mix(a * 2.1, vec3(dot(a, vec3(.3, .5, .2))) * 2.1 + .12, .22);
    vec3 thin = mix(paper, mix(tone, vec3(.9), hot * .35), sat(shine * 1.6));
    e = mix(e, thin * clear * (.07 + .72 * far + .85 * hot), vLight.x);
  }
  // Only how much light there is changes, and never its colour: a puzzle's colours are its people's.
  e = (e + a * vMonth.y) * vMonth.x;
  colour = vec4(seen(vLight.w > .5 ? dimmed(e) : e), 1.) * vRow.w;
}
""")

    // The soft shade on the ground under each, and under the table

    val shade = source("""
layout(location = 3) in vec4 iAt;    // its middle, its turn
layout(location = 4) in vec4 iHow;   // wide, high, soft, dark; round when high is 0
out vec2 vP; flat out vec4 vHow;
void main() {
  vec2 size = vec2(iHow.x, iHow.y > 0. ? iHow.y : iHow.x);
  vP = corner(gl_VertexID) * (size * .5 + iHow.z * 1.5); vHow = iHow;
  float c = cos(iAt.w), s = sin(iAt.w);
  gl_Position = page.view * vec4(iAt.xy + vec2(vP.x * c - vP.y * s, vP.x * s + vP.y * c), iAt.z, 1.);
}
""", """
in vec2 vP; flat in vec4 vHow; out vec4 colour;
void main() {
  float d = vHow.y > 0. ? box(vP, vHow.xy * .5, .06) : length(vP) - vHow.x * .5;
  float a = 1. - sm(-vHow.z, vHow.z * 1.3, d);
  a *= a * vHow.w;
  colour = vec4(page.shade.xyz * a, a);
}
""")

    /** The back of the puzzle in the hand, which says all of its own light. */
    val back = source(FloorBackLight.VERTEX, FloorBackLight.FRAGMENT)

    // The table, its chairs and the bell

    private const val SOLID = """
layout(location = 0) in vec3 aPlace; layout(location = 1) in vec3 aWay; layout(location = 2) in float aPart;
layout(location = 3) in vec4 iAt; layout(location = 4) in vec4 iTurn;
// w: 0 for a chair, 1 for the table and up to 2 as it is turned back, 3 for the bell, 4 for a chair kept for somebody
layout(location = 5) in vec4 iColour;
layout(location = 6) in vec4 iInner;    // a chair's seat; the bell's brass, w: there is sound, or -1 for a rink's wall
out vec3 vOn; out vec3 vWay; out vec3 vPlace; out float vPart; flat out vec4 vTurn; flat out vec4 vColour; flat out vec4 vInner;
"""
    private const val SOLID_COLOUR = LIGHT + AROUND + LIT + """
in vec3 vOn; in vec3 vWay; in vec3 vPlace; in float vPart; flat in vec4 vTurn; flat in vec4 vColour; flat in vec4 vInner;
out vec4 colour;
const float RIM = .80, DIMPLE = .125, RIBS = 96.;
float line(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * sat(dot(q, d) / dot(d, d))); }
/// The table's top and the edge round it. `n` is turned with it.
vec3 tableTop(vec3 on, float part, float w, inout vec3 n) {
  vec3 c = vColour.xyz;
  vec2 p = on.xy; float far = length(p);
  if (part > 1.5) {
    // Ribs all round, as on a camera's ring. From afar they are too fine to be seen, and are not drawn.
    float a = atan(p.y, p.x) * RIBS, shows = 1. - sm(.7, 1.7, RIBS * w / far);
    vec2 along = vec2(-p.y, p.x) / far;
    n = normalize(n + turned(vTurn, vec3(along, 0.)) * cos(a) * .85 * shows);
    return mix(c, page.notch.xyz, .10 + .50 * sm(.1, 1., -sin(a)) * shows);
  }
  // A dark seat in its middle where the crystal goes, so that a clear thing standing there is seen.
  c = mix(c, mix(c, page.notch.xyz, .5), 1. - sm(.010, .010 + w, abs(far - .645)));

  // A dimple for a finger, near the reader. Its lip keeps the sun off the side that is nearest to that.
  vec2 q = p - vec2(0., -RIM); float d = length(q), in_ = d / DIMPLE;
  if (in_ < 1.25) {
    float slope = in_ < 1. ? 2.1 * in_ * (1. - in_ * in_) : 0.;
    vec3 sun = turned(vec4(-vTurn.xyz, vTurn.w), page.sun.xyz);
    float shaded = sm(DIMPLE * .82, DIMPLE * 1.06, length(q + normalize(sun.xy) * DIMPLE * .42));
    float inside = 1. - sm(DIMPLE - w, DIMPLE + w, d);
    n = normalize(n - turned(vTurn, vec3(q / max(d, 1e-4), 0.)) * slope);
    c *= 1. - inside * (.10 + .26 * shaded);
    c = mix(c, page.notch.xyz, .45 * (1. - sm(.004, .004 + w * 1.2, abs(d - DIMPLE))));
  }
  // The way back, cut beside it, round from the dimple the way it goes.
  float turn = atan(p.x, -p.y), from = .29, to = .74;
  vec2 tip = vec2(sin(to), -cos(to)) * RIM, way = vec2(cos(to), sin(to)), side = vec2(way.y, -way.x);
  float cut_ = turn > from && turn < to ? abs(far - RIM) : 1.;
  cut_ = min(cut_, length(p - vec2(sin(from), -cos(from)) * RIM)) - .0115;
  vec2 h = tip + way * .045;
  cut_ = min(cut_, min(line(p, h, h - way * .062 + side * .056), line(p, h, h - way * .062 - side * .056)) - .0115);
  cut_ = min(cut_, line(p, tip, h) - .0115);
  c = mix(c, page.notch.xyz * .86, (1. - sm(-w * .5, w, cut_)) * .9);

  // Today, where the dimple comes home to: a small brass stop at the seat's edge, which does not turn.
  vec2 still = turned(vTurn, on).xy, u = still + vec2(0., .645);
  float stop = max(abs(u.x) * 1.45 - u.y * .62 - .062, max(u.y - .030, -u.y - .10));
  float shown = (1. - sm(-w, w, stop)) * (vColour.w - 1.);
  // In the seat are the crew's own colours, each from the side its person sits on, for the crystal to show.
  vec3 seat = page.seat.xyz; float all_ = 1.;
  for (int i = 0; i < int(page.count.x); i++) {
    float near = pow(sat(dot(still / .625, page.chairs[i].xy) * .5 + .5), 5.) * 2.4;
    seat += page.chairColours[i].xyz * near; all_ += near;
  }
  c = mix(c, seat / all_, 1. - sm(.625 - w, .625 + w, far));
  return mix(c, vec3(.74, .57, .33), shown);
}
/// A small loudspeaker, with two waves while there is sound and a stroke through it while there is none, which has a
/// clear edge or it would be lost in the mark. How much of a point is cut.
float speaker(vec2 q, bool isOn, float w) {
  float half_ = clamp((q.x + 4.3) / 3.5, 0., 1.) * 3. + 2.;
  float d = max(max(-6.6 - q.x, q.x + .8), abs(q.y) - half_) - .75;
  if (isOn) {
    d = min(d, max(abs(length(q - vec2(-.29, 0.)) - 3.6), max(1.4 - q.x, abs(q.y) - 2.6)) - .8);
    d = min(d, max(abs(length(q - vec2(-.5, 0.)) - 7.), max(3.7 - q.x, abs(q.y) - 4.9)) - .8);
    return 1. - sm(-w, w, d);
  }
  float stroke = line(q, vec2(-7., -6.), vec2(6., 6.));
  float clear = 1. - sm(-w, w, stroke - 2.3), cut_ = 1. - sm(-w, w, d);
  return max(cut_ * (1. - clear), 1. - sm(-w, w, stroke - .9));
}
void main() {
  // A wall that comes up out of the ground is not seen through that.
  if (vInner.w < -.5 && vPlace.z < page.mark.y) discard;
  vec3 n = normalize(vWay) * (gl_FrontFacing ? 1. : -1.), c = vColour.xyz;
  vec3 v = normalize(page.eye.xyz - vPlace), r = reflect(-v, n);
  float w = max(fwidth(vOn.x), fwidth(vOn.y)), gloss = 1.;
  bool isSeat = vPart > .5 && vPart < 1.5, isLip = vPart > 1.5;
  if (vColour.w < .5) {
    if (isSeat) c = vInner.xyz;
  } else if (vColour.w < 2.5) {
    if (vPart > .5) c = tableTop(vOn, vPart, w, n);
  } else if (vColour.w > 3.5) {
    // Frosted glass, in the colour of whoever it is kept for: milk in its walls, light that has come through them, and
    // its own colour full where it is seen along the glass, at its lip.
    c = mix(c, vec3(1.), isLip ? .44 : mix(isSeat ? .60 : .70, isSeat ? .72 : .78, page.sun.w));
    vec3 a = c * c;
    float thin = pow(1. - sat(abs(dot(n, v))), 2.);
    vec3 e = lit(vPlace, n, a, .25) * .62 + a * (page.sky.xyz + page.sunColour.xyz * .24) * (isLip ? 1. : .42 + .5 * thin);
    colour = vec4(seen(dimmed(e * mix(1., 1.15, page.sun.w))), 1.);
    return;
  } else if (isLip) {
    // Brushed brass: it takes the room in its own colour, softly, and has no glint.
    vec3 a = vInner.xyz * vInner.xyz;
    float up = .5 + .5 * r.z, bar = sm(.15, .95, dot(r, normalize(vec3(-.5, .62, .6))));
    vec3 e = lit(vPlace, n, a, .2) * .42
      + a * (page.sky.xyz * mix(.35, 1.5, up * up) + page.sunColour.xyz * bar * bar * .62) * mix(1., 2.3, page.sun.w);
    colour = vec4(seen(dimmed(e)), 1.);
    return;
  } else {
    gloss = .8;
    if (isSeat && vOn.y < 0.) {
      // The mark is on the front of its foot, nineteen of these across half its radius.
      vec2 q = vec2(vOn.x, .25 - vOn.z) * 38.;
      vec3 ink = mix(vec3(.376, .337, .259), vec3(.18, .2, .275), page.sun.w);
      float e = w * 38. * .7;
      c = mix(c, vec3(1.), speaker(q - .22, vInner.w > .5, e) * .9);
      c = mix(c, ink, speaker(q, vInner.w > .5, e));
    }
    // The dome keeps some light from its foot.
    if (vPart < .5 && vOn.z > .49 && vOn.z < .52) c *= sqrt(1. - .5 * sm(.95, .7, length(vOn.xy)));
  }
  colour = vec4(seen(dimmed(lit(vPlace, n, c * c, gloss))), 1.);
}
"""
    val solid = source(SOLID + """
void main() {
  vOn = aPlace; vPart = aPart; vTurn = iTurn; vColour = iColour; vInner = iInner;
  vPlace = turned(iTurn, vOn * iAt.w) + iAt.xyz;
  vWay = turned(iTurn, aWay);
  gl_Position = page.view * vec4(vPlace, 1.);
}
""", SOLID_COLOUR)

    // Air hockey

    val wall = source(SOLID + FloorHockeyShader.WALL, SOLID_COLOUR)
    val ice = source(FloorHockeyShader.SHEET, LIGHT + AROUND + LIT + GROUND + FloorHockeyShader.ICE)
    val lid = source(FloorHockeyShader.SHEET, FloorHockeyShader.LID)
    val veil = source(FULL, FloorHockeyShader.VEIL)

    // The animals

    /** Its picture, standing on the floor and turned to the reader. */
    val figure = source("""
layout(location = 3) in vec4 iFoot; layout(location = 4) in vec4 iX; layout(location = 5) in vec4 iY;
layout(location = 6) in vec4 iTint; layout(location = 7) in vec4 iFrom;
out vec2 vUv; flat out float vLayer; flat out float vHere; flat out vec3 vTint; flat out vec2 vFrom;
void main() {
  vec2 c = corner(gl_VertexID);
  vUv = c * .5 + .5; vLayer = iFoot.w; vHere = iX.w; vTint = iTint.xyz; vFrom = iFrom.xy;
  vec3 p = iFoot.xyz + iX.xyz * c.x * .5 + iY.xyz * (.6554 - vUv.y) * iY.w;
  vec4 at = page.view * vec4(p, 1.), near = page.view * vec4(iFoot.xyz + page.near.xyz * iFrom.z, 1.);
  gl_Position = vec4(at.xy, near.z / near.w * at.w, at.w);
}
""", """
uniform sampler2DArray uPictures;
in vec2 vUv; flat in float vLayer; flat in float vHere; flat in vec3 vTint; flat in vec2 vFrom; out vec4 colour;
void main() {
  vec4 t = texture(uPictures, vec3(vUv, vLayer));
  // Lit from the side the lamp is on.
  colour = vec4(t.rgb * vTint * (1. + dot(vUv - .5, vFrom) * .9), t.a) * vHere;
}
""")

    /** The shadow it throws, longer and softer the lower the light. */
    val thrown = source("""
layout(location = 3) in vec4 iFoot;   // and its layer
layout(location = 4) in vec4 iWay;    // and how it spreads
layout(location = 5) in vec4 iWide;   // and how dark
out vec2 vUv; out float vK; flat out float vLayer; flat out float vDark;
void main() {
  vec2 c = corner(gl_VertexID);
  // It starts a little before the feet, which stand on both sides of that line.
  float along = c.y * .57 + .43, w = mix(1., iWay.w, max(along, 0.));
  vUv = vec2(c.x * .5 * w, along); vK = w; vLayer = iFoot.w; vDark = iWide.w;
  vec3 p = iFoot.xyz + iWay.xyz * along + iWide.xyz * c.x * .5 * w;
  // A little nearer than it is, so it lies on a slab that rocks and not in it.
  vec4 at = page.view * vec4(p, 1.), near = page.view * vec4(p + page.near.xyz * .04, 1.);
  gl_Position = vec4(at.xy, near.z / near.w * at.w, at.w);
}
""", """
uniform sampler2DArray uPictures;
in vec2 vUv; in float vK; flat in float vLayer; flat in float vDark; out vec4 colour;
void main() {
  float x = vUv.x / vK + .5, y = .6554 * (1. - vUv.y);
  float a = textureLod(uPictures, vec3(x, y, vLayer), mix(1.2, 5., max(vUv.y, 0.))).a;
  a *= sm(0., .08, x) * sm(1., .92, x) * sm(0., .05, y) * vDark * mix(1., .35, vUv.y) * sm(-.14, .02, vUv.y);
  colour = vec4(page.shade.xyz * a, a);
}
""")

    // The crystal
    // The light is followed through it as glass takes it: in at the dome, off the far side where it is turned back, and
    // out at the foot on to whatever is really there. Red, green and blue each go their own way.

    private val SHAPE = """
const float WALL = ${FloorShapes.CRYSTAL_WALL}, HIGH = ${FloorShapes.CRYSTAL_HIGH};
const float BALL_R = ${FloorShapes.BALL_RADIUS}, BALL_Z = ${FloorShapes.BALL_MIDDLE};   // the ball the dome is cut from
const float ACROSS = $ACROSS.;                         // how far the picture of its light goes, in its own radii
"""
    val copy = source(FULL, """
uniform sampler2D uScene; in vec2 vT; out vec4 colour;
void main() { colour = vec4(textureLod(uScene, vT, 0.).rgb, 1.); }
""")

    private const val GEM = """
layout(location = 0) in vec3 aPlace; layout(location = 1) in vec3 aWay; layout(location = 2) in float aPart;
out vec3 vOn; out vec3 vWay; out vec3 vPlace; out float vPart;
void main() {
  vOn = aPlace; vWay = aWay; vPart = aPart;
  vPlace = page.gem.xyz + turned(page.turn, vOn) * page.gem.w;
  gl_Position = page.view * vec4(vPlace, 1.);
}
"""
    private val GLASS = """
uniform sampler2D uScene; uniform sampler2D uBoard; out vec4 colour;
float fine = 0.;   // which of the smaller pictures of the puzzle it holds has a point for each of these
// Out of the glass and on to the floor, as that is on the screen.
vec3 behind(vec3 p, vec3 d) {
  float t = clamp(d.z < -.02 ? -p.z / d.z : 4., 0., 300.);
  vec4 s = page.view * vec4(p + d * t, 1.);
  vec2 u = s.xy / s.w * .5 + .5;
  vec3 c = textureLod(uScene, clamp(u, .002, .998), 0.).rgb;
  return c * c;
}
// The puzzle it holds stands on its foot, and is seen from there.
vec4 held(vec2 q) {
  if (page.holds.x <= 0.) return vec4(0.);
  vec2 u = vec2(q.x * page.holds.y, q.y) / ${Numbers.held.half} * .5 + .5;
  // Its back is larger.
  if (page.holds.y < 0.) u = (u - .5) * (${Numbers.held.half} / page.holds.w) + .5;
  // On its way up or home its front is as large as it is on the floor beneath.
  else if (page.shows.z != 1.) u = (u - .5) * page.shows.z + .5;
  return any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.))) ? vec4(0.) : textureLod(uBoard, u, fine) * vec4(1., 1., 1., page.holds.x);
}
// The light inside: a small bright seed, and the glass round that filled with it.
vec3 seed(vec3 p, vec3 d, float far) {
  vec3 m = vec3(0., 0., .36) - p;
  vec3 e = m - d * clamp(dot(m, d), 0., far); float q = dot(e, e);
  return page.glow.xyz * (exp(-q / .006) * 1.5 + exp(-q / .05) * .32 + exp(-q / .45) * .13);
}
vec3 through(vec3 p, vec3 n, vec3 v, float ior) {
  vec3 d = refract(v, n, 1. / ior), at = p, c = vec3(0.); float left = 1.;
  for (int i = 0; i < 5; i++) {
    float base = d.z < -1e-4 ? -at.z / d.z : 1e5, side = 1e5; vec3 k = vec3(0.);
    float a = dot(d.xy, d.xy), b = dot(at.xy, d.xy);
    if (a > 1e-6) {
      float t = (-b + sqrt(max(b * b - a * (dot(at.xy, at.xy) - 1.), 0.))) / a; vec3 e = at + d * t;
      if (t > 1e-3 && e.z <= WALL) { side = t; k = vec3(-e.xy, 0.); }
    }
    vec3 m = at - vec3(0., 0., BALL_Z); b = dot(m, d);
    float t = -b + sqrt(max(b * b - dot(m, m) + BALL_R * BALL_R, 0.)); vec3 e = at + d * t;
    if (t > 1e-3 && t < side && e.z >= WALL) { side = t; k = -normalize(e - vec3(0., 0., BALL_Z)); }
    c += left * seed(at, d, min(base, side));
    if (base < side) {
      at += d * base;
      vec4 s = held(at.xy);
      c += left * s.a * s.rgb * s.rgb; left *= 1. - s.a;
      if (left < .02) return c;
      vec3 out_ = refract(d, vec3(0., 0., 1.), ior);
      if (dot(out_, out_) > .01)
        return c + left * behind(page.gem.xyz + turned(page.turn, at) * page.gem.w, turned(page.turn, out_)) * vec3(.95, .965, .96);
      d = reflect(d, vec3(0., 0., 1.)); at += d * 1e-3;
    } else if (side > 9e4) break;
    else {
      at += d * side; k = normalize(k);
      vec3 out_ = refract(d, k, ior);
      if (dot(out_, out_) > .01) {
        out_ = turned(page.turn, out_);
        return c + left * (out_.z < -.05 ? behind(page.gem.xyz + turned(page.turn, at) * page.gem.w, out_) : around(out_) * 1.1);
      }
      d = reflect(d, k); at += d * 1e-3; left *= .97;
    }
  }
  // Turned back and back again, it has seen the whole room, and is not dark. It has seen the dark of it too, where the
  // light is all from above.
  return c + left * (page.sky.xyz + page.sunColour.xyz * .35) * mix(1., .05, page.mark.w);
}
vec4 glass(vec3 spot, vec3 facing, vec3 place, float part) {
  fine = max(0., log2(max(length(dFdx(spot.xy)), length(dFdy(spot.xy))) * ${FloorBacks.SIDE}. / 2. / page.holds.w));
  vec3 eye = normalize(place - page.eye.xyz), v = turned(vec4(-page.turn.xyz, page.turn.w), eye), n = normalize(facing);
  vec3 c; float there = 1.;
  // A hair inside the shape itself, which its rounded shoulder is not quite.
  vec2 on = spot.xy * min(1., .998 / max(length(spot.xy), 1e-4));
  vec3 p = vec3(on, min(spot.z, sqrt(BALL_R * BALL_R - dot(on, on)) + BALL_Z - 1e-3));
  bool isFoot = part > .5 && part < 1.5;
  if (part > 2.5) {
    // The puzzle's back, on the foot and larger than that: its corners go out over the rim.
    vec4 b = held(spot.xy);
    c = b.rgb * b.rgb; there = b.a;
  } else if (isFoot) {
    // From beneath: the foot, ground flat, and over it the back, which is drawn last.
    vec4 b = page.holds.y < 0. ? vec4(0.) : held(spot.xy);
    vec3 d = turned(page.turn, normalize(v + refract(v, n, 1. / 1.5) * .35));
    c = mix(behind(place, d) * .86 + .03, b.rgb * b.rgb, b.a);
  } else {
    c = vec3(through(p, n, v, 1.472).r, through(p, n, v, 1.50).g, through(p, n, v, 1.53).b);
  }
  vec3 r = reflect(eye, turned(page.turn, n));
  float f = .018 + .86 * pow(1. - sat(-dot(v, n)), 4.2);
  c = c * (1. - f * .85) + around(r) * f;
  float rs = max(dot(r, page.sun.xyz), 0.);
  c += page.sunColour.xyz * (pow(rs, 900.) * 4. + pow(rs, 60.) * .1);
  // A window's worth of soft light, bent round its shoulder.
  float w = dot(r, normalize(vec3(-.55, .62, .42)));
  c += page.sky.xyz * sm(.70, .78, w) * (1. - sm(.93, .96, w)) * mix(.12, .3, page.sun.w);
  if (page.mark.w > 0. && !isFoot) {
    // The lamp itself, large and soft, on the top of it; and what went in there gathers toward its edge, softly: a line there
    // was a ring round it.
    vec3 lamp = page.sky.xyz + page.sunColour.xyz;
    c += lamp * page.mark.w * (sm(.90, .985, dot(r, page.sun.xyz)) * .09
      + pow(sm(.40, 1., length(spot.xy)), 3.2) * step(WALL - .05, spot.z) * mix(.03, .55, page.sun.w));
  }
  if (isFoot) {
    // It is ground to a narrow slope all round.
    float far = length(spot.xy); vec3 side = turned(page.turn, vec3(spot.xy / max(far, .01), 0.));
    vec3 slope = c * .55 + page.sky.xyz * .5 * pow(sat(dot(side.xy, normalize(vec2(-.6, .7)))), 2.);
    c = mix(c, slope, sm(.905, .92, far) * .9);
  }
  return vec4(seen(c), there);
}
"""
    val gem = source(GEM, AROUND + SHAPE + GLASS + """
in vec3 vOn; in vec3 vWay; in vec3 vPlace; in float vPart;
void main() { colour = glass(vOn, vWay, vPlace, vPart); }
""")

    /** Its shoulder is thinner than a point and bends everything, so it is worked out at four places in each point. They
     *  are put back on the shoulder's own round, since a point it only touches has its middle beside it. (Metal has a word
     *  for this, and OpenGL ES has one only on the newest chips.) */
    val edge = source(GEM, AROUND + SHAPE + GLASS + """
in vec3 vOn; in vec3 vPlace;
const vec2 MIDDLE = vec2(${FloorShapes.SHOULDER_OUT}, ${FloorShapes.SHOULDER_UP});
void main() {
  vec3 x = dFdx(vOn), y = dFdy(vOn), sum = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec2 off = corner(i) * (i == 0 || i == 3 ? vec2(.125, .375) : vec2(.375, .125));
    vec3 on = vOn + x * off.x + y * off.y;
    float r = length(on.xy); vec2 out_ = on.xy / max(r, 1e-4);
    float a = clamp(atan(on.z - MIDDLE.y, r - MIDDLE.x), 0., ${FloorShapes.SHOULDER_OVER});
    vec3 way = vec3(out_ * cos(a), sin(a));
    on = vec3(out_ * MIDDLE.x, MIDDLE.y) + way * ${FloorShapes.SHOULDER_ROUND};
    if (r < MIDDLE.x + cos(${FloorShapes.SHOULDER_OVER}) * ${FloorShapes.SHOULDER_ROUND}) {
      // In from there it is the dome, whose way is all but the same where they meet.
      on = vec3(out_ * r, sqrt(BALL_R * BALL_R - r * r) + BALL_Z);
      way = (on - vec3(0., 0., BALL_Z)) / BALL_R;
    }
    sum += glass(on, way, page.gem.xyz + turned(page.turn, on) * page.gem.w, 2.).rgb;
  }
  colour = vec4(sum / 4., 1.);
}
""")

    // The light the crystal gathers
    // Light sent through the crystal and landing on the floor beside it: red, green and blue a little apart, and in the
    // last, what it keeps from the floor. It is the crystal's own shape and nothing is added to it.

    /** A net of light, let fall. Where its meshes come down small the light is gathered and where they come down large
     *  it is thin, so the picture is smooth however few there are. */
    val caustic = source(SHAPE + """
uniform vec4 uSun; uniform ivec2 uCount;
out vec2 vFrom; out float vKind; out float vLight; flat out int vWhich;
void main() {
  gl_Position = vec4(0., 0., 0., 1.); vKind = -1.; vLight = 0.; vWhich = gl_InstanceID;
  int n = uCount.x + 1;
  vec2 ab = vec2(float(gl_VertexID % n), float(gl_VertexID / n)) / float(uCount.x) * 2.8 - 1.4;
  vFrom = ab;
  vec3 d = -uSun.xyz;
  vec3 side = normalize(vec3(-d.y, d.x, 0.)), up = cross(side, d);
  vec3 o = vec3(0., 0., HIGH / 2.) + side * ab.x + up * ab.y - d * 8.;
  // In, by the wall or by the dome.
  vec3 p = vec3(0.), face = vec3(0.); float kind = -1.;
  float a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), q = b * b - a * (dot(o.xy, o.xy) - 1.);
  if (q > 0.) {
    vec3 e = o + d * ((-b - sqrt(q)) / a);
    if (e.z >= 0. && e.z <= WALL) { p = e; face = vec3(e.xy, 0.); kind = 0.; }
  }
  if (kind < 0.) {
    vec3 m = o - vec3(0., 0., BALL_Z);
    float h = dot(m, d), k = h * h - dot(m, m) + BALL_R * BALL_R;
    if (k <= 0.) return;
    vec3 e = o + d * (-h - sqrt(k));
    if (e.z < WALL) return;
    p = e; face = normalize(e - vec3(0., 0., BALL_Z)); kind = 1.;
  }
  // Glass, a little exaggerated: this is a picture of crystal.
  float ior = gl_InstanceID == 0 ? 1.445 : gl_InstanceID == 1 ? 1.49 : 1.54;
  float through = 1. - (.04 + .96 * pow(sat(1. - abs(dot(face, d))), 5.));
  vec3 way = refract(d, normalize(face), 1. / ior), at = p;
  for (int bounce = 0; bounce < 4; bounce++) {
    float foot = way.z < 0. ? -at.z / way.z : 1e9, away = 1e9; vec3 inward = vec3(0.); float by = 0.;
    float a2 = dot(way.xy, way.xy);
    if (a2 > 1e-9) {
      float b2 = dot(at.xy, way.xy), q2 = b2 * b2 - a2 * (dot(at.xy, at.xy) - 1.);
      float t = q2 < 0. ? 1e9 : (-b2 + sqrt(q2)) / a2;
      vec3 e = at + way * t;
      if (t > 1e-3 && e.z <= WALL) { away = t; inward = vec3(-e.xy, 0.); by = 1.; }
    }
    vec3 m = at - vec3(0., 0., BALL_Z);
    float h = dot(m, way), t = -h + sqrt(max(0., h * h - dot(m, m) + BALL_R * BALL_R));
    vec3 e = at + way * t;
    if (t > 1e-3 && t < away && e.z >= WALL) { away = t; inward = -normalize(e - vec3(0., 0., BALL_Z)); by = 2.; }
    vec2 land; float much;
    if (foot < away) {
      land = (at + way * foot).xy; much = .8; kind = kind * 4. + 3.;
    } else {
      if (away > 9e8) return;
      at += way * away; inward = normalize(inward); kind = kind * 4. + by;
      vec3 leaves = refract(way, inward, ior);
      if (dot(leaves, leaves) < .01) { way = reflect(way, inward); continue; }
      if (leaves.z > -.02) return;
      // Less and less gets out the nearer it comes to being turned back, so the picture ends softly.
      land = (at - leaves * (at.z / leaves.z)).xy;
      much = .94 * (1. - pow(1. - sat(dot(leaves, -inward)), 5.));
    }
    gl_Position = vec4(clamp(land * 2. / ACROSS, -3., 3.), 0., 1.);
    vKind = kind; vLight = through * much;
    return;
  }
}
""", """
uniform vec4 uSun; uniform ivec2 uCount;
in vec2 vFrom; in float vKind; in float vLight; flat in int vWhich; out vec4 colour;
void main() {
  // A mesh with one corner that went another way through the glass is torn, and carries nothing.
  vec2 x = dFdx(vFrom), y = dFdy(vFrom); float torn = fwidth(vKind);
  if (vKind < 0. || torn > 1e-3) discard;
  float texel = $ACROSS. / float(uCount.y);
  float light = vLight * abs(x.x * y.y - x.y * y.x) / (texel * texel * uSun.z);
  colour = vec4(vWhich == 0 ? light : 0., vWhich == 1 ? light : 0., vWhich == 2 ? light : 0., 0.);
}
""")

    /** Torn meshes leave a ragged edge, which is smoothed away. */
    val soft = source(FULL, """
uniform sampler2D uNet; in vec2 vT; out vec4 colour;
void main() {
  vec2 e = .8 / vec2(textureSize(uNet, 0));
  vec4 c = textureLod(uNet, vT, 0.) * .2;
  for (int i = 0; i < 4; i++) c += textureLod(uNet, vT + corner(i) * e, 0.) * .125;
  for (int i = 0; i < 4; i++) c += textureLod(uNet, vT + corner(i) * e * 2.2, 0.) * .075;
  colour = c;
}
""")

    /** What it keeps from the floor, by its own shape: softer the higher up it is kept. */
    val kept = source(FULL, SHAPE + """
uniform vec4 uSun; in vec2 vT; out vec4 colour;
void main() {
  vec2 q = (vT - .5) * ACROSS, slant = -uSun.xy / uSun.z;
  float t = clamp(dot(q, slant) / dot(slant, slant), 0., WALL);
  float dark = 1. - sm(-1., 1., (length(q - slant * t) - 1.) / (.02 + .07 * t));
  for (int i = 1; i <= 8; i++) {
    float z = mix(WALL, HIGH, float(i) / 8.5), r = sqrt(max(0., BALL_R * BALL_R - (z - BALL_Z) * (z - BALL_Z)));
    dark = max(dark, 1. - sm(-1., 1., (length(q - slant * z) - r) / (.02 + .07 * z)));
  }
  colour = vec4(0., 0., 0., dark);
}
""")

    // Painting the puzzles, once, each into its own layer

    /** The colours run together as on the settled board: how much colour there is over the white squares, and which. The
     *  black squares lend none, so a colour does not go grey beside them. */
    val field = source(FULL, SQUARES + """
uniform ivec4 uRow; uniform float uSide; out vec4 colour;
float share(float x) { return 1. / (1. + exp(-1.7 * x)); }
void main() {
  ivec2 size = uRow.yz;
  vec2 g = gl_FragCoord.xy / uSide * vec2(size);
  ivec2 mid = ivec2(g);
  vec4 sum = vec4(0.); float white = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    ivec2 q = mid + ivec2(i, j);
    vec2 low = (vec2(q) - g) / .62, high = low + 1. / .62;
    float w = (share(high.x) - share(low.x)) * (share(high.y) - share(low.y));
    q = clamp(q, ivec2(0), size - 1);
    uint who = squareAt(uRow.x + q.y * size.x + q.x).x;
    if (who == 255u) continue;
    white += w;
    if (who < 13u) sum += vec4(page.people[who].xyz, 1.) * w;
  }
  colour = min(sum / max(.35, white), 1.);
}
""")

    /** How much of each of its points is black squares, exactly, so a small puzzle's pattern does not crawl. */
    val blocks = source(FULL, SQUARES + """
uniform ivec4 uRow; uniform float uSide; out vec4 colour;
void main() {
  vec2 each = vec2(uRow.yz) / uSide;
  vec2 low = floor(gl_FragCoord.xy) * each, high = low + each;
  float dark = 0.;
  for (int y = int(low.y); y < min(int(ceil(high.y - 1e-4)), uRow.z); y++)
    for (int x = int(low.x); x < min(int(ceil(high.x - 1e-4)), uRow.y); x++) {
      if (squareAt(uRow.x + y * uRow.y + x).x != 255u) continue;
      dark += (min(high.x, float(x) + 1.) - max(low.x, float(x))) * (min(high.y, float(y) + 1.) - max(low.y, float(y)));
    }
  colour = vec4(dark / (each.x * each.y), 0., 0., 1.);
}
""")
}
