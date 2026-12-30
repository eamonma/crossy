// Every command on the grid: an entry's, a square's, a selected area's and the whole grid's. Menus,
// the bar beside an area, the toolbar, the command menu and the keys all read this one list. An
// entry's commands and a square's step aside while an area is selected, so two that share a key are
// never both offered.
import { squaresAround } from "../autofill";
import { clueText } from "@crossy/studio";
import { boardInput, entryAsk, locksInTheWay } from "../board";
import { DEFAULT_NAV_PREFS } from "../../input/prefs";
import { recordOf, restOf, seeClue, shownClue, starsIn } from "@crossy/clues";
import { writeSee } from "../clues/splits";
import { setStars } from "../clues/stars";
import { writeClue } from "../clues/view";
import { joinList } from "../../ui/listJoin";
import type {
  ActionContext,
  Command,
  EntryView,
  KeyBinding,
  StudioAction,
} from "../contracts";
import { goToEntry } from "../panels/useSelected";
import { clearing } from "./clearing";
import type { Clearing } from "./clearing";
import { takesFrom } from "./says";
import { suggestionsIn, takeOut } from "./suggestions";
import { autofillIs, hardest } from "./survey";
import { whereIs } from "./where";
import type { Where } from "./where";
import { entryName, frame, words } from "./words";

const CLEAR: readonly KeyBinding[] = [{ key: "Backspace" }, { key: "Delete" }];
const CLEAR_KEEP: readonly KeyBinding[] = [
  { key: "Backspace", shift: true },
  { key: "Delete", shift: true },
];
const LOCK: readonly KeyBinding[] = [{ key: "l", mod: true, shift: true }];
const AUTOFILL: readonly KeyBinding[] = [{ key: "Enter", mod: true }];
const AUTOFILL_PART: readonly KeyBinding[] = [
  { key: "Enter", mod: true, shift: true },
];
const BLACK: readonly KeyBinding[] = [{ key: "." }];

type Check = (context: ActionContext, where: Where) => true | string;

