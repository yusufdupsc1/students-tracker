import { useAuth, useOptionalAuth } from "../contexts/AuthContext";
import { deriveActorFromVerifiedUser, type Actor } from "../auth/policy";
import type { LocalProfile } from "../types";

export function resolveVerifiedActor(
  actor: Actor | null | undefined,
  profile: LocalProfile | null | undefined,
): Actor | null {
  return actor ?? deriveActorFromVerifiedUser(profile);
}

export function useVerifiedActor(): Actor | null {
  const { actor, profile } = useAuth();
  return resolveVerifiedActor(actor, profile);
}

export function useOptionalVerifiedActor(
  explicitActor?: Actor | null,
): Actor | null {
  const ctx = useOptionalAuth();
  if (explicitActor !== undefined) return explicitActor;
  if (!ctx) return null;
  return resolveVerifiedActor(ctx.actor, ctx.profile);
}
