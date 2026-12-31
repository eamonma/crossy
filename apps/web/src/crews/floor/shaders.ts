// How the floor is lit (painter.ts). One light for everything: a sun or a moon, the sky and what it is
// reflected from, the lamp in the crystal, and whatever stands between. Colours are lit squared, near enough to
// how light adds, and rooted at the end.
import { ACROSS } from "./glass";
import { COLLAR, DIMPLE } from "./look";
import { BELL_FOOT, RIBS } from "./mesh";

/** The one warm metal: today's stop on the table, and the bell. */
const BRASS = "vec3(.74,.57,.33)";

export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
`;
export const LIGHT = `
const vec3 UP = vec3(0.,0.,1.);
uniform vec3 uEye, uSun, uSunCol, uSky, uEarth;
uniform vec4 uLamp; uniform vec3 uLampCol;
uniform vec4 uTable;
uniform vec4 uGem; uniform sampler2D uCaustic; uniform float uDark, uDim;
uniform float uEven, uIced; // over a rink: how far the light is one lamp above, and how much ice there is
vec3 sunAt(vec3 p){
  vec3 s = vec3(1.);
  if (uTable.w > 0.) {
    float t = (uTable.z-p.z)/max(uSun.z,.12);
    vec3 q = p+uSun*t-uTable.xyz; float soft = .02+.16*max(t,0.);
    s *= 1.-mix(.72,.5,uDark)*step(0.005,t)*(1.-smoothstep(uTable.w-soft,uTable.w+soft,length(q)));
  }
  if (uGem.w > .001) { // through the crystal, or out of its reach
    vec2 u = (p.xy-uGem.xy)/(uGem.z*${ACROSS.toFixed(1)})+.5;
    vec2 e = smoothstep(vec2(0.),vec2(.06),u)*smoothstep(vec2(0.),vec2(.06),1.-u);
    vec3 k = texture(uCaustic,u).rgb*4.; k += max(k-1.,0.)*1.3; s *= mix(vec3(1.), k, uGem.w*e.x*e.y);
  }
  return s;
}
vec3 env(vec3 r){
  float h = .5+.5*dot(r,UP);
  vec3 c = mix(uEarth*.7, uSky*1.25, smoothstep(.1,.9,h));
  // under one lamp there is only that above, and the room round about is dark: clear glass shows that at its rim
  c *= mix(1., .04+.96*smoothstep(.25,.9,r.z), uEven);
  return c + uSky*mix(1.6,.5,uEven)*smoothstep(.62,.92,dot(r,normalize(uSun+UP*.55+vec3(-.2,0.,.3))));
}
vec3 lit(vec3 p, vec3 n, vec3 a, float gloss){
  vec3 v = normalize(uEye-p), r = reflect(-v,n);
  float nl = dot(n,uSun);
  vec3 sun = nl > -.2 ? sunAt(p)*uSunCol : uSunCol;
  vec3 c = a*(mix(uEarth,uSky,.5+.5*dot(n,UP)) + sun*max(0.,(nl+.12)/1.12));
  float f = .035+.55*pow(1.-clamp(dot(n,v),0.,1.),5.);
  float rs = max(dot(r,uSun),0.);
  c += gloss*(env(r)*f + sun*(pow(rs,420.)*1.5+pow(rs,34.)*.055)*(1.-uEven)); // a large soft lamp has no glint
  if (uLamp.w > 0.) {
    vec3 l = uLamp.xyz-p; float d = length(l); l /= d;
    float away = d/uLamp.w; float k = 1./(1.+5.5*away*away); k *= smoothstep(2.1,.5,away);
    float ln = max(dot(n,l),0.);
    c += uLampCol*k*(a*(ln*.86+.14) + gloss*(pow(max(dot(r,l),0.),70.)*.5+pow(max(dot(r,l),0.),9.)*.05));
  }
  return c;
}
vec3 out_(vec3 c){ c = max(c,0.); c = c/(1.+max(max(c.r,max(c.g,c.b))-.92,0.)*.75); return sqrt(c); }
`;

const TURN = `
vec3 spin(vec4 q, vec3 v){ vec3 t = 2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }`;

/** A slab cut to its own size: only its corners are the shape's own. */
export const SLAB_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aFace;
layout(location=3) in vec4 iAt;    // place, scale
layout(location=4) in vec4 iTurn;
layout(location=5) in vec4 iShows; // how far in, at rest, colour, how far alone and 2 more when ringed
layout(location=6) in vec4 iPuzzle; // layer, first square, columns, rows
layout(location=7) in vec4 iMore;  // squares placed, of the month that is lit, whose alone, on the floor
layout(location=8) in vec4 iGlow;  // light through it, where that is brightest, how much of it is there
layout(location=9) in vec4 iSize;  // wide, high, and where it lay
uniform mat4 uView;
${TURN}
out vec2 vL; out vec3 vNor; out vec3 vAt;
flat out vec4 vShows, vPuzzle, vMore, vGlow; flat out float vFace, vScale; flat out vec3 vX, vY, vO; flat out vec2 vSize;
float cut(float v, float w){ float a=abs(v); return sign(v)*(a <= .45 ? a/.45*(w*.5-.05) : w*.5-.05+(a-.45)); }
void main(){
  vL = vec2(cut(aPos.x,iSize.x), cut(aPos.y,iSize.y));
  vec3 p = spin(iTurn, vec3(vL, aPos.z)*iAt.w)+iAt.xyz;
  vNor = spin(iTurn,aNor); vAt = mix(vec3(iSize.zw,0.)+vec3(vL,aPos.z), p, iMore.w); vScale = iAt.w; vSize = iSize.xy;
  vX = spin(iTurn,vec3(1.,0.,0.)); vY = spin(iTurn,vec3(0.,1.,0.)); vO = iAt.xyz;
  vShows = iShows; vPuzzle = iPuzzle; vMore = iMore; vGlow = iGlow; vFace = aFace;
  gl_Position = uView*vec4(p,1.);
}`;

