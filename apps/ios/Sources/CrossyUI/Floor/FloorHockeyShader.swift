// The ice of air hockey, as text that is compiled with the floor's (FloorShaders): a thin sheet of glaze over a part of
// the crew's puzzles, which show through it paler than they are, so that the glass on it is seen. It is lit as
// everything else there is, and the low wall round it keeps the sun off its edge.

import Foundation

enum FloorHockeyShader {
    static let source = """

    constant float ICE = 0.014, DEEP = 0.2;
    struct IceOut { float4 at [[position]]; float2 on; float3 place; };
    vertex IceOut ice_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]]) {
        // `on` is in the rink's own lengths, however large it is drawn on its way.
        IceOut out; out.on = corner(i) * (page.rink.xy + 40);
        out.place = float3(page.fence.xy + out.on * page.fence.zw, ICE);
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    // The wall, each point of it as high as that place round the rink is now.
    constant int CELLS = 160;
    vertex SolidOut wall_v(uint i [[vertex_id]], constant Page& page [[buffer(0)]], device const Corner* corners [[buffer(1)]],
                           device const SolidRow* rows [[buffer(2)]], constant float* heights [[buffer(3)]]) {
        Corner c = corners[i]; SolidOut out;
        float at = c.part * CELLS; int a = int(floor(at)) % CELLS;
        float up = mix(heights[a], heights[(a + 1) % CELLS], fract(at)), tall = (page.fence.z + page.fence.w) * 0.5;
        float3 p = float3(c.place);
        out.on = p; out.part = 0; out.k = 0;
        out.place = float3(page.fence.xy + p.xy * page.fence.zw, p.z * tall - (1 - up) * (rows[0].at.w * tall + 0.09));
        out.way = normalize(float3(c.way[0] / page.fence.z, c.way[1] / page.fence.w, c.way[2] / tall));
        out.at = page.view * float4(out.place, 1);
        return out;
    }
    /// How far outside the wall a point is. The gaps are no part of that.
    static float rinkAway(constant Page& page, float2 p) { return box(p, page.rink.xy, page.rink.z); }

    fragment float4 ice_f(IceOut in [[stage_in]], constant Page& page [[buffer(0)]], texture2d<float> caustic [[texture(0)]]) {
        float2 p = in.on; float w = max(fwidth(p.x), fwidth(p.y)), d = rinkAway(page, p), night = page.sun.w;
        float there = page.rink.w;
        bool isGap = abs(p.x) < page.goal.x + 0.02;
        float past = abs(p.y) - page.rink.y;
        if (d > 0.02 && !(isGap && past < page.goal.z)) {
            // The rest of the floor is quieter than the rink, or it would be looked at.
            float4 s = page.view * float4(in.place, 1);
            float a = mix(0.62, 0.55, night) * there * smoothstep(0.02, 0.02 + w, d);
            return float4(groundAt(page, caustic, (s.xy / s.w * float2(0.5, -0.5) + 0.5) * page.see.xy), 1) * a;
        }
        if (past > 0 && isGap) {
            // A goal: a hole the glass goes down by, darkest under the edge of the ice.
            float end = box(float2(p.x, past - page.goal.z * 0.5), float2(page.goal.x + 0.02, page.goal.z * 0.5), 0.05);
            // Seen from a little toward the reader, so what is seen of its sides is the one that is further off.
            float3 see = normalize(in.place - page.eye.xyz);
            float lean = see.y / max(-see.z, 0.1) * DEEP;
            float back = p.y > 0 ? page.goal.z - past : past;
            float up = smoothstep(lean + w, lean - w, back) * saturate(1 - back / max(lean, 0.001) * 0.55);
            float3 clay = page.clay.xyz * mix(0.86, 0.62, night);
            float3 deep = page.notch.xyz * mix(0.40, 0.20, night) * mix(0.72, 1.0, smoothstep(0.0, -0.09, end));
            float3 c = mix(deep, clay, up);
            // Its lip is rolled, as every edge here is.
            c = mix(c, mix(float3(0.985, 0.98, 0.965), float3(0.5, 0.53, 0.62), night), smoothstep(-0.018 - w, -0.018 + w, end) * 0.9);
            float a = (1 - smoothstep(-w, w, end)) * there;
            float mine = saturate(page.score.w * sign(p.y));
            c = mix(c, page.score.xyz * mix(0.86, 1.08, up), mine * smoothstep(-0.012 + w, -0.02 - w, end));
            float under = mix(0.62, 0.55, night) * there * (1 - a / max(there, 0.001));
            return float4(c * a + page.ground.xyz * under, a + under);
        }
        // Glaze over the puzzles: pale, and level.
        float3 v = normalize(page.eye.xyz - in.place);
        float3 a = page.paper.xyz; a *= a;
        float3 e = lit(page, caustic, in.place, float3(0, 0, 1), a, 0.9);
        float pale = mix(PALE_DAY, PALE_NIGHT, night);
        // The wall keeps the low sun off the ice beside it, and off what is under that.
        float2 q = p + page.sun.xy * (page.goal.y / max(page.sun.z, 0.12));
        float shut = smoothstep(-0.02, 0.03, rinkAway(page, q)) * mix(1.0, smoothstep(-0.05, 0.05, abs(q.x) - page.goal.x), step(page.rink.y - 0.02, abs(q.y)));
        // By night, where the glass is the lamp, all of it is a little darker than the floor is.
        float dark = (1 - shut * mix(0.26, 0.2, night) * (1 - page.mark.w)) * (1 - 0.3 * night * page.mark.z * (1 - page.mark.w));
        // From above there is only what is close against the wall that has a little less.
        dark *= 1 - 0.16 * page.mark.w * smoothstep(-0.16, 0.0, d);
        // The glass takes light from close round its foot and lets it through to what is under it, so its shade is a soft ring
        // that goes with it.
        float off = length(in.place.xy - page.gem.xy - float2(page.mark.x, -page.mark.x) * page.gem.w) / page.gem.w;
        float low = page.mark.w * saturate(1 + min(0.0, page.gem.z - ICE - 0.004) * 6);
        dark *= 1 - low * mix(0.42, 0.55, night) * smoothstep(0.62, 1.0, off) * exp(-pow(max(off - 1.0, 0.0) / 0.30, 2.0));
        // The light of a goal comes a little way out over the ice.
        float2 far = float2(p.x * 0.8, abs(p.y) - page.rink.y);
        e += page.score.xyz * page.score.xyz * saturate(page.score.w * sign(p.y)) * exp(-dot(far, far) / 0.22) * mix(0.5, 0.35, night);
        float3 c = seen(e);
        // The line nobody's mallet crosses, let in in brass.
        float line = (1 - smoothstep(0.010 - w * 0.5, 0.010 + w * 0.5, abs(p.y))) * 0.75;
        c = mix(c, seen(lit(page, caustic, in.place, float3(0, 0, 1), float3(0.55, 0.39, 0.17), 0.3)), line);
        pale = max(pale, line);
        float edge = 1 - smoothstep(-w, w, d - 0.02);
        float k = there * edge;
        return float4(c * pale * dark * k, 1 - mix(1.0, (1 - pale) * dark, k));
    }
    // Only in the way: what goes down by a goal is seen through that alone, and what comes up in the middle is behind the
    // ice until it is over it.
    fragment float4 lid_f(IceOut in [[stage_in]], constant Page& page [[buffer(0)]]) {
        float2 far = abs(in.on); far.y -= page.rink.y;
        if (far.y > 0 && far.y < page.goal.z && far.x < page.goal.x + 0.02) discard_fragment();
        return float4(0);
    }
    /// All of it faded into the ground, for whoever asked for less motion.
    fragment float4 veil_f(Full in [[stage_in]], constant Page& page [[buffer(0)]]) {
        return float4(page.ground.xyz * mix(1.0, 0.55, page.sun.w), 1) * page.goal.w;
    }
    """.replacingOccurrences(of: "PALE_DAY", with: "\(pale.day)").replacingOccurrences(of: "PALE_NIGHT", with: "\(pale.night)")

    /// How much of the ice is seen, and how much of what is under it is not.
    static let pale = (day: 0.66, night: 0.5)
}
