// Write the review page for the theme swatches: per theme its name, its day and night, the
// stills, the key OKLCH values and its floor results. Reads the stills and floors.json from the
// stills folder (shots.mjs, floors.ts) and writes index.html plus stills/ into `out`.
//
//   npx tsx proto/themes/review.ts <stills dir> <out dir>
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { ALL, gridOf, type Candidate, type Mode } from "./candidates";
import { oklchString } from "./color";
import type { FloorResult } from "./floors";

const [stillsDir, outDir] = process.argv.slice(2).map((p) => resolve(p!));
mkdirSync(resolve(outDir!, "stills"), { recursive: true });
for (const f of readdirSync(stillsDir!))
  if (f.endsWith(".png"))
    copyFileSync(resolve(stillsDir!, f), resolve(outDir!, "stills", f));
const floors = JSON.parse(
  readFileSync(resolve(stillsDir!, "floors.json"), "utf8"),
) as Record<string, FloorResult[]>;

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// The ranking and the reason for each, in order. Prose, owner-facing.
const RANK: { id: string; why: string }[] = [
  {
    id: "library",
    why: "The clearest point of view and the most Crossy: green glass with the gold lamp under it is the brand's lights-off night with a second material. All 70 floors hold.",
  },
  {
    id: "blueprint",
    why: "The only day that changes the board itself: Prussian-blue blocks on cyan vellum read at a glance. Its night sits close to Moonlight, which is already blue, so the day carries it.",
  },
  {
    id: "newsprint",
    why: "The crossword's own medium, and the press room at night is handsome. By day the floors keep the squares near white, so the newsprint lives in the room and the blocks more than on the page.",
  },
  {
    id: "dusk",
    why: "A real need (solving in bed) and the warmest dark here. Brown darks drift toward mud on a cheap panel, and a night-only theme needs a rule for what Settings shows by day.",
  },
  {
    id: "travertine",
    why: "The cream day is lovely; the basalt night reads as a plain grey. The two halves do not feel like one idea yet.",
  },
  {
    id: "contrast",
    why: "Worth building, but as an accessibility setting beside the theme rather than a row in Colors: it changes line weight and number size, which a theme cannot carry today.",
  },
  {
    id: "mono",
    why: "Honest and useful as a control, but it has the least to say: by day it is Studio without the warmth.",
  },
];

// What a theme could not do as briefed, or what was tuned to hold a floor.
const NOTES: Record<string, string> = {
  newsprint:
    "Off-white squares at night cannot hold: the night ink is fixed near white and must clear 10:1 on the square. The off-white moved to the room cards' faces, the proofs on the wall. By day the square was lifted to L 0.99 to keep the gold cursor apart from the paper, and the quiet fill to L 0.935 so the gold focus ring keeps 3:1.",
  library:
    "The day square carries only chroma 0.007: at 0.012 the gold cursor sits too close to sage paper (0.93 of Studio's distance, needs 0.95). The sage lives in the room and cards.",
  travertine:
    "The day square was lifted to L 0.99 and the quiet fill to L 0.939 for the gold cursor and focus ring.",
  dusk: "Settings needs a rule for a night-only look by day. Here it paints Studio by day.",
  contrast:
    "The lattice floor (1.35 to 1.8) is broken on purpose, on every client and mode: a hard line is the point. The room and the board are both pure black at night, which breaks the lift floor; squares at #232323 with blocks at #4a4a4a would hold it, at the cost of pure black. The heavier lattice and larger numbers are prototype CSS: the vector has no role for line weight or number size yet.",
};

const KEYS: [string, (m: Mode, c: Candidate) => string][] = [
  ["Room", (m, c) => (m === "light" ? c[m].sand["2"] : c[m].sand["1"])],
  ["Card", (m, c) => (m === "light" ? c[m].sand["25"] : c[m].sand["2"])],
  ["Square", (m, c) => c[m].square],
  ["Block", (m, c) => c[m].block],
  ["Lattice", (m, c) => gridOf(m, c[m])],
  ["Muted text", (m, c) => c[m].sand["11"]],
  ["Your word", (m, c) => c[m].word],
  ["Crossing", (m, c) => c[m].crossing],
  ["Check coat", (m, c) => c[m].check],
  ["Card face", (m, c) => c[m].silhouette.open],
];

function swatches(c: Candidate, mode: Mode): string {
  return `<div class="sw">${KEYS.map(([label, f]) => {
    const hex = f(mode, c);
    return `<div class="chip"><i style="background:${hex}"></i><b>${label}</b><span>${hex}</span><span>${oklchString(hex)}</span></div>`;
  }).join("")}</div>`;
}

