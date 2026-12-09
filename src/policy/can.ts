// Authorization: can(user, action, resource). Called at the route boundary after requireUser(); the
// repository layer filters by owner_id underneath so a wrong answer here still cannot reach another
// owner's rows. Every policy is a pure function of the actor and the loaded row, with no I/O.
import type { User } from "../db/users.js";

export const ACTIONS = [
  "agent.read",
  "agent.write",
  "workspace.read",
  "workspace.write",
  "meeting.read",
  "meeting.write",
  "meeting.delete",
  "action.write",
  "chat.ask",
  "inbox.write",
  "schedule.write",
  "delivery.read",
  "delivery.write",
  "guest.read",
] as const;

export type Action = (typeof ACTIONS)[number];

export interface OwnedResource {
  ownerId: string;
}

/** A meeting_guest_grants row: the verified guest email, the expiry and the revocation stamp. */
export interface GuestResource extends OwnedResource {
  guestEmail: string;
  expiresAt: number;
  revokedAt?: number | null;
}

export type Resource = OwnedResource | GuestResource;

type Actor = Pick<User, "id" | "email"> | null | undefined;

export function can(user: Actor, action: "guest.read", resource: GuestResource): boolean;
export function can(user: Actor, action: Exclude<Action, "guest.read">, resource: OwnedResource): boolean;
export function can(user: Actor, action: Action, resource?: Resource): boolean {
  if (!user || !resource) return false;
  if (action === "guest.read") {
    if (!("guestEmail" in resource)) return false;
    if (resource.revokedAt !== null && resource.revokedAt !== undefined) return false;
    if (resource.expiresAt <= Date.now()) return false;
    return resource.guestEmail.trim().toLowerCase() === user.email.trim().toLowerCase();
  }
  return resource.ownerId === user.id;
}
