// The M1 smoke harness: it stands up the real two-service shape for the Playwright test.
//
// - A database of its own in the run's Testcontainers Postgres (postgres.ts), migrated by a tsx
//   child (so nothing here imports the workspace's TypeScript sources, which Playwright's
//   transform would not transpile).
// - A JWKS HTTP server plus jose token minting, so the real services verify real ES256
//   tokens exactly as they would against Supabase (SP2), with zero vendor network.
// - The API and the session service each spawned as a REAL child process via tsx (apps
//   never import apps; this orchestrates processes, not imports).
// - A tiny static server for the built web client (apps/web/dist).
//
// It also creates a game through the API (the M1 script) and can restart the session
// service, which the second smoke scenario uses to prove rehydrate-on-restart.

import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { createServer as createNetServer } from "node:net";
import type { Server as NetServer } from "node:net";
import { dirname, extname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip as gzipCallback } from "node:zlib";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import pg from "pg";
import { cutStrip } from "@crossy/boards";

import { newDatabase } from "./postgres";

const gzip = promisify(gzipCallback);
const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../..");
const tsxBin = join(repoRoot, "node_modules/.bin/tsx");
export const apiEntry = join(repoRoot, "apps/api/src/server.ts");
export const sessionEntry = join(repoRoot, "apps/session/src/main.ts");
const makerEntry = join(repoRoot, "apps/slop/src/main.ts");
const fakeModelEntry = join(repoRoot, "apps/slop/scripts/fakeModel.ts");
const migrateScript = join(here, "..", "scripts", "migrate.ts");
const webDist = join(repoRoot, "apps/web/dist");

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".map": "application/json",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
};

/**
 * Listen on the loopback interface. The default port 0 has the OS assign a free one at bind time;
 * read it back with `boundPort`. Binding first and asking second leaves no window for another
 * process to take the port (picking a free port, closing it, then listening on it raced:
 * EADDRINUSE in CI).
 */
function listen<S extends Server | NetServer>(server: S, port = 0): Promise<S> {
  return new Promise((resolveServer, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolveServer(server);
    });
  });
}

/** The port a listening server is bound to. */
function boundPort(server: Server | NetServer): number {
  const addr = server.address();
  if (typeof addr !== "object" || addr === null)
    throw new Error("server is not listening on a TCP port");
  return addr.port;
}

/**
 * Pre-pick `n` distinct loopback ports for child processes that must be told their port (PORT)
 * before they start. All `n` are held at once, so they differ from each other, then released for
 * the children to bind. The gap until a child binds is a window another process can take the port
 * in, so only the children use this: an in-process server listens on 0 instead. The children keep
 * a pre-picked port because the session restarts on the SAME port (clients reconnect to the same
 * url) and the API reports only the port it was given, not one it bound.
 */
async function reservePorts(n: number): Promise<number[]> {
  const held = await Promise.all(
    Array.from({ length: n }, () => listen(createNetServer())),
  );
  const ports = held.map(boundPort);
  await Promise.all(
    held.map((srv) => new Promise<void>((done) => srv.close(() => done()))),
  );
  return ports;
}

/** Poll until a URL answers with any non-5xx status, or throw after the timeout. */
export async function waitForHttp(
  url: string,
  timeoutMs = 30_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "connection refused";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
      lastError = `status ${res.status}`;
    } catch (err) {
      lastError = String(err);
    }
    await delay(150);
  }
  throw new Error(`timed out waiting for ${url} (${lastError})`);
}

/** ES256 token minting plus the matching JWKS, mirroring the Supabase token shape (SP2). */
export async function makeAuth(issuer: string): Promise<{
  jwks: { keys: unknown[] };
  mint: (sub: string, isAnonymous?: boolean) => Promise<string>;
}> {
  const { publicKey, privateKey } = await generateKeyPair("ES256", {
    extractable: true,
  });
  const kid = randomUUID();
  const jwk = await exportJWK(publicKey);
  const jwks = {
    keys: [{ ...jwk, kid, alg: "ES256", use: "sig", key_ops: ["verify"] }],
  };
  const mint = (sub: string, isAnonymous = false): Promise<string> => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: "authenticated", is_anonymous: isAnonymous })
      .setProtectedHeader({ alg: "ES256", kid })
      .setSubject(sub)
      .setIssuer(issuer)
      .setAudience("authenticated")
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);
  };
  return { jwks, mint };
}

