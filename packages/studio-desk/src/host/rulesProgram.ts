// The rules of a document with no puzzle open, for an app that has no copy of its own of some of them: a question comes
// in as text and the answer goes out as text. It decides nothing (packages/studio does). An app's tests play
// vectors/studio against it, so the file that ships is the file that was held to them.
import {
  apply,
  check,
  compile,
  createDocument,
  derive,
  leftTheGrid,
  Looks,
  merge,
  migrate,
  placeThemeEntries,
  standingGrid,
  validate,
  warnings,
} from "@crossy/studio";
import type {
  Command,
  NewPuzzleOptions,
  PuzzleView,
  StandingOptions,
  ThemePlacement,
} from "@crossy/studio";
import type { StudioDocument } from "@crossy/protocol/studio";

/** `ask` says which rule. Documents are sound ones, but for the one `validate` and `migrate` are given. */
export type Question =
  | { readonly ask: "create"; readonly options: NewPuzzleOptions }
  | { readonly ask: "validate" | "migrate"; readonly document: unknown }
  | {
      readonly ask: "apply";
      readonly document: StudioDocument;
      readonly commands: readonly Command[];
    }
  | {
      readonly ask: "derive" | "check" | "warnings" | "compile" | "strip";
      readonly document: StudioDocument;
    }
  | {
      readonly ask: "merge";
      readonly base: StudioDocument;
      readonly mine: StudioDocument;
      readonly theirs: StudioDocument;
    }
  | {
      readonly ask: "standing";
      readonly document: StudioDocument;
      readonly options?: StandingOptions;
    }
  | {
      readonly ask: "place";
      readonly document: StudioDocument;
      readonly placements: readonly ThemePlacement[];
    }
  | {
      readonly ask: "left";
      readonly before: StudioDocument;
      readonly after: StudioDocument;
    };

export interface RulesProgram {
  /** The answer as JSON text. A question no rule can answer throws. */
  ask(question: string): string;
}

export function createRulesProgram(): RulesProgram {
  return { ask: (text) => plain(answer(JSON.parse(text) as Question)) };
}

function answer(question: Question): unknown {
  switch (question.ask) {
    case "create":
      return createDocument(question.options);
    case "validate":
      return validate(question.document);
    case "migrate":
      return migrate(question.document);
    case "apply":
      return question.commands.reduce(apply, question.document);
    case "derive":
      return viewToSend(derive(question.document));
    case "check":
      return check(question.document);
    case "warnings":
      return warnings(question.document);
    case "compile":
      return compile(question.document);
    case "strip":
      return Looks.stripOf(question.document.look!, question.document.grid);
    case "merge":
      return merge(question.base, question.mine, question.theirs);
    case "standing":
      return standingGrid(question.document, question.options);
    case "place":
      return placeThemeEntries(question.document, question.placements);
    case "left":
      return leftTheGrid(derive(question.before), derive(question.after));
  }
}

/** What a view answers when it is asked, answered for every square. */
function viewToSend(view: PuzzleView): unknown {
  const { structure, partnersOf, ...slices } = view.slices;
  const { rows, cols } = slices.shape;
  const partners = Array.from({ length: rows * cols }, (_, i) => partnersOf(i));
  return {
    ...view,
    slices: { ...slices, numbers: structure.numbers, partners },
  };
}

/** A set is a list, and a map an object. */
const plain = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) => {
    if (part instanceof Set) return [...part];
    return part instanceof Map ? Object.fromEntries(part) : part;
  });
