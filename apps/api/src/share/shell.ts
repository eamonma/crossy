// The page behind a share link (design/post-game/SHARE.md; PROTOCOL.md section 12, `GET /s/{token}`): the tags a chat
// reads for its preview, and for a person the same record and sleeve, larger, with the title and everybody as real text.
//
// There is no script. The picture is the server's own (`card.png`), in the arrangement that suits a wide window or a
// phone and on the reader's own ground, so one of four is fetched. The page's ground is the colour the picture's bare
// table comes out as, and the picture has no edge.
//
// INV-6: what is on it is a title, names, a day and what each person was like. There is no field a letter could be in.
import { coloursOf } from "@crossy/long-player";
import { Copy } from "@crossy/copy/server";
import { renderPreviewMeta, renderThemeAndIcons } from "@crossy/copy/meta";
import { BRAND, escapeXml } from "@crossy/share-card";
import { htmlText } from "../http/html";
import type { ShareAssembly } from "./cardData";
import { cardUrlOf } from "./drawing";
import { groundOf } from "./record/ground";
import { SHAPES } from "./record/solve";
import type { SharedPerson } from "./record/solve";
import { sayWho } from "./said";

/** From this width the picture and the words stand side by side. */
const BESIDE = 860;

const GROUND = { light: groundOf(false), dark: groundOf(true) } as const;
const { people: COLOURS } = coloursOf(false);
/** Somebody whose colour nobody remembers is the last. */
const colourOf = ({ slot }: SharedPerson): string =>
  COLOURS[slot ?? COLOURS.length - 1]!;

/** `title` and the names are people's own words, shown as they are and escaped. */
export function shareShell({
  shareUrl,
  appOrigin,
  assembly: { solve, kinds },
}: {
  shareUrl: string;
  appOrigin: string;
  assembly: ShareAssembly;
}): string {
  const { title, facts, people } = solve;
  const card = cardUrlOf(shareUrl);
  const alt = Copy.share.page.imageAlt({ title });
  const [width, height] = SHAPES.wide;
  const head = [
    ...renderThemeAndIcons({ iconOrigin: appOrigin }),
    ...renderPreviewMeta({
      tabTitle: Copy.share.page.tabTitle({ title }),
      siteName: Copy.common.appName,
      title,
      description: sayWho(kinds),
      url: shareUrl,
      image: { url: card, width, height, alt },
    }),
  ].join("\n");

  const picture = (variant: "page" | "page-tall", ground: string): string =>
    escapeXml(`${card}&variant=${variant}&ground=${ground}`);
  const [wide, tall] = [SHAPES.page, SHAPES.pageTall];
  const source = (variant: "page" | "page-tall", ground: string) => {
    const [w, h] = variant === "page" ? wide : tall;
    const when = [
      ...(variant === "page" ? [`(min-width: ${BESIDE}px)`] : []),
      ...(ground === "dark" ? ["(prefers-color-scheme: dark)"] : []),
    ].join(" and ");
    return `<source media="${when}" srcset="${picture(variant, ground)}" width="${w}" height="${h}">`;
  };
  const credit = (person: SharedPerson): string =>
    `<li style="--colour:${colourOf(person)}"><span class="name" dir="auto">${escapeXml(person.name)}</span>` +
    (person.persona === null
      ? ""
      : `<span class="was">${htmlText(person.persona)}</span>`) +
    `</li>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${head}
<style>
:root{color-scheme:light dark;--ground:${GROUND.light};--ink:${BRAND.ink};--quiet:#5f594f;--line:#1d1b1826}
@media (prefers-color-scheme:dark){:root{--ground:${GROUND.dark};--ink:${BRAND.bone};--quiet:#a8a49b;--line:#edeae233}}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font:17px/1.4 ui-rounded,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
main{max-width:480px;margin:0 auto;padding-bottom:max(40px,env(safe-area-inset-bottom))}
img{display:block;width:100%;height:auto;color:var(--quiet);font-size:14px}
.said{padding:12px 28px 0}
h1{margin:0;text-align:left;font-size:34px;line-height:1.12;font-weight:500;letter-spacing:-.01em;text-wrap:balance;overflow-wrap:anywhere}
.facts{margin:8px 0 0;color:var(--quiet);font-variant-numeric:tabular-nums}
ul{list-style:none;margin:28px 0 0;padding:0;display:grid;gap:16px}
li{display:grid;grid-template-columns:16px minmax(0,1fr);column-gap:12px}
li::before{content:"";margin-top:4px;width:16px;height:16px;border-radius:50%;background:var(--colour);box-shadow:inset 0 2px 3px #0000004d,inset 0 -1px 1px #ffffff4d}
.name{text-align:left;font-size:20px;line-height:1.25;font-weight:500;overflow-wrap:anywhere}
.was{grid-column:2;color:var(--quiet)}
a{display:inline-block;margin-top:32px;padding:11px 20px;border:1px solid var(--line);border-radius:999px;color:inherit;text-decoration:none;font-weight:500}
@media (hover:hover){a:hover{border-color:currentColor}}
@media (min-width:${BESIDE}px){
main{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);align-items:center;max-width:1320px;min-height:100vh;padding:24px 40px 24px 16px}
.said{padding:0 0 0 12px}
h1{font-size:clamp(34px,3.6vw,48px)}
}
</style>
</head>
<body>
<main>
<picture>
${source("page", "dark")}
${source("page", "light")}
${source("page-tall", "dark")}
<img src="${picture("page-tall", "light")}" width="${tall[0]}" height="${tall[1]}" alt="${htmlText(alt)}">
</picture>
<div class="said">
<h1 dir="auto">${escapeXml(title)}</h1>
<p class="facts">${facts.map(htmlText).join(" · ")}</p>
${people.length === 0 ? "" : `<ul>\n${people.map(credit).join("\n")}\n</ul>`}
<a href="${escapeXml(appOrigin)}">${htmlText(Copy.share.page.openApp)}</a>
</div>
</main>
</body>
</html>
`;
}
