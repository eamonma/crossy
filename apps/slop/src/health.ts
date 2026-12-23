// Whether this maker is running, for whoever deploys it. It is all that the maker answers, and it has no
// public address.
import { createServer } from "node:http";
import type { Server } from "node:http";

/** The API takes no new ask after a silence this long, so past it the maker is of no use. */
const SILENT_MS = 60_000;

export async function startHealth(
  port: number,
  beatAt: () => Date | null,
): Promise<Server> {
  const server = createServer((req, res) => {
    const last = beatAt()?.getTime() ?? 0;
    const status =
      req.url !== "/health" ? 404 : Date.now() - last > SILENT_MS ? 503 : 200;
    res.writeHead(status).end(status === 200 ? "ok" : "");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, resolve);
  });
  return server;
}
