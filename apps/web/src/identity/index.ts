// The Identity port barrel. The app imports the port and the factory from here; only files
// inside src/identity import supabase-js (dependency-cruiser enforces it).
export type {
  AccountProvider,
  Identity,
  IdentitySession,
  EmailOtpReason,
  EmailOtpResult,
  EmailOtpSendResult,
  GuestSignInOptions,
  GuestSignInResult,
  SessionChangeCause,
  SignInProvider,
  UserProfile,
  SetDisplayNameReason,
  SetDisplayNameResult,
  SetReactionSetReason,
  SetReactionSetResult,
} from "./types";
export { createIdentity, shouldUseSupabase } from "./createIdentity";
export { createMockIdentity } from "./mockAdapter";
export { deletingAccounts } from "./deletingAccount";
export type { DeletingAccounts } from "./deletingAccount";