/** The page's one stylesheet from another company. It holds back the first frame, so with it every test
 * waited on that company's server, and failed when it was slow. The serif headings do without. */
const VENDOR_STYLES = /<link[^>]*use\.typekit\.net[^>]*>/;
const gzipped = new Map<string, Promise<Buffer>>();
/** A file as nginx sends it (apps/web/nginx), compressed, which a spec on a slow network counts on: the
 * bundle is a third of the size. Null for what nginx sends as it is. */
function asSent(filePath: string, type: string): Promise<Buffer> | null {
  if (!/^(text|application)\/|svg/.test(type)) return null;
  let body = gzipped.get(filePath);
  if (body === undefined) {
    body = readFile(filePath).then((bytes) =>
      gzip(
        extname(filePath) === ".html"
          ? String(bytes).replace(VENDOR_STYLES, "")
          : bytes,
      ),
    );
    gzipped.set(filePath, body);
  }
  return body;
}

/** A minimal static file server for the built SPA, with an index.html fallback, on a port the
 * OS assigns. */
function staticServer(distDir: string): Promise<Server> {
  const server = createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? "/", "http://localhost");
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === "/") pathname = "/index.html";
        let filePath = join(distDir, pathname);
        if (!filePath.startsWith(distDir) || !existsSync(filePath)) {
          // As nginx does: the page behind a secret link has a head of its own.
          const link = /^\/(crew|slop)\//.exec(pathname)?.[1];
          filePath = join(distDir, `${link ?? "index"}.html`);
        }
        const type =
          CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream";
        const small = await asSent(filePath, type);
        res.writeHead(200, {
          "content-type": type,
          ...(small !== null && { "content-encoding": "gzip" }),
        });
        res.end(small ?? (await readFile(filePath)));
      } catch {
        res.writeHead(404);
        res.end("not found");
      }
    })();
  });
  return listen(server);
}

/** The built web client alone, for a spec that needs no backend (the `?demo=` labs). */
export async function serveWeb(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  if (!existsSync(webDist)) {
    throw new Error(
      `web build not found at ${webDist}; run \`pnpm --filter @crossy/web build\` first (pnpm smoke does this).`,
    );
  }
  const server = await staticServer(webDist);
  return {
    url: `http://127.0.0.1:${boundPort(server)}`,
    close: () => new Promise((done) => server.close(() => done())),
  };
}

/** Serve the JWKS on every path; the service fetches the well-known URL under this issuer. The
 * body is serialized per request, so a caller may bind first (port 0, the default, to learn the
 * issuer's port) and fill the keys in after. */
export function jwksServer(jwks: unknown, port = 0): Promise<Server> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(jwks));
  });
  return listen(server, port);
}

/** PostHog, saying these features are on for everyone and `deluxe` for the accounts it is handed. The API asks
 * it as it asks the real one, so nothing in the API knows a test turned them on. It takes events and keeps
 * none. */
function flagServer(
  features: readonly string[],
  deluxe: ReadonlySet<string>,
): Promise<Server> {
  return listen(
    createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on("data", (part: Buffer) => parts.push(part));
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        if (req.url?.startsWith("/flags") !== true)
          return res.end(JSON.stringify({ status: 1 }));
        const { distinct_id: userId } = JSON.parse(
          Buffer.concat(parts).toString(),
        ) as { distinct_id: string };
        const on = [...features, ...(deluxe.has(userId) ? ["deluxe"] : [])];
        const flags = Object.fromEntries(
          on.map((key) => [key, { key, enabled: true }]),
        );
        res.end(JSON.stringify({ flags }));
      });
    }),
  );
}

/** Spawn a workspace service entrypoint under tsx as a real child process. */
export function spawnService(
  name: string,
  entrypoint: string,
  env: Record<string, string>,
): ChildProcess {
  const child = spawn(tsxBin, [entrypoint], {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    // Own process group (pgid === child.pid). tsx spawns a node grandchild that actually
    // holds the port, so a plain child.kill would orphan it; killChild signals the group.
    detached: true,
  });
  child.stdout?.on("data", (d: Buffer) =>
    process.stdout.write(`[${name}] ${d}`),
  );
  child.stderr?.on("data", (d: Buffer) =>
    process.stderr.write(`[${name}] ${d}`),
  );
  return child;
}

