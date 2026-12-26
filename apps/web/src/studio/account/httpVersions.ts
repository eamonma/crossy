// A puzzle's kept copies over HTTP (PROTOCOL.md section 12c).
import type {
  NameVersionRequest,
  PuzzleSaved,
  PuzzleVersion,
  RenameVersionRequest,
  RestoreRequest,
  VersionList,
  VersionOpened,
} from "@crossy/protocol/studio";
import type { Version, VersionsPort } from "../contracts";
import { OFFLINE, askAs, json, orOffline, whyNot } from "./http";
import type { HttpDeps } from "./http";

const versionOf = ({
  progress,
  createdAt,
  ...version
}: PuzzleVersion): Version => ({
  id: version.id,
  kind: version.kind,
  name: version.name,
  revision: version.revision,
  keptAt: Date.parse(createdAt),
  entries: progress.entries,
  clued: progress.clued,
  squares: progress.squares,
  filled: progress.filled,
});

const hasGone = (why: Awaited<ReturnType<typeof whyNot>>): boolean =>
  why.status === "refused" && why.code === "VERSION_NOT_FOUND";

export function httpVersions(account: string, deps: HttpDeps): VersionsPort {
  const ask = askAs(account, deps);
  const at = (id: string): string => `/studio/puzzles/${id}`;
  return {
    list: (id, after) =>
      ask(
        `${at(id)}/versions${after === null ? "" : `?cursor=${encodeURIComponent(after)}`}`,
        {},
        async (response) => {
          if (!response.ok) return orOffline(await whyNot(response));
          const { versions, next } = (await response.json()) as VersionList;
          return { status: "listed", versions: versions.map(versionOf), next };
        },
      ),
    open: (id, versionId) =>
      ask(`${at(id)}/versions/${versionId}`, {}, async (response) => {
        if (response.ok) {
          const { document } = (await response.json()) as VersionOpened;
          return { status: "opened", document };
        }
        const why = await whyNot(response);
        return hasGone(why) ? { status: "none" } : orOffline(why);
      }),
    name: (id, revision, name) => {
      const request: NameVersionRequest = { name, revision };
      return ask(
        `${at(id)}/versions`,
        json("POST", request),
        async (response) => {
          if (response.ok)
            return {
              status: "named",
              version: versionOf((await response.json()) as PuzzleVersion),
            };
          const why = await whyNot(response);
          if (why.status !== "refused") return why;
          if (why.code === "REVISION_MISMATCH") return { status: "movedOn" };
          return why.code === "LIMIT_REACHED" ? { status: "tooMany" } : OFFLINE;
        },
      );
    },
    rename: (id, versionId, name) => {
      const request: RenameVersionRequest = { name };
      return ask(
        `${at(id)}/versions/${versionId}`,
        json("PATCH", request),
        async (response) => {
          if (response.ok)
            return {
              status: "renamed",
              version: versionOf((await response.json()) as PuzzleVersion),
            };
          const why = await whyNot(response);
          return hasGone(why) ? { status: "none" } : orOffline(why);
        },
      );
    },
    remove: (id, versionId) =>
      ask(
        `${at(id)}/versions/${versionId}`,
        { method: "DELETE" },
        async (response) => {
          if (response.ok) return { status: "removed" };
          const why = await whyNot(response);
          return hasGone(why) ? { status: "removed" } : orOffline(why);
        },
      ),
    use: (id, versionId, from) => {
      const request: RestoreRequest = { versionId };
      const init = json("POST", request);
      return ask(
        `${at(id)}/restore`,
        { ...init, headers: { ...init.headers, "if-match": `"r${from}"` } },
        async (response) => {
          if (response.ok) {
            const { revision } = (await response.json()) as PuzzleSaved;
            return { status: "used", revision };
          }
          const why = await whyNot(response);
          if (why.status !== "refused") return why;
          if (why.code === "REVISION_MISMATCH") return { status: "movedOn" };
          return why.code === "VERSION_NOT_FOUND"
            ? { status: "none" }
            : OFFLINE;
        },
      );
    },
  };
}
