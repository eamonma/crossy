// The print options, before the browser's own print window: the pages themselves drawn small, the styles
// to choose from, and a button that says how many sheets will print. A sheet at the side of a desk, and up
// from the foot of a phone. A room has its blank puzzle to print and nothing else (RoomPrint.tsx); the
// Studio has more, and says so in its own words.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { Puzzle } from "../domain/types";
import { sheetCount } from "./layOut";
import { PrintedPages } from "./PrintedPages";
import type { PaperName, Plan } from "./plan";
import type { PageWords, Printable } from "./PrintedPages";
import { plansOf, printIn, useRoomPages } from "./RoomPrint";
import { PAGE_STYLES, keepStyle, lastStyle } from "./styles";
import type { PageStyle } from "./styles";
import "./options.css";

interface Sheeted {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the keyboard goes once the options close. */
  returnTo: () => HTMLElement | null;
}

/** A room's. */
export const PrintOptions = ({
  puzzle,
  words,
  ...sheet
}: Sheeted & { puzzle: Puzzle; words: PageWords }) => (
  <PageOptions
    {...sheet}
    title={Copy.print.title({ title: words.title })}
    pages={useRoomPages({ puzzle, words })}
    says={Copy.print.paper}
  />
);

interface Choices {
  title: string;
  /** What prints, one thing after another. */
  pages: readonly Printable[];
  /** Over the button. */
  says: string;
  /** What else there is to choose. */
  children?: ReactNode;
}

export function PageOptions({
  open,
  onOpenChange,
  returnTo,
  ...choices
}: Sheeted & Choices) {
  const phone = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          returnTo()?.focus();
        }}
      >
        <Options {...choices} onDone={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function Options({
  title,
  pages,
  says,
  children,
  onDone,
}: Choices & { onDone: () => void }) {
  /** Everything that prints, for each paper. */
  const [laid, setLaid] = useState<{
    readonly pages: readonly Printable[];
    readonly plans: readonly Plan[];
  }>({ pages: [], plans: [] });
  useEffect(() => {
    let live = true;
    // Laying out draws, which React allows only once it has finished drawing this.
    queueMicrotask(() => {
      if (!live) return;
      const all = pages.map(plansOf);
      setLaid({
        pages,
        plans: (all[0] ?? []).map((plan, i) => ({
          ...plan,
          sheets: all.flatMap((plans) => plans[i]!.sheets),
        })),
      });
    });
    return () => {
      live = false;
    };
  }, [pages]);
  const { plans } = laid;
  const [style, setStyle] = useState<PageStyle>(lastStyle);
  const heading = useId();
  const root = useRef<HTMLDivElement>(null);
  const count = sheetCount(plans);
  const near = paperNear(navigator.languages);
  const plan = plans.find(({ paper }) => paper.name === near) ?? plans[0];
  return (
    <div ref={root} className="po">
      <SheetHeader>
        <SheetTitle>{title}</SheetTitle>
      </SheetHeader>
      {plan === undefined ? (
        <div className="po-preview" />
      ) : (
        <Preview plan={plan}>
          {laid.pages.map((one, i) => (
            <PrintedPages
              key={i}
              {...one}
              plan={plansOf(one)[plans.indexOf(plan)]!}
              ink={style.ink}
            />
          ))}
        </Preview>
      )}
      <fieldset className="po-styles" aria-labelledby={heading}>
        <legend id={heading}>{Copy.print.style.label}</legend>
        <div>
          {PAGE_STYLES.map((one) => (
            <label key={one.id} className="po-style focus-host">
              <input
                type="radio"
                name="page-style"
                value={one.id}
                checked={one.id === style.id}
                onChange={() => {
                  setStyle(one);
                  keepStyle(one);
                  // Where the styles differ, which is not the first of several sheets.
                  root.current
                    ?.querySelector(".pp-grid")
                    ?.scrollIntoView({ inline: "center", block: "nearest" });
                }}
              />
              <Swatch ink={one.ink} />
              <span>
                <span className="po-style-name">{one.name}</span>
                <span className="po-style-says">{one.says}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {children}
      <div className="po-foot">
        <p>{says}</p>
        <Button
          type="button"
          size="lg"
          onClick={() => {
            printIn(style);
            onDone();
          }}
        >
          {count === null ? Copy.print.goAny : Copy.print.go({ count })}
        </Button>
      </div>
    </div>
  );
}

/** Four squares of the grid as the style draws them. */
function Swatch({ ink }: { ink: PageStyle["ink"] }) {
  const [side, from] = ink === "full" ? [10, 0] : [4.2, 2.9];
  return (
    <svg viewBox="-0.5 -0.5 21 21" className="po-swatch" aria-hidden>
      <rect width={20} height={20} className="po-swatch-paper" />
      {[
        [0, 0],
        [10, 10],
      ].map(([x, y]) => (
        <rect
          key={x}
          x={x! + from}
          y={y! + from}
          width={side}
          height={side}
          rx={ink === "full" ? 0 : 0.9}
          className="po-swatch-ink"
        />
      ))}
      <path d="M10 0V20M0 10H20" className="po-swatch-line" />
    </svg>
  );
}

/** Room between two sheets, in the sheets' own millimetres. */
const BETWEEN = 12;
const PX_PER_MM = 96 / 25.4;

/** The pages, as large as the room for them allows. More than one stand side by side, and scroll. */
function Preview({ plan, children }: { plan: Plan; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  // The edges that the browser keeps for itself are part of the sheet somebody will hold.
  const edge = plan.paper.name === "inside" ? 14 : 0;
  const width = plan.paper.width + 2 * edge;
  const height = plan.paper.height + 2 * edge;
  const fit = useCallback((): void => {
    const el = box.current;
    if (el === null) return;
    const style = getComputedStyle(el);
    const inside = (size: number, a: string, b: string): number =>
      size - parseFloat(a) - parseFloat(b);
    setScale(
      Math.max(
        0,
        Math.min(
          inside(el.clientWidth, style.paddingLeft, style.paddingRight) /
            (width * PX_PER_MM),
          inside(el.clientHeight, style.paddingTop, style.paddingBottom) /
            (height * PX_PER_MM),
        ) || 0,
      ),
    );
  }, [width, height]);
  useLayoutEffect(() => {
    fit();
    const watch = new ResizeObserver(fit);
    if (box.current !== null) watch.observe(box.current);
    return () => watch.disconnect();
  }, [fit]);
  const count = plan.sheets.length;
  return (
    <div
      ref={box}
      className="po-preview"
      role="img"
      aria-label={Copy.print.preview({ count })}
      tabIndex={count > 1 ? 0 : undefined}
    >
      <div
        style={{
          width: `${(width * count + BETWEEN * (count - 1)) * scale}mm`,
          height: `${height * scale}mm`,
        }}
      >
        <div
          className="po-pages"
          data-edge={edge > 0 || undefined}
          style={{ transform: `scale(${scale})`, gap: `${BETWEEN}mm` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** Where Letter is the paper in the shops. Everywhere else has A4. */
const LETTER = new Set(
  "US CA MX PH PR CL CO VE GT CR PA DO SV NI HN BZ".split(" "),
);
/** The paper this person is likely to have, for the preview alone: what prints is what the printer has. */
export function paperNear(languages: readonly string[]): PaperName {
  for (const language of languages) {
    try {
      const { region } = new Intl.Locale(language).maximize();
      if (region !== undefined) return LETTER.has(region) ? "letter" : "a4";
    } catch {
      // Not a language the browser knows.
    }
  }
  return "a4";
}
