// Route boundary authorization: the repository loads the row with the caller's user id first, then
// can() decides the action. A row another user owns answers 404 so its id is never confirmed.
import type { User } from "../db/users.js";
import { can, type Action, type GuestResource, type OwnedResource, type Resource } from "../policy/can.js";
import { ApiError } from "./http.js";

const NOT_FOUND: Record<Action, string> = {
  "agent.read": "There is no agent for this account.",
  "agent.write": "There is no agent to update.",
  "workspace.read": "There is no workspace with this id.",
  "workspace.write": "There is no workspace with this id.",
  "meeting.read": "There is no meeting with this id.",
  "meeting.write": "There is no meeting with this id.",
  "meeting.delete": "There is no meeting with this id.",
  "action.write": "There is no action with this id.",
  "chat.ask": "There is no conversation with this id.",
  "inbox.write": "There is no invitation with this id.",
  "schedule.write": "There is no occurrence with this id.",
  "delivery.read": "There is no delivery setting for this account.",
  "delivery.write": "There is no delivery setting for this account.",
  "guest.read": "There is no meeting with this id.",
};

export function requireCan(user: User | null | undefined, action: Action, resource: Resource): void {
  const allowed =
    action === "guest.read"
      ? can(user, action, resource as GuestResource)
      : can(user, action, resource as OwnedResource);
  if (!allowed) throw new ApiError(404, "not_found", NOT_FOUND[action]);
}
