// The ice of air hockey, in the floor's own words (FloorShaders): a thin sheet of glaze over a part of the crew's puzzles,
// which show through it paler than they are, so that the glass on it is seen. It is lit as everything else there is, and
// the low wall round it keeps the sun off its edge. iOS FloorHockeyShader, line for line.

package crossy.ui.floor

import crossy.floor.FloorHockey
import crossy.floor.HockeyFence

internal object FloorHockeyShader {
    /** How much of the ice is seen, and how much of what is under it is not. */
    private const val PALE_DAY = 0.66
    private const val PALE_NIGHT = 0.5

    /** The wall, each point of it as high as that place round the rink is now. Four of its heights to each of these. */
    const val WALL = """
uniform vec4 uHigh[${HockeyFence.CELLS / 4}];
float high(int i) { return uHigh[i >> 2][i & 3]; }
void main() {
  float at = aPart * ${HockeyFence.CELLS}.; int a = int(floor(at)) % ${HockeyFence.CELLS};
  float up = mix(high(a), high((a + 1) % ${HockeyFence.CELLS}), fract(at)), tall = (page.fence.z + page.fence.w) * .5;
  vOn = aPlace; vPart = 0.; vTurn = iTurn; vColour = iColour; vInner = iInner;
  vPlace = vec3(page.fence.xy + aPlace.xy * page.fence.zw, aPlace.z * tall - (1. - up) * (iAt.w * tall + .09));
  vWay = normalize(vec3(aWay.xy / page.fence.zw, aWay.z / tall));
  gl_Position = page.view * vec4(vPlace, 1.);
}
"""

    /** `vOn` is in the rink's own lengths, however large it is drawn on its way. */
    const val SHEET = """
out vec2 vOn; out vec3 vPlace;
void main() {
  vOn = corner(gl_VertexID) * (page.rink.xy + 40.);
  vPlace = vec3(page.fence.xy + vOn * page.fence.zw, ${FloorHockey.ICE});
  gl_Position = page.view * vec4(vPlace, 1.);
}
"""

    const val ICE = """
in vec2 vOn; in vec3 vPlace; out vec4 colour;
const float DEEP = .2;
/// How far outside the wall a point is. The gaps are no part of that.
float rinkAway(vec2 p) { return box(p, page.rink.xy, page.rink.z); }
void main() {
  vec2 p = vOn; float w = max(fwidth(p.x), fwidth(p.y)), d = rinkAway(p), night = page.sun.w;
  float there = page.rink.w;
  bool isGap = abs(p.x) < page.goal.x + .02;
  float past = abs(p.y) - page.rink.y;
  if (d > .02 && !(isGap && past < page.goal.z)) {
    // The rest of the floor is quieter than the rink, or it would be looked at.
    vec4 s = page.view * vec4(vPlace, 1.);
    float a = mix(.62, .55, night) * there * sm(.02, .02 + w, d);
    colour = vec4(groundAt((s.xy / s.w * vec2(.5, -.5) + .5) * page.see.xy), 1.) * a;
    return;
  }
  if (past > 0. && isGap) {
    // A goal: a hole the glass goes down by, darkest under the edge of the ice.
    float end = box(vec2(p.x, past - page.goal.z * .5), vec2(page.goal.x + .02, page.goal.z * .5), .05);
    // Seen from a little toward the reader, so what is seen of its sides is the one that is further off.
    vec3 see = normalize(vPlace - page.eye.xyz);
    float lean = see.y / max(-see.z, .1) * DEEP;
    float back = p.y > 0. ? page.goal.z - past : past;
    float up = sm(lean + w, lean - w, back) * sat(1. - back / max(lean, .001) * .55);
    vec3 clay = page.clay.xyz * mix(.86, .62, night);
    vec3 deep = page.notch.xyz * mix(.40, .20, night) * mix(.72, 1., sm(0., -.09, end));
    vec3 c = mix(deep, clay, up);
    // Its lip is rolled, as every edge here is.
    c = mix(c, mix(vec3(.985, .98, .965), vec3(.5, .53, .62), night), sm(-.018 - w, -.018 + w, end) * .9);
    float a = (1. - sm(-w, w, end)) * there;
    float mine = sat(page.score.w * sign(p.y));
    c = mix(c, page.score.xyz * mix(.86, 1.08, up), mine * sm(-.012 + w, -.02 - w, end));
    float under = mix(.62, .55, night) * there * (1. - a / max(there, .001));
    colour = vec4(c * a + page.ground.xyz * under, a + under);
    return;
  }
  // Glaze over the puzzles: pale, and level.
  vec3 a = page.paper.xyz; a *= a;
  vec3 e = lit(vPlace, vec3(0., 0., 1.), a, .9);
  float pale = mix($PALE_DAY, $PALE_NIGHT, night);
  // The wall keeps the low sun off the ice beside it, and off what is under that.
  vec2 q = p + page.sun.xy * (page.goal.y / max(page.sun.z, .12));
  float shut = sm(-.02, .03, rinkAway(q)) * mix(1., sm(-.05, .05, abs(q.x) - page.goal.x), step(page.rink.y - .02, abs(q.y)));
  // By night, where the glass is the lamp, all of it is a little darker than the floor is.
  float dark = (1. - shut * mix(.26, .2, night) * (1. - page.mark.w)) * (1. - .3 * night * page.mark.z * (1. - page.mark.w));
  // From above there is only what is close against the wall that has a little less.
  dark *= 1. - .16 * page.mark.w * sm(-.16, 0., d);
  // The glass takes light from close round its foot and lets it through to what is under it, so its shade is a soft ring
  // that goes with it.
  float off = length(vPlace.xy - page.gem.xy - vec2(page.mark.x, -page.mark.x) * page.gem.w) / page.gem.w;
  float low = page.mark.w * sat(1. + min(0., page.gem.z - ${FloorHockey.ICE} - .004) * 6.);
  dark *= 1. - low * mix(.42, .55, night) * sm(.62, 1., off) * exp(-pow(max(off - 1., 0.) / .30, 2.));
  // The light of a goal comes a little way out over the ice.
  vec2 far = vec2(p.x * .8, abs(p.y) - page.rink.y);
  e += page.score.xyz * page.score.xyz * sat(page.score.w * sign(p.y)) * exp(-dot(far, far) / .22) * mix(.5, .35, night);
  vec3 c = seen(e);
  // The line nobody's mallet crosses, let in in brass.
  float line = (1. - sm(.010 - w * .5, .010 + w * .5, abs(p.y))) * .75;
  c = mix(c, seen(lit(vPlace, vec3(0., 0., 1.), vec3(.55, .39, .17), .3)), line);
  pale = max(pale, line);
  float edge = 1. - sm(-w, w, d - .02);
  float k = there * edge;
  colour = vec4(c * pale * dark * k, 1. - mix(1., (1. - pale) * dark, k));
}
"""

    /** Only in the way: what goes down by a goal is seen through that alone, and what comes up in the middle is behind the ice
     *  until it is over it. */
    const val LID = """
in vec2 vOn; in vec3 vPlace; out vec4 colour;
void main() {
  vec2 far = abs(vOn); far.y -= page.rink.y;
  if (far.y > 0. && far.y < page.goal.z && far.x < page.goal.x + .02) discard;
  colour = vec4(0.);
}
"""

    /** All of it faded into the ground, for whoever asked for less motion. */
    const val VEIL = """
in vec2 vP; out vec4 colour;
void main() { colour = vec4(page.ground.xyz * mix(1., .55, page.sun.w), 1.) * page.goal.w; }
"""
}