/** Apply the committed migrations via a tsx child (keeps workspace TS out of this process). */
export function runMigrations(dbUrl: string): Promise<void> {
  return new Promise((resolveDone, reject) => {
    const child = spawn(tsxBin, [migrateScript, dbUrl], {
      cwd: repoRoot,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let err = "";
    child.stdout?.on("data", (d: Buffer) =>
      process.stdout.write(`[migrate] ${d}`),
    );
    child.stderr?.on("data", (d: Buffer) => {
      err += String(d);
      process.stderr.write(`[migrate] ${d}`);
    });
    child.on("exit", (code) =>
      code === 0
        ? resolveDone()
        : reject(new Error(`migrate exited ${code}: ${err}`)),
    );
  });
}

/**
 * Signal a whole process group. `pid` is the group leader's pid (children spawned detached
 * lead their own group), so this reaps the grandchildren tsx and vite fork. Falls back to
 * signaling just the pid, and swallows ESRCH so a dead target is a no-op.
 */
export function killGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // Already gone.
    }
  }
}

export function killChild(
  child: ChildProcess | null,
  signal: NodeJS.Signals,
): Promise<void> {
  return new Promise((resolveDone) => {
    if (
      child === null ||
      child.exitCode !== null ||
      child.signalCode !== null
    ) {
      resolveDone();
      return;
    }
    child.once("exit", () => resolveDone());
    if (child.pid !== undefined) killGroup(child.pid, signal);
  });
}

/**
 * Wait for a spawned service to answer, failing at once if it exits first: a child that lost its
 * pre-picked port (EADDRINUSE, in its own log above) fails here by name, not after a 30 s poll.
 */
async function serviceUp(
  child: ChildProcess | null,
  name: string,
  url: string,
): Promise<void> {
  const gone = (): Error => new Error(`${name} exited before answering ${url}`);
  if (child === null || child.exitCode !== null || child.signalCode !== null)
    throw gone();
  let onExit = (): void => {};
  const exited = new Promise<never>((_, reject) => {
    onExit = () => reject(gone());
    child.once("exit", onExit);
  });
  try {
    await Promise.race([waitForHttp(url), exited]);
  } finally {
    child.off("exit", onExit);
  }
}

/** A puzzle as a demo of the website has it (apps/web/src/demo/boardsFixture.ts). */
interface Printed {
  readonly cols: number;
  readonly rows: number;
  /** Every square's letter, and `#` for a black one. */
  readonly letters: readonly string[];
  readonly across: Readonly<Record<number, string>>;
  readonly down: Readonly<Record<number, string>>;
}

export interface CreatedGame {
  gameId: string;
  hostToken: string;
  bToken: string;
  /** The invite code, for a spec that brings a further player in later. */
  inviteCode: string;
}

export class SmokeHarness {
  private dbUrl = "";
  private issuer = "";
  private apiPort = 0;
  private sessionPort = 0;
  private holdUrl = "";
  private jwksPort = 0;
  private webPort = 0;
  private jwks: Server | null = null;
  private flags: Server | null = null;
  /** The accounts the flag `deluxe` is on for. */
  private readonly deluxe = new Set<string>();
  private web: Server | null = null;
  private api: ChildProcess | null = null;
  private session: ChildProcess | null = null;
  private maker: ChildProcess | null = null;
  private model: ChildProcess | null = null;
  private sessionEnv: Record<string, string> = {};
  private mint: (sub: string, isAnonymous?: boolean) => Promise<string> = () =>
    Promise.reject(new Error("harness not started"));

  get apiUrl(): string {
    return `http://127.0.0.1:${this.apiPort}`;
  }
  get webUrl(): string {
    return `http://127.0.0.1:${this.webPort}`;
  }
  get sessionWsBase(): string {
    return `ws://127.0.0.1:${this.sessionPort}`;
  }

  /** Where the web client's config says its identity provider is. Only its tokens are real. */
  get identityUrl(): string {
    return `http://127.0.0.1:${this.jwksPort}`;
  }

