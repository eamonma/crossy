// The registry under the command menu: surfaces contribute commands under a scope while they
// are mounted, and the menu reads one flat list. Scoping is the contract: a scope's commands
// appear when it registers and vanish when it leaves, and a gated command never reaches the menu.
import { describe, expect, it, vi } from "vitest";
import { createCommandRegistry } from "./registry";
import type { Command, CommandGroup } from "./types";

const group: CommandGroup = { id: "navigate", heading: "Navigate", rank: 1 };

function command(id: string, extra: Partial<Command> = {}): Command {
  return { id, label: id, group, run: () => {}, ...extra } as Command;
}

describe("the command registry", () => {
  it("lists a scope's commands while it is registered and drops them when it leaves", () => {
    const registry = createCommandRegistry();
    registry.set("shell", [command("home"), command("settings")]);
    registry.set("game", [command("check")]);
    expect(registry.snapshot().map((c) => c.id)).toEqual([
      "home",
      "settings",
      "check",
    ]);

    registry.remove("game");
    expect(registry.snapshot().map((c) => c.id)).toEqual(["home", "settings"]);
  });

  it("keeps a scope where it first registered when its commands change", () => {
    const registry = createCommandRegistry();
    registry.set("a", [command("one")]);
    registry.set("b", [command("two")]);
    registry.set("a", [command("one-again")]);
    expect(registry.snapshot().map((c) => c.id)).toEqual(["one-again", "two"]);
  });

  it("leaves out a command whose `when` gate is false", () => {
    const registry = createCommandRegistry();
    registry.set("game", [
      command("end", { when: false }),
      command("check", { when: true }),
      command("copy"),
    ]);
    expect(registry.snapshot().map((c) => c.id)).toEqual(["check", "copy"]);
  });

  it("tells subscribers about every change and hands back the same list between changes", () => {
    const registry = createCommandRegistry();
    const listener = vi.fn();
    const unsubscribe = registry.subscribe(listener);
    registry.set("shell", [command("home")]);
    const first = registry.snapshot();
    expect(registry.snapshot()).toBe(first);
    registry.remove("shell");
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    registry.set("shell", [command("home")]);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