function floorBlock(c: Candidate): string {
  const all = floors[c.id]!;
  const own = c.nightOnly === true ? all.filter((r) => r.mode === "dark") : all;
  const misses = own.filter((r) => !r.pass);
  const head =
    misses.length === 0
      ? `<p class="ok">All ${own.length} floor checks hold${c.nightOnly === true ? " (night; by day it is Studio)" : ""}.</p>`
      : `<p class="miss">${own.length - misses.length} of ${own.length} floor checks hold. Broken:</p><ul class="misses">${misses
          .map(
            (m) =>
              `<li><code>${m.floor}</code> ${m.client} ${m.mode === "light" ? "day" : "night"}: ${esc(m.misses[0]!.tag)} measures ${m.misses[0]!.got}, needs ${esc(m.misses[0]!.need)}</li>`,
          )
          .join("")}</ul>`;
  const rows = own
    .map(
      (r) =>
        `<tr class="${r.pass ? "" : "bad"}"><td>${r.floor}</td><td>${r.client} ${r.mode === "light" ? "day" : "night"}</td><td>${esc(r.worst.tag)}</td><td>${r.worst.got}</td><td>${esc(r.worst.need)}</td><td>${r.pass ? "holds" : "breaks"}</td></tr>`,
    )
    .join("");
  return `${head}<details><summary>Every floor, its closest pair</summary><div class="scroll"><table><thead><tr><th>Floor</th><th>Where</th><th>Closest pair</th><th>Measure</th><th>Bound</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

const img = (file: string, alt: string, cls = "") =>
  `<a href="stills/${file}" class="${cls}"><img src="stills/${file}" alt="${esc(alt)}" loading="lazy"></a>`;

function section(c: Candidate, rank?: number): string {
  const modes: Mode[] = c.nightOnly === true ? ["dark"] : ["light", "dark"];
  const label = (m: Mode) => (m === "light" ? "Day" : "Night");
  return `<section id="${c.id}">
  <header>
    <p class="rank">${rank === undefined ? "Reference" : `Ranked ${rank} of 7`}</p>
    <h2>${esc(c.name)}</h2>
    <p class="line"><b>Day.</b> ${esc(c.day)}</p>
    <p class="line"><b>Night.</b> ${esc(c.night)}</p>
    <p class="idea">${esc(c.idea)}</p>
  </header>
  <div class="desk">${modes.map((m) => `<figure>${img(`${c.id}-${m}-room-1280.png`, `${c.name} ${label(m)}, the room at 1280`)}<figcaption>${label(m)}, the room at 1280</figcaption></figure>`).join("")}</div>
  <div class="small">${modes
    .map(
      (m) =>
        `<figure class="phone">${img(`${c.id}-${m}-room-390.png`, `${c.name} ${label(m)}, the room at 390`)}<figcaption>${label(m)}, 390</figcaption></figure><figure>${img(`${c.id}-${m}-rooms-1280.png`, `${c.name} ${label(m)}, the rooms list`)}<figcaption>${label(m)}, rooms</figcaption></figure>`,
    )
    .join("")}</div>
  <div class="vals">${modes.map((m) => `<div><h3>${label(m)}</h3>${swatches(c, m)}</div>`).join("")}</div>
  <div class="floors"><h3>Floors</h3>${floorBlock(c)}${NOTES[c.id] === undefined ? "" : `<p class="note">${esc(NOTES[c.id]!)}</p>`}</div>
</section>`;
}

const ranked = RANK.map((r) => ALL.find((c) => c.id === r.id)!);
const refs = ALL.filter((c) => c.reference === true);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seven papers for Crossy</title>
<meta name="claude:search" content="A review page of seven candidate colour themes for a collaborative crossword app, each shown as day and night screenshots of the solving room, the rooms list and a phone, with its key colour values in OKLCH and its contrast floor results. Studio and Crossy pink are shown as references. Reads like a design review board or a theme contact sheet.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,500&family=Schibsted+Grotesk:wght@400;500;600&display=swap">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f2f1ec,#121118);--ink:light-dark(#1d1b18,#ece9e2);--mute:light-dark(#63635e,#a3a6ad);--line:light-dark(#d9d6cd,#2c2b33);--card:light-dark(#ffffff,#1a1920);--gold:#d9a43a;--bad:light-dark(#b0303a,#ff9592)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Schibsted Grotesk",system-ui,sans-serif;overflow-x:clip}
main{max-width:1240px;margin:0 auto;padding:0 20px 80px}
h1,h2{font-family:Newsreader,Georgia,serif;font-weight:400;line-height:1.05;margin:0}
h1{font-size:clamp(36px,5vw,52px);margin-top:48px}
h2{font-size:clamp(32px,4vw,44px)}
h3{font-size:15px;font-weight:600;margin:0 0 10px}
.lede{max-width:66ch;color:var(--mute);margin:14px 0 0}
nav{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line);margin:28px -20px 0;padding:10px 20px;display:flex;gap:6px 18px;flex-wrap:wrap;font-size:14px}
nav a{color:var(--ink);text-decoration:none}nav a:hover{text-decoration:underline}
nav span{color:var(--mute)}
ol.rank{list-style:none;padding:0;margin:28px 0 0;display:grid;gap:12px}
ol.rank li{display:grid;grid-template-columns:2.2em 11em minmax(0,1fr);gap:12px;align-items:baseline;border-top:1px solid var(--line);padding-top:12px}
ol.rank .n{font-family:Newsreader,serif;font-size:26px;color:var(--gold)}
ol.rank a{font-weight:600;color:var(--ink)}
ol.rank p{margin:0;color:var(--mute)}
section{border-top:1px solid var(--line);margin-top:64px;padding-top:28px;scroll-margin-top:56px}
section header{max-width:70ch}
.rank{font-size:13px;color:var(--mute);margin:0 0 6px}
.line{margin:10px 0 0}.idea{color:var(--mute);margin:10px 0 0}
figure{margin:0}figcaption{font-size:13px;color:var(--mute);margin-top:6px}
img{display:block;width:100%;height:auto;border-radius:6px;outline:1px solid rgb(0 0 0/.1);outline-offset:-1px}
.desk{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:18px;margin-top:24px}
.small{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:18px;margin-top:18px;align-items:start}
.small figure:not(.phone){grid-column:span 2}
@media(max-width:600px){.small figure:not(.phone){grid-column:auto}}
.vals{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:18px;margin-top:28px}
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.chip{background:var(--card);border-radius:8px;padding:8px;display:grid;font-size:13px;line-height:1.35;box-shadow:0 0 0 1px var(--line)}
.chip i{display:block;height:34px;border-radius:4px;margin-bottom:6px;box-shadow:inset 0 0 0 1px rgb(128 128 128/.25)}
.chip span{color:var(--mute);font-variant-numeric:tabular-nums}
.floors{margin-top:28px}
.ok{margin:0}.miss{margin:0;color:var(--bad)}
.misses{margin:8px 0 0;padding-left:20px}.misses li{margin:4px 0}
code{font-size:13px;overflow-wrap:anywhere}
details{margin-top:10px}summary{cursor:pointer;color:var(--mute);font-size:14px;min-height:32px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;font-size:13px;width:100%;margin-top:8px}
th,td{text-align:left;padding:5px 10px 5px 0;border-bottom:1px solid var(--line);white-space:nowrap}
tr.bad td{color:var(--bad)}
.note{font-size:13px;color:var(--mute);margin-top:12px;max-width:70ch}
</style>
</head>
<body>
<main>
<h1>Seven papers for Crossy</h1>
<p class="lede">Each candidate is painted over the real app: the room mid-solve on a 15 by 15 with four people, wrong letters a check marked, pencil, a crossing and the gold cursor; the rooms list; and a phone. Only the paper moves. Ink, gold, the people's colours and Crosstopher stay put. Every value was cut from OKLCH and run through every floor in the theme vector, on the web and the native columns.</p>
<p class="note">One finding shapes every day theme: the roster and gold-cursor floors hold the day board's squares at OKLCH L 0.98 or above with almost no chroma, so a day theme speaks through the room, the cards, the lattice and the blocks rather than the squares. Demo data only.</p>
<nav>${ranked.map((c, i) => `<a href="#${c.id}">${i + 1}. ${esc(c.name)}</a>`).join("")}<span>References:</span>${refs.map((c) => `<a href="#${c.id}">${esc(c.name)}</a>`).join("")}</nav>
<ol class="rank">${RANK.map((r, i) => `<li><span class="n">${i + 1}</span><a href="#${r.id}">${esc(ALL.find((c) => c.id === r.id)!.name)}</a><p>${esc(r.why)}</p></li>`).join("")}</ol>
${ranked.map((c, i) => section(c, i + 1)).join("\n")}
${refs.map((c) => section(c)).join("\n")}
</main>
</body>
</html>
`;
writeFileSync(resolve(outDir!, "index.html"), html);
console.log(`wrote ${resolve(outDir!, "index.html")}`);
