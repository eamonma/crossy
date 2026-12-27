// The light on the back of a puzzle in the hand. It is given the two pictures that were baked of it, and where the
// lights are as the puzzle itself has them: turned, its light turns, and that is what makes it a thing. The same
// arithmetic is to be Metal's and OpenGL ES's (design/crews/LONG-PLAYER.md, "The light").
import { NUMBERS } from "@crossy/long-player";

const { baked: B, slab } = NUMBERS;
const n = (v: number): string => {
  const said = String(v);
  return /[.e]/.test(said) ? said : `${said}.`;
};

export const UNDER_VS = `#version 300 es
layout(location=0) in vec2 aPos; uniform vec2 uShare; out vec2 vU;
void main(){ vU = aPos*.5+.5; gl_Position = vec4(aPos*uShare,0.,1.); }`;

export const UNDER_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vU; out vec4 o;
uniform sampler2D uShape, uCoat;
uniform vec2 uSize; // its sides, the longer 1
uniform vec3 uClay, uPin; uniform float uThere, uDark; // the clay alone until what was baked is there
uniform vec3 uSun, uSunCol, uSky, uEarth, uUp, uView, uKey, uBar;
const float PI = 3.14159265;
// Where in what was baked a point is, from the middle.
vec2 on(vec2 p){ return vec2(.5,.5)+p/uSize*vec2(1.,-1.); }
float highAt(vec2 u){ return (texture(uShape,u).b*255./${n(B.high.times)}-${n(B.high.under)})*.001*uThere; }
vec3 out_(vec3 c){ c = max(c,0.); c = c/(1.+max(max(c.r,max(c.g,c.b))-.92,0.)*.75); return sqrt(c); }
vec3 env(vec3 r){
  vec3 c = mix(uEarth*.7, uSky*1.25, smoothstep(.1,.9,.5+.5*dot(r,uUp)));
  return c + uSky*1.6*smoothstep(.55,.95,dot(r,uBar));
}
// What of its own hills stands between a point and the sun.
float sunlit(vec2 p, float h){
  float s = 1.; vec2 way = uSun.xy/max(uSun.z,.12);
  float j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for (int i=0;i<16;i++) {
    float k = (float(i)+.35+j)/16.; k = k*k*.05+.0006;
    s = min(s, 1.-smoothstep(-.0004-k*.10, .0009+k*.05, highAt(on(p+way*k))-(h+k)));
  }
  return s;
}
void main(){
  vec2 p = (vU-.5)*uSize, u = on(p);
  vec4 shape = texture(uShape,u)*255., coat = texture(uCoat,u);
  vec2 lean = (shape.rg-128.)/${n(B.facing)}*uThere;
  vec3 n = vec3(lean, sqrt(max(0.,1.-dot(lean,lean))));
  float open = mix(1., min(shape.a/${n(B.open.times)},1.15), uThere);
  vec3 c = mix(uClay, coat.rgb, uThere); float sheen = mix(${n(NUMBERS.sheen.clay)}, coat.a, uThere);
  float gloss = min(1.,sheen*2.), turned = max(0.,sheen*2.-1.);
  float px = fwidth(p.x);
  float metal = uPin.z > 0. ? (1.-smoothstep(uPin.z-px,uPin.z+px,length(p-vec2(uPin.x,-uPin.y))))*uThere : 0.;
  float lit = sunlit(p,highAt(u));
  vec3 a = c*c, sun = uSunCol*lit;
  // The lights are near enough that they are not the same from one side of it to the other.
  vec3 v = normalize(uView-vec3(p*.42,0.)), r = reflect(-v,n), h = normalize(uSun+v);
  float nh = max(dot(n,h),0.), nl = dot(n,uSun);
  vec3 e = a*(mix(uEarth,uSky,.5+.5*dot(n,uUp))*open + sun*max(0.,(nl+.06)/1.06));
  float f = .035+.55*pow(1.-clamp(dot(n,v),0.,1.),5.);
  e += gloss*(1.-metal)*(env(r)*f*open + sun*(pow(nh,220.)*.32+pow(nh,40.)*.035));
  if (turned > .01) { // turned on a wheel, the light goes round it in two fans
    float d = max(length(p),1e-4); vec3 t = vec3(-p.y,p.x,0.)/d;
    float a1 = dot(t,normalize(uKey+uView)), a2 = dot(t,h);
    float fan = pow(max(1.-a1*a1,0.),420.), wide = pow(max(1.-a2*a2,0.),26.);
    float bright = max(a.r,max(a.g,a.b));
    e += turned*smoothstep(.02,.09,d)*(uSunCol*lit*(fan*.17+wide*.06)+uSky*fan*.10)*mix(vec3(1.),a*2.2,max(metal,step(.03,bright)));
  }
  if (metal > .01) { // matt brass takes the room in its own colour, and has no glint
    float up = .5+.5*dot(r,uUp), bar = smoothstep(.1,.97,dot(r,uBar));
    vec3 m = e*.30 + a*(uSky*mix(.12,.95,up*up)+uSunCol*mix(.3,1.,lit)*(bar*bar*.62+pow(max(nl,0.),2.)*.42))*mix(1.,1.5,uDark)*open*open;
    e = mix(e, m, metal);
  }
  float corner = ${n(slab.corner / 1000)}; vec2 q = abs(p)-uSize*.5+corner;
  float edge = length(max(q,0.))+min(max(q.x,q.y),0.)-corner;
  o = vec4(out_(e), 1.-smoothstep(-px,0.,edge));
}`;
