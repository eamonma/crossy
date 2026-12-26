// The floor's shaders (WebGL 2). Every puzzle is a real slab with a top, a side and an underside, drawn
// together in one call, so two hundred cost about what one does. What a slab shows is in textures, so
// playing a puzzle is one number for each.

/** The one camera (camera.ts, `toScreen`). */
const VIEW = `
uniform vec2 uView; uniform vec3 uCam; uniform float uF; uniform vec2 uLean;
vec4 project(vec3 p){
  vec3 q = p - vec3(uCam.xy, 0.);
  float up = -q.y*uLean.y + q.z*uLean.x;
  float toward = q.y*uLean.x + q.z*uLean.y;
  return vec4(2.*uF*q.x/uView.x, 2.*uF*up/uView.y, 0., uF/uCam.z - toward);
}`;

export const SLAB_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aFace;
layout(location=3) in vec4 iPlace; // x y z size
layout(location=4) in vec4 iTurn;  // tilt x, tilt y, yaw, flip
layout(location=5) in vec4 iShows; // how far in, at rest, colour, how far alone and 2 more when ringed
layout(location=6) in vec4 iPuzzle; // layer, first square, columns, rows
layout(location=7) in vec4 iMore;  // squares placed, how much of the slab it fills, underside's layer, how much of it is there
layout(location=8) in float iOnly; // whose squares it shows alone, a bit for each
${VIEW}
out vec2 vUv; out vec3 vNor; out vec3 vAt;
flat out vec4 vShows; flat out vec4 vPuzzle; flat out vec4 vMore; flat out float vOnly; flat out float vFace; flat out vec3 vX; flat out vec3 vY;
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0., -s,c,0., 0.,0.,1.);}
void main(){
  mat3 m = rz(iTurn.z)*rx(iTurn.x)*ry(iTurn.y + iTurn.w);
  vec3 at = m*(aPos*iPlace.w) + iPlace.xyz;
  vUv = aPos.xy + .5; vNor = m*aNor; vX = m[0]; vY = m[1]; vAt = at;
  vShows = iShows; vPuzzle = iPuzzle; vMore = iMore; vOnly = iOnly; vFace = aFace;
  gl_Position = project(at);
}`;

export const SLAB_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 vUv; in vec3 vNor; in vec3 vAt;
flat in vec4 vShows; flat in vec4 vPuzzle; flat in vec4 vMore; flat in float vOnly; flat in float vFace; flat in vec3 vX; flat in vec3 vY;
uniform sampler2D uSquares; uniform sampler2DArray uField, uBlocks, uUnder;
uniform vec3 uPeople[13];
uniform vec3 uPaper, uBlock, uClay, uDeep, uRing;
uniform float uDark, uPool, uStrength; uniform vec2 uLamp;
out vec4 o;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec3 n = normalize(vNor);
  vec2 uv = vUv;
  float d = -box(uv-.5, vec2(.5), .045);
  vec2 fw0 = fwidth(uv);
  vec3 c;
  float gloss = 1.;
  float ring = step(1.5, vShows.w), alone = vShows.w - 2.*ring;
  if (vFace > .5 && vFace < 1.5) { // the side: bare clay under a lip of glaze
    c = mix(uDeep, uClay, clamp(.5+.5*dot(n, normalize(vec3(-.5,-.75,.4))),0.,1.));
    gloss = 0.;
  } else if (vFace > 1.5) { // the underside
    c = uClay;
    if (vMore.z > -.5) { vec4 u = texture(uUnder, vec3(1.-uv.x, uv.y, vMore.z)); c = c*(1.-u.a)+u.rgb; }
    c = mix(uDeep, c, smoothstep(.006,.016,abs(box(uv-.5, vec2(.43), .05))));
    gloss = .12;
  } else if (vPuzzle.x < -.5) { // not come yet, or not to be had: white glaze
    c = uPaper;
  } else {
    float L = vPuzzle.x;
    vec2 size = vPuzzle.zw;
    vec2 fill = vMore.y*size/max(size.x, size.y);
    vec2 b = (uv-.5)/fill+.5;
    vec2 g = b*size;
    vec2 fw = max(fw0/fill*size, vec2(1e-4)); float pw = max(fw.x, fw.y);
    float inside = 1. - smoothstep(-.7, .7, box((b-.5)*size, size*.5, 0.)/pw);
    // the four squares round this pixel, weighed so that their edges stay sharp at any size
    vec2 h = g-.5; vec2 f0 = floor(h); vec2 k = clamp((h-f0-.5)/fw+.5, 0., 1.);
    float dark=0., lit=0.; vec3 crisp=vec3(0.);
    bool played = vShows.y < .999 || alone > .001;
    ivec2 last = ivec2(size)-1;
    for (int j=0;j<2;j++) for (int i=0;i<2;i++) {
      ivec2 q = clamp(ivec2(f0)+ivec2(i,j), ivec2(0), last);
      int at = int(vPuzzle.y+.5) + q.y*int(size.x+.5) + q.x;
      vec4 e = texelFetch(uSquares, ivec2(at & 1023, at >> 10), 0)*255.;
      float w = (i==0?1.-k.x:k.x)*(j==0?1.-k.y:k.y);
      if (e.r > 254.5) dark += w;
      else if (played && e.r < 253.5) {
        // in once its turn has come, and the newest few brightest
        float behind = vShows.x*vMore.x - (floor(e.b+.5)*256.+floor(e.a+.5)) - .5;
        float a = step(0., behind)*(mix(.5,.6,uDark)+.38*clamp(1.-behind/9., 0., 1.)*(1.-vShows.y));
        a *= mix(1., mod(floor(vOnly/exp2(floor(e.g+.5))+.0001), 2.), alone);
        crisp += w*a*uPeople[int(e.r+.5)]; lit += w*a;
      }
    }
    dark = mix(dark, texture(uBlocks, vec3(b, L)).r, smoothstep(.3,.75,pw))*inside;
    vec4 f = texture(uField, vec3(b, L))*uStrength;
    vec3 rested = uPaper*(1.-f.a)+f.rgb;
    vec3 face = played ? mix(uPaper*(1.-lit)+crisp, rested, vShows.y*(1.-alone)) : rested;
    face = mix(uPaper, face, vShows.z);
    if (pw < .16) { // a hairline between squares, once they are large enough to have one
      vec2 l = abs(fract(g-.5)-.5)/fw;
      face *= 1.-(1.-clamp(min(l.x,l.y),0.,1.))*.09*smoothstep(.16,.07,pw);
    }
    float full = pow(vShows.z,.8);
    face = mix(face, mix(uPaper*mix(.86,.72,uDark), uBlock, full), dark*mix(.34,1.,full));
    // a small puzzle is set into white glaze with a pressed lip
    float lip = vMore.y < .99 ? 1.-smoothstep(0.,.012,abs(box(uv-.5, fill*.5+.008, .01))) : 0.;
    c = mix(uPaper, face, inside)*(1.-lip*.12);
  }
  // glaze: a rolled edge, and one broad soft light that slides as the slab tilts
  vec2 out2 = uv-.5;
  vec2 dir = abs(out2.x)>abs(out2.y) ? vec2(sign(out2.x),0.) : vec2(0.,sign(out2.y));
  float roll = vFace<.5 ? 1.-smoothstep(0.,.022,d) : 0.;
  vec3 nn = normalize(n + (vX*dir.x+vY*dir.y)*roll*.7);
  vec3 toLamp = normalize(vec3(uLamp, 5.2) - vec3(vAt.xy*.55, 0.));
  float dif = dot(nn, toLamp)-toLamp.z;
  if (vFace < .5 || vFace > 1.5) c *= 1. + dif*mix(.62,.9,uDark);
  float sp = pow(clamp(dot(nn, normalize(toLamp + vec3(0.,.25,1.))),0.,1.), 46.);
  c += gloss*sp*mix(vec3(.10),vec3(.07,.085,.13),uDark);
  c += roll*max(dif,0.)*mix(vec3(.05),vec3(.16,.18,.23),uDark);
  // by night, one pool of light round the table
  c *= mix(1., mix(1.12,.62,smoothstep(0.,1.,length(vAt.xy)/uPool)), uDark);
  if (ring > .5 && vFace<.5) { // whoever moves by keyboard is here: ink, and paper inside it to show on ink
    c = mix(c, uPaper, 1.-smoothstep(.062,.068,d));
    c = mix(c, uRing, 1.-smoothstep(.040,.046,d));
  }
  o = vec4(c, vMore.w);
}`;