  /** `features`: on for every full account. `maker`: Slop's maker too, against a stand-in model, which
   * answers at once but for what `holdModel` holds. `told`: the API tells the session what happens over
   * REST, as in production, so somebody asked about a clue hears of it in the room. */
  async start({
    features = [],
    maker = false,
    told = false,
  }: {
    features?: readonly string[];
    maker?: boolean;
    told?: boolean;
  } = {}): Promise<void> {
    if (!existsSync(webDist)) {
      throw new Error(
        `web build not found at ${webDist}; run \`pnpm --filter @crossy/web build\` first (pnpm smoke does this).`,
      );
    }
    this.dbUrl = await newDatabase();

    // The in-process servers bind first and read their ports back. The JWKS keys are filled in
    // once its port, and so the issuer the tokens carry, is known.
    const served: { keys: unknown[] } = { keys: [] };
    this.jwks = await jwksServer(served);
    this.jwksPort = boundPort(this.jwks);
    this.web = await staticServer(webDist);
    this.webPort = boundPort(this.web);
    this.issuer = `http://127.0.0.1:${this.jwksPort}/auth/v1`;

    const auth = await makeAuth(this.issuer);
    served.keys = auth.jwks.keys;
    this.mint = auth.mint;

    if (features.length > 0)
      this.flags = await flagServer(features, this.deluxe);

    // The children are told their port before they start (see reservePorts).
    [this.apiPort, this.sessionPort] = (await reservePorts(2)) as [
      number,
      number,
    ];
    const shared = told ? { INTERNAL_BEARER_TOKEN: randomUUID() } : {};
    this.sessionEnv = {
      ...shared,
      DATABASE_URL: this.dbUrl,
      SUPABASE_ISSUER: this.issuer,
      PORT: String(this.sessionPort),
      HOST: "127.0.0.1",
    };
    this.session = spawnService("session", sessionEntry, this.sessionEnv);
    this.api = spawnService("api", apiEntry, {
      ...shared,
      ...(told && {
        SESSION_INTERNAL_BASE: `http://127.0.0.1:${this.sessionPort}`,
      }),
      DATABASE_URL: this.dbUrl,
      SUPABASE_ISSUER: this.issuer,
      SESSION_WS_BASE: this.sessionWsBase,
      CORS_ORIGIN: this.webUrl,
      PORT: String(this.apiPort),
      ...(this.flags !== null && {
        POSTHOG_TOKEN: "e2e",
        POSTHOG_HOST: `http://127.0.0.1:${boundPort(this.flags)}`,
      }),
    });

    await serviceUp(
      this.session,
      "session",
      `http://127.0.0.1:${this.sessionPort}/`,
    );
    await serviceUp(this.api, "api", `${this.apiUrl}/health`);
    if (maker) await this.startMaker();
  }

  /** Until `letModelGo`, the model does not say whether the words will do, or what the clues are. So a wait
   * lasts as long as it takes to look at it. */
  async holdModel(what: "words" | "clues"): Promise<void> {
    await fetch(`${this.holdUrl}/${what === "clues" ? "write" : what}`);
  }
  async letModelGo(): Promise<void> {
    await fetch(this.holdUrl);
  }

