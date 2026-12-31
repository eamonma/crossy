// The floor's shaders, as text the phone compiles once, off the main thread, when the floor first comes up (the
// same way as Slop's, and for the same reason). FloorRendererTests compiles and runs them on the Mac.
//
// One light for everything: a sun or a moon, the sky and what it is reflected from, the lamp in the crystal, and
// whatever stands between. Colours are lit squared, near enough to how light adds, and rooted at the end.

enum FloorShaders {
    static let source = floor + FloorBackShader.source + FloorHockeyShader.source
    private static let floor = """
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
        float4 turn;                     // how it is turned
        float4 holds;                    // how much of a puzzle is in it, and which way that faces; how dark the floor is; and
                                         // which size of the picture of that to look at
        float4 picture;                  // the one all the squares make: its middle and size on the screen
        float4 shows;                    // how much of it there is, and its layer; the front's picture over the back's in
                                         // size, and 1 while the front shows; and whether the back does
        float4 ground, far, shade, paper, block, clay, notch, seat;
        float4 rink;                     // air hockey: half its sides, the round of its corners, and how much ice there is
        float4 goal;                     // half a gap, how high the wall is, how deep a goal, and how much all has faded
        float4 score;                    // the light in the goal just scored in: less than nothing for the near one
        float4 mark;                     // how far aside the glass's shade falls (x), how low the wall is drawn (y), how much quieter the puzzles are under the ice (z),
                                         // and how even the light over the rink is (w)
        float4 fence;                    // the middle of the rink as it is drawn, and how much larger than its own size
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

    struct Full { float4 at [[position]]; float2 p; };
    vertex Full page_v(uint i [[vertex_id]]) {
        float2 q = float2((i << 1) & 2, i & 2);
        return { float4(q * 2 - 1, 0.9999, 1), float2(q.x, 1 - q.y) };
    }

    // MARK: The light the crystal gathers
    // Light sent through the crystal and landing on the floor beside it: red, green and blue a little apart, and
    // in the last, what it keeps from the floor. It is the crystal's own shape and nothing is added to it.

    constant float WALL = 0.85, HIGH = 1.1;
    constant float BALL_R = 2.125, BALL_Z = -1.025;   // the ball the dome is cut from
    constant float ACROSS = 7;                         // how far the picture goes, in its own radii

    // A net of light, let fall. Where its meshes come down small the light is gathered and where they come down
    // large it is thin, so the picture is smooth however few there are.
    struct Net { float4 at [[position]]; float2 from; float kind; float light; uint which [[flat]]; };

    vertex Net caustic_v(uint i [[vertex_id]], uint which [[instance_id]], constant float4& sun [[buffer(0)]],
                         constant uint2& count [[buffer(1)]]) {
        Net out; out.at = float4(0, 0, 0, 1); out.kind = -1; out.light = 0; out.which = which;
        uint n = count.x + 1;
        float2 ab = float2(i % n, i / n) / float(count.x) * 2.8 - 1.4;
        out.from = ab;
        float3 d = -sun.xyz;
        float3 side = normalize(float3(-d.y, d.x, 0)), up = cross(side, d);
        float3 o = float3(0, 0, HIGH / 2) + side * ab.x + up * ab.y - d * 8;
        // In, by the wall or by the dome.
        float3 p = 0, face = 0; float kind = -1;
        float a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), q = b * b - a * (dot(o.xy, o.xy) - 1);
        if (q > 0) {
            float3 e = o + d * ((-b - sqrt(q)) / a);
            if (e.z >= 0 && e.z <= WALL) { p = e; face = float3(e.xy, 0); kind = 0; }
        }
        if (kind < 0) {
            float3 m = o - float3(0, 0, BALL_Z);
            float h = dot(m, d), k = h * h - dot(m, m) + BALL_R * BALL_R;
            if (k <= 0) return out;
            float3 e = o + d * (-h - sqrt(k));
            if (e.z < WALL) return out;
            p = e; face = normalize(e - float3(0, 0, BALL_Z)); kind = 1;
        }
        // Glass, a little exaggerated: this is a picture of crystal.
        float ior = which == 0 ? 1.445 : which == 1 ? 1.49 : 1.54;
        float through = 1 - (0.04 + 0.96 * pow(1 - abs(dot(face, d)), 5.0));
        float3 way = refract(d, normalize(face), 1 / ior), at = p;
        for (int bounce = 0; bounce < 4; bounce++) {
            float foot = way.z < 0 ? -at.z / way.z : 1e9, away = 1e9; float3 inward = 0; float by = 0;
            float a2 = dot(way.xy, way.xy);
            if (a2 > 1e-9) {
                float b2 = dot(at.xy, way.xy), q2 = b2 * b2 - a2 * (dot(at.xy, at.xy) - 1);
                float t = q2 < 0 ? 1e9 : (-b2 + sqrt(q2)) / a2;
                float3 e = at + way * t;
                if (t > 1e-3 && e.z <= WALL) { away = t; inward = float3(-e.xy, 0); by = 1; }
            }
            float3 m = at - float3(0, 0, BALL_Z);
            float h = dot(m, way), t = -h + sqrt(max(0.0, h * h - dot(m, m) + BALL_R * BALL_R));
            float3 e = at + way * t;
            if (t > 1e-3 && t < away && e.z >= WALL) { away = t; inward = -normalize(e - float3(0, 0, BALL_Z)); by = 2; }
            float2 land; float much;
            if (foot < away) {
                land = (at + way * foot).xy; much = 0.8; kind = kind * 4 + 3;
            } else {
                if (away > 9e8) return out;
                at += way * away; inward = normalize(inward); kind = kind * 4 + by;
                float3 leaves = refract(way, inward, ior);
                if (dot(leaves, leaves) < 0.01) { way = reflect(way, inward); continue; }
                if (leaves.z > -0.02) return out;
                // Less and less gets out the nearer it comes to being turned back, so the picture ends softly.
                land = (at - leaves * (at.z / leaves.z)).xy;
                much = 0.94 * (1 - pow(1 - saturate(dot(leaves, -inward)), 5.0));
            }
            out.at = float4(clamp(land * 2 / ACROSS, -3.0, 3.0) * float2(1, -1), 0, 1);
            out.kind = kind; out.light = through * much;
            return out;
        }
        return out;
    }
    fragment float4 caustic_f(Net in [[stage_in]], constant float4& sun [[buffer(0)]], constant uint2& count [[buffer(1)]]) {
        // A mesh with one corner that went another way through the glass is torn, and carries nothing.
        if (in.kind < 0 || fwidth(in.kind) > 1e-3) discard_fragment();
        float2 x = dfdx(in.from), y = dfdy(in.from);
        float texel = ACROSS / float(count.y);
        float light = in.light * abs(x.x * y.y - x.y * y.x) / (texel * texel * sun.z);
        return float4(in.which == 0 ? light : 0, in.which == 1 ? light : 0, in.which == 2 ? light : 0, 0);
    }
    // Torn meshes leave a ragged edge, which is smoothed away.
    fragment float4 soft_f(Full in [[stage_in]], texture2d<float> net [[texture(0)]]) {
        float2 e = 0.8 / float2(net.get_width(), net.get_height());
        float4 c = net.sample(smooth_s, float2(in.p.x, in.p.y)) * 0.2;
        for (int i = 0; i < 4; i++) c += net.sample(smooth_s, in.p + corner(uint(i)) * e) * 0.125;
        for (int i = 0; i < 4; i++) c += net.sample(smooth_s, in.p + corner(uint(i)) * e * 2.2) * 0.075;
        return c;
    }
    // What it keeps from the floor, by its own shape: softer the higher up it is kept.
    fragment float4 kept_f(Full in [[stage_in]], constant float4& sun [[buffer(0)]]) {
        float2 q = (in.p - 0.5) * ACROSS, slant = -sun.xy / sun.z;
        float t = clamp(dot(q, slant) / dot(slant, slant), 0.0, WALL);
        float dark = 1 - smoothstep(-1, 1, (length(q - slant * t) - 1) / (0.02 + 0.07 * t));
        for (int i = 1; i <= 8; i++) {
            float z = mix(WALL, HIGH, float(i) / 8.5), r = sqrt(max(0.0, BALL_R * BALL_R - (z - BALL_Z) * (z - BALL_Z)));
            dark = max(dark, 1 - smoothstep(-1, 1, (length(q - slant * z) - r) / (0.02 + 0.07 * z)));
        }
        return float4(0, 0, 0, dark);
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
        // Under one lamp there is only that above, and the room round about is dark: it is that which clear glass shows at
        // its rim, where it bends the most.
        float even = page.mark.w;
        c *= mix(1.0, 0.04 + 0.96 * smoothstep(0.25, 0.9, r.z), even);
        return c + page.sky.xyz * mix(1.6, 0.5, even)
            * smoothstep(0.62, 0.92, dot(r, normalize(page.sun.xyz + float3(-0.2, 0, 0.85))));
    }
    static float3 lit(constant Page& page, texture2d<float> caustic, float3 p, float3 n, float3 a, float gloss) {
        float3 v = normalize(page.eye.xyz - p), r = reflect(-v, n);
        float nl = dot(n, page.sun.xyz);
        float3 sun = nl > -0.2 ? sunAt(page, caustic, p) * page.sunColour.xyz : page.sunColour.xyz;
        float3 c = a * (mix(page.earth.xyz, page.sky.xyz, 0.5 + 0.5 * n.z) + sun * max(0.0, (nl + 0.12) / 1.12));
        float f = 0.035 + 0.55 * pow(1 - saturate(dot(n, v)), 5.0);
        float rs = max(dot(r, page.sun.xyz), 0.0);
        // A large soft lamp has no glint of its own on the glaze.
        c += gloss * (around(page, r) * f + sun * (pow(rs, 420.0) * 1.5 + pow(rs, 34.0) * 0.055) * (1 - page.mark.w));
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
    /// The floor behind a puzzle in the hand is darker.
    static float3 dimmed(constant Page& page, float3 c) { return c * (1 - page.holds.z); }

    // MARK: The ground

    static float3 groundAt(constant Page& page, texture2d<float> caustic, float2 p) {
        float r = length((p - page.see.zw) * float2(1, 1.08)) / (max(page.see.x, page.see.y) * 0.66);
        float3 c = mix(page.ground.xyz, page.far.xyz, smoothstep(0.1, 1.25, r));
        float2 q = (p - page.see.xy / 2) / page.eye.w;
        float3 d = page.right.xyz * q.x - page.up.xyz * q.y - page.near.xyz;
        float3 g = page.eye.xyz + d * ((-0.074 - page.eye.z) / min(d.z, -0.01));
        float3 l = page.sky.xyz + page.sunColour.xyz * page.sun.z;
        l += mix(0.62, 0.2, page.sun.w) * (gathered(caustic, g.xy - page.gem.xy, page.gem.w, page.glow.w) - 1);
        float3 to = page.lamp.xyz - g; float n = length(to) / page.lamp.w;
        l += page.lampColour.xyz / (1 + 5.5 * n * n) * smoothstep(2.1, 0.5, n) * (0.14 + 0.86 * normalize(to).z);
        c = sqrt(max(dimmed(page, c * c * l), 0.0));
        return min(c, 1.0);
    }
    fragment float4 ground_f(Full in [[stage_in]], constant Page& page [[buffer(0)]],
                             texture2d<float> caustic [[texture(0)]]) {
        float2 p = in.p * page.see.xy;
        return float4(groundAt(page, caustic, p) + (lot(p) - 0.5) / 200, 1);
    }

    // MARK: A slab

    struct SlabRow {
        float4 at;      // and how far its colours have come
        float4 turn;
        float4 size;    // wide, high, its layer or -1, how much of its colour it keeps
        float4 more;    // how large, how much of it is filled in, how far that has settled, of how many squares
        float4 light;   // the light behind it: how strong, and where. Whether it is part of the floor, and then
                        // the second is how much of it has faded
        float4 month;   // how much light it has while one month shows (FloorRings), and what it has for being of that
    };
    struct PuzzleRow { uint first, cols, rows, pad; };
    struct SlabOut {
        float4 at [[position]]; float2 on; float3 way; float3 place; float part [[flat]];
        float3 x [[flat]]; float3 y [[flat]]; float4 size [[flat]]; float painted [[flat]];
        float3 middle [[flat]]; float4 more [[flat]]; float4 light [[flat]]; float2 month [[flat]];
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
        out.place = turned(row.turn, float3(out.on, p.z) * row.more.x) + row.at.xyz;
        out.way = turned(row.turn, float3(c.way));
        out.middle = row.at.xyz; out.more = row.more; out.light = row.light; out.month = row.month.xy;
        out.x = turned(row.turn, float3(1, 0, 0)); out.y = turned(row.turn, float3(0, 1, 0));
        out.size = row.size; out.part = c.part; out.painted = row.at.w;
        out.at = page.view * float4(out.place, 1);
        if (row.light.w > 0.5 && out.place.z > 0) {
            // Whatever stands on the floor stands over every puzzle, however far one turns over while it plays.
            float4 low = page.view * float4(out.place.xy, out.place.z * 0.06, 1);
            out.at.z = low.z / low.w * out.at.w;
        }
        return out;
    }
    fragment float4 slab_f(SlabOut in [[stage_in]], constant Page& page [[buffer(0)]],
                           texture2d<float> caustic [[texture(0)]], texture2d_array<float> field [[texture(1)]],
                           texture2d_array<float> blocks [[texture(2)]],
                           texture2d_array<float> pictures [[texture(3)]], device const uchar* squares [[buffer(1)]],
                           device const ushort* whens [[buffer(2)]], device const PuzzleRow* puzzles [[buffer(3)]],
                           constant float4* people [[buffer(4)]]) {
        float3 n = normalize(in.way), c = page.clay.xyz; float gloss = 0.05, shine = 0;
        float2 uv = float2(in.on.x, -in.on.y) / in.size.xy + 0.5;
        float2 wide = fwidth(in.on) * 15;
        if (in.part < 0.5) {
            gloss = 1; c = page.paper.xyz;
            // The glaze stands a little proud in the middle of each slab.
            float2 q = uv - 0.5; n = normalize(n + (in.x * q.x - in.y * q.y) * 0.075);
        }
        if (in.part > 1.5) {
            // Its back is the clay alone. What is on it is seen only in the hand (Back/FloorBackShader.swift).
            gloss = 0.15;
        }
        if (in.part < 0.5 && in.size.z >= 0) {
            float2 size = round(in.size.xy * 15), fill = 1 - 0.03 / in.size.xy;
            float2 b = (uv - 0.5) / fill + 0.5, g = b * size, fw = max(wide / fill, 1e-4);
            float pw = max(fw.x, fw.y);
            float inside = (1 - smoothstep(-0.7, 0.7, box((b - 0.5) * size, size * 0.5, 0) / pw)) * in.painted;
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
            float3 face = page.paper.xyz * (1 - f.a) + f.rgb;
            float tint = f.a;
            if (in.more.z < 0.999) {
                // While it is played each square is its own, as it was placed, and the newest are the brightest.
                PuzzleRow row = puzzles[layer];
                float3 crisp_ = 0; float in_ = 0;
                for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
                    int2 q = int2(clamp(f0 + float2(i, j), 0.0, size - 1));
                    uint at = row.first + uint(q.y * int(row.cols) + q.x);
                    uchar who = squares[at];
                    if (who > 12) continue;
                    float behind = in.more.y * in.more.w - float(whens[at]) - 0.5;
                    float a = step(0.0, behind) * (mix(0.52, 0.66, page.sun.w)
                        + 0.40 * saturate(1 - behind / 9) * (1 - in.more.z));
                    a *= (i == 0 ? 1 - k.x : k.x) * (j == 0 ? 1 - k.y : k.y);
                    crisp_ += people[who].xyz * a; in_ += a;
                }
                face = mix(page.paper.xyz * (1 - in_) + crisp_, face, in.more.z);
                tint = mix(in_, tint, in.more.z);
            }
            face = mix(page.paper.xyz, face, wake);
            if (pw < 0.16) {
                float2 l = abs(fract(g - 0.5) - 0.5) / fw;
                face *= 1 - (1 - saturate(min(l.x, l.y))) * 0.10 * smoothstep(0.16, 0.07, pw);
            }
            // From far off a board is one glazed stone, and its black squares are under the glaze.
            float full = pow(wake, 0.8);
            dark *= mix(1.0, 0.66, smoothstep(0.22, 0.5, pw));
            // Under the ice the glass has to be the darkest thing, and black squares are most of what there is to see.
            dark *= 1 - page.mark.z * mix(0.62, 0.35 + 0.25 * page.mark.w, page.sun.w);
            face = mix(face, mix(page.paper.xyz * mix(0.86, 0.74, page.sun.w), page.block.xyz, full), dark * mix(0.3, 1.0, full));
            c = mix(page.paper.xyz, face, inside);
            shine = tint * (1 - dark) * inside * wake;
            if (page.shows.x > 0.001 && in.light.w > 0.5) {
                // Every square of the crew's a square of one picture.
                float2 m = (floor(clamp(uv * size, 0.0, size - 0.001)) + 0.5) / size;
                float2 on = float2(m.x - 0.5, 0.5 - m.y) * in.size.xy * in.more.x;
                float4 s = page.view * float4(in.middle + in.x * on.x + in.y * on.y, 1);
                float2 u = (s.xy / s.w - page.picture.xy) / page.picture.zw * float2(0.5, -0.5) + 0.5;
                float4 t = all(u > 0) && all(u < 1) ? pictures.sample(far_s, u, uint(page.shows.y), level(0.6)) : float4(0);
                float turns = smoothstep(0.0, 0.16, page.shows.x * 1.16 - lot(floor(uv * size) + in.size.z * 17));
                float is = turns * step(0.5, t.a);
                float3 white = pow(t.rgb / max(t.a, 0.01), 1.5) * mix(float3(1), float3(0.9, 0.95, 1.05), page.sun.w);
                float2 l = abs(fract(uv * size - 0.5) - 0.5);
                white *= 1 - 0.10 * (1 - smoothstep(0.0, 0.10, min(l.x, l.y)));
                c = mix(c * (1 - 0.42 * turns), white, is);
                shine = mix(shine * (1 - 0.3 * turns), 0.9 * page.sun.w, is);
            }
        }
        float3 a = c * c;
        float3 e = lit(page, caustic, in.place, n, a, gloss) + a * shine * page.sky.w;
        float2 q = uv - 0.5;
        if (in.light.x > 0.001 && in.part < 0.5) {
            // Held before a light, the clay is thin enough to see it through.
            q = uv - in.light.yz;
            float hot = exp(-dot(q, q) / 0.028), wide_ = exp(-dot(q, q) / 0.17);
            float3 clear = mix(float3(1, 0.95, 0.86), float3(1), 0.4);
            float3 paper = a / max(dot(page.paper.xyz * page.paper.xyz, float3(0.333)), 0.02);
            float3 tone = mix(a * 2.1, float3(dot(a, float3(0.3, 0.5, 0.2))) * 2.1 + 0.12, 0.22);
            float3 thin = mix(paper, mix(tone, float3(0.9), hot * 0.35), saturate(shine * 1.6));
            e = mix(e, thin * clear * (0.07 + 0.72 * wide_ + 0.85 * hot), in.light.x);
        }
        // Only how much light there is changes, and never its colour: a puzzle's colours are its people's.
        e = (e + a * in.month.y) * in.month.x;
        float3 out = seen(in.light.w > 0.5 ? dimmed(page, e) : e);
        if (in.light.w > 0.5 && in.light.y > 0) {
            float4 s = page.view * float4(in.place, 1);
            out = mix(out, groundAt(page, caustic, (s.xy / s.w * float2(0.5, -0.5) + 0.5) * page.see.xy), in.light.y);
        }
        return float4(out, 1);
    }

    // The soft shade on the ground under each, and under the table.
    struct ShadeRow { float4 at; float4 how; };   // its middle, its turn | wide, high, soft, dark; round when high is 0 or less
    struct ShadeOut { float4 at [[position]]; float2 p; float4 how [[flat]]; };
    vertex ShadeOut shade_v(uint i [[vertex_id]], uint k [[instance_id]], constant Page& page [[buffer(0)]],
                            device const ShadeRow* rows [[buffer(1)]]) {
        ShadeRow row = rows[k]; ShadeOut out;
        float2 size = float2(row.how.x, row.how.y != 0 ? abs(row.how.y) : row.how.x);
        out.p = corner(i) * (size * 0.5 + row.how.z * 1.5); out.how = row.how;
        float c = cos(row.at.w), s = sin(row.at.w);
        out.at = page.view * float4(row.at.xy + float2(out.p.x * c - out.p.y * s, out.p.x * s + out.p.y * c), row.at.z, 1);
        return out;
    }
    fragment float4 shade_f(ShadeOut in [[stage_in]], constant Page& page [[buffer(0)]]) {
        float d = in.how.y > 0 ? box(in.p, in.how.xy * 0.5, 0.06)
            : in.how.y < 0 ? (length(in.p / in.how.xy * 2) - 1) * 0.5 * min(in.how.x, -in.how.y)
            : length(in.p) - in.how.x * 0.5;
        float a = 1 - smoothstep(-in.how.z, in.how.z * 1.3, d);
        a *= a * in.how.w;
        return float4(page.shade.xyz * a, a);
    }

    // MARK: The table and its chairs

    // colour.w: 0 for a chair, 1 for the table and up to 2 as it is turned back, 3 for the bell, 4 for a chair that is
    // kept for somebody
    struct SolidRow { float4 at; float4 turn; float4 colour; float4 inner; };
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
    static float line(float2 p, float2 a, float2 b) {
        float2 q = p - a, d = b - a;
        return length(q - d * saturate(dot(q, d) / dot(d, d)));
    }
    constant float RIM = 0.80, DIMPLE = 0.125, RIBS = 96;

    /// The table's top and the edge round it. `n` is turned with it.
    static float3 tableTop(constant Page& page, device const SolidRow* rows, uint k, float3 on, float part, thread float3& n) {
        SolidRow row = rows[k];
        float3 c = row.colour.xyz;
        float2 p = on.xy; float far = length(p), w = max(fwidth(p.x), fwidth(p.y));
        float round_ = atan2(p.y, p.x);
        if (part > 1.5) {
            // Ribs all round, as on a camera's ring. From afar they are too fine to be seen, and are not drawn.
            float a = round_ * RIBS, shows = 1 - smoothstep(0.7, 1.7, RIBS * w / far);
            float2 along = float2(-p.y, p.x) / far;
            n = normalize(n + turned(row.turn, float3(along, 0)) * cos(a) * 0.85 * shows);
            return mix(c, page.notch.xyz, (0.10 + 0.50 * smoothstep(0.1, 1.0, -sin(a)) * shows));
        }
        // A dark seat in its middle where the crystal goes, so that a clear thing standing there is seen.
        c = mix(c, mix(c, page.notch.xyz, 0.5), 1 - smoothstep(0.010, 0.010 + w, abs(far - 0.645)));

        // A dimple for a finger, near the reader. Its lip keeps the sun off the side that is nearest to that.
        float2 q = p - float2(0, -RIM); float d = length(q), in_ = d / DIMPLE;
        if (in_ < 1.25) {
            float slope = in_ < 1 ? 2.1 * in_ * (1 - in_ * in_) : 0;
            float3 sun = turned(float4(-row.turn.xyz, row.turn.w), page.sun.xyz);
            float shaded = smoothstep(DIMPLE * 0.82, DIMPLE * 1.06, length(q + normalize(sun.xy) * DIMPLE * 0.42));
            float inside = 1 - smoothstep(DIMPLE - w, DIMPLE + w, d);
            n = normalize(n - turned(row.turn, float3(q / max(d, 1e-4), 0)) * slope);
            c *= 1 - inside * (0.10 + 0.26 * shaded);
            c = mix(c, page.notch.xyz, 0.45 * (1 - smoothstep(0.004, 0.004 + w * 1.2, abs(d - DIMPLE))));
        }
        // The way back, cut beside it.
        float turn = atan2(p.x, -p.y), from = 0.29, to = 0.74;   // round from the dimple, the way it goes
        float2 tip = float2(sin(to), -cos(to)) * RIM, way = float2(cos(to), sin(to)), side = float2(way.y, -way.x);
        float cut_ = turn > from && turn < to ? abs(far - RIM) : 1;
        cut_ = min(cut_, length(p - float2(sin(from), -cos(from)) * RIM)) - 0.0115;
        float2 h = tip + way * 0.045;
        cut_ = min(cut_, min(line(p, h, h - way * 0.062 + side * 0.056), line(p, h, h - way * 0.062 - side * 0.056)) - 0.0115);
        cut_ = min(cut_, line(p, tip, h) - 0.0115);
        c = mix(c, page.notch.xyz * 0.86, (1 - smoothstep(-w * 0.5, w, cut_)) * 0.9);

        // Today, where the dimple comes home to: a small brass stop at the seat's edge, which does not turn.
        float2 u = turned(row.turn, on).xy + float2(0, 0.645);
        float stop = max(abs(u.x) * 1.45 - u.y * 0.62 - 0.062, max(u.y - 0.030, -u.y - 0.10));
        float shown = (1 - smoothstep(-w, w, stop)) * (row.colour.w - 1);
        // In the seat are the crew's own colours, each from the side its person sits on, for the crystal to show.
        float3 seat = page.seat.xyz; float all = 1;
        uint chairs = uint(row.inner.w);
        for (uint i = 1; i <= chairs; i++) {
            float2 at = normalize(rows[k + i].at.xy);
            float near = pow(saturate(dot(turned(row.turn, float3(p, 0)).xy / 0.625, at) * 0.5 + 0.5), 5.0) * 2.4;
            seat += rows[k + i].colour.xyz * near; all += near;
        }
        c = mix(c, seat / all, 1 - smoothstep(0.625 - w, 0.625 + w, far));
        return mix(c, float3(0.74, 0.57, 0.33), shown);
    }
    /// A small loudspeaker, with two waves while there is sound and a stroke through it while there is none, which
    /// has a clear edge or it would be lost in the mark. How much of a point is cut.
    static float speaker(float2 q, float on, float w) {
        float half_ = clamp((q.x + 4.3) / 3.5, 0.0, 1.0) * 3 + 2;
        float d = max(max(-6.6 - q.x, q.x + 0.8), abs(q.y) - half_) - 0.75;
        if (on > 0.5) {
            d = min(d, max(abs(length(q - float2(-0.29, 0)) - 3.6), max(1.4 - q.x, abs(q.y) - 2.6)) - 0.8);
            d = min(d, max(abs(length(q - float2(-0.5, 0)) - 7), max(3.7 - q.x, abs(q.y) - 4.9)) - 0.8);
            return 1 - smoothstep(-w, w, d);
        }
        float stroke = line(q, float2(-7, -6), float2(6, 6));
        float clear = 1 - smoothstep(-w, w, stroke - 2.3), cut_ = 1 - smoothstep(-w, w, d);
        return max(cut_ * (1 - clear), 1 - smoothstep(-w, w, stroke - 0.9));
    }

    fragment float4 solid_f(SolidOut in [[stage_in]], bool isFront [[front_facing]], constant Page& page [[buffer(0)]],
                            device const SolidRow* rows [[buffer(2)]], texture2d<float> caustic [[texture(0)]]) {
        SolidRow row = rows[in.k];
        // A wall that comes up out of the ground is not seen through that.
        if (row.inner.w < -0.5 && in.place.z < page.mark.y) discard_fragment();
        float3 n = normalize(in.way) * (isFront ? 1 : -1), c = row.colour.xyz;
        float w = max(fwidth(in.on.x), fwidth(in.on.y));
        bool isSeat = in.part > 0.5 && in.part < 1.5;
        if (row.colour.w < 0.5) {
            if (isSeat) c = row.inner.xyz;
        } else if (row.colour.w < 2.5) {
            if (in.part > 0.5) c = tableTop(page, rows, in.k, in.on, in.part, n);
        } else if (row.colour.w > 3.5) {
            // Frosted glass, in the colour of whoever it is kept for: milk in its walls, light that has come through
            // them, and its own colour full where it is seen along the glass, at its lip.
            bool isLip = in.part > 1.5;
            c = mix(c, float3(1), isLip ? 0.44 : mix(isSeat ? 0.60 : 0.70, isSeat ? 0.72 : 0.78, page.sun.w));
            float3 v = normalize(page.eye.xyz - in.place), a = c * c;
            float thin = pow(1 - saturate(abs(dot(n, v))), 2.0);
            float3 e = lit(page, caustic, in.place, n, a, 0.25) * 0.62
                + a * (page.sky.xyz + page.sunColour.xyz * 0.24) * (isLip ? 1.0 : 0.42 + 0.5 * thin);
            return float4(seen(dimmed(page, e * mix(1.0, 1.15, page.sun.w))), 1);
        } else if (in.part > 1.5) {
            // Brushed brass: it takes the room in its own colour, softly, and has no glint.
            c = row.inner.xyz;
            float3 v = normalize(page.eye.xyz - in.place), r = reflect(-v, n), a = c * c;
            float up = 0.5 + 0.5 * r.z, bar = smoothstep(0.15, 0.95, dot(r, normalize(float3(-0.5, 0.62, 0.6))));
            float3 e = lit(page, caustic, in.place, n, a, 0.2) * 0.42
                + a * (page.sky.xyz * mix(0.35, 1.5, up * up) + page.sunColour.xyz * bar * bar * 0.62) * mix(1.0, 2.3, page.sun.w);
            return float4(seen(dimmed(page, e)), 1);
        } else {
            float shade = 1;
            if (isSeat && in.on.y < 0) {
                // The mark is on the front of its foot, nineteen of these across half its radius.
                float2 q = float2(in.on.x, 0.25 - in.on.z) * 38;
                float3 ink = mix(float3(0.376, 0.337, 0.259), float3(0.18, 0.2, 0.275), page.sun.w);
                float e = w * 38 * 0.7;
                c = mix(c, float3(1), speaker(q - 0.22, row.inner.w, e) * 0.9);
                c = mix(c, ink, speaker(q, row.inner.w, e));
            }
            if (in.part < 0.5 && in.on.z > 0.49 && in.on.z < 0.52) shade = 1 - 0.5 * smoothstep(0.95, 0.7, length(in.on.xy));
            c *= sqrt(shade);
        }
        float3 e = lit(page, caustic, in.place, n, c * c, row.colour.w > 2.5 ? 0.8 : 1);
        return float4(seen(dimmed(page, e)), 1);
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
        // It starts a little before the feet, which stand on both sides of that line.
        float along = c.y * 0.57 + 0.43, w = mix(1.0, row.way.w, max(along, 0.0));
        out.uv = float2(c.x * 0.5 * w, along); out.k = w; out.row = k;
        float3 p = row.foot.xyz + row.way.xyz * along + row.wide.xyz * c.x * 0.5 * w;
        // A little nearer than it is, so it lies on a slab that rocks and not in it.
        float4 at = page.view * float4(p, 1), near = page.view * float4(p + page.near.xyz * 0.04, 1);
        out.at = float4(at.xy, near.z / near.w * at.w, at.w);
        return out;
    }
    fragment float4 thrown_f(ThrownOut in [[stage_in]], constant Page& page [[buffer(0)]],
                             device const ThrownRow* rows [[buffer(1)]], texture2d_array<float> pictures [[texture(0)]]) {
        ThrownRow row = rows[in.row];
        float x = in.uv.x / in.k + 0.5, y = 0.6554 * (1 - in.uv.y);
        float a = pictures.sample(far_s, float2(x, y), uint(row.foot.w), level(mix(1.2, 5.0, max(in.uv.y, 0.0)))).a;
        a *= smoothstep(0, 0.08, x) * smoothstep(1, 0.92, x) * smoothstep(0, 0.05, y) * row.wide.w * mix(1.0, 0.35, in.uv.y)
            * smoothstep(-0.14, 0.02, in.uv.y);
        return float4(page.shade.xyz * a, a);
    }

    // MARK: The crystal
    // The light is followed through it as glass takes it: in at the dome, off the far side where it is turned
    // back, and out at the foot on to whatever is really there. Red, green and blue each go their own way.

    fragment float4 copy_f(Full in [[stage_in]], texture2d<float> scene [[texture(0)]]) {
        return float4(scene.sample(smooth_s, in.p).rgb, 1);
    }
    struct GemOut {
        float4 at [[position]]; float3 on [[user(on)]]; float3 way [[user(way)]]; float3 place [[user(place)]];
        float part [[user(part)]];
    };
    vertex GemOut gem_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]], device const Corner* corners [[buffer(1)]]) {
        Corner c = corners[i]; GemOut out;
        out.on = float3(c.place); out.way = float3(c.way); out.part = c.part;
        out.place = page.gem.xyz + turned(page.turn, out.on) * page.gem.w;
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    // Out of the glass and on to the floor, as that is on the screen.
    static float3 behind(constant Page& page, texture2d<float> scene, float3 p, float3 d) {
        float t = clamp(d.z < -0.02 ? -p.z / d.z : 4.0, 0.0, 300.0);
        float4 s = page.view * float4(p + d * t, 1);
        float2 u = s.xy / s.w * float2(0.5, -0.5) + 0.5;
        float3 c = scene.sample(smooth_s, clamp(u, 0.002, 0.998)).rgb;
        return c * c;
    }
    // The puzzle it holds stands on its foot, and is seen from there.
    static float4 held(constant Page& page, texture2d<float> board, float2 q) {
        if (page.holds.x <= 0) return 0;
        float2 u = float2(q.x * page.holds.y, -q.y) * page.shows.z / 0.655 * 0.5 + 0.5;
        if (any(u < 0) || any(u > 1)) return 0;
        return board.sample(far_s, u, level(page.holds.w)) * float4(1, 1, 1, page.holds.x);
    }
    // The light inside: a small bright seed, and the glass round that filled with it.
    static float3 seed(constant Page& page, float3 p, float3 d, float far) {
        float3 m = float3(0, 0, 0.36) - p;
        float3 e = m - d * clamp(dot(m, d), 0.0, far); float q = dot(e, e);
        return page.glow.xyz * (exp(-q / 0.006) * 1.5 + exp(-q / 0.05) * 0.32 + exp(-q / 0.45) * 0.13);
    }
    static float3 through(constant Page& page, texture2d<float> scene, texture2d<float> board, float3 p, float3 n, float3 v, float ior) {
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
                float4 s = held(page, board, at.xy);
                c += left * s.a * s.rgb * s.rgb; left *= 1 - s.a;
                if (left < 0.02) return c;
                float3 out = refract(d, float3(0, 0, 1), ior);
                if (dot(out, out) > 0.01) {
                    return c + left * behind(page, scene, page.gem.xyz + turned(page.turn, at) * page.gem.w, turned(page.turn, out))
                        * float3(0.95, 0.965, 0.96);
                }
                d = reflect(d, float3(0, 0, 1)); at += d * 1e-3;
            } else if (side > 9e4) break;
            else {
                at += d * side; k = normalize(k);
                float3 out = refract(d, k, ior);
                if (dot(out, out) > 0.01) {
                    out = turned(page.turn, out);
                    return c + left * (out.z < -0.05 ? behind(page, scene, page.gem.xyz + turned(page.turn, at) * page.gem.w, out)
                                                    : around(page, out) * 1.1);
                }
                d = reflect(d, k); at += d * 1e-3; left *= 0.97;
            }
        }
        // Turned back and back again, it has seen the whole room, and is not dark.
        // It has seen the dark of it too, where the light is all from above.
        return c + left * (page.sky.xyz + page.sunColour.xyz * 0.35) * mix(1.0, 0.05, page.mark.w);
    }
    /// What the outside of it takes of the room and the sun.
    static float3 shone(constant Page& page, float3 c, float3 eye, float3 v, float3 n) {
        float3 r = reflect(eye, turned(page.turn, n));
        float f = 0.018 + 0.86 * pow(1 - saturate(-dot(v, n)), 4.2);
        c = c * (1 - f * 0.85) + around(page, r) * f;
        float rs = max(dot(r, page.sun.xyz), 0.0);
        c += page.sunColour.xyz * (pow(rs, 900.0) * 4 + pow(rs, 60.0) * 0.1);
        // A window's worth of soft light, bent round its shoulder.
        float w = dot(r, normalize(float3(-0.55, 0.62, 0.42)));
        c += page.sky.xyz * smoothstep(0.70, 0.78, w) * (1 - smoothstep(0.93, 0.96, w)) * mix(0.12, 0.3, page.sun.w);
        return c;
    }
    static float4 glass(constant Page& page, texture2d<float> scene, texture2d<float> board, float3 spot, float3 facing,
                        float3 place, float part) {
        float3 eye = normalize(place - page.eye.xyz), v = turned(float4(-page.turn.xyz, page.turn.w), eye), n = normalize(facing);
        float3 c;
        // A hair inside the shape itself, which its rounded shoulder is not quite.
        float2 on = spot.xy * min(1.0, 0.998 / max(length(spot.xy), 1e-4));
        float3 p = float3(on, min(spot.z, sqrt(BALL_R * BALL_R - dot(on, on)) + BALL_Z - 1e-3));
        bool isFoot = part > 0.5 && part < 1.5;
        if (isFoot) {
            // From beneath: the foot, ground flat. The puzzle's back lies on it, and is drawn after (plate_f).
            float4 b = page.shows.w > 0.5 ? float4(0) : held(page, board, spot.xy);
            float3 d = turned(page.turn, normalize(v + refract(v, n, 1 / 1.5) * 0.35));
            c = mix(behind(page, scene, place, d) * 0.86 + 0.03, b.rgb * b.rgb, b.a);
        } else {
            const float3 bends = float3(1.472, 1.50, 1.53);
            c = 0;
            for (int i = 0; i < 3; i++) c[i] = through(page, scene, board, p, n, v, bends[i])[i];
        }
        c = shone(page, c, eye, v, n);
        if (page.mark.w > 0 && !isFoot) {
            // The lamp itself, large and soft, on the top of it; and what went in there gathers toward its edge, softly: a line
            // there was a ring round it.
            float3 lamp = page.sky.xyz + page.sunColour.xyz; float3 r = reflect(eye, turned(page.turn, n));
            c += lamp * page.mark.w * (smoothstep(0.90, 0.985, dot(r, page.sun.xyz)) * 0.09
                + pow(smoothstep(0.40, 1.0, length(spot.xy)), 3.2) * step(WALL - 0.05, spot.z) * mix(0.03, 0.55, page.sun.w));
        }
        if (isFoot) {
            // It is ground to a narrow slope all round.
            float far = length(spot.xy); float3 side = turned(page.turn, float3(spot.xy / max(far, 0.01), 0));
            float3 slope = c * 0.55 + page.sky.xyz * 0.5 * pow(saturate(dot(side.xy, normalize(float2(-0.6, 0.7)))), 2.0);
            c = mix(c, slope, smoothstep(0.905, 0.92, far) * 0.9);
        }
        return float4(seen(c), 1);
    }
    fragment float4 gem_f(GemOut in [[stage_in]], constant Page& page [[buffer(0)]], texture2d<float> scene [[texture(0)]],
                          texture2d<float> board [[texture(1)]]) {
        return glass(page, scene, board, in.on, in.way, in.place, in.part);
    }
    // Its shoulder is thinner than a point and bends everything, so it is worked out four times for each.
    struct EdgeOut {
        float3 on [[user(on), sample_perspective]]; float3 way [[user(way), sample_perspective]];
        float3 place [[user(place), sample_perspective]];
    };
    fragment float4 edge_f(EdgeOut in [[stage_in]], constant Page& page [[buffer(0)]], texture2d<float> scene [[texture(0)]],
                           texture2d<float> board [[texture(1)]]) {
        return glass(page, scene, board, in.on, in.way, in.place, 2);
    }

    // The back of the puzzle it holds, over all of it: the nearest thing to whoever has turned it. It is larger than the
    // foot it lies on, and its corners go out over the rim.
    struct PlateOut { float4 at [[position]]; float2 on; float3 place; };
    vertex PlateOut plate_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]]) {
        PlateOut out; out.on = corner(i) * 0.655 / page.shows.z;
        out.place = page.gem.xyz + turned(page.turn, float3(out.on, -0.004)) * page.gem.w;
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    fragment float4 plate_f(PlateOut in [[stage_in]], constant Page& page [[buffer(0)]], texture2d<float> board [[texture(1)]]) {
        float4 b = board.sample(far_s, float2(-in.on.x, -in.on.y) * page.shows.z / 0.655 * 0.5 + 0.5);
        float3 eye = normalize(in.place - page.eye.xyz), v = turned(float4(-page.turn.xyz, page.turn.w), eye);
        float3 n = float3(0, 0, dot(float3(0, 0, -1), v) > 0 ? 1 : -1);
        return float4(seen(shone(page, b.rgb * b.rgb, eye, v, n)), 1) * b.a;
    }

    // MARK: Painting the puzzles, once

    static float share(float x) { return 1 / (1 + exp(-1.7 * x)); }

    /// The colours run together as on the settled board: how much colour there is over the white squares, and
    /// which. The black squares lend none, so a colour does not go grey beside them.
    kernel void field_k(texture2d_array<float, access::write> out [[texture(0)]], device const uchar* squares [[buffer(0)]],
                        device const PuzzleRow* rows [[buffer(1)]], constant float4* people [[buffer(2)]],
                        uint3 at [[thread_position_in_grid]]) {
        PuzzleRow row = rows[at.z];
        if (row.cols == 0) { out.write(float4(0), at.xy, at.z); return; }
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
        if (row.cols == 0) { out.write(float4(0), at.xy, at.z); return; }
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
