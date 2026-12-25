// The poster's and the foil's shaders, as text the phone compiles once, off the main thread, when a screen of
// Slop's comes up (SlopPress). A .metal file in the package would ask every machine that builds the app for
// Apple's separate Metal toolchain. SlopArtTests compiles them on the Mac.

enum SlopShaders {
    static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct Page {
        float2 size; float2 tilt;
        float2 center; float time; float dim;
        float4 gap;        // the band with no ground in it: top, bottom, how open, print strength
        float2 print; float2 shade;
    };
    struct Full { float4 at [[position]]; float2 p; };

    vertex Full page_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]]) {
        float2 q = float2((i << 1) & 2, i & 2);
        Full out;
        out.at = float4(q * 2 - 1, 0, 1);
        out.p = float2(q.x, 1 - q.y) * page.size;
        return out;
    }

    static float noise1(float2 p) { return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }
    static float noise2(float2 p) {
        float2 i = floor(p), f = fract(p);
        f = f * f * (3 - 2 * f);
        return mix(mix(noise1(i), noise1(i + float2(1, 0)), f.x),
                   mix(noise1(i + float2(0, 1)), noise1(i + float2(1, 1)), f.x), f.y);
    }

    // The posters' rays: four colours by turns, no two quite as wide as each other.
    fragment float4 ground_f(Full in [[stage_in]], constant Page& page [[buffer(0)]],
                             texture2d<float> print [[texture(0)]]) {
        float open = page.gap.z;
        float top = page.gap.x, bottom = page.gap.y;
        if (open > 0) {
            // The ground draws back from the board, up and down.
            float e = open * open * (3 - 2 * open);
            float upTo = top * (1 - e), downFrom = mix(bottom, page.size.y + 8, e);
            if (in.p.y > upTo && in.p.y < downFrom) discard_fragment();
        }
        float2 d = in.p - page.center - page.tilt * 14;
        float a = (atan2(d.x, -d.y) / 6.2831853 + 0.5 + page.time * 0.0016) * 72;
        a += 0.32 * sin(a * 1.2566) + 0.16 * sin(a * 0.7 + 2.0);
        const float3 tones[4] = { page.dim < 1 ? float3(1, .50, 0) : float3(1, .706, 0), float3(.831, .078, .353), page.dim < 1 ? float3(.93, .26, .05) : float3(1, .478, 0), float3(.478, .059, .71) };
        float k = floor(a);
        float w = max(fwidth(a), 0.0001);
        if (w > 1) w = 0.02;
        float3 one = tones[int(k + 400) & 3], next = tones[int(k + 401) & 3];
        float3 c = mix(one, next, smoothstep(1 - w, 1.0, fract(a)));
        if (page.gap.w > 0) {
            constexpr sampler s(filter::linear, address::clamp_to_edge);
            float2 fit = page.print;
            float2 uv = (in.p / page.size - .5) * fit + .5 + page.tilt * 0.006;
            c = mix(c, c * print.sample(s, uv).rgb, page.gap.w);
        }
        float shade = page.shade.x * (1 - smoothstep(0, .62, length(in.p - page.size * float2(.4, .45)) / page.size.y));
        c = mix(c, float3(.157, 0, .275), shade);
        c *= page.dim;
        return float4(c, 1);
    }

    struct Letter {
        float2 center; float2 half_;
        float4 uv;
        float skew; float turn; float scale; float alpha;
        float capTop; float capHeight; float tall; float kind;
        float pass; float depth; float small; float em;
    };
    struct Cut {
        float4 at [[position]];
        float2 q;             // -1 to 1 over the letter's own cell, and past it for its thickness
        float2 p;
        uint i [[flat]];
    };
    constant float GROW = 1.42;

    vertex Cut letter_v(uint v [[vertex_id]], uint i [[instance_id]],
                        constant Page& page [[buffer(0)]], constant Letter* letters [[buffer(1)]]) {
        constant Letter& l = letters[i];
        float2 q = float2(v & 1 ? 1 : -1, v & 2 ? 1 : -1) * (l.pass < .5 ? GROW : 1.0);
        float2 p = q * l.half_ * l.scale;
        p.x -= p.y * l.skew;
        float c = cos(l.turn), s = sin(l.turn);
        p = float2(p.x * c - p.y * s, p.x * s + p.y * c) + l.center;
        Cut out;
        out.at = float4(p.x / page.size.x * 2 - 1, 1 - p.y / page.size.y * 2, 0, 1);
        out.q = q; out.p = p; out.i = i;
        return out;
    }

    static float4 peek(texture2d<float> t, constant Letter& l, float2 q) {
        constexpr sampler s(filter::linear, mip_filter::linear, address::clamp_to_zero);
        if (abs(q.x) > .995 || abs(q.y) > .995) return float4(.5, .5, 0, 0);
        return t.sample(s, mix(l.uv.xy, l.uv.zw, q * .5 + .5), level(l.small));
    }

    static float3 ramp(const thread float* at, const thread float3* tone, int n, float v) {
        float3 c = tone[0];
        for (int i = 1; i < n; i++) c = mix(c, tone[i], smoothstep(at[i - 1], at[i], v));
        return c;
    }

    fragment float4 letter_f(Cut in [[stage_in]], constant Page& page [[buffer(0)]],
                             constant Letter* letters [[buffer(1)]],
                             texture2d<float> gold [[texture(0)]], texture2d<float> chrome [[texture(1)]]) {
        constant Letter& l = letters[in.i];
        bool isGold = l.kind < .5 || l.kind > 1.5;
        bool isWide = l.kind < .5;
        // One em, in the letter's own units.
        float2 em = 2 / (l.half_ * 2) * l.em;
        if (l.pass < .5) {
            // Its thickness: the dark line round it, pushed away from the light, so it turns with the phone.
            float2 away = float2(.05, .15) * l.depth + page.tilt * float2(.10, .07) * l.depth;
            float solid = 0;
            for (int k = 0; k <= 9; k++)
                solid = max(solid, isWide ? peek(gold, l, in.q - away * em * (k / 9.0)).a
                                          : peek(chrome, l, in.q - away * em * (k / 9.0)).a);
            float cast_ = isWide ? peek(gold, l, in.q - (away * 1.5 + float2(.02, .03)) * em).a
                                 : peek(chrome, l, in.q - (away * 1.5 + float2(.02, .03)) * em).a;
            float3 dark = isGold ? float3(.29, .02, .035) : float3(.039, .059, .36);
            // The far edge of the thickness is a little lit.
            float edge = isWide ? peek(gold, l, in.q).a : peek(chrome, l, in.q).a;
            dark = mix(dark * (isGold ? 1.75 : 1.5), dark, edge);
            float a = max(solid, cast_ * .42);
            float3 c = dark * (solid / max(a, .001));
            a *= l.alpha;
            return float4(c * a, a);
        }
        float4 t = isWide ? peek(gold, l, in.q) : peek(chrome, l, in.q);
        if (t.b < .01) discard_fragment();
        float2 n = (t.rg - .502) * 2;
        float y = (in.q.y * .5 + .5) * l.tall;
        float v = (y - l.capTop) / l.capHeight;
        v += n.y * .30 + page.tilt.y * .34 - n.x * .05;
        float3 c;
        if (isGold) {
            const float at[6] = { .08, .30, .48, .53, .66, .88 };
            const float3 tone[6] = { float3(1, .984, .878), float3(1, .894, .361), float3(.965, .663, .059),
                                     float3(.65, .33, .008), float3(1, .788, .157), float3(1, .953, .675) };
            c = ramp(at, tone, 6, v);
            // Small letters are of one tone, or the dark band runs through them like a second line.
            c = mix(c, float3(1, .87, .40), (1 - l.depth) * .85);
        } else {
            const float at[6] = { .18, .38, .50, .54, .68, .84 };
            const float3 tone[6] = { float3(1), float3(.80, .85, .90), float3(1), float3(.216, .278, .373),
                                     float3(.663, .725, .808), float3(1) };
            c = ramp(at, tone, 6, v);
        }
        // Polished edges, and a band of light that crosses the line as the phone tips.
        float3 N = normalize(float3(n * 1.25, .62));
        float3 L = normalize(float3(page.tilt.x * 1.5 - .35, page.tilt.y * 1.3 - .75, .8));
        float lit = max(dot(N, L), 0.0);
        c *= .74 + lit * .42;
        c += pow(lit, 26) * (isGold ? float3(1, .93, .70) : float3(1)) * .85;
        float band = in.p.x / page.size.x + in.p.y / page.size.x * .35 - (.55 + page.tilt.x * 1.15);
        c += exp(-band * band * 190) * .42 * (isGold ? float3(1, .95, .75) : float3(.95, .98, 1));
        if (!isGold) c += (float3(.5 + .5 * cos(6.28 * (v * .6 + page.tilt.x + float3(0, .33, .67)))) - .5) * .10;
        float a = t.b * l.alpha;
        return float4(saturate(c) * a, a);
    }

    // ---- A picture in a gilt frame ----
    struct Plate { float2 center; float2 half_; float2 fit; float turn; float alpha; float gilt; float scale; float2 pad; };
    struct Pane { float4 at [[position]]; float2 q; float2 p; };
    vertex Pane plate_v(uint v [[vertex_id]], constant Page& page [[buffer(0)]], constant Plate& plate [[buffer(1)]]) {
        float2 q = float2(v & 1 ? 1 : -1, v & 2 ? 1 : -1);
        float2 out_ = plate.half_ + 26;
        float2 p = q * out_ * plate.scale;
        float c = cos(plate.turn), s = sin(plate.turn);
        float2 r = float2(p.x * c - p.y * s, p.x * s + p.y * c) + plate.center;
        Pane out;
        out.at = float4(r.x / page.size.x * 2 - 1, 1 - r.y / page.size.y * 2, 0, 1);
        out.q = q * out_; out.p = r;
        return out;
    }
    fragment float4 plate_f(Pane in [[stage_in]], constant Page& page [[buffer(0)]], constant Plate& plate [[buffer(1)]],
                            texture2d<float> picture [[texture(0)]]) {
        constexpr sampler s(filter::linear, address::clamp_to_edge);
        float2 d = abs(in.q) - plate.half_;
        float outside = max(d.x, d.y);
        if (outside > 0) {
            float2 e = abs(in.q - float2(3, 9)) - plate.half_;
            float shadow = .5 * exp(-pow(max(0.0, length(max(e, 0.0))) / 11, 1.2)) * plate.alpha;
            return float4(0, 0, 0, shadow);
        }
        float3 c;
        if (outside > -plate.gilt) {
            // Which side of the frame it is on, for which way it faces.
            float2 n = d.x > d.y ? float2(sign(in.q.x), 0) : float2(0, sign(in.q.y));
            float across = (-outside) / plate.gilt;
            float bend = cos(across * 3.14159 * 2) * .5;
            float v = dot(n, normalize(float2(-.5 + page.tilt.x * 1.6, -.8 + page.tilt.y * 1.6))) * .5 + .5 + bend * .35
                + (in.q.x + in.q.y) * .0016 + page.tilt.x * .2;
            c = mix(float3(.45, .20, .01), float3(1, .76, .12), smoothstep(.05, .5, v));
            c = mix(c, float3(1, .97, .78), smoothstep(.72, 1.05, v));
            if (across < .06 || across > .94) c *= .45;
        } else {
            float2 inner = plate.half_ - plate.gilt;
            // A little depth: the picture is larger than its frame and slides behind it.
            float2 uv = (in.q / inner * .5 * plate.fit * .94) + .5 + page.tilt * float2(.022, .018);
            c = picture.sample(s, uv).rgb;
            float band = in.p.x / page.size.x + in.p.y / page.size.x * .5 - (.75 + page.tilt.x * 1.3);
            c += exp(-band * band * 60) * .13;
        }
        c *= mix(1.0, page.dim, .7);
        return float4(saturate(c) * plate.alpha, plate.alpha);
    }

    // ---- Foil ----
    struct Foil {
        float2 size; float2 tilt;
        float4 box;         // where the foil is: x, y, width, height
        float time; float gone; float dim; float fresh;
    };
    vertex Full foil_v(uint i [[vertex_id]], constant Foil& foil [[buffer(0)]]) {
        float2 q = float2(i & 1, (i >> 1) & 1);
        float2 p = foil.box.xy + q * foil.box.zw;
        Full out;
        out.at = float4(p.x / foil.size.x * 2 - 1, 1 - p.y / foil.size.y * 2, 0, 1);
        out.p = q;
        return out;
    }
    fragment float4 foil_f(Full in [[stage_in]], constant Foil& foil [[buffer(0)]],
                           texture2d<float> off [[texture(0)]], texture2d<float> print [[texture(1)]],
                           texture2d<float> was [[texture(2)]]) {
        constexpr sampler s(filter::linear, address::clamp_to_edge);
        float2 q = in.p;
        float2 pt = q * foil.box.zw;
        float grain = noise2(pt * .55) * .55 + noise2(pt * 1.7) * .45;
        // A new sheet is laid from the top down. The last of it goes from the bottom up.
        float2 px = 1 / foil.box.zw;
        // Below its edge the last sheet is still on, as it was left.
        float laid = foil.fresh * 1.12 - q.y - (grain - .5) * .03;
        texture2d<float> on = laid > 0 ? off : was;
        float bare = on.sample(s, q).r;
        float gone = foil.gone * 1.35 - (1 - q.y) * .75 - grain * .5;
        float cover = 1 - smoothstep(.42, .58, bare + (grain - .5) * .55);
        float last = 1 - smoothstep(.42, .58, was.sample(s, q).r + (grain - .5) * .55);
        cover = mix(last, cover, smoothstep(0.0, .012, laid)) * (1 - smoothstep(-.03, .03, gone));
        // Its shadow on what is under it.
        float by = off.sample(s, q - px * float2(2, 3.5)).r;
        float under = (1 - smoothstep(.4, 1.0, by)) * smoothstep(-.02, .0, laid);
        under = max(under, 1 - smoothstep(.4, 1.0, on.sample(s, q - px * float2(2, 3.5)).r));
        float shadow = under * (1 - cover) * .5 * (1 - foil.gone);
        // Which way the edge of the foil curls.
        float2 lip = float2(on.sample(s, q + px * float2(2, 0)).r - on.sample(s, q - px * float2(2, 0)).r,
                            on.sample(s, q + px * float2(0, 2)).r - on.sample(s, q - px * float2(0, 2)).r);
        float brushed = noise2(float2(pt.x * .035 + pt.y * .9, pt.y * .012)) * .5 + noise2(pt * float2(.02, 2.1)) * .5;
        float across = (pt.x * .8 + pt.y * .55) / foil.box.z;
        float sheen = across * 1.7 - foil.tilt.x * 1.5 - foil.tilt.y * .9;
        float3 base = mix(float3(.55, .57, .62), float3(.93, .94, .97), .5 + .5 * cos(6.28 * (sheen * .9 + brushed * .10)));
        float3 rainbow = .5 + .5 * cos(6.28 * (sheen * 2.1 + brushed * .28 + float3(0, .33, .67)));
        float2 cell = fract(pt / 27) - .5;
        float weave = smoothstep(.32, .30, abs(cell.x) + abs(cell.y));
        base = mix(base, rainbow, .20 + .22 * weave);
        float words = print.sample(s, q).r;
        base = mix(base, base * float3(.36, .30, .46), words * .82);
        float hot = exp(-pow(sin(sheen * 3.14159 + .4), 2) * 26);
        base += hot * .30;
        base += dot(lip, normalize(float2(-.6, -.9))) * .9 * smoothstep(.10, .4, bare);
        base *= foil.dim;
        float a = cover + shadow * (1 - cover);
        return float4(saturate(base) * cover, a);
    }

    struct Speck { float2 at; float size; float turn; float alpha; float tone; float2 pad; };
    struct Fleck { float4 at [[position]]; float2 q; float alpha; float tone; float turn; };
    vertex Fleck speck_v(uint v [[vertex_id]], uint i [[instance_id]], constant Foil& foil [[buffer(0)]],
                         constant Speck* specks [[buffer(1)]]) {
        constant Speck& k = specks[i];
        float2 q = float2(v & 1 ? 1 : -1, v & 2 ? 1 : -1);
        float c = cos(k.turn), s = sin(k.turn);
        float2 r = float2(q.x * abs(cos(k.turn * 1.7)), q.y * .55) * k.size;
        float2 p = k.at + float2(r.x * c - r.y * s, r.x * s + r.y * c);
        Fleck out;
        out.at = float4(p.x / foil.size.x * 2 - 1, 1 - p.y / foil.size.y * 2, 0, 1);
        out.q = q; out.alpha = k.alpha; out.tone = k.tone; out.turn = k.turn;
        return out;
    }
    fragment float4 speck_f(Fleck in [[stage_in]], constant Foil& foil [[buffer(0)]]) {
        float3 c = mix(float3(.58, .60, .66), float3(1), .5 + .5 * sin(in.turn * 3.1 + in.tone * 6));
        c = mix(c, .5 + .5 * cos(6.28 * (in.tone + foil.tilt.x + float3(0, .33, .67))), .28);
        return float4(c * foil.dim * in.alpha, in.alpha);
    }
    """
}
