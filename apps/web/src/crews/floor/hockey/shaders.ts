// The ice of air hockey, the wall round it, and what goes with them (paint.ts): the iPhone's FloorHockeyShader, line for
// line, with a wall that can go round a rink of any size.
import { GROUND, HEAD, LIGHT, SOLID_FS } from "../shaders";
import { CELLS } from "./fence";

/** How much of the ice is seen, and how much of what is under it is not. */
const PALE = { day: 0.66, night: 0.5 };
/** How deep a goal looks. */
const DEEP = 0.2;

/** `vOn` is in the rink's own lengths, however large it is drawn on its way. */
export const ICE_VS = `${HEAD}
layout(location=0) in vec2 aPos; uniform mat4 uView; uniform vec4 uAt; uniform vec4 uRink; uniform float uIce;
out vec2 vOn; out vec3 vAt;
void main(){ vOn=aPos*(uRink.xy+40.); vAt=vec3(uAt.xy+vOn*uAt.z,uIce); gl_Position=uView*vec4(vAt,1.); }`;

const RINK = `
in vec2 vOn; in vec3 vAt;
uniform vec4 uRink; // half its sides, the round of its corners, how much ice there is
uniform vec4 uGoal; // half a goal, how high the wall is, how deep a goal is, and how low the glass stands`;

export const ICE_FS = `${HEAD}${RINK}
uniform vec4 uScore; // the light in the goal just scored in: less than nothing for the near one
uniform mat4 uView; uniform vec3 uPaper, uClay, uNotch;
${LIGHT}
${GROUND}
out vec4 o;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p = vOn; float w = max(fwidth(p.x),fwidth(p.y)), d = box(p,uRink.xy,uRink.z), there = uRink.w;
  bool gap = abs(p.x) < uGoal.x+.02; float past = abs(p.y)-uRink.y;
  if (d > .02 && !(gap && past < uGoal.z)) {
    // the rest of the floor is quieter than the rink, or it would be looked at
    vec4 s = uView*vec4(vAt,1.); float a = mix(.62,.55,uDark)*there*smoothstep(.02,.02+w,d);
    o = vec4(ground((s.xy/s.w*vec2(.5,-.5)+.5)*uSee),1.)*a; return;
  }
  if (past > 0. && gap) {
    // a goal: a hole the glass goes down by, darkest under the edge of the ice
    float end = box(vec2(p.x,past-uGoal.z*.5), vec2(uGoal.x+.02,uGoal.z*.5), .05);
    // seen from a little toward the reader, so what is seen of its sides is the one that is further off
    vec3 see = normalize(vAt-uEye); float lean = see.y/max(-see.z,.1)*${DEEP};
    float back = p.y > 0. ? uGoal.z-past : past;
    float up = smoothstep(lean+w,lean-w,back)*clamp(1.-back/max(lean,.001)*.55,0.,1.);
    vec3 clay = uClay*mix(.86,.62,uDark);
    vec3 deep = uNotch*mix(.40,.20,uDark)*mix(.72,1.,smoothstep(0.,-.09,end));
    vec3 c = mix(deep,clay,up);
    // its lip is rolled, as every edge here is
    c = mix(c, mix(vec3(.985,.98,.965),vec3(.5,.53,.62),uDark), smoothstep(-.018-w,-.018+w,end)*.9);
    float a = (1.-smoothstep(-w,w,end))*there;
    float mine = clamp(uScore.w*sign(p.y),0.,1.);
    c = mix(c, uScore.rgb*mix(.86,1.08,up), mine*smoothstep(-.012+w,-.02-w,end));
    float under = mix(.62,.55,uDark)*there*(1.-a/max(there,.001));
    o = vec4(c*a+uGround*under, a+under); return;
  }
  // glaze over the puzzles: pale, and level
  vec3 e = lit(vAt,vec3(0.,0.,1.),uPaper*uPaper,.9);
  float pale = mix(${PALE.day},${PALE.night},uDark);
  // the wall keeps the low sun off the ice beside it, and off what is under that
  vec2 q = p+uSun.xy*(uGoal.y/max(uSun.z,.12));
  float shut = smoothstep(-.02,.03,box(q,uRink.xy,uRink.z))*mix(1.,smoothstep(-.05,.05,abs(q.x)-uGoal.x),step(uRink.y-.02,abs(q.y)));
  // by night, where the glass is the lamp, all of it is a little darker than the floor is
  float dark = (1.-shut*mix(.26,.2,uDark)*(1.-uEven))*(1.-.3*uDark*uIced*(1.-uEven));
  // from above there is only what is close against the wall that has a little less
  dark *= 1.-.16*uEven*smoothstep(-.16,0.,d);
  // the glass takes light from close round its foot, so its shade is a soft ring that goes with it
  float off = length(vAt.xy-uGem.xy-vec2(.2,-.2)*uGem.z)/uGem.z;
  float low = uEven*clamp(1.+min(0.,uGoal.w-vAt.z-.004)*6.,0.,1.);
  dark *= 1.-low*mix(.42,.55,uDark)*smoothstep(.62,1.,off)*exp(-pow(max(off-1.,0.)/.30,2.));
  // the light of a goal comes a little way out over the ice
  vec2 far = vec2(p.x*.8,abs(p.y)-uRink.y);
  e += uScore.rgb*uScore.rgb*clamp(uScore.w*sign(p.y),0.,1.)*exp(-dot(far,far)/.22)*mix(.5,.35,uDark);
  vec3 c = out_(e);
  // the line nobody's mallet crosses, let in in brass
  float line = (1.-smoothstep(.010-w*.5,.010+w*.5,abs(p.y)))*.75;
  c = mix(c, out_(lit(vAt,vec3(0.,0.,1.),vec3(.55,.39,.17),.3)), line); pale = max(pale,line);
  float k = there*(1.-smoothstep(-w,w,d-.02));
  o = vec4(c*pale*dark*k, 1.-mix(1.,(1.-pale)*dark,k));
}`;

