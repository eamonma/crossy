// Whether the Studio stands inside the app, beside its sidebar, as it does wherever a person meets it,
// or is a page of its own, as in tests and labs. Inside, the app has the way home, the page's one
// <main>, the command menu and the phone's header.
import { createContext, useContext } from "react";

export const InShell = createContext(false);
export const useInShell = (): boolean => useContext(InShell);
/** What an outermost element is: the app has the page's <main> already. */
export const useMain = (): "main" | "div" => (useInShell() ? "div" : "main");
