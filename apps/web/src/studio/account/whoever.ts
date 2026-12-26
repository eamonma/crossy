// The ports of publishing and versions for whoever is signed in when a call is made. Nobody, or an
// account that is being deleted, is answered here and nothing is sent.
import type {
  NoAnswer,
  PublishingPort,
  SessionSource,
  VersionsPort,
} from "../contracts";

export function whoeverIsHere(
  session: Pick<SessionSource, "read">,
  portsOf: (account: string) => {
    readonly publishing: PublishingPort;
    readonly versions: VersionsPort;
  },
): { readonly publishing: PublishingPort; readonly versions: VersionsPort } {
  const as = <T>(
    call: (ports: ReturnType<typeof portsOf>) => Promise<T>,
  ): Promise<T | NoAnswer> => {
    const { account, paused } = session.read();
    return account === null || paused
      ? Promise.resolve({ status: "notSignedIn" })
      : call(portsOf(account));
  };
  return {
    publishing: {
      publish: (...of) => as(({ publishing }) => publishing.publish(...of)),
      editions: (id) => as(({ publishing }) => publishing.editions(id)),
      withdraw: (...of) => as(({ publishing }) => publishing.withdraw(...of)),
      startRoom: (id) => as(({ publishing }) => publishing.startRoom(id)),
      room: (id) => as(({ publishing }) => publishing.room(id)),
    },
    versions: {
      list: (...of) => as(({ versions }) => versions.list(...of)),
      open: (...of) => as(({ versions }) => versions.open(...of)),
      name: (...of) => as(({ versions }) => versions.name(...of)),
      rename: (...of) => as(({ versions }) => versions.rename(...of)),
      remove: (...of) => as(({ versions }) => versions.remove(...of)),
      use: (...of) => as(({ versions }) => versions.use(...of)),
    },
  };
}
