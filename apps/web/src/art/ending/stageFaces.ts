// The faces that letters are cut out of a magazine in, and that no other page of a room needs. Loaded with the first
// show that has any, which is after the solve (INV-6).
import "@fontsource/anton/latin-400.css";
import "@fontsource/bowlby-one/latin-400.css";
import "@fontsource/newsreader/latin-500-italic.css";

/** A canvas asks for no face by itself. One that does not come leaves the next in its list. */
export const bring = (faces: readonly string[]): Promise<unknown> =>
  Promise.allSettled(faces.map((face) => document.fonts.load(face)));
