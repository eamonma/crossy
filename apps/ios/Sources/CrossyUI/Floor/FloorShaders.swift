// The floor's shaders, as text the phone compiles once, off the main thread, when the floor first comes up (the
// same way as Slop's, and for the same reason). FloorRendererTests compiles and runs them on the Mac.
//
// One light for everything: a sun or a moon, the sky and what it is reflected from, the lamp in the crystal, and
// whatever stands between. Colours are lit squared, near enough to how light adds, and rooted at the end.

enum FloorShaders {
    static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct Page {
        float4x4 view;
        float4 eye;                      // where it is, and how far a thing one across is when a point large
        float4 right, up, near;
        float4 see;                      // the screen in points, and where the table's middle is on it
        float4 sun, sunColour, sky, earth;    // sun.w: by night. sky.w: how much colours shine by themselves
        float4 lamp, lampColour;         // where, and how far it reaches
        float4 table;                    // its top's middle, and how far that goes
        float4 gem;                      // its foot's middle, and its radius
        float4 glow;                     // the light in it, and how much it throws on the floor
        float4 ground, far, shade, paper, block, clay, notch, seat;
    };
    struct Corner { packed_float3 place; packed_float3 way; float part; };

    constexpr sampler smooth_s(filter::linear, address::clamp_to_edge);
    constexpr sampler far_s(filter::linear, mip_filter::linear, address::clamp_to_edge);

