// Prototype only (`?demo=reveal`). The picker's choices, read from the address so a view can be
// linked or captured. Pure.
//
//   node=<id>    a node of the tree (default 1a)
//   scene=<key>  a setting (default tv)
//   room=<key>   a realistic room (default five-quick)
//   reduced=1    Reduce Motion
//   faces=1      the room's faces in a strip under the words, on every node (default off)
//   porcelain=drawn   Glaze's tiles drawn with SVG gradients instead of the rendered stills
import type { Porcelain } from "./moment";
import { SCENES } from "./scenes";
import type { SceneKey } from "./scenes";

export interface LabOptions {
  readonly node: string;
  readonly scene: SceneKey;
  readonly room: string;
  readonly reduced: boolean;
  readonly faces: boolean;
  readonly porcelain: Porcelain;
}

export function parseOptions(
  params: URLSearchParams,
  ids: readonly string[],
): LabOptions {
  const node = params.get("node") ?? "1a";
  return {
    node: ids.includes(node) ? node : "1a",
    scene: SCENES.find((s) => s.key === params.get("scene"))?.key ?? "tv",
    room: params.get("room") ?? "five-quick",
    reduced: params.get("reduced") === "1",
    faces: params.get("faces") === "1",
    porcelain: params.get("porcelain") === "drawn" ? "drawn" : "render",
  };
}
