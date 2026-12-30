// What a person can change about a crew: their own invitations, which nobody else is told about, and
// the link, the name and leaving. Each row says what it does before it is pressed.
import { useState } from "react";
import type { ReactNode } from "react";
import { ExitIcon, Link2Icon, Pencil1Icon } from "@radix-ui/react-icons";
import type { Crew, CrewInvitations } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Switch } from "@/components/ui/switch";
import { NEW_CREW } from "../nav";
import { ErrorLine } from "../ui/ErrorLine";
import type { CrewsApi } from "./api";
import { sayWhyNot } from "./words";

const C = Copy.crews.settings;

const NOTE: Record<CrewInvitations, string> = {
  on: C.invitationsOn,
  muted: C.invitationsMuted,
  quiet: C.invitationsQuiet,
};

export function CrewSettings({
  crew,
  api,
  onSwitch,
  onChanged,
  onName,
  onNewLink,
  onLeave,
  hockey = null,
}: {
  crew: Crew;
  api: CrewsApi;
  /** Show the switch where it was put, before the server has answered. */
  onSwitch: (to: CrewInvitations) => void;
  onChanged: () => void;
  onName: () => void;
  onNewLink: () => void;
  onLeave: () => void;
  /** Air hockey's own rows, where there are any. */
  hockey?: ReactNode;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  /** A crew that is not made yet has nobody to invite, no link and nobody in it to leave. */
  const made = crew.crewId !== NEW_CREW;
  const was = crew.you.invitations;
  async function flip(on: boolean): Promise<void> {
    const to = on ? "on" : "muted";
    setRefused(null);
    onSwitch(to);
    const answer = await api.me(crew.crewId, { invitations: to });
    if (answer.ok) return onChanged();
    onSwitch(was);
    setRefused(sayWhyNot(answer));
  }
  return (
    <section aria-labelledby="crew-settings">
      <h2 id="crew-settings" className="text-body font-semibold">
        {C.title}
      </h2>
      {made && (
        <div className="mt-2 flex items-center gap-3 border-y border-dashed border-border-dashed py-3">
          {/* The words are the switch's label, so a thumb has the whole row. */}
          <label htmlFor="crew-switch" className="min-w-0 flex-1">
            <span
              id="crew-invitations"
              className="block text-ui font-medium text-text"
            >
              {C.invitations}
            </span>
            <span
              id="crew-invitations-note"
              className="block text-caption text-pretty text-text-muted"
            >
              {NOTE[was]}
            </span>
          </label>
          <Switch
            id="crew-switch"
            aria-labelledby="crew-invitations"
            aria-describedby="crew-invitations-note"
            checked={was === "on"}
            onCheckedChange={(on) => void flip(on)}
          />
        </div>
      )}
      {refused !== null && (
        <ErrorLine role="alert" className="mt-2">
          {refused}
        </ErrorLine>
      )}
      <div className="mt-1 flex flex-col">
        <button type="button" className="crew-item" onClick={onName}>
          <Pencil1Icon aria-hidden />
          {crew.name === null ? C.name : C.rename}
        </button>
        {made && (
          <>
            <button type="button" className="crew-item" onClick={onNewLink}>
              <Link2Icon aria-hidden />
              {C.newLink}
            </button>
            {hockey}
            <button
              type="button"
              className="crew-item"
              data-grave
              onClick={onLeave}
            >
              <ExitIcon aria-hidden />
              {C.leave}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