    static float2 corner(uint i) { return float2(i & 1 ? 1 : -1, i & 2 ? 1 : -1); }
    static float lot(float2 p) { return fract(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453); }
    static float3 turned(float4 q, float3 v) { float3 t = 2 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
    static float box(float2 p, float2 b, float r) {
        float2 q = abs(p) - b + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    // MARK: The light the crystal gathers
    // Light sent through the crystal and landing on the floor beside it: red, green and blue a little apart, and
    // in the last, what it keeps from the floor. It is the crystal's own shape and nothing is added to it.

    constant float WALL = 0.85, HIGH = 1.1;
    constant float BALL_R = 2.125, BALL_Z = -1.025;   // the ball the dome is cut from
    constant float ACROSS = 7;                         // how far the picture goes, in its own radii

    struct Ray { float4 at [[position]]; float size [[point_size]]; float4 light [[flat]]; float spread [[flat]]; };

    vertex Ray caustic_v(uint i [[vertex_id]], constant float4& sun [[buffer(0)]], constant uint2& count [[buffer(1)]]) {
        Ray none; none.at = float4(9, 9, 0, 1); none.size = 1; none.light = 0; none.spread = 1;
        uint which = i & 3, ray = i >> 2, n = count.x;
        float2 cell = float2(ray % n, ray / n);
        float2 loose = float2(lot(cell + 0.5), lot(cell.yx + 17.3));
        float step = 2.8 / float(n), texel = ACROSS / float(count.y);
        float2 ab = (cell + loose) * step - 1.4;
        float3 d = -sun.xyz;
        float3 side = normalize(float3(-d.y, d.x, 0)), up = cross(side, d);
        float3 o = float3(0, 0, HIGH / 2) + side * ab.x + up * ab.y - d * 8;
        // In, by the wall or by the dome.
        float3 p = 0, face = 0; bool meets = false;
        float a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), q = b * b - a * (dot(o.xy, o.xy) - 1);
        if (q > 0) {
            float3 e = o + d * ((-b - sqrt(q)) / a);
            if (e.z >= 0 && e.z <= WALL) { p = e; face = float3(e.xy, 0); meets = true; }
        }
        if (!meets) {
            float3 m = o - float3(0, 0, BALL_Z);
            float h = dot(m, d), k = h * h - dot(m, m) + BALL_R * BALL_R;
            if (k <= 0) return none;
            float3 e = o + d * (-h - sqrt(k));
            if (e.z < WALL) return none;
            p = e; face = normalize(e - float3(0, 0, BALL_Z));
        }
        float worth = step * step / (texel * texel * abs(d.z));
        Ray out; out.at = float4(0, 0, 0, 1);
        float2 land = 0; bool lands = false;
        if (which == 3) {
            land = (o - d * (o.z / d.z)).xy; lands = true;
            out.light = float4(0, 0, 0, worth); out.spread = 2.5;
        } else {
            // Glass, a little exaggerated: this is a picture of crystal.
            float ior = which == 0 ? 1.445 : which == 1 ? 1.49 : 1.54;
            float through = 1 - (0.04 + 0.96 * pow(1 - abs(dot(face, d)), 5.0));
            float3 way = refract(d, normalize(face), 1 / ior), at = p;
            float much = 0;
            for (int bounce = 0; bounce < 4; bounce++) {
                float foot = way.z < 0 ? -at.z / way.z : 1e9, away = 1e9; float3 inward = 0;
                float a2 = dot(way.xy, way.xy);
                if (a2 > 1e-9) {
                    float b2 = dot(at.xy, way.xy), q2 = b2 * b2 - a2 * (dot(at.xy, at.xy) - 1);
                    float t = q2 < 0 ? 1e9 : (-b2 + sqrt(q2)) / a2;
                    float3 e = at + way * t;
                    if (t > 1e-3 && e.z <= WALL) { away = t; inward = float3(-e.xy, 0); }
                }
                float3 m = at - float3(0, 0, BALL_Z);
                float h = dot(m, way), t = -h + sqrt(max(0.0, h * h - dot(m, m) + BALL_R * BALL_R));
                float3 e = at + way * t;
                if (t > 1e-3 && t < away && e.z >= WALL) { away = t; inward = -normalize(e - float3(0, 0, BALL_Z)); }
                if (foot < away) { land = (at + way * foot).xy; lands = true; much = 0.8; break; }
                if (away > 9e8) break;
                at += way * away; inward = normalize(inward);
                float3 leaves = refract(way, inward, ior);
                if (dot(leaves, leaves) > 0.01) {
                    if (leaves.z < -0.02) { land = (at - leaves * (at.z / leaves.z)).xy; lands = true; much = 0.9; }
                    break;
                }
                way = reflect(way, inward);
            }
            float light = worth * through * much;
            out.light = float4(which == 0 ? light : 0, which == 1 ? light : 0, which == 2 ? light : 0, 0);
            out.spread = 1.8;
        }
        if (!lands) return none;
        out.at = float4(land.x * 2 / ACROSS, -land.y * 2 / ACROSS, 0, 1);
        out.size = out.spread * 2;
        return out;
    }
    fragment float4 caustic_f(Ray in [[stage_in]], float2 on [[point_coord]]) {
        float2 w = max(1 - abs(on - 0.5) * 2, 0.0);
        return in.light * w.x * w.y / (in.spread * in.spread);
    }
    /// How much of the sun is left at a point near the crystal, from (u, v) in the picture.
    static float3 gathered(texture2d<float> caustic, float2 away, float radius, float share) {
        float2 u = away / (radius * ACROSS) + 0.5;
        if (share < 0.001 || any(u < 0) || any(u > 1)) return 1;
        float2 e = smoothstep(0, 0.06, u) * smoothstep(0, 0.06, 1 - u);
        float4 c = caustic.sample(smooth_s, u);
        float3 k = min(max(1 - min(1.0, c.a) * 0.9 + c.rgb, 0.0), 4.0);
        k += max(k - 1, 0.0) * 1.3;
        return mix(float3(1), k, share * e.x * e.y);
    }

    // MARK: The light

    static float3 sunAt(constant Page& page, texture2d<float> caustic, float3 p) {
        float3 s = 1;
        if (page.table.w > 0) {
            float t = (page.table.z - p.z) / max(page.sun.z, 0.12);
            float2 q = p.xy + page.sun.xy * t - page.table.xy;
            float soft = (0.05 + 0.4 * max(t, 0.0)) * page.table.w;
            s *= 1 - mix(0.72, 0.5, page.sun.w) * step(0.005, t)
                * (1 - smoothstep(page.table.w - soft, page.table.w + soft, length(q)));
        }
        return s * gathered(caustic, p.xy - page.gem.xy, page.gem.w, page.glow.w);
    }
    static float3 around(constant Page& page, float3 r) {
        float3 c = mix(page.earth.xyz * 0.7, page.sky.xyz * 1.25, smoothstep(0.1, 0.9, 0.5 + 0.5 * r.z));
        return c + page.sky.xyz * 1.6
            * smoothstep(0.62, 0.92, dot(r, normalize(page.sun.xyz + float3(-0.2, 0, 0.85))));
    }
    static float3 lit(constant Page& page, texture2d<float> caustic, float3 p, float3 n, float3 a, float gloss) {
        float3 v = normalize(page.eye.xyz - p), r = reflect(-v, n);
        float nl = dot(n, page.sun.xyz);
        float3 sun = nl > -0.2 ? sunAt(page, caustic, p) * page.sunColour.xyz : page.sunColour.xyz;
        float3 c = a * (mix(page.earth.xyz, page.sky.xyz, 0.5 + 0.5 * n.z) + sun * max(0.0, (nl + 0.12) / 1.12));
        float f = 0.035 + 0.55 * pow(1 - saturate(dot(n, v)), 5.0);
        float rs = max(dot(r, page.sun.xyz), 0.0);
        c += gloss * (around(page, r) * f + sun * (pow(rs, 420.0) * 1.5 + pow(rs, 34.0) * 0.055));
        float3 l = page.lamp.xyz - p; float d = length(l); l /= d;
        float away = d / page.lamp.w, k = 1 / (1 + 5.5 * away * away) * smoothstep(2.1, 0.5, away);
        float ln = max(dot(n, l), 0.0), rl = max(dot(r, l), 0.0);
        c += page.lampColour.xyz * k * (a * (ln * 0.86 + 0.14) + gloss * (pow(rl, 70.0) * 0.5 + pow(rl, 9.0) * 0.05));
        return c;
    }
    static float3 seen(float3 c) {
        c = max(c, 0.0);
        return sqrt(c / (1 + max(max(c.r, max(c.g, c.b)) - 0.92, 0.0) * 0.75));
    }

    // MARK: The ground

    struct Full { float4 at [[position]]; float2 p; };
    vertex Full page_v(uint i [[vertex_id]]) {
        float2 q = float2((i << 1) & 2, i & 2);
        return { float4(q * 2 - 1, 0.9999, 1), float2(q.x, 1 - q.y) };
    }
    fragment float4 ground_f(Full in [[stage_in]], constant Page& page [[buffer(0)]],
                             texture2d<float> caustic [[texture(0)]]) {
        float2 p = in.p * page.see.xy;
        float r = length((p - page.see.zw) * float2(1, 1.08)) / (max(page.see.x, page.see.y) * 0.66);
        float3 c = mix(page.ground.xyz, page.far.xyz, smoothstep(0.1, 1.25, r));
        float2 q = (p - page.see.xy / 2) / page.eye.w;
        float3 d = page.right.xyz * q.x - page.up.xyz * q.y - page.near.xyz;
        float3 g = page.eye.xyz + d * ((-0.074 - page.eye.z) / min(d.z, -0.01));
        float3 l = page.sky.xyz + page.sunColour.xyz * page.sun.z;
        l += mix(0.62, 0.2, page.sun.w) * (gathered(caustic, g.xy - page.gem.xy, page.gem.w, page.glow.w) - 1);
        float3 to = page.lamp.xyz - g; float n = length(to) / page.lamp.w;
        l += page.lampColour.xyz / (1 + 5.5 * n * n) * smoothstep(2.1, 0.5, n) * (0.14 + 0.86 * normalize(to).z);
        c = sqrt(max(c * c * l, 0.0));
        return float4(min(c, 1.0) + (lot(p) - 0.5) / 200, 1);
    }

    // MARK: A slab

    struct SlabRow { float4 at; float4 turn; float4 size; };   // size: wide, high, its layer or -1, its colour
    struct SlabOut {
        float4 at [[position]]; float2 on; float3 way; float3 place; float part [[flat]];
        float3 x [[flat]]; float3 y [[flat]]; float4 size [[flat]];
    };
    // The one slab, cut to its own size: its corners and its edge stay as they are.
    static float cut(float v, float w) {
        float a = abs(v), half_ = w * 0.5 - 0.05;
        return sign(v) * (a <= 0.45 ? a / 0.45 * half_ : half_ + a - 0.45);
    }
    vertex SlabOut slab_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                          device const Corner* corners [[buffer(1)]], device const SlabRow* rows [[buffer(2)]]) {
        Corner c = corners[i]; SlabRow row = rows[k];
        SlabOut out;
        float3 p = float3(c.place);
        out.on = float2(cut(p.x, row.size.x), cut(p.y, row.size.y));
        out.place = turned(row.turn, float3(out.on, p.z)) + row.at.xyz;
        out.way = turned(row.turn, float3(c.way));
        out.x = turned(row.turn, float3(1, 0, 0)); out.y = turned(row.turn, float3(0, 1, 0));
        out.size = row.size; out.part = c.part;
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    fragment float4 slab_f(SlabOut in [[stage_in]], constant Page& page [[buffer(0)]],
                           texture2d<float> caustic [[texture(0)]], texture2d_array<float> field [[texture(1)]],
                           texture2d_array<float> blocks [[texture(2)]]) {
        float3 n = normalize(in.way), c = page.clay.xyz; float gloss = 0.05, shine = 0;
        float2 uv = float2(in.on.x, -in.on.y) / in.size.xy + 0.5;
        float2 wide = fwidth(in.on) * 15;
        if (in.part < 0.5) {
            gloss = 1; c = page.paper.xyz;
            // The glaze stands a little proud in the middle of each slab.
            float2 q = uv - 0.5; n = normalize(n + (in.x * q.x - in.y * q.y) * 0.075);
        }
        if (in.part < 0.5 && in.size.z >= 0) {
            float2 size = round(in.size.xy * 15), fill = 1 - 0.03 / in.size.xy;
            float2 b = (uv - 0.5) / fill + 0.5, g = b * size, fw = max(wide / fill, 1e-4);
            float pw = max(fw.x, fw.y);
            float inside = 1 - smoothstep(-0.7, 0.7, box((b - 0.5) * size, size * 0.5, 0) / pw);
            float away = length(page.lamp.xyz - in.place) / page.lamp.w;
            float wake = max(in.size.w, 1 - smoothstep(0.25, 1.25, away));
            // Close to, a black square has its own sharp edge; from afar, its share of each point.
            uint layer = uint(in.size.z);
            float2 h = g - 0.5, f0 = floor(h), k = saturate((h - f0 - 0.5) / fw + 0.5);
            float crisp = 0;
            for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
                float2 q = (clamp(f0 + float2(i, j), 0.0, size - 1) + 0.5) / size;
                crisp += step(0.5, blocks.sample(smooth_s, q, layer, level(0)).r)
                    * (i == 0 ? 1 - k.x : k.x) * (j == 0 ? 1 - k.y : k.y);
            }
            float dark = mix(crisp, blocks.sample(far_s, b, layer).r, smoothstep(0.3, 0.75, pw)) * inside;
            float4 f = field.sample(far_s, b, layer) * 0.8;
            float3 face = mix(page.paper.xyz, page.paper.xyz * (1 - f.a) + f.rgb, wake);
            if (pw < 0.16) {
                float2 l = abs(fract(g - 0.5) - 0.5) / fw;
                face *= 1 - (1 - saturate(min(l.x, l.y))) * 0.10 * smoothstep(0.16, 0.07, pw);
            }
            // From far off a board is one glazed stone, and its black squares are under the glaze.
            float full = pow(wake, 0.8);
            dark *= mix(1.0, 0.66, smoothstep(0.22, 0.5, pw));
            face = mix(face, mix(page.paper.xyz * mix(0.86, 0.74, page.sun.w), page.block.xyz, full), dark * mix(0.3, 1.0, full));
            c = mix(page.paper.xyz, face, inside);
            shine = f.a * (1 - dark) * inside * wake;
        }
        float3 a = c * c;
        return float4(seen(lit(page, caustic, in.place, n, a, gloss) + a * shine * page.sky.w), 1);
    }

