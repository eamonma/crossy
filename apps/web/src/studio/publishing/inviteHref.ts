import { buildShareUrl } from "../../domain/invite";
import type { Room } from "../contracts";

/** The link a room's own share button gives. */
export const inviteHref = ({ code }: Room): string => buildShareUrl({ code })!;
