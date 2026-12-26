import { useId, useState } from "react";
import { Link2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteCodeIn, looksLikeLink } from "../domain/invite";
import { authedFetch, type Bearer } from "../net/authedFetch";

export function RoomJoin({
  apiBase,
  bearer,
  onOpen,
}: {
  apiBase: string;
  bearer: Bearer;
  onOpen: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const field = useId();
  async function join(value: string) {
    const code = inviteCodeIn(value);
    if (code === null) {
      setError(Copy.join.error.invalidCode);
      return;
    }
    setPending(true);
    setError("");
    try {
      const res = await authedFetch(bearer, apiBase + "/games/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        setError(
          res.status === 403
            ? Copy.common.removedByHost
            : res.status === 404 || res.status === 400
              ? looksLikeLink(value)
                ? Copy.join.error.notFound
                : Copy.join.error.invalidCode
              : res.status === 429
                ? Copy.arrival.email.error.rateLimited
                : Copy.common.errors.unknown,
        );
        return;
      }
      const { gameId } = (await res.json()) as { gameId: string };
      onOpen(gameId);
    } catch {
      setError(Copy.common.errors.network);
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog onOpenChange={() => setError("")}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="lg">
          <Link2Icon />
          {Copy.rooms.joinCode}
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-w-sm">
        <DialogTitle>{Copy.rooms.joinCode}</DialogTitle>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void join(String(new FormData(e.currentTarget).get("code")));
          }}
        >
          <Label htmlFor={field}>{Copy.join.field}</Label>
          <Input
            id={field}
            name="code"
            required
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
          {error && (
            <p role="alert" className="text-ui">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={pending}>
            {Copy.join.submit}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