    // The soft shade on the ground under each, and under the table.
    struct ShadeRow { float4 at; float4 how; };   // its middle, its turn | wide, high, soft, dark; round when high is 0
    struct ShadeOut { float4 at [[position]]; float2 p; float4 how [[flat]]; };
    vertex ShadeOut shade_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                            device const ShadeRow* rows [[buffer(1)]]) {
        ShadeRow row = rows[k]; ShadeOut out;
        float2 size = float2(row.how.x, row.how.y > 0 ? row.how.y : row.how.x);
        out.p = corner(i) * (size * 0.5 + row.how.z * 1.5); out.how = row.how;
        float c = cos(row.at.w), s = sin(row.at.w);
        out.at = page.view * float4(row.at.xy + float2(out.p.x * c - out.p.y * s, out.p.x * s + out.p.y * c), row.at.z, 1);
        return out;
    }
    fragment float4 shade_f(ShadeOut in [[stage_in]], constant Page& page [[buffer(0)]]) {
        float d = in.how.y > 0 ? box(in.p, in.how.xy * 0.5, 0.06) : length(in.p) - in.how.x * 0.5;
        float a = 1 - smoothstep(-in.how.z, in.how.z * 1.3, d);
        a *= a * in.how.w;
        return float4(page.shade.xyz * a, a);
    }

    // MARK: The table and its chairs

    struct SolidRow { float4 at; float4 turn; float4 colour; float4 inner; };   // colour.w: 1 for the table
    struct SolidOut { float4 at [[position]]; float3 on; float3 way; float3 place; float part; uint k [[flat]]; };
    vertex SolidOut solid_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                            device const Corner* corners [[buffer(1)]], device const SolidRow* rows [[buffer(2)]]) {
        Corner c = corners[i]; SolidRow row = rows[k]; SolidOut out;
        out.on = float3(c.place); out.part = c.part; out.k = k;
        out.place = turned(row.turn, out.on * row.at.w) + row.at.xyz;
        out.way = turned(row.turn, float3(c.way));
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    fragment float4 solid_f(SolidOut in [[stage_in]], bool isFront [[front_facing]], constant Page& page [[buffer(0)]],
                            device const SolidRow* rows [[buffer(2)]], texture2d<float> caustic [[texture(0)]]) {
        SolidRow row = rows[in.k];
        float3 n = normalize(in.way) * (isFront ? 1 : -1), c = row.colour.xyz;
        if (row.colour.w < 0.5) c = mix(c, row.inner.xyz, saturate(in.part));
        else if (in.part > 0.5) {
            // Twelve notches round the top, and a dark seat in its middle where the crystal goes, so that a clear
            // thing standing there is seen.
            float2 p = in.on.xy; float far = length(p), w = fwidth(far);
            float turn = atan2(p.x, p.y) / 0.5235988, which = round(turn), a = which * 0.5235988;
            float dot_ = length(p - float2(sin(a), cos(a)) * 0.805) - (which == 0 ? 0.066 : 0.031);
            c = mix(c, page.notch.xyz, 1 - smoothstep(-w, w, dot_));
            c = mix(c, mix(c, page.notch.xyz, 0.5), 1 - smoothstep(0.018, 0.018 + w, abs(far - 0.645)));
            c = mix(c, page.seat.xyz, 1 - smoothstep(0.625 - w, 0.625 + w, far));
        }
        return float4(seen(lit(page, caustic, in.place, n, c * c, 1)), 1);
    }

    // MARK: The animals

    struct FigureRow { float4 foot; float4 x; float4 y; float4 tint; float4 from; };
    struct FigureOut { float4 at [[position]]; float2 uv; uint k [[flat]]; };
    // Its picture, standing on the floor and turned to the reader.
    vertex FigureOut figure_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                              device const FigureRow* rows [[buffer(1)]]) {
        FigureRow row = rows[k]; FigureOut out; float2 c = corner(i);
        out.uv = c * 0.5 + 0.5; out.k = k;
        float3 p = row.foot.xyz + row.x.xyz * c.x * 0.5 + row.y.xyz * (0.6554 - out.uv.y) * row.y.w;
        float4 at = page.view * float4(p, 1), near = page.view * float4(row.foot.xyz + page.near.xyz * row.from.z, 1);
        out.at = float4(at.xy, near.z / near.w * at.w, at.w);
        return out;
    }
    fragment float4 figure_f(FigureOut in [[stage_in]], device const FigureRow* rows [[buffer(1)]],
                             texture2d_array<float> pictures [[texture(0)]]) {
        FigureRow row = rows[in.k];
        float4 t = pictures.sample(far_s, in.uv, uint(row.foot.w));
        // Lit from the side the lamp is on.
        return float4(t.rgb * row.tint.xyz * (1 + dot(in.uv - 0.5, row.from.xy) * 0.9), t.a) * row.x.w;
    }
    struct ThrownRow { float4 foot; float4 way; float4 wide; };   // its layer | how it spreads | how dark
    struct ThrownOut { float4 at [[position]]; float2 uv; float k; uint row [[flat]]; };
    // The shadow it throws, longer and softer the lower the light.
    vertex ThrownOut thrown_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                              device const ThrownRow* rows [[buffer(1)]]) {
        ThrownRow row = rows[k]; ThrownOut out; float2 c = corner(i);
        float along = c.y * 0.5 + 0.5, w = mix(1.0, row.way.w, along);
        out.uv = float2(c.x * 0.5 * w, along); out.k = w; out.row = k;
        float3 p = row.foot.xyz + row.way.xyz * along + row.wide.xyz * c.x * 0.5 * w;
        // A little nearer than it is, so it lies on a slab that rocks and not in it.
        float4 at = page.view * float4(p, 1), near = page.view * float4(p + page.near.xyz * 0.12, 1);
        out.at = float4(at.xy, near.z / near.w * at.w, at.w);
        return out;
    }
    fragment float4 thrown_f(ThrownOut in [[stage_in]], constant Page& page [[buffer(0)]],
                             device const ThrownRow* rows [[buffer(1)]], texture2d_array<float> pictures [[texture(0)]]) {
        ThrownRow row = rows[in.row];
        float x = in.uv.x / in.k + 0.5, y = 0.6554 * (1 - in.uv.y);
        float a = pictures.sample(far_s, float2(x, y), uint(row.foot.w), level(mix(1.2, 5.0, in.uv.y))).a;
        a *= smoothstep(0, 0.08, x) * smoothstep(1, 0.92, x) * smoothstep(0, 0.05, y) * row.wide.w * mix(1.0, 0.35, in.uv.y);
        return float4(page.shade.xyz * a, a);
    }

    // MARK: The crystal
    // The light is followed through it as glass takes it: in at the dome, off the far side where it is turned
    // back, and out at the foot on to whatever is really there. Red, green and blue each go their own way.

    fragment float4 copy_f(Full in [[stage_in]], texture2d<float> scene [[texture(0)]]) {
        return float4(scene.sample(smooth_s, in.p).rgb, 1);
    }
    struct GemOut { float4 at [[position]]; float3 on; float3 way; float3 place; };
    vertex GemOut gem_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]], device const Corner* corners [[buffer(1)]]) {
        Corner c = corners[i]; GemOut out;
        out.on = float3(c.place); out.way = float3(c.way);
        out.place = page.gem.xyz + out.on * page.gem.w;
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    // Out of the glass and on to the floor, as that is on the screen.
    static float3 behind(constant Page& page, texture2d<float> scene, float3 p, float3 d) {
        float t = clamp(d.z < -0.02 ? -p.z / d.z : 4.0, 0.0, 30.0);
        float4 s = page.view * float4(p + d * t, 1);
        float2 u = s.xy / s.w * float2(0.5, -0.5) + 0.5;
        float3 c = scene.sample(smooth_s, clamp(u, 0.002, 0.998)).rgb;
        return c * c;
    }
    // The light inside: a small bright seed, and the glass round that filled with it.
    static float3 seed(constant Page& page, float3 p, float3 d, float far) {
        float3 m = float3(0, 0, 0.36) - p;
        float3 e = m - d * clamp(dot(m, d), 0.0, far); float q = dot(e, e);
        return page.glow.xyz * (exp(-q / 0.006) * 1.5 + exp(-q / 0.05) * 0.32 + exp(-q / 0.45) * 0.13);
    }
    static float3 through(constant Page& page, texture2d<float> scene, float3 p, float3 n, float3 v, float ior) {
        float3 d = refract(v, n, 1 / ior), at = p, c = 0; float left = 1;
        for (int i = 0; i < 5; i++) {
            float base = d.z < -1e-4 ? -at.z / d.z : 1e5, side = 1e5; float3 k = 0;
            float a = dot(d.xy, d.xy), b = dot(at.xy, d.xy);
            if (a > 1e-6) {
                float t = (-b + sqrt(max(b * b - a * (dot(at.xy, at.xy) - 1), 0.0))) / a; float3 e = at + d * t;
                if (t > 1e-3 && e.z <= WALL) { side = t; k = float3(-e.xy, 0); }
            }
            float3 m = at - float3(0, 0, BALL_Z); b = dot(m, d);
            float t = -b + sqrt(max(b * b - dot(m, m) + BALL_R * BALL_R, 0.0)); float3 e = at + d * t;
            if (t > 1e-3 && t < side && e.z >= WALL) { side = t; k = -normalize(e - float3(0, 0, BALL_Z)); }
            c += left * seed(page, at, d, min(base, side));
            if (base < side) {
                at += d * base;
                float3 out = refract(d, float3(0, 0, 1), ior);
                if (dot(out, out) > 0.01) {
                    return c + left * behind(page, scene, page.gem.xyz + at * page.gem.w, out) * float3(0.95, 0.965, 0.96);
                }
                d = reflect(d, float3(0, 0, 1)); at += d * 1e-3;
            } else if (side > 9e4) break;
            else {
                at += d * side; k = normalize(k);
                float3 out = refract(d, k, ior);
                if (dot(out, out) > 0.01) {
                    return c + left * (out.z < -0.05 ? behind(page, scene, page.gem.xyz + at * page.gem.w, out)
                                                    : around(page, out) * 1.1);
                }
                d = reflect(d, k); at += d * 1e-3; left *= 0.97;
            }
        }
        return c;
    }
    fragment float4 gem_f(GemOut in [[stage_in]], constant Page& page [[buffer(0)]], texture2d<float> scene [[texture(0)]]) {
        float3 v = normalize(in.place - page.eye.xyz), n = normalize(in.way);
        float3 c = float3(through(page, scene, in.on, n, v, 1.472).r, through(page, scene, in.on, n, v, 1.50).g,
                          through(page, scene, in.on, n, v, 1.53).b);
        float3 r = reflect(v, n);
        float f = 0.018 + 0.86 * pow(1 - saturate(-dot(v, n)), 4.2);
        c = c * (1 - f * 0.85) + around(page, r) * f;
        float rs = max(dot(r, page.sun.xyz), 0.0);
        c += page.sunColour.xyz * (pow(rs, 900.0) * 4 + pow(rs, 60.0) * 0.1);
        // A window's worth of soft light, bent round its shoulder.
        float w = dot(r, normalize(float3(-0.55, 0.62, 0.42)));
        c += page.sky.xyz * smoothstep(0.70, 0.78, w) * (1 - smoothstep(0.93, 0.96, w)) * mix(0.12, 0.3, page.sun.w);
        return float4(seen(c), 1);
    }

    // MARK: Painting the puzzles, once

    struct PuzzleRow { uint first, cols, rows, pad; };
    static float share(float x) { return 1 / (1 + exp(-1.7 * x)); }

    /// The colours run together as on the settled board: how much colour there is over the white squares, and
    /// which. The black squares lend none, so a colour does not go grey beside them.
    kernel void field_k(texture2d_array<float, access::write> out [[texture(0)]], device const uchar* squares [[buffer(0)]],
                        device const PuzzleRow* rows [[buffer(1)]], constant float4* people [[buffer(2)]],
                        uint3 at [[thread_position_in_grid]]) {
        PuzzleRow row = rows[at.z];
        int2 size = int2(row.cols, row.rows);
        float2 g = (float2(at.xy) + 0.5) / float(out.get_width()) * float2(size);
        int2 mid = int2(g);
        float4 sum = 0; float white = 0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
            int2 q = mid + int2(i, j);
            float2 low = (float2(q) - g) / 0.62, high = low + 1 / 0.62;
            float w = (share(high.x) - share(low.x)) * (share(high.y) - share(low.y));
            q = clamp(q, 0, size - 1);
            uchar who = squares[row.first + uint(q.y * size.x + q.x)];
            if (who == 255) continue;
            white += w;
            if (who < 13) sum += float4(people[who].xyz, 1) * w;
        }
        out.write(min(sum / max(0.35, white), 1.0), at.xy, at.z);
    }
    /// How much of each of its points is black squares, exactly, so a small puzzle's pattern does not crawl.
    kernel void blocks_k(texture2d_array<float, access::write> out [[texture(0)]], device const uchar* squares [[buffer(0)]],
                         device const PuzzleRow* rows [[buffer(1)]], uint3 at [[thread_position_in_grid]]) {
        PuzzleRow row = rows[at.z];
        float2 size = float2(row.cols, row.rows), each = size / float(out.get_width());
        float2 low = float2(at.xy) * each, high = low + each;
        float dark = 0;
        for (int y = int(low.y); y < min(int(ceil(high.y - 1e-4)), int(row.rows)); y++)
            for (int x = int(low.x); x < min(int(ceil(high.x - 1e-4)), int(row.cols)); x++) {
                if (squares[row.first + uint(y) * row.cols + uint(x)] != 255) continue;
                dark += (min(high.x, x + 1.0) - max(low.x, float(x))) * (min(high.y, y + 1.0) - max(low.y, float(y)));
            }
        out.write(dark / (each.x * each.y), at.xy, at.z);
    }
    """
}
