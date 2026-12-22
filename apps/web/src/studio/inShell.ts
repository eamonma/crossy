// Whether the Studio stands inside the app, beside its sidebar, or is a page of its own, as it is for
// a guest and for someone signed out. Inside, the app has the way home, the page's one <main>, the
// command menu and the phone's header.
import { createContext, useContext } from "react";

export const InShell = createContext(false);
export const useInShell = (): boolean => useContext(InShell);
/** What an outermost element is: the app has the page's <main> already. */
export const useMain = (): "main" | "div" => (useInShell() ? "div" : "main");
