// What is on each page of a PDF that Chromium made, read from the PDF itself: how many pages, how big, and
// the text a person could copy off each. Enough of the format for Chromium's own files and no others.

import { inflateSync } from "node:zlib";

export interface PdfPage {
  /** In points. */
  readonly width: number;
  readonly height: number;
  /** Every character in the order it was drawn, with no spaces: a printed line has none to copy. */
  readonly text: string;
}

type Objects = ReadonlyMap<number, string>;

/** Each object's own text, with a stream inflated in place. */
function objectsOf(file: string): Objects {
  const objects = new Map<number, string>();
  for (const found of file.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b/g)) {
    const from = found.index + found[0].length;
    const stream = /\bstream\r?\n/g;
    stream.lastIndex = from;
    const end = file.indexOf("endobj", from);
    const begins = stream.exec(file);
    if (begins === null || begins.index > end) {
      objects.set(Number(found[1]), file.slice(from, end));
      continue;
    }
    const head = file.slice(from, begins.index);
    const length = Number(/\/Length (\d+)/.exec(head)?.[1] ?? 0);
    const at = begins.index + begins[0].length;
    const raw = Buffer.from(file.slice(at, at + length), "latin1");
    const body = head.includes("/FlateDecode")
      ? inflateSync(raw).toString("latin1")
      : raw.toString("latin1");
    objects.set(Number(found[1]), `${head}\nstream\n${body}`);
  }
  return objects;
}

const textOf = (hex: string): string => {
  let text = "";
  for (let i = 0; i + 4 <= hex.length; i += 4)
    text += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return text;
};

/** From a font's glyph to what it reads as. */
function readingOf(map: string): ReadonlyMap<number, string> {
  const reading = new Map<number, string>();
  for (const [, block] of map.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, glyph, to] of block!.matchAll(
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g,
    ))
      reading.set(parseInt(glyph!, 16), textOf(to!));
  for (const [, block] of map.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, low, high, to] of block!.matchAll(
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g,
    ))
      for (let i = parseInt(low!, 16); i <= parseInt(high!, 16); i += 1)
        reading.set(
          i,
          String.fromCharCode(parseInt(to!, 16) + i - parseInt(low!, 16)),
        );
  return reading;
}

const refs = (text: string | undefined): number[] =>
  [...(text ?? "").matchAll(/(\d+) 0 R/g)].map((one) => Number(one[1]));

export function readPdf(bytes: Buffer): PdfPage[] {
  const objects = objectsOf(bytes.toString("latin1"));
  const get = (id: number | undefined): string =>
    id === undefined ? "" : (objects.get(id) ?? "");
  const fonts = new Map<
    number,
    { map: ReadonlyMap<number, string>; wide: boolean }
  >();
  const fontOf = (id: number) => {
    let font = fonts.get(id);
    if (font === undefined) {
      const object = get(id);
      font = {
        map: readingOf(get(refs(/\/ToUnicode \d+ 0 R/.exec(object)?.[0])[0])),
        wide: object.includes("/Type0"),
      };
      fonts.set(id, font);
    }
    return font;
  };
  const inOrder: number[] = [];
  const walk = (id: number): void => {
    const node = get(id);
    if (/\/Type\s*\/Pages\b/.test(node))
      refs(/\/Kids\s*\[([^\]]*)\]/.exec(node)?.[1]).forEach(walk);
    else inOrder.push(id);
  };
  const catalog = [...objects.values()].find((one) =>
    /\/Type\s*\/Catalog\b/.test(one),
  )!;
  walk(refs(/\/Pages \d+ 0 R/.exec(catalog)![0])[0]!);

  return inOrder.map((id) => {
    const page = get(id);
    const [, , width, height] = /\/MediaBox\s*\[([^\]]*)\]/
      .exec(page)![1]!
      .trim()
      .split(/\s+/)
      .map(Number);
    let text = "";
    const draw = (content: string, resources: string): void => {
      const named = (kind: string): ReadonlyMap<string, number> =>
        new Map(
          [
            ...(
              new RegExp(`/${kind}\\s*<<([\\s\\S]*?)>>`).exec(resources)?.[1] ??
              ""
            ).matchAll(/\/(\S+) (\d+) 0 R/g),
          ].map((one) => [one[1]!, Number(one[2])]),
        );
      const faces = named("Font");
      const forms = named("XObject");
      let font: ReturnType<typeof fontOf> | null = null;
      for (const token of content.matchAll(
        /\/(\S+) [\d.]+ Tf|<([0-9A-Fa-f\s]+)>|\((?:\\[\s\S]|[^\\)])*\)|\/(\S+) Do\b/g,
      )) {
        if (token[1] !== undefined) {
          const face = faces.get(token[1]);
          font = face === undefined ? null : fontOf(face);
        } else if (token[3] !== undefined) {
          const form = get(forms.get(token[3]));
          const [head, body] = form.split("\nstream\n");
          if (head?.includes("/Form")) draw(body ?? "", head);
        } else if (font !== null) {
          const drawn =
            token[2] !== undefined
              ? Buffer.from(token[2].replace(/\s/g, ""), "hex")
              : Buffer.from(unescape(token[0].slice(1, -1)), "latin1");
          const step = font.wide ? 2 : 1;
          for (let i = 0; i + step <= drawn.length; i += step)
            text += font.map.get(drawn.readUIntBE(i, step)) ?? "";
        }
      }
    };
    const inline = /\/Resources\s*(\d+) 0 R/.exec(page);
    draw(
      refs(/\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/.exec(page)?.[1])
        .map((part) => get(part).split("\nstream\n")[1] ?? "")
        .join("\n"),
      inline === null
        ? page.slice(page.indexOf("/Resources"))
        : get(Number(inline[1])),
    );
    return {
      width: width!,
      height: height!,
      text: text.replace(/\s/g, ""),
    };
  });
}

/** A string as a PDF writes one between brackets. */
const unescape = (text: string): string =>
  text.replace(/\\(?:([0-7]{1,3})|([\s\S]))/g, (_, octal, one: string) =>
    octal !== undefined
      ? String.fromCharCode(parseInt(octal as string, 8))
      : ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[one] ?? one),
  );
