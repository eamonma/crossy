// "Your plan is now Deluxe", in the corner of the first page after an account is put on Deluxe. It stays
// until it is closed, or until Settings says the same (PlanSection.tsx), and then it is closed on every
// device. An invitation that is waiting in the same place goes first (plan.css).
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Deluxe, RingSquare } from "./Deluxe";
import { usePlan } from "./PlanProvider";
import { sayHas } from "./say";
import "./plan.css";

const P = Copy.plan;

export function DeluxeCard({
  hidden,
}: {
  /** This page is one that nothing may cover, or says so itself. */
  hidden: boolean;
}) {
  const desk = usePlan();
  if (desk === null) return null;
  const limits = desk.usage?.limits ?? [];
  // The region is always there, so what lands in it is announced.
  return (
    <div role="status" className="crew-stay-region plan-card-region">
      {desk.card && !hidden && (
        <div className="plan-card" data-testid="plan-card">
          <p>
            <span>{P.now}</span> <Deluxe />
          </p>
          {limits.map((limit) => (
            <div key={limit.name}>
              <p>{sayHas(limit)}</p>
              {limit.count <= RUN && (
                <div className="plan-card-run" aria-hidden>
                  {Array.from({ length: limit.count }, (_, i) => (
                    <RingSquare key={i} />
                  ))}
                </div>
              )}
            </div>
          ))}
          <Button
            variant="ghost"
            size="icon"
            aria-label={P.close}
            onClick={desk.closeCard}
          >
            <Cross2Icon />
          </Button>
        </div>
      )}
    </div>
  );
}

/** As many rings as stand in one row of the card. */
const RUN = 5;
