// The way to sign in from an open puzzle, beside whatever line says that signing in is needed. The one
// button for every such line, so they all lead to the same place and back to the puzzle.
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import type { PuzzleOnline } from "./contracts";

export const SignInButton = ({
  online,
  size,
}: {
  online: PuzzleOnline;
  size: "default" | "lg";
}) => (
  <Button variant="secondary" size={size} onClick={online.signIn}>
    {Copy.studioPublish.cannot.signIn}
  </Button>
);