/**
 * Only in the way: what goes down by a goal is seen through that alone, and what comes up in the middle is behind the
 * ice until it is over it.
 */
export const LID_FS = `${HEAD}${RINK}
out vec4 o;
void main(){ vec2 far=abs(vOn); far.y-=uRink.y; if (far.y > 0. && far.y < uGoal.z && far.x < uGoal.x+.02) discard; o=vec4(0.); }`;

/** All of it faded into the ground, for whoever asked for less motion. */
export const VEIL_FS = `${HEAD}
uniform vec4 uVeil; out vec4 o; void main(){ o=vec4(uVeil.rgb,1.)*uVeil.a; }`;

/** The wall, each point of it as high as that place round it is now (shapes.ts, \`wallMesh\`; fence.ts, \`around\`). */
export const WALL_VS = `${HEAD}
layout(location=0) in vec3 aOf; layout(location=1) in vec2 aWay; layout(location=2) in vec2 aOut; layout(location=3) in vec3 aNor;
uniform mat4 uView; uniform vec4 uAt; uniform vec4 uHalf; // half its sides, its corners' round, half a goal
uniform float uHigh; uniform float uHeights[${CELLS}];
out vec3 vNor, vAt, vP; out float vFace;
float around(vec2 p){
  vec2 q=p/uHalf.xy; q/=max(max(abs(q.x),abs(q.y)),1e-5); float all=4.*(uHalf.x+uHalf.y);
  if (q.y >= 1.-1e-5) return (q.x+1.)*uHalf.x/all;
  if (q.x >= 1.-1e-5) return (2.*uHalf.x+(1.-q.y)*uHalf.y)/all;
  if (q.y <= -1.+1e-5) return (2.*uHalf.x+2.*uHalf.y+(1.-q.x)*uHalf.x)/all;
  return min(1.-1e-6,(4.*uHalf.x+2.*uHalf.y+(q.y+1.)*uHalf.y)/all);
}
void main(){
  vec2 in_ = aOf.xy*(uHalf.xy-uHalf.z)+aWay*uHalf.z+vec2(aOf.z*uHalf.w,0.);
  // its own y goes up the screen and the way round is told by the floor's, which goes down
  float at=around(vec2(in_.x,-in_.y))*${CELLS}.; int i=int(floor(at)); float up=mix(uHeights[i%${CELLS}],uHeights[(i+1)%${CELLS}],fract(at));
  vP=vec3(in_+aWay*aOut.x*uAt.z,0.); vFace=0.; vNor=aNor;
  vAt=vec3(uAt.xy+vP.xy,aOut.y*uAt.z-(1.-up)*(uHigh*uAt.z+.09)); gl_Position=uView*vec4(vAt,1.);
}`;
/** Lit as whatever stands here is. One that comes up out of the ground is not seen through that. */
export const WALL_FS = SOLID_FS.replace(
  "void main(){",
  "uniform float uLow;\nvoid main(){ if (vAt.z < uLow) discard;",
);
