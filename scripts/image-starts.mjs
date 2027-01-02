// A stop is a signal to an image's first process, so that has to be the service itself (deploy/README.md, "A
// stop has to reach the service"). tsx, a package manager or a shell in front of it may not pass the signal on,
// and tsx kills a service that is busy for 30 ms when it comes.
import console from "node:console";
import { globSync, readFileSync } from "node:fs";
import process from "node:process";

const starts = /^[ \t]*(?:CMD|ENTRYPOINT)[ \t]+(.+)$/gim;

for (const file of globSync("{apps,packages,deploy}/**/*Dockerfile*", {
  exclude: ["**/node_modules/**"],
})) {
  const text = readFileSync(file, "utf8").replace(/\\\r?\n/g, " ");
  for (const [, command] of text.matchAll(starts)) {
    if (/^\[\s*"(?:\/\S*\/)?node"/.test(command)) continue;
    console.error(
      `${file}: starts ${command}. Start node itself, as apps/slop/Dockerfile does`,
    );
    process.exitCode = 1;
  }
}