/** Soft shadows on the ground and under a slab in the air. */
export const SHADE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos; layout(location=1) in vec4 iAt; layout(location=2) in vec4 iMore; // x y z half | soft alpha yaw round
${VIEW}
out vec2 vP; flat out vec4 vM; flat out float vHalf;
void main(){ float r=iAt.w+iMore.x*1.5; float c=cos(iMore.z),s=sin(iMore.z); vP=aPos*r; vM=iMore; vHalf=iAt.w; gl_Position=project(vec3(iAt.xy+mat2(c,s,-s,c)*vP, iAt.z)); }`;
export const SHADE_FS = `#version 300 es
precision highp float; in vec2 vP; flat in vec4 vM; flat in float vHalf; uniform vec3 uShade; out vec4 o;
void main(){ float r = vM.w*vHalf; vec2 q=abs(vP)-vHalf+r; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r; float a=1.-smoothstep(-vM.x, vM.x*1.3, d); o=vec4(uShade, a*a*vM.y); }`;

/** A picture lying flat: the table and its chairs. */
export const PICTURE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec4 uAt; uniform float uTurn; // x y z half
${VIEW}
out vec2 vUv; out vec2 vAt;
void main(){ vUv=aPos*.5+.5; float c=cos(uTurn),s=sin(uTurn); vAt=uAt.xy+mat2(c,s,-s,c)*aPos*uAt.w; gl_Position=project(vec3(vAt, uAt.z)); }`;
export const PICTURE_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 vUv; in vec2 vAt; uniform sampler2DArray uPicture; uniform float uLayer, uTint, uDark, uPool; out vec4 o;
void main(){ vec4 t = texture(uPicture, vec3(vUv, uLayer)); o=vec4(t.rgb*uTint*mix(1., mix(1.08,.66,smoothstep(0.,1.,length(vAt)/uPool)), uDark), t.a); }`;

/** A picture that faces the reader, standing on the floor: an animal, and its shadow. It turns round where
 * it is held or stands, so there is a step before the turn and one after. */
export const FIGURE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec3 uAt; uniform vec2 uSize; uniform float uLeans; uniform vec4 uSteps; // before the turn, after it
${VIEW}
out vec2 vUv; out vec2 vAt;
void main(){
  vUv = aPos*.5+.5; vAt = uAt.xy;
  float c = cos(uLeans), s = sin(uLeans);
  vec2 v = mat2(c,s,-s,c)*(aPos*uSize + uSteps.xy) + uSteps.zw;
  vec4 p = project(uAt);
  gl_Position = vec4(p.xy + vec2(v.x, -v.y)*2.*uF/uView, p.zw);
}`;
export const FIGURE_FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 vUv; in vec2 vAt; uniform sampler2DArray uPicture; uniform float uLayer, uAlpha, uDark, uPool; uniform vec3 uTint; out vec4 o;
void main(){ vec4 t = texture(uPicture, vec3(vUv, uLayer)); o=vec4(t.rgb*uTint*mix(1., mix(1.08,.66,smoothstep(0.,1.,length(vAt)/uPool)), uDark), t.a)*uAlpha; }`;

export const GROUND_VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aPos; out vec2 vS; void main(){ vS=aPos; gl_Position=vec4(aPos,0.,1.); }`;
export const GROUND_FS = `#version 300 es
precision highp float; in vec2 vS; uniform vec2 uView, uMid; uniform vec3 uGround, uFar; uniform float uReach; out vec4 o;
void main(){ vec2 p=(vS*vec2(.5,-.5)+.5)*uView; float r=length((p-uMid)*vec2(1.,1.08))/uReach; float n=fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); o=vec4(mix(uGround,uFar,smoothstep(.1,1.25,r))+(n-.5)/255., 1.); }`;
