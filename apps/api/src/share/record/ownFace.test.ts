// Words the record's letters cannot say. What matters is that a face is really used, since resvg says nothing when it
// has none, and that no name comes out as boxes.
import { describe, expect, it } from "vitest";
import { NUMBERS } from "@crossy/long-player";
import { ownFace, ownWidth, sayable } from "./ownFace";

const NAMES = {
  Japanese: "森田 蓮 さくら",
  Arabic: "ليلى حداد",
  Hebrew: "נועה כהן",
  Thai: "สมชาย",
  Korean: "김민준",
  Chinese: "张伟",
  Vietnamese: "Nguyễn Thị Hồng",
  Greek: "Σοφία",
  Cyrillic: "Анна",
  Hindi: "प्रिया शर्मा",
  "Hindi, with letters that join": "कृष्णा श्रीवास्तव",
  Tamil: "கௌசல்யா கார்த்திகேயன்",
  Bengali: "সৌরভ চক্রবর্তী",
  Telugu: "శ్రీనివాస్",
  Gujarati: "કૃષ્ણ",
  Punjabi: "ਗੁਰਪ੍ਰੀਤ",
  Kannada: "ಶ್ರೀನಿವಾಸ",
  Malayalam: "ശ്രീജിത്ത്",
  Odia: "ସ୍ମୃତି",
  "Sinhala, with a joiner": "ශ්\u200dරීමති",
  "two scripts": "Priya प्रिया",
};

describe("words in other alphabets", () => {
  it.each(Object.entries(NAMES))("%s is kept whole and drawn", (_, name) => {
    expect(sayable(name)).toBe(name.normalize("NFC"));
    expect(ownWidth(name)).toBeGreaterThan(1);
    const face = ownFace(name, 30, 1);
    const inked = face.ink.filter((v) => v > 128).length;
    expect(inked).toBeGreaterThan(100);
    // Nothing is cut off at the edges of the picture of them.
    const { wide, tall, ink } = face;
    for (let i = 0; i < wide; i += 1)
      expect(ink[i]! + ink[(tall - 1) * wide + i]!).toBe(0);
    for (let j = 0; j < tall; j += 1)
      expect(ink[j * wide]! + ink[j * wide + wide - 1]!).toBe(0);
  });

  it.each([
    [NAMES.Hindi, 357.8],
    [NAMES["Hindi, with letters that join"], 579.7],
    [NAMES.Tamil, 1440.2],
    [NAMES.Bengali, 578.8],
  ])("sets %s as wide as a browser does", (name, wide) => {
    // What Chromium measures of its ink, 100 to the em, in the same face.
    const px = (ownWidth(name) * 100) / NUMBERS.ownFace.size;
    expect(Math.abs(px - wide)).toBeLessThan(1);
  });

  it("leaves out what no face has, and does not draw a box for it", () => {
    expect(sayable("Ivo 🎉")).toBe("Ivo");
    expect(sayable("🦊 さくら 👩‍👩‍👧")).toBe("さくら");
    expect(sayable("  Mara \n Oyelaran ")).toBe("Mara Oyelaran");
  });

  it("is nothing where nothing can be said", () => {
    for (const name of ["🎉", "\u200b", "\u200d", " "])
      expect(sayable(name)).toBe("");
  });
});
