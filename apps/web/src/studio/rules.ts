// The document's rules the app runs on. Everything in the Studio takes them from here, so the
// stand-in is replaced by the document's own package in this one line.
import type { DocumentRules } from "./contracts";
import { fakeRules } from "./contracts/fakes/rules";

export const rules: DocumentRules = fakeRules;
