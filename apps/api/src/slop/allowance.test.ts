import { describe, expect, it } from "vitest";
import { PLAN_LIMITS } from "@crossy/protocol";
import type { KeptPlan } from "@crossy/protocol";
import { allowanceOf } from "./allowance";

const since = new Date("2027-01-15T12:00:00.000Z");
const on = (plan: KeptPlan["plan"]): KeptPlan => ({
  plan,
  source: "default",
  since,
  cardClosed: false,
});

describe("what an account may have (PROTOCOL.md section 12e, How many puzzles)", () => {
  it("its plan's puzzles since the plan began, and ten asks, whatever else is on for it", () => {
    for (const plan of ["free", "deluxe"] as const)
      for (const features of [[], ["studio", "slop", "slopmaking"]] as const)
        expect(allowanceOf({ features, plan: on(plan) })).toEqual({
          puzzles: PLAN_LIMITS[plan].slopPuzzles,
          since,
          asks: 10,
        });
  });

  it("nobody counts with slopunlimited, on either plan", () => {
    for (const plan of ["free", "deluxe"] as const)
      expect(
        allowanceOf({ features: ["slop", "slopunlimited"], plan: on(plan) }),
      ).toBeNull();
  });
});
