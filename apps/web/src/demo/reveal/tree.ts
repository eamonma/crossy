// Prototype only (`?demo=reveal`). The reveal's variations as a tree: the root is the
// specification, each round's nodes hang under the ones chosen, and a child overrides any part of
// its parent's look while the parent stays as it was. Ids extend their parent's (`1b`, `1b.1`,
// `1b.1.2`); round-one nodes hang from the root. Pure and generic: nodes.tsx holds the real ones.

export interface NodeSpec<L> {
  readonly id: string;
  readonly parent: string;
  readonly name: string;
  /** One line: what this node believes. */
  readonly pov: string;
  /** What is weakest in it, the reviewer's own read. */
  readonly weakest?: string;
  readonly look: Partial<L>;
}

export interface RootSpec<L> {
  readonly id: string;
  readonly name: string;
  readonly pov: string;
  readonly look: L;
}

export interface Resolved<L> {
  readonly id: string;
  readonly name: string;
  readonly pov: string;
  readonly weakest: string | null;
  readonly parent: string | null;
  /** The ids from the root to this node. */
  readonly path: readonly string[];
  readonly look: L;
}

export interface Tree<L> {
  readonly root: string;
  readonly ids: readonly string[];
  resolve(id: string): Resolved<L>;
  children(id: string): Resolved<L>[];
}

export function makeTree<L>(
  root: RootSpec<L>,
  nodes: readonly NodeSpec<L>[],
): Tree<L> {
  const byId = new Map<string, Resolved<L>>();
  byId.set(root.id, {
    id: root.id,
    name: root.name,
    pov: root.pov,
    weakest: null,
    parent: null,
    path: [root.id],
    look: root.look,
  });
  for (const n of nodes) {
    const parent = byId.get(n.parent);
    if (parent === undefined)
      throw new Error(
        `node ${n.id}: its parent ${n.parent} is not registered before it`,
      );
    if (n.parent !== root.id && !n.id.startsWith(`${n.parent}.`))
      throw new Error(
        `node ${n.id}: its id must extend its parent's (${n.parent}.)`,
      );
    byId.set(n.id, {
      id: n.id,
      name: n.name,
      pov: n.pov,
      weakest: n.weakest ?? null,
      parent: n.parent,
      path: [...parent.path, n.id],
      look: { ...parent.look, ...n.look },
    });
  }
  const ids = [...byId.keys()];
  return {
    root: root.id,
    ids,
    resolve(id) {
      const r = byId.get(id);
      if (r === undefined) throw new Error(`no node ${id}`);
      return r;
    },
    children(id) {
      return ids.map((i) => byId.get(i)!).filter((r) => r.parent === id);
    },
  };
}