export const SLAB_FS = `${HEAD}
in vec2 vL; in vec3 vNor; in vec3 vAt;
flat in vec4 vShows, vPuzzle, vMore, vGlow; flat in float vFace, vScale; flat in vec3 vX, vY, vO; flat in vec2 vSize;
uniform sampler2D uSquares; uniform sampler2DArray uField, uBlocks;
uniform vec3 uPeople[13]; uniform vec3 uPaper, uBlock, uClay, uRing;
uniform vec4 uMonth; // one month in the light (rings.ts): what the others keep, what it has over that and besides, the ground
uniform float uShine; // boards that shine by themselves in the dark
uniform sampler2D uPicture; uniform mat4 uPicView; uniform vec4 uPicAt; uniform float uPic;
${LIGHT}
out vec4 o;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float lot(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 n = normalize(vNor); vec3 c; float gloss = 1.;
  vec2 uv = vec2(vL.x,-vL.y)/vSize+.5;
  float d = -box(vL, vSize*.5, .05); vec2 fw0 = fwidth(vL)/vSize;
  float ring = step(1.5,vShows.w), alone = vShows.w-2.*ring;
  float shine = 0.;
  if (vFace > .5) { c = uClay; gloss = vFace < 1.5 ? .05 : .15; }
  else if (vPuzzle.x < -.5) c = uPaper;
  else {
    float L = vPuzzle.x; vec2 size = vPuzzle.zw;
    vec2 fill = 1.-.030/vSize;
    vec2 b = (uv-.5)/fill+.5; vec2 g = b*size;
    vec2 fw = max(fw0/fill*size, vec2(1e-4)); float pw = max(fw.x,fw.y);
    float inside = 1.-smoothstep(-.7,.7,box((b-.5)*size,size*.5,0.)/pw);
    float wake = vShows.z;
    { float a = length(uLamp.xyz-vAt)/uLamp.w; wake = max(wake, 1.-smoothstep(.25,1.25,a)); }
    vec2 h = g-.5; vec2 f0 = floor(h); vec2 k = clamp((h-f0-.5)/fw+.5,0.,1.);
    float dark=0., in_=0.; vec3 crisp=vec3(0.);
    bool played = vShows.y < .999 || alone > .001;
    ivec2 last = ivec2(size)-1;
    for (int j=0;j<2;j++) for (int i=0;i<2;i++) {
      ivec2 q = clamp(ivec2(f0)+ivec2(i,j), ivec2(0), last);
      int at = int(vPuzzle.y+.5)+q.y*int(size.x+.5)+q.x;
      vec4 e = texelFetch(uSquares, ivec2(at & 1023, at >> 10), 0)*255.;
      float w = (i==0?1.-k.x:k.x)*(j==0?1.-k.y:k.y);
      if (e.r > 254.5) dark += w;
      else if (played && e.r < 253.5) {
        float behind = vShows.x*vMore.x-(floor(e.b+.5)*256.+floor(e.a+.5))-.5;
        float a = step(0.,behind)*(mix(.52,.66,uDark)+.40*clamp(1.-behind/9.,0.,1.)*(1.-vShows.y));
        a *= mix(1., mod(floor(vMore.z/exp2(floor(e.g+.5))+.0001),2.), alone);
        crisp += w*a*uPeople[int(e.r+.5)]; in_ += w*a;
      }
    }
    dark = mix(dark, texture(uBlocks,vec3(b,L)).r, smoothstep(.3,.75,pw))*inside;
    vec4 f = texture(uField,vec3(b,L))*.8;
    vec3 rested = uPaper*(1.-f.a)+f.rgb;
    vec3 face = played ? mix(uPaper*(1.-in_)+crisp, rested, vShows.y*(1.-alone)) : rested;
    float tint = played ? mix(in_, f.a, vShows.y*(1.-alone)) : f.a;
    face = mix(uPaper, face, wake);
    if (pw < .16) { vec2 l = abs(fract(g-.5)-.5)/fw; face *= 1.-(1.-clamp(min(l.x,l.y),0.,1.))*.10*smoothstep(.16,.07,pw); }
    float full = pow(wake,.8);
    // from far off a board is one glazed stone, and its black squares are under the glaze
    dark *= mix(1.,.66,smoothstep(.22,.5,pw));
    // under the ice the glass has to be the darkest thing, and black squares are most of what there is to see
    dark *= 1.-uIced*mix(.62,.35+.25*uEven,uDark);
    face = mix(face, mix(uPaper*mix(.86,.74,uDark), uBlock, full), dark*mix(.30,1.,full));
    c = mix(uPaper, face, inside);
    shine = tint*(1.-dark)*inside*wake;
    if (uPic > .001 && vMore.w > .5) { // every square of the crew's a square of one picture
      vec2 many = size;
      vec2 m = (floor(clamp(uv*many,vec2(0.),many-.001))+.5)/many;
      vec2 k2 = vec2(m.x-.5,.5-m.y)*vSize*vScale; vec3 w = vO + vX*k2.x + vY*k2.y;
      vec4 s = uPicView*vec4(w,1.); vec2 u = (s.xy/s.w-uPicAt.xy)/uPicAt.zw*vec2(.5,-.5)+.5;
      vec4 t = all(greaterThan(u,vec2(0.))) && all(lessThan(u,vec2(1.))) ? textureLod(uPicture,u,.6) : vec4(0.);
      float turn_ = smoothstep(0.,.16,uPic*1.16-lot(floor(uv*many)+vPuzzle.x*17.));
      float on = turn_*step(.5,t.a);
      vec3 white = pow(t.rgb/max(t.a,.01),vec3(1.5))*mix(vec3(1.),vec3(.9,.95,1.05),uDark);
      vec2 l = abs(fract(uv*many-.5)-.5); white *= 1.-.10*(1.-smoothstep(0.,.10,min(l.x,l.y)));
      c = mix(c*(1.-.42*turn_), white, on); shine = mix(shine*(1.-.3*turn_), mix(.0,.9,uDark), on);
    }
    // the glaze stands a little proud in the middle of each slab
    vec2 q = uv-.5; n = normalize(n + (vX*q.x-vY*q.y)*.075);
  }
  vec3 a = c*c;
  if (ring > .5 && vFace < .5) {
    a = mix(a, uPaper*uPaper, 1.-smoothstep(.066,.072,d)); a = mix(a, uRing*uRing, 1.-smoothstep(.042,.048,d));
  }
  vec3 e = lit(vAt, n, a, gloss);
  if (uShine > 0.) e += a*shine*uShine;
  if (vGlow.x > .001 && vFace < .5) { // held before a light: the clay is thin enough to see it through
    vec2 q = uv-vGlow.yz; float hot = exp(-dot(q,q)/.028), wide = exp(-dot(q,q)/.17);
    vec3 clear = mix(vec3(1.,.95,.86), vec3(1.), .4);
    vec3 paper = a/max(dot(uPaper*uPaper,vec3(.333)),.02);
    vec3 tone = mix(a*2.1, vec3(dot(a,vec3(.3,.5,.2)))*2.1+.12, .22);
    vec3 thin = mix(paper, mix(tone, vec3(.9), hot*.35), clamp(shine*1.6,0.,1.));
    e = mix(e, thin*clear*(.07+.72*wide+.85*hot), vGlow.x);
  }
  // only how much light there is changes, and never its colour: a puzzle's colours are its people's
  e = (e+a*uMonth.z*vMore.y)*(uMonth.x+uMonth.y*vMore.y)*mix(uMonth.w,1.,step(.5,vMore.w));
  // coming and going it is seen through, a little more or less of it at each point
  o = vec4(out_(e*(1.-uDim*step(.5,vMore.w))), vGlow.w > .999 ? 1. : clamp(vGlow.w+(lot(gl_FragCoord.xy)-.5)*.24*step(.001,vGlow.w),0.,1.));
}`;

