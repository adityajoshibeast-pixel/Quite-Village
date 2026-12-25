// Shared GLSL. Wind is mirrored in Foliage.js so audio, cloth and branches follow the same gusts.
export const WIND_GLSL = /* glsl */`
uniform vec4 uWind; // xy direction, z strength, w time
float windGust(vec2 p, float t){ float a = sin(p.x*0.021 + p.y*0.017 - t*0.42) * 0.5 + 0.5; float b = sin(p.x*0.008 - p.y*0.012 - t*0.17 + 1.7) * 0.5 + 0.5; return a * b; }
vec3 windAt(vec3 wp, float amp, float phase){ float t = uWind.w; float g = 0.25 + 1.5 * windGust(wp.xz, t); float s = uWind.z * g * amp; float f = sin(t*1.7 + phase + wp.x*0.35 + wp.z*0.27) * 0.6 + sin(t*3.9 + phase*2.3 + wp.x*0.9 - wp.z*0.7) * 0.28; return vec3(uWind.x * (0.55 + f) * s, -abs(f) * 0.18 * s, uWind.y * (0.55 + f) * s); }
`;
export const FOG_PARS = /* glsl */`
uniform vec4 uFogA; // sigma, scale height, mist density, mist reference height
uniform vec4 uFogB; // mist height, mist cap, sun phase strength, far lift
uniform vec3 uFogCol; uniform vec3 uFogSun; uniform vec3 uSunDir;
vec3 applyAerial(vec3 col, vec3 vpos){
  float d = max(length(vpos), 1e-4); vec3 wd = (vec4(vpos / d, 0.0) * viewMatrix).xyz;
  float hy = wd.y * d; float hc = max(cameraPosition.y, 0.0);
  float k = hy / uFogA.y; float avg = abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k;
  float tau = uFogA.x * exp(-hc / uFogA.y) * avg * d;
  float mk = hy / uFogB.x; float mh = max(hc - uFogA.w, 0.0) / uFogB.x; float mavg = abs(mk) < 1e-3 ? 1.0 : (1.0 - exp(-clamp(mk, -30.0, 30.0))) / mk;
  float mist = 1.0 - exp(-uFogA.z * exp(-min(mh, 30.0)) * mavg * d); mist = min(mist, uFogB.y);
  float f = 1.0 - exp(-tau); f = 1.0 - (1.0 - f) * (1.0 - mist);
  float mu = max(dot(wd, uSunDir), 0.0); float ph = pow(mu, 6.0) * 0.55 + pow(mu, 40.0) * 0.45;
  vec3 ins = uFogCol + uFogSun * ph * uFogB.z; return mix(col, ins, clamp(f, 0.0, 1.0));
}
`;
export const COTAN = /* glsl */`
mat3 cotFrame(vec3 N, vec3 p, vec2 uvv){ vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uvv), s1 = dFdy(uvv); vec3 q1p = cross(q1, N), q0p = cross(N, q0); vec3 T = q1p * s0.x + q0p * s1.x; vec3 B = q1p * s0.y + q0p * s1.y; float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det); return mat3(T * sc, B * sc, N); }
`;
/**
 * Scene colours are stored as c / (c + 0.6) while they are multisampled, so a pixel that is half roof and half bright sky
 * resolves to a colour half-way between them on screen. PostFX turns the resolved picture back into linear light.
 */
export const PACK = /* glsl */`
vec3 packHdr(vec3 c){ c = max(c, vec3(0.0)); return c / (c + 0.6); }
`;
export const UNPACK = /* glsl */`
vec3 unpackHdr(vec3 y){ y = clamp(y, 0.0, 0.9966); return 0.6 * y / (1.0 - y); }
`;
