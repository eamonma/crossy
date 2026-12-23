// Crews in the sidebar, over the rooms: the six played most recently, each with its small mark and what
// is worth knowing at a glance, then All crews. An account in none has nothing here; home says how to
// make one.
import { SpeakerOffIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { CapsLabel, Divider } from "../ui/primitives";
import { onTable } from "./chairs";
import { CrewGlyph } from "./CrewGlyph";
import { CREWS_SHOWN, useCrewsDesk } from "./desk";
import { crewName } from "./words";

const C = Copy.crews;

export function SidebarCrews({
  activeCrewId,
  allActive,
  onOpen,
  onAll,
}: {
  /** The crew whose page is open. */
  activeCrewId: string | null;
  allActive: boolean;
  onOpen: (crewId: string) => void;
  onAll: () => void;
}) {
  const desk = useCrewsDesk();
  if (desk === null || desk.crews.phase !== "ready") return null;
  const crews = desk.crews.data;
  if (crews.length === 0) return null;
  // The one that is open is always in the list, however long ago it was played.
  const shown = crews.filter(
    (crew, i) => i < CREWS_SHOWN || crew.crewId === activeCrewId,
  );
  return (
    <>
      <section aria-label={C.title}>
        <div className="px-2 py-1.5">
          <CapsLabel className="text-text-subtle">{C.title}</CapsLabel>
        </div>
        <SidebarMenu>
          {shown.map((crew) => {
            const active = crew.crewId === activeCrewId;
            const name = crewName(crew, desk.you);
            return (
              <SidebarMenuItem key={crew.crewId}>
                <SidebarMenuButton
                  onClick={() => onOpen(crew.crewId)}
                  isActive={active}
                  aria-current={active ? "page" : undefined}
                  title={name}
                  variant="muted"
                >
                  <CrewGlyph people={crew.people} you={desk.you} />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {onTable(crew) !== null ? (
                    <span className="shrink-0 text-caption font-medium text-text">
                      {C.sidebar.on}
                    </span>
                  ) : (
                    crew.you.invitations !== "on" && (
                      <SpeakerOffIcon
                        aria-label={
                          crew.you.invitations === "muted"
                            ? C.card.muted
                            : C.card.quiet
                        }
                        className="size-3.5 shrink-0 text-text-subtle"
                      />
                    )
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
          {crews.length > CREWS_SHOWN && (
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={onAll}
                isActive={allActive}
                aria-current={allActive ? "page" : undefined}
                variant="muted"
              >
                <span>{C.all}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </section>
      <Divider className="my-2" />
    </>
  );
}
