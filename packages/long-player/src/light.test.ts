// The light worked out here beside the light a graphics chip makes: the pictures the web's own shader made of the
// three backs in vectors/long-player/baked.json, level and tipped (design/crews/long-player).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bake } from "./bake";
import { light } from "./light";
import { NUMBERS } from "./numbers";
import { planOf } from "./plan";
import type { BackFacts } from "./plan";

const { baked } = JSON.parse(
  readFileSync(
    new URL("../../../vectors/long-player/baked.json", import.meta.url),
    "utf8",
  ),
) as { baked: { given: BackFacts & { dark: boolean } }[] };

/** Eight by eight blocks of 110 points from 72 in, a row at a time: the middling colour of each, as the web has it. */
const WEB: readonly (readonly [
  which: number,
  pose: "level" | "tipped",
  blocks: string,
])[] = [
  [
    0,
    "level",
    "ebe8e4e7e5e3a89b9a896d629371809e8da4e5e2e0efede9e6e5e29b8ca17c7d6f47736f3e6364475973686e8de5e2dda29ea8a76b65b9a99ed7d4cbd6d3ca938c9d50567fb4988d666c788c5d4ed5d2cabfbbb2b8b4abdad7cf5f4f6c906e7b576c71625276d9d6cec4c0b8c6c3bad8d6ce6f52497573868894925a4f8289868bdedcd4dddcd3ada8a19a685a92a5a4e2e1dd7b625846565e38555355635e84786e928c8fe5e3dfeeece8e2e1dda791886a6e7f8c7384ada4bae6e4e0eeece8",
  ],
  [
    0,
    "tipped",
    "c2c2c2bdbdbd776f7167514a785c6a83778cbebebfc6c6c6bfbfc062596c4a4b422f51503150533b4a62575d79bebdbd8f8c96925f5b8a7e78b2b1acb2b1ac7a768643496d958078525863724b40b2b1aca19f9a9b9a94b6b4b04f435d775c69495a5f524564b5b4afa5a49ea6a5a0b5b4af5b443d5f5e70717c7c4b4370737177bab8b4b9b7b37d7a788c62567d8e8fbcbcbc67534c3c49522f4747384442504742636064bebebec6c6c6bdbdbd8c7b75575b6b6c5969807b8ebcbcbcc6c6c6",
  ],
  [
    1,
    "level",
    "9397a69296a46c707945474c3950515671758f94a2969aa99296a47670625d5d5f5a5c5f4f5052282a2c3352528f94a171706f5c584f8b8d8f93959793959782848727292b5771755952435455578d8f917f81857f80849092964d4d50385051554e3f4d4e518e90947d7f837c7e828d8f935253563b545569666335312b8284879193979092968a8c90494f525e787d8f93a0524a3a302e284d4e51585a5d555d605275758f96a3969aa78e93a06c6863564f4159564b647d829096a4949ba9",
  ],
  [
    1,
    "tipped",
    "777b88757885474b512e2e332c3f40465c607479857a7e8b767a8749443a2726263f3f423f3f422121242b44447479856261625551496d6e70787a7c787a7c6a6c6e212224475c60464135424345737578696b6e686a6d75777a3f3f422d4042443f343f3f4274767867696c66686b7476784243452e42435553512c28246a6c6e76787a76787a6c6e70484d4f4f6569747884433d312a27243f3f423f3f42232729314a4a7579867a7e8b747884595652453f35413e3546595d7478847a7e8b",
  ],
  [
    2,
    "level",
    "eae8e4e6e4e2a9a7a77575747d768ea299b4e5e2e0efede9e6e5e2968ea5827b8f5755563b3b3d403a5175689be4e2dea29ea8777180a9a6a1e1ded6e0dcd57e7d7b403a53a09f9e716d7a545356cecac2d1cec6c3bfb6c9c6bd3737387c7c796e6c72474256d9d6cecfcbc3cecbc2d8d6ce4545457d78869594934c43657e7d7adfddd5e0ded6a7a5a06c647ba7a0b6e2e1dd6a61804b49533f3f405452597c728e968baee5e3dfeeece8e2e1dd9791a3777577807b8aaeaca9e6e4e0eeece8",
  ],
  [
    2,
    "tipped",
    "c2c1c1bcbcbc78787b575758666177868099bebdbfc6c6c6bfbfc05f5a6f4642543332352e2e31353144635884bebebe8f8c966a6674777775bab8b4bab8b46a69693732488585875b5864434246acaba6afaea9a4a29da8a7a22f2f316667665b5a603c384ab4b3afadaba6adaca7b5b4af3838396562707c7c7d413a576a6969bab8b4bab8b4777775655e728f899fbcbcbc59526e413e493534373331393e3851665e7cbebebec6c6c6bdbdbd7f7b8c626165625f6e808081bcbcbcc6c6c6",
  ],
];
const POSES = {
  level: { turn: 0, tip: 0 },
  tipped: { turn: 0.35, tip: -0.15 },
} as const;

describe("the light on a processor", () => {
  it.each(WEB)(
    "is the web's own on back %i, %s, to within 4 of 255 in every part of it",
    (which, pose, blocks) => {
      const { given } = baked[which]!;
      const picture = bake(
        planOf(given, () => 0),
        given.dark,
      );
      const { wide } = picture;
      const rgb = light(picture, {
        held: POSES[pose],
        dark: given.dark,
        k: NUMBERS.points / 1000,
        record: [picture.wide / 2, picture.tall / 2],
      });
      let far = 0;
      for (let block = 0; block < 64; block += 1)
        for (let c = 0; c < 3; c += 1) {
          let sum = 0;
          const [x, y] = [72 + 110 * (block % 8), 72 + 110 * (block >> 3)];
          for (let j = y; j < y + 110; j += 1)
            for (let i = x; i < x + 110; i += 1)
              sum += rgb[(j * wide + i) * 3 + c]!;
          const at = (block * 3 + c) * 2;
          const web = parseInt(blocks.slice(at, at + 2), 16);
          far = Math.max(far, Math.abs(sum / 110 ** 2 - web));
        }
      expect(far).toBeLessThan(4);
    },
  );
});