/** A soft shade on the ground under each slab, of the slab's own shape. */
export const SHADE_VS = `${HEAD}
layout(location=0) in vec2 aPos; layout(location=1) in vec4 iAt; layout(location=2) in vec4 iHow; layout(location=3) in vec4 iSize; // place, turn | soft, dark, round | wide, high
uniform mat4 uView; out vec2 vP; flat out vec4 vM; flat out vec2 vSize;
void main(){ vP=aPos*(iSize.xy*.5+iHow.x*1.5); vM=iHow; vSize=iSize.xy; float c=cos(iAt.w), s=sin(iAt.w); gl_Position=uView*vec4(iAt.xy+vec2(vP.x*c-vP.y*s, vP.x*s+vP.y*c),iAt.z,1.); }`;
export const SHADE_FS = `${HEAD}
in vec2 vP; flat in vec4 vM; flat in vec2 vSize; uniform vec3 uShade; out vec4 o;
void main(){ float r=min(vM.z,min(vSize.x,vSize.y)*.5); vec2 q=abs(vP)-vSize*.5+r; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r; float a=1.-smoothstep(-vM.x,vM.x*1.3,d); o=vec4(uShade,a*a*vM.y); }`;

/** What stands on the floor and is made of one thing: the table, a chair, the bell. */
export const SOLID_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aFace;
uniform mat4 uView, uModel; out vec3 vNor, vAt, vP; out float vFace;
void main(){ vec4 p = uModel*vec4(aPos,1.); vAt=p.xyz; vP=aPos; vNor=mat3(uModel)*aNor; vFace=aFace; gl_Position=uView*p; }`;
/**
 * uKind: 4 is brass. 1 is the table, whose rim turns round the seat and has a dimple for a thumb, the ribs and the sign cut
 * into it; 2 a chair, with a seat of its own colour; 3 the bell's foot, with a mark cut into that.
 */
export const SOLID_FS = `${HEAD}
in vec3 vNor, vAt, vP; in float vFace; uniform mat4 uModel; uniform vec4 uColour; uniform vec3 uInner; uniform float uGloss, uKind, uTurned, uAway; uniform sampler2D uTop;
${LIGHT}
out vec4 o;
const float PI = 3.14159265;
vec4 top(vec2 p){ return texture(uTop, p*.5*vec2(1.,-1.)+.5); }
void main(){
  vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n;
  vec3 c = uColour.rgb; float shade = 1., gloss = uGloss;
  if (uKind > .5 && uKind < 1.5) {
    float r = length(vP.xy);
    if (vFace > .5 && vFace < 1.5) {
      // the seat and the ring round it stand still, and the rim goes round them
      float s = sin(uTurned), k = cos(uTurned); vec2 fixed_ = vec2(k*vP.x-s*vP.y, s*vP.x+k*vP.y);
      vec4 t = top(r < ${COLLAR.toFixed(3)} ? fixed_ : vP.xy); c = mix(c, t.rgb/max(t.a,.01), t.a);
      float groove = 1.-smoothstep(.004,.011,abs(r-${COLLAR.toFixed(3)})); shade *= 1.-.5*groove;
      // where a thumb goes: a shallow dish, in shadow on the side the light comes from
      vec2 q = (vP.xy-vec2(0.,-${DIMPLE.at.toFixed(3)}))/${DIMPLE.r.toFixed(3)}; float d = length(q);
      if (d < 1.12) {
        float e = fwidth(d), in_ = 1.-smoothstep(1.-e,1.+e,d);
        vec2 w = normalize(mat2(uModel)*q+1e-5);
        float steep = sin(PI*clamp(d,0.,1.)); n = normalize(n-vec3(w*steep*.7*in_,0.));
        float from = dot(w,normalize(uSun.xy));
        shade *= mix(1., 1.-.20*(1.-d*d*d)-.36*smoothstep(-.35,.8,from*d)*smoothstep(1.,.8,d), in_);
        // its lip, rounded over
        float lip = 1.-smoothstep(.0,.10,abs(d-1.03)); n = normalize(n+vec3(w*lip*.28*(1.-in_),0.));
        gloss *= 1.+.5*in_;
      }
      // today, where the dimple is when nothing is turned: a small brass stop at the ring's edge
      vec2 u = fixed_-vec2(0.,-${COLLAR.toFixed(3)}); float stop = max(abs(u.x)*1.45-u.y*.62-.062, max(u.y-.030,-u.y-.10));
      float at = (1.-smoothstep(-fwidth(stop),fwidth(stop),stop))*uAway; c = mix(c, ${BRASS}, at); shade = mix(shade,1.,at);
    } else if (vFace > 1.5) {
      float a = atan(vP.y,vP.x)*${RIBS}.; float fine = 1.-smoothstep(1.2,2.6,fwidth(vP.x*${RIBS}.)+fwidth(vP.y*${RIBS}.));
      vec2 w = normalize(mat2(uModel)*vec2(-vP.y,vP.x)); n = normalize(n+vec3(w*sin(a)*.5*fine,0.));
      shade *= mix(.9, 1.-.24*(.5-.5*cos(a)), fine);
    }
  }
  if (uKind > 1.5 && uKind < 2.5) c = mix(c, uInner, clamp(vFace,0.,1.));
  if (uKind > 2.5 && uKind < 3.5) {
    vec4 t = texture(uTop, vec2(vP.x,-vP.z)/${BELL_FOOT.toFixed(3)}+vec2(.5,1.)); // its front, with the mark
    c = mix(c, t.rgb/max(t.a,.01), t.a*step(.5,vFace)*step(vP.y,0.)*step(abs(vP.x),${(BELL_FOOT / 2).toFixed(3)}));
    if (vFace < .5 && vP.z > ${(BELL_FOOT - 0.01).toFixed(3)}) shade *= 1.-.5*smoothstep(.95,.7,length(vP.xy)); // under the dome
  }
  vec3 e = lit(vAt,n,c*c*shade,gloss*mix(.6,1.,shade));
  if (uKind > 3.5) { // brushed brass: it takes the room in its own colour, softly, and has no glint
    vec3 v = normalize(uEye-vAt), r = reflect(-v,n); float ln = max(dot(n,normalize(uLamp.xyz-vAt)),0.);
    float up = .5+.5*r.z, bar = smoothstep(.15,.95,dot(r,normalize(vec3(-.5,.62,.6))));
    e = e*.42 + c*c*(uSky*mix(.35,1.5,up*up)+uSunCol*bar*bar*.62)*mix(1.,2.3,uDark); }
  o = vec4(out_(e*(1.-uDim)), uColour.a);
}`;

/** A chair in frosted glass (painter.ts, `drawKept`): what is behind it, spread and dimmed, in its own colour. */
export const FROST_FS = `${HEAD}
in vec3 vNor, vAt, vP; in float vFace; uniform vec3 uColour; uniform sampler2D uScene; uniform vec2 uSee; uniform float uBlur;
${LIGHT}
out vec4 o;
void main(){
  vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n;
  vec2 at = gl_FragCoord.xy+n.xy*uBlur*.6; vec3 behind = vec3(0.); float sum = 0.;
  for (int i=0;i<20;i++) { // round and out, as far as the ground glass spreads it
    float k = sqrt((float(i)+.5)/20.), a = float(i)*2.39996; vec2 q = (at+vec2(cos(a),sin(a))*k*uBlur)/uSee;
    float w = 1.-.6*k; vec3 s = texture(uScene,clamp(q,.001,.999)).rgb; behind += s*s*w; sum += w; }
  behind /= sum;
  vec3 v = normalize(uEye-vAt); float seat = clamp(vFace,0.,1.);
  vec3 c = mix(uColour, vec3(1.), .28)*mix(1.,.88,seat);
  float edge = pow(1.-clamp(dot(n,v),0.,1.),2.);
  // Mostly its own colour, so that it is a chair on any ground, and thicker where it is seen along
  vec3 body = lit(vAt,n,c*c,.55)+c*c*mix(.05,.10,uDark);
  vec3 through = behind*mix(vec3(1.),c*c*1.6,.52)+mix(c*c,vec3(1.),.35)*mix(.10,.085,uDark);
  vec3 e = mix(through, body, clamp(.24+.62*edge+.04*seat,0.,1.))+vec3(.9,.95,1.)*edge*mix(.10,.05,uDark);
  o = vec4(out_(e*(1.-uDim)),1.);
}`;

/** An animal's picture, standing on the floor and turned to the reader. */
export const FIGURE_VS = `${HEAD}
layout(location=0) in vec2 aPos; uniform mat4 uView; uniform vec3 uFoot, uX, uY, uNear; uniform vec2 uUp2; out vec2 vUv;
void main(){ vUv=aPos*.5+.5; vec3 p=uFoot+uX*(aPos.x*.5)+uY*(uUp2.x+(.5-vUv.y)*uUp2.y);
  vec4 c=uView*vec4(p,1.), f=uView*vec4(uFoot+uNear,1.); gl_Position=vec4(c.xy,f.z/f.w*c.w,c.w); }`;
export const FIGURE_FS = `${HEAD}
in vec2 vUv; uniform sampler2DArray uPicture; uniform float uLayer, uAlpha; uniform vec3 uTint; uniform vec2 uFrom; out vec4 o;
void main(){ vec4 t=texture(uPicture,vec3(vUv,uLayer));
  // the side the light comes from
  float s=dot(vUv-.5,uFrom); o=vec4(t.rgb*uTint*(1.+s*.9),t.a)*uAlpha; }`;
/** The shadow it throws, longer and softer the lower the light. */
export const THROWN_VS = `${HEAD}
layout(location=0) in vec2 aPos; uniform mat4 uView; uniform vec3 uFoot, uLong, uWide; uniform float uSpread; out vec2 vUv; out float vK;
void main(){ float k=aPos.y*.5+.5; float w=mix(1.,uSpread,k); vUv=vec2(aPos.x*.5*w,k); vK=w; vec3 p=uFoot+uLong*k+uWide*aPos.x*.5*w; gl_Position=uView*vec4(p,1.); }`;
export const THROWN_FS = `${HEAD}
in vec2 vUv; in float vK; uniform sampler2DArray uPicture; uniform float uLayer, uDarkness, uFootAt; uniform vec3 uShade; out vec4 o;
void main(){ float x=vUv.x/vK+.5; float y=uFootAt*(1.-vUv.y); float l=mix(1.2,5.,vUv.y);
  float a=textureLod(uPicture,vec3(x,y,uLayer),l).a*smoothstep(0.,.08,x)*smoothstep(1.,.92,x)*smoothstep(0.,.05,y); a*=uDarkness*mix(1.,.35,vUv.y); o=vec4(uShade*a,a); }`;

/** The ground under it all, lit where it lies, and the light the crystal gathers on it. */
export const BACK_VS = `${HEAD}
layout(location=0) in vec2 aPos; out vec2 vS; void main(){ vS=aPos; gl_Position=vec4(aPos,.9999,1.); }`;
export const GROUND = `
uniform vec2 uSee, uMid; uniform vec3 uGround, uFar; uniform float uReach;
uniform vec3 uEyeAt, uEyeX, uEyeY, uEyeZ; uniform float uFar_; // to find the ground under each pixel
uniform float uSunShare; uniform vec3 uAmb, uLampOn; uniform vec4 uLampAt, uGemAt;
vec3 ground(vec2 p){ float r=length((p-uMid)*vec2(1.,1.08))/uReach;
  vec3 c=mix(uGround,uFar,smoothstep(.1,1.25,r));
  vec3 d = uEyeX*(p.x-uSee.x*.5)/uFar_-uEyeY*(p.y-uSee.y*.5)/uFar_-uEyeZ; float t=(-.074-uEyeAt.z)/min(d.z,-.01); vec3 g=uEyeAt+d*t;
  vec3 l = uAmb;
  if (uGemAt.w > .001) { vec2 u=(g.xy-uGemAt.xy)/(uGemAt.z*${ACROSS.toFixed(1)})+.5; vec2 e=smoothstep(vec2(0.),vec2(.06),u)*smoothstep(vec2(0.),vec2(.06),1.-u);
      l += uSunShare*(mix(vec3(1.),texture(uCaustic,u).rgb*4.,uGemAt.w*e.x*e.y)-1.); }
  if (uLampAt.w > 0.) { vec3 to=uLampAt.xyz-g; float n=length(to)/uLampAt.w; float k=1./(1.+5.5*n*n)*smoothstep(2.1,.5,n); l += uLampOn*k*(.14+.86*normalize(to).z); }
  return min(sqrt(max(c*c*l,0.)),vec3(1.)); }`;
export const BACK_FS = `${HEAD}
in vec2 vS; uniform sampler2D uCaustic; out vec4 o;
${GROUND}
void main(){ vec2 p=(vS*vec2(.5,-.5)+.5)*uSee;
  float n=fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); o=vec4(ground(p)+(n-.5)/200.,1.); }`;

export const COPY_FS = `${HEAD}
in vec2 vS; uniform sampler2D uScene; out vec4 o; void main(){ o=vec4(texture(uScene,vS*.5+.5).rgb,1.); }`;

/**
 * The crystal (glass.ts). The light is followed through it as glass takes it: in at the dome, off the far side where
 * it is turned back, and out at the foot on to whatever is really there. Red, green and blue each their own way.
 */
export const GEM_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aFace;
uniform mat4 uView, uModel; out vec3 vP, vN, vAt; out float vFace;
void main(){ vP=aPos; vN=aNor; vFace=aFace; vec4 p=uModel*vec4(aPos,1.); vAt=p.xyz; gl_Position=uView*p; }`;
export const GEM_FS = `${HEAD}
in vec3 vP, vN, vAt; in float vFace;
uniform mat4 uView; uniform mat3 uIn; uniform vec3 uGemAt; uniform float uGemK, uHolds, uOnFoot, uFront, uHalf, uWall, uSeed; uniform vec2 uBall; uniform vec3 uGlow; uniform sampler2D uScene, uBoard;
${LIGHT}
out vec4 o;
vec3 behind(vec3 p, vec3 d){ // out of the glass and on to the floor, as it is on the screen
  float t = d.z < -.02 ? -p.z/d.z : 4.; t = clamp(t,0.,30.);
  vec4 s = uView*vec4(p+d*t,1.); vec2 u = s.xy/s.w*.5+.5;
  vec3 c = texture(uScene, clamp(u,.002,.998)).rgb; return c*c;
}
vec3 here(vec3 p){ // what lies on the foot itself, as it is on the screen
  vec4 s = uView*vec4(p,1.); vec3 c = texture(uScene, clamp(s.xy/s.w*.5+.5,.002,.998)).rgb; return c*c;
}
vec4 board(vec2 q){ vec2 u=q/uHalf*.5+.5; vec2 e=step(abs(u-.5),vec2(.5)); return texture(uBoard,u)*e.x*e.y; }
// the light inside it: a small bright seed, and the glass round that filled with it
vec3 seed(vec3 p, vec3 d, float far){ vec3 m=vec3(0.,0.,uSeed)-p; float t=clamp(dot(m,d),0.,far); vec3 e=m-d*t; float q=dot(e,e); return uGlow*(exp(-q/.006)*1.5+exp(-q/.05)*.32+exp(-q/.45)*.13); }
vec3 go(vec3 p, vec3 n, vec3 v, float ior){
  vec3 d = refract(v, n, 1./ior); vec3 at = p; vec3 c = vec3(0.); float left = 1.;
  for (int i=0;i<5;i++) {
    float base = d.z < -1e-4 ? -at.z/d.z : 1e5; float side = 1e5; vec3 k = vec3(0.);
    float a = dot(d.xy,d.xy), b = dot(at.xy,d.xy);
    if (a > 1e-6) { float t = (-b+sqrt(max(b*b-a*(dot(at.xy,at.xy)-1.),0.)))/a; vec3 e = at+d*t; if (t > 1e-3 && e.z <= uWall) { side = t; k = vec3(-e.xy,0.); } }
    vec3 m = at-vec3(0.,0.,uBall.x); b = dot(m,d); float t = -b+sqrt(max(b*b-dot(m,m)+uBall.y*uBall.y,0.)); vec3 e = at+d*t;
    if (t > 1e-3 && t < side && e.z >= uWall) { side = t; k = -normalize(e-vec3(0.,0.,uBall.x)); }
    c += left*seed(at,d,min(base,side));
    if (base < side) {
      at += d*base;
      vec4 s = board(at.xy*vec2(uFront,1.)); float on = uHolds*s.a;
      if (on > .001) { c += left*on*s.rgb*s.rgb; left *= 1.-on; }
      if (left < .02) break;
      vec3 out2 = refract(d, vec3(0.,0.,1.), ior);
      vec3 world = uGemAt + (transpose(uIn)*at)*uGemK;
      if (dot(out2,out2) > .01) { c += left*mix(behind(world, transpose(uIn)*out2), here(world), uOnFoot*s.a)*vec3(.95,.965,.96); break; }
      d = reflect(d, vec3(0.,0.,1.)); at += d*1e-3;
    } else if (side > 9e4) break;
    else {
      at += d*side; vec3 out2 = refract(d, normalize(k), ior);
      if (dot(out2,out2) > .01) {
        vec3 w = transpose(uIn)*out2; vec3 world = uGemAt+(transpose(uIn)*at)*uGemK;
        c += left*(w.z < -.05 ? behind(world,w) : env(w)*1.1); break; }
      d = reflect(d,normalize(k)); at += d*1e-3; left *= .97;
    }
  }
  return c;
}
void main(){
  vec3 eye = normalize(vAt-uEye); vec3 v = uIn*eye; vec3 n = normalize(vN); vec3 p = vP;
  bool under = dot(n,v) > 0.; if (under) n = -n;
  vec3 c; float there = 1.;
  if (vFace > 1.5) { // the slab's back, on the foot and larger than that: its corners go out over the rim
    vec4 b4 = board(p.xy*vec2(uFront,1.)); c = b4.rgb*b4.rgb; there = uHolds*b4.a;
  } else if (vFace > .5) { // from beneath: the foot, ground flat
    vec4 b4 = board(p.xy*vec2(uFront,1.)); float on = uHolds*b4.a*step(0.,uFront); vec3 s = b4.rgb; vec3 d = refract(v,n,1./1.5);
    c = mix(behind(vAt, transpose(uIn)*normalize(v+d*.35))*.86+vec3(.03), s*s, on);
  } else c = vec3(go(p,n,v,1.472).r, go(p,n,v,1.50).g, go(p,n,v,1.53).b);
  vec3 w = transpose(uIn)*n; vec3 r = reflect(eye,w);
  float f = .018+.86*pow(1.-clamp(-dot(v,n),0.,1.),4.2);
  c *= 1.-f*.85; c += env(r)*f;
  float rs = max(dot(r,uSun),0.);
  c += uSunCol*(pow(rs,900.)*4.+pow(rs,60.)*.10);
  if (uLamp.w > 0.) c += uLampCol*pow(max(dot(r,normalize(uLamp.xyz-vAt)),0.),300.);
  // a window's worth of soft light, bent round its shoulder
  float a = smoothstep(.70,.78,dot(r,normalize(vec3(-.55,.62,.42))))*(1.-smoothstep(.93,.96,dot(r,normalize(vec3(-.55,.62,.42)))));
  c += uSky*a*mix(.12,.3,uDark);
  if (uEven > 0. && vFace < .5) { // the lamp itself, large and soft, on the top of it
    // and what went in there gathers toward its edge, softly: a line there was a ring round it
    float edge = pow(smoothstep(.40,1.,length(vP.xy)),3.2)*step(uWall-.05,vP.z);
    c += (uSky+uSunCol)*uEven*(smoothstep(.90,.985,dot(r,uSun))*.09 + edge*mix(.03,.55,uDark)); }
  if (vFace > .5 && vFace < 1.5) { // its foot is ground to a narrow slope all round
    float e = length(vP.xy); float g = smoothstep(.905,.92,e); vec2 q = vP.xy/max(e,.01);
    c = mix(c, c*.55+uSky*.5*pow(max(dot((transpose(uIn)*vec3(q,0.)).xy,normalize(vec2(-.6,.7))),0.),2.), g*.9); }
  o = vec4(out_(c), there);
}`;