export function gridActions({
  touch,
}: {
  /** There is no mouse and no Shift key: a phone. */
  touch: () => boolean;
}): StudioAction[] {
  const run = ({ studio }: ActionContext, command: Command): void =>
    studio.run(command);
  /** Only when the puzzle can be changed. */
  const editable =
    (check: Check = () => true) =>
    (context: ActionContext): true | string =>
      context.studio.read().editable
        ? check(context, whereIs(context))
        : frame.readOnly;
  const onEntry = (context: ActionContext): boolean => {
    const { entry, area } = whereIs(context);
    return entry !== null && area === null;
  };
  const onArea = (context: ActionContext): boolean =>
    whereIs(context).area !== null;

  /** Letters in some squares are all locked, so the command that locks them unlocks them. */
  const allLocked = (
    { studio }: ActionContext,
    squares: readonly number[],
  ): boolean => {
    const { letters } = studio.read().view.slices;
    const lettered = squares.filter((s) => letters.has(s));
    const { losing } = clearing(studio.read().view, lettered);
    return lettered.length > 0 && losing.length === 0;
  };
  const lock = (
    of: (where: Where) => readonly number[],
  ): Pick<StudioAction, "keys" | "enabled" | "run"> => ({
    keys: LOCK,
    enabled: editable((_, where) =>
      of(where).some((s) => where.view.slices.letters.has(s))
        ? true
        : words.not.lockLetters,
    ),
    run(context) {
      const squares = of(whereIs(context));
      const type = allLocked(context, squares) ? "unlock" : "lock";
      run(context, { type, squares });
    },
  });
  const entrySquares = ({ entry }: Where): readonly number[] =>
    entry?.squares ?? [];
  const areaSquares = ({ area }: Where): readonly number[] => area ?? [];
  /** The area if there is one, else the cursor's square: the ones that take a mark. */
  const markable = ({ area, square, view }: Where): number[] => {
    const { blocks, voids } = view.slices.pattern;
    return (area ?? [square]).filter(
      (s) => !blocks.has(s) && voids?.has(s) !== true,
    );
  };

  /** A command that clears some of what clearing these squares would. */
  const clear = (
    of: (where: Where) => readonly number[],
    which: (all: Clearing) => readonly number[],
    none: string = words.not.letters,
  ): Pick<StudioAction, "enabled" | "loses" | "run"> => {
    const losing = (context: ActionContext): readonly number[] => {
      const where = whereIs(context);
      return which(clearing(where.view, of(where)));
    };
    return {
      enabled: editable((context) =>
        losing(context).length > 0 ? true : none,
      ),
      loses: losing,
      run: (context) =>
        run(context, { type: "clear", squares: losing(context) }),
    };
  };
  const cleared = (
    context: ActionContext,
    of: (where: Where) => readonly number[],
  ): Clearing => {
    const where = whereIs(context);
    return clearing(where.view, of(where));
  };

  /** The suggestions in the selected area, black squares among them. */
  const suggestionsOf = (context: ActionContext): readonly number[] => {
    const { view, area } = whereIs(context);
    return suggestionsIn(view.slices, area ?? []);
  };

  /** A command that puts black squares in, and takes the letters there with it. */
  const addBlack = (
    of: (where: Where) => readonly number[],
  ): Pick<StudioAction, "keys" | "enabled" | "preview" | "loses" | "run"> => {
    const loses = (context: ActionContext): readonly number[] => {
      const where = whereIs(context);
      const { slices } = where.view;
      const inTheWay = locksInTheWay(slices, of(where));
      const goes = of(where)
        .map((s) => [s, ...slices.partnersOf(s)])
        .filter((group) => !group.some((s) => inTheWay.has(s)));
      return [...new Set(goes.flat())].filter((s) => slices.letters.has(s));
    };
    return {
      keys: BLACK,
      enabled: editable((_, where) => {
        const inTheWay = locksInTheWay(where.view.slices, of(where));
        // Among several, the ones a lock keeps out are left and the rest go in.
        const stopped = where.area === null && inTheWay.size > 0;
        return stopped ? words.not.locked({ count: inTheWay.size }) : true;
      }),
      preview: (context) => {
        const count = loses(context).length;
        return count === 0 ? null : words.removesLetters({ count });
      },
      loses,
      run: (context) =>
        run(context, { type: "addBlock", squares: of(whereIs(context)) }),
    };
  };

  /** An autofill of some squares, or of the grid. */
  const autofill = (
    of: (where: Where) => readonly number[] | null,
    nothing: string,
  ): Pick<StudioAction, "enabled" | "run"> => ({
    enabled: editable((context, where) => {
      const waiting = autofillIs(context).waiting;
      if (waiting !== null) return waiting;
      const { letters, suggested } = where.view.slices;
      const all = Array.from(
        { length: where.view.slices.shape.cols * where.view.slices.shape.rows },
        (_, s) => s,
      );
      const open = markable({ ...where, area: of(where) ?? all });
      return open.some((s) => !letters.has(s) || suggested.has(s))
        ? true
        : nothing;
    }),
    run(context) {
      const squares = of(whereIs(context));
      context.services.autofill.start(squares === null ? {} : { squares });
    },
  });
  const around = ({ entry, view }: Where): readonly number[] =>
    entry === null ? [] : squaresAround(view, entry);

  const word = ({ entry }: Where): string | null => entry?.letters ?? null;
  const isExcluded = (
    { studio, services }: ActionContext,
    letters: string,
  ): boolean =>
    studio.read().document.autofill.excluded.includes(letters) ||
    services.ownWords.read().excluded.includes(letters);
  /** What autofill put in an entry goes with its word. The maker's own letters stay. */
  const exclude = (context: ActionContext, letters: string): void => {
    const where = whereIs(context);
    const { suggested } = where.view.slices;
    const squares = entrySquares(where).filter((s) => suggested.has(s));
    const join = `exclude ${letters}`;
    context.studio.run({ type: "exclude", word: letters }, { join });
    context.studio.run({ type: "clear", squares }, { join });
  };
  /** Every square the mark would go on has it. */
  const allHave = (context: ActionContext, mark: "circled" | "shaded") => {
    const where = whereIs(context);
    const squares = markable(where);
    return squares.every((s) => where.view.slices[mark].has(s));
  };
  const markApplies = (context: ActionContext): boolean =>
    markable(whereIs(context)).length > 0;
  const markCount = (context: ActionContext): { count: number } => ({
    count: markable(whereIs(context)).length,
  });

  const stars = ({ studio }: ActionContext) => {
    const { view, document } = studio.read();
    return starsIn(view.entries, document.answers);
  };
  const clueOf = (context: ActionContext) => {
    const { entry } = whereIs(context);
    const { answers } = context.studio.read().document;
    return entry === null ? null : shownClue(recordOf(answers, entry));
  };
  /** The rest of the answer here that has no clue. */
  const withoutSee = (context: ActionContext): readonly EntryView[] => {
    const { entry, view } = whereIs(context);
    const { answers } = context.studio.read().document;
    const clue = clueOf(context);
    return entry === null || clue === null || !onEntry(context)
      ? []
      : restOf(view.entries, answers, entry, clue.parts).noClue;
  };

  return [
    // ---- autofill
    {
      id: "autofill.grid",
      title: words.autofillGrid,
      group: "fill",
      target: "grid",
      keys: AUTOFILL,
      keywords: ["fill"],
      applies: (context) => !autofillIs(context).working,
      ...autofill(() => null, words.not.gridFilled),
    },
    {
      id: "autofill.stop",
      title: words.stopAutofill,
      group: "fill",
      target: "grid",
      keys: AUTOFILL,
      keywords: ["cancel"],
      applies: (context) => autofillIs(context).working,
      enabled: editable(),
      run: ({ services }) => services.autofill.stop(),
    },
    {
      id: "autofill.longer",
      title: words.tryLonger,
      group: "fill",
      target: "grid",
      applies: (context) => autofillIs(context).canGoOn,
      enabled: editable(),
      run: ({ services }) => services.autofill.resume(),
    },
    {
      id: "autofill.area",
      title: words.autofillArea,
      short: words.short.autofill,
      group: "fill",
      target: "area",
      keys: AUTOFILL_PART,
      applies: onArea,
      ...autofill(areaSquares, words.not.areaFilled),
    },
    {
      id: "autofill.around",
      title: words.around,
      group: "fill",
      target: "entry",
      keys: AUTOFILL_PART,
      applies: (context) => onEntry(context) && whereIs(context).is !== "black",
      ...autofill(around, words.not.areaFilled),
    },
    {
      id: "autofill.build",
      title: words.build,
      group: "fill",
      target: "grid",
      keywords: ["theme", "black squares"],
      enabled: editable((context) => {
        const { autofill: session } = context.services;
        const reason = session.cannotBuild();
        if (reason === "themeEntries") return words.not.themeTooLong;
        if (reason === "letters") return words.not.oneLetter;
        if (reason !== null) return words.not.lettersOnly;
        return autofillIs(context).waiting ?? true;
      }),
      preview: ({ studio }) => {
        const { suggested } = studio.read().view.slices;
        return suggested.size === 0
          ? null
          : words.removesLetters({ count: suggested.size });
      },
      loses: ({ studio }) => suggestionsIn(studio.read().view.slices),
      run: ({ services }) => services.autofill.build(),
    },

    // ---- filling
    {
      id: "fill.words",
      title: words.words,
      group: "fill",
      target: "entry",
      keys: [{ key: "/" }],
      keywords: ["candidates", "suggestions"],
      applies: onEntry,
      enabled: () => true,
      run: ({ layout }) => layout.show("fill"),
    },
    {
      id: "fill.why",
      title: words.why,
      group: "fill",
      target: "grid",
      keywords: ["stuck", "unfillable"],
      applies: (context) => autofillIs(context).fault !== null,
      enabled: () => true,
      run(context) {
        const { fault } = autofillIs(context);
        if (fault !== null) goToEntry(context.studio, fault);
        context.layout.show("fill");
      },
    },
    {
      id: "fill.accept",
      title: words.accept,
      group: "fill",
      target: "entry",
      keys: [{ key: "Enter" }],
      applies: (context) => {
        const where = whereIs(context);
        const { suggested } = where.view.slices;
        return (
          onEntry(context) &&
          word(where) !== null &&
          entrySquares(where).some((s) => suggested.has(s))
        );
      },
      enabled: editable(),
      run: (context) =>
        run(context, {
          type: "accept",
          squares: entrySquares(whereIs(context)),
        }),
    },
    {
      id: "fill.next",
      title: words.nextUnfilled,
      group: "fill",
      target: "grid",
      keys: [{ key: "Enter" }],
      applies: (context) => !onArea(context),
      enabled: (context) =>
        nextUnfilled(whereIs(context)) === null ? words.not.gridFilled : true,
      run(context) {
        const next = nextUnfilled(whereIs(context));
        if (next !== null) goToEntry(context.studio, next);
      },
    },
    {
      id: "fill.hardest",
      title: words.hardest,
      group: "fill",
      target: "grid",
      keys: [{ key: "!" }],
      keywords: ["constrained"],
      enabled: (context) =>
        autofillIs(context).waiting ??
        (hardest(context) === null ? words.not.gridFilled : true),
      run(context) {
        const entry = hardest(context);
        if (entry !== null) goToEntry(context.studio, entry);
      },
    },
    {
      id: "fill.rebus",
      title: words.rebus,
      group: "fill",
      target: "square",
      keys: [{ key: "Escape" }, { key: "Insert" }],
      applies: (context) => {
        const { is, area } = whereIs(context);
        return area === null && (is === "empty" || is === "letter");
      },
      enabled: editable(),
      run({ studio }) {
        const input = boardInput(studio);
        if (input.rebus.read() === null) input.pressRebus(DEFAULT_NAV_PREFS);
      },
    },
    {
      id: "fill.clearEntryKeep",
      title: words.clearEntryKeep,
      short: words.short.clearKeep,
      group: "fill",
      target: "entry",
      keys: CLEAR_KEEP,
      applies: (context) =>
        onEntry(context) && cleared(context, entrySquares).crossing.length > 0,
      ...clear(entrySquares, ({ sparing }) => sparing, words.not.crossed),
    },
    {
      id: "fill.clearEntry",
      title: words.clearEntry,
      group: "fill",
      target: "entry",
      keys: CLEAR_KEEP,
      applies: onEntry,
      preview: (context) => takesFrom(cleared(context, entrySquares)),
      ...clear(entrySquares, ({ losing }) => losing),
    },
    {
      id: "fill.clearArea",
      title: words.clearArea,
      short: words.short.clear,
      group: "fill",
      target: "area",
      keys: CLEAR,
      applies: onArea,
      preview: (context) => takesFrom(cleared(context, areaSquares)),
      ...clear(areaSquares, ({ losing }) => losing),
    },
    {
      id: "fill.clearAreaKeep",
      title: words.clearAreaKeep,
      short: words.short.clearKeep,
      group: "fill",
      target: "area",
      keys: CLEAR_KEEP,
      applies: (context) =>
        onArea(context) && cleared(context, areaSquares).crossing.length > 0,
      ...clear(areaSquares, ({ sparing }) => sparing, words.not.crossed),
    },
    {
      id: "fill.clearAreaSuggestions",
      title: words.clearAreaSuggestions,
      short: words.short.clearSuggestions,
      group: "fill",
      target: "area",
      keys: [
        { key: "Backspace", alt: true },
        { key: "Delete", alt: true },
      ],
      applies(context) {
        const { losing, suggested } = cleared(context, areaSquares);
        const all = suggestionsOf(context);
        return (
          onArea(context) &&
          all.length > 0 &&
          (all.length > suggested.length || suggested.length < losing.length)
        );
      },
      enabled: editable(),
      loses: suggestionsOf,
      run: (context) => run(context, takeOut(suggestionsOf(context))),
    },
    {
      id: "fill.acceptArea",
      title: words.acceptArea,
      short: words.short.acceptSuggestions,
      group: "fill",
      target: "area",
      applies: (context) =>
        onArea(context) && suggestionsOf(context).length > 0,
      enabled: editable(),
      run: (context) =>
        run(context, { type: "accept", squares: suggestionsOf(context) }),
    },
    ...(["accept", "clear"] as const).map((type): StudioAction => ({
      id: type === "accept" ? "fill.acceptAll" : "fill.clearAll",
      title: type === "accept" ? words.acceptAll : words.clearAll,
      group: "fill",
      target: "grid",
      enabled: editable((_, { view }) =>
        suggestionsIn(view.slices).length > 0 ? true : words.not.suggestions,
      ),
      ...(type === "clear" && {
        loses: ({ studio }: ActionContext) =>
          suggestionsIn(studio.read().view.slices),
      }),
      run(context) {
        const squares = suggestionsIn(context.studio.read().view.slices);
        run(context, type === "accept" ? { type, squares } : takeOut(squares));
      },
    })),

    // ---- black squares
    {
      id: "blackSquares.add",
      title: words.addBlack,
      group: "blackSquares",
      target: "square",
      keywords: ["block"],
      applies: (context) => {
        const { is, area } = whereIs(context);
        return area === null && (is === "empty" || is === "letter");
      },
      ...addBlack(({ square }) => [square]),
    },
    {
      id: "blackSquares.accept",
      title: words.acceptBlack,
      group: "blackSquares",
      target: "square",
      applies: (context) => {
        const { area, square, view } = whereIs(context);
        return area === null && view.slices.suggestedBlocks.has(square);
      },
      enabled: editable(),
      run: (context) =>
        run(context, { type: "accept", squares: [whereIs(context).square] }),
    },
    {
      id: "blackSquares.remove",
      title: words.removeBlack,
      group: "blackSquares",
      target: "square",
      keys: BLACK,
      keywords: ["block"],
      applies: (context) => {
        const { is, area } = whereIs(context);
        return area === null && is === "black";
      },
      enabled: editable(),
      run: (context) =>
        run(context, {
          type: "removeBlock",
          squares: [whereIs(context).square],
        }),
    },
    {
      id: "blackSquares.removeOnly",
      title: words.removeBlackOnly,
      group: "blackSquares",
      target: "square",
      applies: (context) => {
        const { is, area, square, view } = whereIs(context);
        const { partnersOf, pattern } = view.slices;
        return (
          area === null &&
          is === "black" &&
          partnersOf(square).some((s) => pattern.blocks.has(s))
        );
      },
      enabled: editable(),
      run: (context) =>
        run(context, {
          type: "removeBlock",
          squares: [whereIs(context).square],
          alone: true,
        }),
    },
    {
      id: "blackSquares.addArea",
      title: words.addBlacks,
      short: words.short.addBlacks,
      group: "blackSquares",
      target: "area",
      applies: (context) => onArea(context) && markApplies(context),
      ...addBlack((where) => (where.area === null ? [] : markable(where))),
    },
    {
      id: "blackSquares.removeArea",
      title: words.removeBlacks,
      short: words.short.removeBlacks,
      group: "blackSquares",
      target: "area",
      keys: BLACK,
      applies: (context) => {
        const { area, view } = whereIs(context);
        return area?.some((s) => view.slices.pattern.blocks.has(s)) === true;
      },
      enabled: editable(),
      run(context) {
        const { area, view } = whereIs(context);
        const { blocks } = view.slices.pattern;
        run(context, {
          type: "removeBlock",
          squares: (area ?? []).filter((s) => blocks.has(s)),
        });
      },
    },
    {
      id: "blackSquares.symmetry",
      title: ({ studio }) =>
        studio.read().document.rules.symmetry === "none"
          ? words.symmetryOn
          : words.symmetryOff,
      short: words.short.symmetry,
      group: "blackSquares",
      target: "grid",
      enabled: editable(),
      checked: ({ studio }) => studio.read().document.rules.symmetry !== "none",
      run(context) {
        const { symmetry } = context.studio.read().document.rules;
        run(context, {
          type: "setRule",
          rules: { symmetry: symmetry === "none" ? "rotational" : "none" },
        });
      },
    },

    // ---- locks
    {
      id: "locks.entry",
      title: (context) =>
        allLocked(context, entrySquares(whereIs(context)))
          ? words.unlockEntry
          : words.lockEntry,
      group: "locks",
      target: "entry",
      applies: onEntry,
      ...lock(entrySquares),
    },
    {
      id: "locks.area",
      title: (context) =>
        allLocked(context, areaSquares(whereIs(context)))
          ? words.unlockArea
          : words.lockArea,
      short: (context) =>
        allLocked(context, areaSquares(whereIs(context)))
          ? words.short.unlock
          : words.short.lock,
      group: "locks",
      target: "area",
      applies: onArea,
      ...lock(areaSquares),
    },

    // ---- clues and words
    {
      id: "clues.write",
      title: words.writeClue,
      group: "clues",
      target: "entry",
      keys: [{ key: "e", mod: true }],
      applies: onEntry,
      enabled: (context) =>
        word(whereIs(context)) === null ? words.not.filled : true,
      run: ({ studio, layout }) => {
        writeClue(studio);
        layout.show("clues", "field");
      },
    },
    {
      id: "clues.nameEntry",
      title: words.nameEntry,
      group: "clues",
      target: "entry",
      keywords: ["reference", "refer", "cross-reference", "point"],
      keys: [{ key: "g", alt: true, code: "KeyG" }],
      applies: onEntry,
      enabled: editable((_, where) =>
        word(where) === null ? words.not.filled : true,
      ),
      run: ({ studio, layout }) => {
        writeClue(studio);
        layout.show("clues");
        entryAsk(studio).wanted.set(true);
      },
    },
    {
      id: "clues.see",
      title(context) {
        const { entry } = whereIs(context);
        return words.writeSee({
          clue:
            entry === null ? "" : clueText(seeClue(entry), () => entry.number),
          entries: joinList(withoutSee(context).map(entryName)),
        });
      },
      group: "clues",
      target: "entry",
      keywords: ["split", "with", "two entries"],
      applies: (context) => withoutSee(context).length > 0,
      enabled: editable(),
      run(context) {
        const { entry } = whereIs(context);
        const clue = clueOf(context);
        if (entry !== null && clue !== null)
          writeSee(context.studio, entry, clue.parts);
      },
    },
    {
      id: "clues.star",
      title: words.star,
      group: "clues",
      target: "grid",
      keywords: ["asterisk", "starred", "revealer"],
      enabled: editable((context) => {
        const { without, starred } = stars(context);
        if (without.length > 0) return true;
        return starred.length > 0 ? words.not.unstarred : words.not.themeClues;
      }),
      run: ({ studio }) => setStars(studio, true),
    },
    {
      id: "clues.unstar",
      title: words.unstar,
      group: "clues",
      target: "grid",
      keywords: ["asterisk", "starred", "remove"],
      applies: (context) => stars(context).starred.length > 0,
      enabled: editable(),
      run: ({ studio }) => setStars(studio, false),
    },
    {
      id: "words.lookUp",
      title: (context) => words.lookUp({ word: word(whereIs(context)) ?? "" }),
      group: "words",
      target: "entry",
      keywords: ["definition", "meaning", "dictionary"],
      applies: (context) => onEntry(context) && word(whereIs(context)) !== null,
      enabled: () => true,
      run: ({ layout }) => layout.show("clues"),
    },
    {
      id: "words.exclude",
      title(context) {
        const letters = word(whereIs(context)) ?? "";
        return isExcluded(context, letters)
          ? words.allow({ word: letters })
          : words.exclude({ word: letters });
      },
      group: "words",
      target: "entry",
      keywords: ["ban", "reject"],
      applies: (context) => onEntry(context) && word(whereIs(context)) !== null,
      enabled: editable(),
      run(context) {
        const letters = word(whereIs(context))!;
        if (!isExcluded(context, letters)) return exclude(context, letters);
        run(context, { type: "allow", word: letters });
        context.services.ownWords.allow(letters);
      },
    },
    {
      id: "words.excludeAlways",
      title: (context) =>
        words.excludeAlways({ word: word(whereIs(context)) ?? "" }),
      group: "words",
      target: "entry",
      applies: (context) => {
        const letters = word(whereIs(context));
        return (
          onEntry(context) &&
          letters !== null &&
          !context.services.ownWords.read().excluded.includes(letters)
        );
      },
      enabled: editable(),
      run(context) {
        const letters = word(whereIs(context))!;
        exclude(context, letters);
        context.services.ownWords.exclude(letters);
      },
    },

    // ---- marks
    {
      id: "marks.circle",
      title: (context) =>
        allHave(context, "circled")
          ? words.uncircle(markCount(context))
          : words.circle(markCount(context)),
      group: "marks",
      target: "square",
      applies: markApplies,
      enabled: editable(),
      run: (context) =>
        run(context, {
          type: "setCircle",
          squares: markable(whereIs(context)),
          on: !allHave(context, "circled"),
        }),
    },
    {
      id: "marks.shade",
      title: (context) =>
        allHave(context, "shaded")
          ? words.unshade
          : words.shade(markCount(context)),
      group: "marks",
      target: "square",
      keywords: ["gray", "color"],
      applies: markApplies,
      enabled: editable(),
      run: (context) =>
        run(context, {
          type: "setShade",
          squares: markable(whereIs(context)),
          shade: allHave(context, "shaded") ? null : "gray",
        }),
    },

    // ---- selecting
    {
      id: "select.switch",
      title(context) {
        const { crossing } = whereIs(context);
        return crossing === null
          ? words.switchEntry
          : words.switchTo({ entry: entryName(crossing) });
      },
      group: "select",
      target: "entry",
      applies: (context) => {
        const { crossing, area } = whereIs(context);
        return crossing !== null && area === null;
      },
      enabled: () => true,
      run: ({ studio }) => {
        const { direction } = studio.session.read();
        studio.session.set({
          direction: direction === "across" ? "down" : "across",
        });
      },
    },
    {
      id: "select.entry",
      title: words.selectEntry,
      group: "select",
      target: "entry",
      applies: onEntry,
      enabled: () => true,
      run(context) {
        const squares = entrySquares(whereIs(context));
        select(context, squares[0]!, squares.at(-1)!);
      },
    },
    {
      id: "select.squares",
      title: words.selectSquares,
      group: "select",
      target: "square",
      applies: (context) => touch() && !onArea(context),
      enabled: () => true,
      run: ({ studio }) => boardInput(studio).send({ type: "beginArea" }),
    },
    {
      id: "select.all",
      title: words.selectAll,
      group: "select",
      target: "grid",
      keys: [{ key: "a", mod: true }],
      enabled: () => true,
      run(context) {
        const { shape } = whereIs(context).view.slices;
        select(context, 0, shape.cols * shape.rows - 1);
      },
    },
    {
      id: "select.none",
      title: words.deselect,
      group: "select",
      target: "area",
      keys: [{ key: "Escape" }],
      applies: onArea,
      enabled: () => true,
      run: ({ studio }) => studio.session.set({ area: null }),
    },
  ];
}

const select = (
  { studio }: ActionContext,
  anchor: number,
  focus: number,
): void => boardInput(studio).send({ type: "selectArea", anchor, focus });

/** The next entry with an empty square, across then down, round to the start. Null when there is
 * none. */
function nextUnfilled({ view, entry }: Where): EntryView | null {
  const from = entry === null ? -1 : view.entries.indexOf(entry);
  const inOrder = [
    ...view.entries.slice(from + 1),
    ...view.entries.slice(0, from + 1),
  ];
  return inOrder.find(({ letters }) => letters === null) ?? null;
}