  /** As its own role, which can write its three tables and read what was asked, and no more. */
  private async startMaker(): Promise<void> {
    const [port, modelPort, holdPort] = (await reservePorts(3)) as [
      number,
      number,
      number,
    ];
    this.holdUrl = `http://127.0.0.1:${holdPort}`;
    this.model = spawnService("model", fakeModelEntry, {
      PORT: String(modelPort),
      HOLD_PORT: String(holdPort),
    });
    const price = "in=1 out=1 read=1 write=1";
    this.maker = spawnService("maker", makerEntry, {
      DATABASE_URL: `${this.dbUrl}?options=${encodeURIComponent("-c role=crossy_slop")}`,
      PORT: String(port),
      ANTHROPIC_API_KEY: "e2e",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${modelPort}`,
      SLOP_MODEL: "main",
      SLOP_MODEL_PRICE: price,
      SLOP_SMALL_MODEL: "small",
      SLOP_SMALL_MODEL_PRICE: price,
    });
    await serviceUp(this.model, "model", `http://127.0.0.1:${modelPort}/`);
    // Well once it has read its words and said that it is running, which the API waits for too.
    await serviceUp(this.maker, "maker", `http://127.0.0.1:${port}/health`);
  }

  /** Create a game through the REST API: host (full account) plus a joined second player.
   * `grid` overrides the 5 by 5's 25 squares (a letter, or "." for a black square); the clue
   * labels stay across 1/6/7/8/9, down 1-5, so a grid must keep that numbering. */
  async createGame(
    /** The letters of a 5 by 5, or a whole puzzle of another size with its clues. */
    grid?: readonly string[] | Printed,
    /** Whose room it is, and who joins; two people nobody has met without. */
    who?: { readonly host: string; readonly other: string },
  ): Promise<CreatedGame> {
    const hostToken = who?.host ?? (await this.mint(randomUUID(), false));
    const bToken = who?.other ?? (await this.mint(randomUUID(), false));
    const p = await this.createPuzzle(hostToken, { grid });
    const g = (await this.postJson("/games", hostToken, {
      puzzleId: p.puzzleId,
    })) as { gameId: string; inviteCode: string };
    await this.postJson(`/games/${g.gameId}/join`, bToken, {
      code: g.inviteCode,
    });
    return { gameId: g.gameId, hostToken, bToken, inviteCode: g.inviteCode };
  }

  /** Add a 5 by 5 to somebody's puzzles. */
  async createPuzzle(
    token: string,
    {
      grid,
      title,
    }: { grid?: readonly string[] | Printed | undefined; title?: string },
  ): Promise<{ puzzleId: string }> {
    // XWord Info document shape (G1 ingestion ACL): the grid carries the solution letters
    // ("ABCDE" per row), numbering derives from geometry (across 1/6/7/8/9, down 1-5).
    if (grid !== undefined && "letters" in grid)
      return (await this.postJson("/puzzles", token, {
        ...(title === undefined ? {} : { title }),
        size: { rows: grid.rows, cols: grid.cols },
        grid: grid.letters.map((one) => (one === "#" ? "." : one)),
        clues: {
          across: Object.entries(grid.across).map(
            ([n, said]) => `${n}. ${said}`,
          ),
          down: Object.entries(grid.down).map(([n, said]) => `${n}. ${said}`),
        },
      })) as { puzzleId: string };
    const puzzle = {
      ...(title === undefined ? {} : { title }),
      size: { rows: 5, cols: 5 },
      grid: grid ?? Array.from({ length: 25 }, (_, i) => "ABCDE"[i % 5]),
      clues: {
        across: ["1. row 1", "6. row 2", "7. row 3", "8. row 4", "9. row 5"],
        down: ["1. col 1", "2. col 2", "3. col 3", "4. col 4", "5. col 5"],
      },
    };
    return (await this.postJson("/puzzles", token, puzzle)) as {
      puzzleId: string;
    };
  }

  /** Leave somebody with no puzzles at all. A new account is given one to start with. */
  async takePuzzles(userId: string): Promise<void> {
    const db = new pg.Client({ connectionString: this.dbUrl });
    await db.connect();
    try {
      await db.query(
        "update puzzles set retired_at = now() where created_by = $1",
        [userId],
      );
    } finally {
      await db.end();
    }
  }

  /** What the database keeps of a room's letters: the log, in order, with the hand of each that has one. */
  async lettersKept(
    gameId: string,
  ): Promise<readonly { cell: number; hand: string | null }[]> {
    const db = new pg.Client({ connectionString: this.dbUrl });
    await db.connect();
    try {
      const { rows } = await db.query<{ cell: number; hand: string | null }>(
        `select cell, hand from cell_events
           left join cell_hands using (game_id, seq)
          where game_id = $1 order by seq`,
        [gameId],
      );
      return rows;
    } finally {
      await db.end();
    }
  }

  /** What goes in each square of a game, and null for a black one: the server's own copy, which no route
   * gives anybody (INV-6). */
  async solutionOf(gameId: string): Promise<readonly (string | null)[]> {
    const db = new pg.Client({ connectionString: this.dbUrl });
    await db.connect();
    try {
      const { rows } = await db.query<{
        solution: readonly (string | null)[];
      }>(
        "select puzzle_snapshot->'solution' as solution from games where game_id = $1",
        [gameId],
      );
      return rows[0]!.solution;
    } finally {
      await db.end();
    }
  }

  /** Give a game's puzzle something to end with: pictures laid over its finished board. Written where the
   * API keeps them, for a puzzle that was added without. Returns the pictures' hashes. */
  async giveEnding(
    gameId: string,
    layers: readonly {
      readonly bytes: Buffer;
      readonly frame: { x: number; y: number; w: number; h: number };
      readonly alt: string | null;
      readonly over?: true;
    }[],
  ): Promise<readonly string[]> {
    const db = new pg.Client({ connectionString: this.dbUrl });
    await db.connect();
    try {
      const art = layers.map(({ bytes, ...layer }) => ({
        ...layer,
        picture: createHash("sha256").update(bytes).digest("hex"),
      }));
      for (const [i, { bytes }] of layers.entries())
        await db.query(
          "insert into puzzle_pictures (hash, bytes) values ($1, $2) on conflict do nothing",
          [art[i]!.picture, bytes],
        );
      await db.query(
        "update games set puzzle_snapshot = puzzle_snapshot || $2::jsonb where game_id = $1",
        [gameId, JSON.stringify({ ending: { art } })],
      );
      return art.map(({ picture }) => picture);
    } finally {
      await db.end();
    }
  }

  /** Dress a game's puzzle: a strip of boards, cut in two and written where the API writes one. */
  async dress(
    gameId: string,
    strip: Parameters<typeof cutStrip>[0],
  ): Promise<void> {
    const { art, ending } = cutStrip(strip);
    await this.query(
      `update games set puzzle_snapshot =
         (puzzle_snapshot - 'art' - 'ending') || $2::jsonb where game_id = $1`,
      [
        gameId,
        JSON.stringify({
          ...(art !== null && { art }),
          ...(ending !== null && { ending: { art: [], strip: ending } }),
        }),
      ],
    );
  }

  /** Stage how a game's puzzle ends: a show, kept where Slop's maker keeps one. */
  async stage(gameId: string, show: unknown): Promise<void> {
    await this.query(
      `insert into slop_endings (puzzle_id, ask_id, show, finished_at)
       select puzzle_id, gen_random_uuid(), $2::jsonb, now() from games where game_id = $1`,
      [gameId, JSON.stringify(show)],
    );
  }

  /** What the session writes when a host ends a game that is not solved. */
  async giveUp(gameId: string): Promise<void> {
    await this.query(
      `insert into game_state (game_id, status, board, last_seq, abandoned_at)
       select $1, 'abandoned', jsonb_agg('{"v":null,"by":null}'::jsonb), 1, now()
         from games, jsonb_array_elements(puzzle_snapshot -> 'solution') where game_id = $1`,
      [gameId],
    );
  }

  private async query(sql: string, values: readonly unknown[]): Promise<void> {
    const db = new pg.Client({ connectionString: this.dbUrl });
    await db.connect();
    try {
      await db.query(sql, [...values]);
    } finally {
      await db.end();
    }
  }

  /** A full account that has a name, so nothing asks for one. */
  async account(
    displayName: string,
    /** The flag `deluxe`, from before the API first asks about them: it keeps an answer for a minute. */
    { deluxe = false } = {},
  ): Promise<{ userId: string; token: string }> {
    const userId = randomUUID();
    if (deluxe) this.deluxe.add(userId);
    const token = await this.mint(userId, false);
    await this.name(token, displayName);
    return { userId, token };
  }

  /** Give somebody a name. */
  async name(token: string, displayName: string): Promise<void> {
    await this.postJson("/me", token, { displayName }, "PATCH");
  }

  /** Somebody with no account. */
  async guest(): Promise<{ userId: string; token: string }> {
    const userId = randomUUID();
    return { userId, token: await this.mint(userId, true) };
  }

  /** A further full account joins the game now, by its invite code. Returns its token. The
   * endgame spec uses it for a person who joins after the game completed. */
  async joinGame(game: CreatedGame): Promise<string> {
    const token = await this.mint(randomUUID(), false);
    await this.postJson(`/games/${game.gameId}/join`, token, {
      code: game.inviteCode,
    });
    return token;
  }

  /** Graceful restart of the session service on the SAME port: SIGTERM (drain), then respawn. */
  async restartSession(): Promise<void> {
    await this.stopSession();
    await this.startSession();
  }

  async stopSession(): Promise<void> {
    await killChild(this.session, "SIGTERM");
  }

  async startSession(): Promise<void> {
    this.session = spawnService("session", sessionEntry, this.sessionEnv);
    await serviceUp(
      this.session,
      "session",
      `http://127.0.0.1:${this.sessionPort}/`,
    );
  }

  async stop(): Promise<void> {
    await killChild(this.session, "SIGKILL");
    await killChild(this.api, "SIGKILL");
    await killChild(this.maker, "SIGKILL");
    await killChild(this.model, "SIGKILL");
    await new Promise<void>((r) =>
      this.jwks ? this.jwks.close(() => r()) : r(),
    );
    await new Promise<void>((r) =>
      this.flags ? this.flags.close(() => r()) : r(),
    );
    await new Promise<void>((r) =>
      this.web ? this.web.close(() => r()) : r(),
    );
  }

  private async postJson(
    path: string,
    token: string,
    body: unknown,
    method = "POST",
  ): Promise<unknown> {
    const res = await fetch(`${this.apiUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
    }
    return res.json();
  }
}
