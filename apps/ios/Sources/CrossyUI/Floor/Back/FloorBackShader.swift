// The light on the back of a puzzle in the hand. It is given the two pictures that were baked of it, and where the
// lights are as the puzzle itself has them: turned, its light turns, and that is what makes it a thing. The same
// arithmetic as apps/web/src/crews/floor/back/shader.ts (design/crews/LONG-PLAYER.md, "The light"). It is read after
// FloorShaders' own, whose `corner` and `smooth_s` it uses.

import CrossyLongPlayer

enum FloorBackShader {
    private static func n(_ value: Double) -> String { "\(value)" }

    static let source: String = {
        let all = LongPlayer.numbers
        let (high, corner) = (all.baked.high, all.slab.corner / 1000)
        return """

        // MARK: The back of a puzzle

        struct Under {
            float4 size;      // its sides, the longer 1; how far what was baked has come up; and night
            float4 clay, pin; // the pin's middle and its radius, 0 for none
            float4 sun, sunColour, sky, earth, up, view, key, bar;
        };
        struct UnderOut { float4 at [[position]]; float2 u; };
        vertex UnderOut under_v(uint i [[vertex_id]], constant Under& under [[buffer(0)]]) {
            float2 c = corner(i);
            return { float4(c * under.size.xy * \(n(Double(FloorBacks.share))), 0, 1), c * 0.5 + 0.5 };
        }
        static float highAt(constant Under& under, texture2d<float> shape, float2 u) {
            return (shape.sample(smooth_s, u, level(0)).b * 255 / \(n(high.times)) - \(n(high.under))) * 0.001 * under.size.z;
        }
        static float3 room(constant Under& under, float3 r) {
            float3 c = mix(under.earth.xyz * 0.7, under.sky.xyz * 1.25, smoothstep(0.1, 0.9, 0.5 + 0.5 * dot(r, under.up.xyz)));
            return c + under.sky.xyz * 1.6 * smoothstep(0.55, 0.95, dot(r, under.bar.xyz));
        }
        // What of its own hills stands between a point and the sun.
        static float sunlit(constant Under& under, texture2d<float> shape, float2 at, float2 u, float h) {
            float s = 1;
            float2 way = under.sun.xy / max(under.sun.z, 0.12) / under.size.xy * float2(1, -1);
            float j = fract(52.9829189 * fract(dot(at, float2(0.06711056, 0.00583715))));
            for (int i = 0; i < 16; i++) {
                float k = (float(i) + 0.35 + j) / 16; k = k * k * 0.05 + 0.0006;
                float over = highAt(under, shape, u + way * k) - (h + k);
                s = min(s, 1 - smoothstep(-0.0004 - k * 0.10, 0.0009 + k * 0.05, over));
            }
            return s;
        }
        fragment float4 under_f(UnderOut in [[stage_in]], constant Under& under [[buffer(0)]],
                                texture2d<float> shapes [[texture(0)]], texture2d<float> coats [[texture(1)]]) {
            float2 u = float2(in.u.x, 1 - in.u.y), p = (in.u - 0.5) * under.size.xy;
            float there = under.size.z, dark = under.size.w;
            float4 shape = shapes.sample(smooth_s, u, level(0)) * 255, coat = coats.sample(smooth_s, u, level(0));
            float2 lean = (shape.rg - 128) / \(n(all.baked.facing)) * there;
            float3 n = float3(lean, sqrt(max(0.0, 1 - dot(lean, lean))));
            float open = mix(1.0, min(shape.a / \(n(all.baked.open.times)), 1.15), there);
            float3 c = mix(under.clay.xyz, coat.rgb, there); float sheen = mix(\(n(all.sheen.clay)), coat.a, there);
            float gloss = min(1.0, sheen * 2), turned = max(0.0, sheen * 2 - 1);
            float px = fwidth(p.x);
            float metal = under.pin.z > 0
                ? (1 - smoothstep(under.pin.z - px, under.pin.z + px, length(p - float2(under.pin.x, -under.pin.y)))) * there : 0;
            float lit = sunlit(under, shapes, in.at.xy, u, highAt(under, shapes, u));
            float3 a = c * c, sun = under.sunColour.xyz * lit;
            // The lights are near enough that they are not the same from one side of it to the other.
            float3 v = normalize(under.view.xyz - float3(p * 0.42, 0)), r = reflect(-v, n), h = normalize(under.sun.xyz + v);
            float nh = max(dot(n, h), 0.0), nl = dot(n, under.sun.xyz);
            float3 e = a * (mix(under.earth.xyz, under.sky.xyz, 0.5 + 0.5 * dot(n, under.up.xyz)) * open
                + sun * max(0.0, (nl + 0.06) / 1.06));
            float f = 0.035 + 0.55 * pow(1 - saturate(dot(n, v)), 5.0);
            e += gloss * (1 - metal) * (room(under, r) * f * open + sun * (pow(nh, 220.0) * 0.32 + pow(nh, 40.0) * 0.035));
            if (turned > 0.01) {
                // Turned on a wheel, the light goes round it in two fans.
                float d = max(length(p), 1e-4); float3 t = float3(-p.y, p.x, 0) / d;
                float a1 = dot(t, normalize(under.key.xyz + under.view.xyz)), a2 = dot(t, h);
                float fan = pow(max(1 - a1 * a1, 0.0), 420.0), wide = pow(max(1 - a2 * a2, 0.0), 26.0);
                float bright = max(a.r, max(a.g, a.b));
                float3 own = mix(float3(1), a * 2.2, max(metal, step(0.03, bright)));
                e += turned * smoothstep(0.02, 0.09, d) * (sun * (fan * 0.17 + wide * 0.06) + under.sky.xyz * fan * 0.10) * own;
            }
            if (metal > 0.01) {
                // Matt brass takes the room in its own colour, and has no glint.
                float up = 0.5 + 0.5 * dot(r, under.up.xyz), bar = smoothstep(0.1, 0.97, dot(r, under.bar.xyz));
                float3 warm = under.sunColour.xyz * mix(0.3, 1.0, lit) * (bar * bar * 0.62 + pow(max(nl, 0.0), 2.0) * 0.42);
                float3 m = e * 0.30 + a * (under.sky.xyz * mix(0.12, 0.95, up * up) + warm) * mix(1.0, 1.5, dark) * open * open;
                e = mix(e, m, metal);
            }
            float2 q = abs(p) - under.size.xy * 0.5 + \(n(corner));
            float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - \(n(corner));
            return float4(seen(e), 1 - smoothstep(-px, 0.0, edge));
        }

        """
    }()
}
