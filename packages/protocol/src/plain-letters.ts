// The plain Latin letters of a written word. A square holds an ASCII letter (INV-1), so accents come
// off before letters are read: "café" is CAFE, never CAF.

/** Letters that are not a plain one with an accent. Code points alone: no locale has a say. */
const SPELLED: Readonly<Record<string, string>> = {
  Æ: "AE",
  æ: "ae",
  Œ: "OE",
  œ: "oe",
  Ø: "O",
  ø: "o",
  Đ: "D",
  đ: "d",
  Ð: "D",
  ð: "d",
  Ł: "L",
  ł: "l",
  Þ: "TH",
  þ: "th",
  ẞ: "SS",
  ß: "ss",
  ı: "i",
};

export const plain = (written: string): string =>
  written
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[ÆæŒœØøĐđÐðŁłÞþẞßı]/g, (c) => SPELLED[c] ?? c);
