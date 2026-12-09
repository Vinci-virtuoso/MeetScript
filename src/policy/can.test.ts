import { describe, expect, it } from "vitest";
import { ACTIONS, can, type Action, type GuestResource, type OwnedResource, type Resource } from "./can.js";

const owner = { id: "u1", email: "ana@example.com" };
const other = { id: "u2", email: "bo@example.com" };

type OwnedAction = Exclude<Action, "guest.read">;
const ownedActions = ACTIONS.filter((action): action is OwnedAction => action !== "guest.read");

function guestGrant(patch: Partial<GuestResource> = {}): GuestResource {
  return {
    ownerId: other.id,
    guestEmail: owner.email,
    expiresAt: Date.now() + 60_000,
    revokedAt: null,
    ...patch,
  };
}

describe.each(ownedActions)("can(%s)", (action) => {
  it("allows the owner", () => {
    expect(can(owner, action, { ownerId: owner.id })).toBe(true);
  });

  it("refuses a row another user owns", () => {
    expect(can(owner, action, { ownerId: other.id })).toBe(false);
  });

  it("refuses a missing user", () => {
    expect(can(null, action, { ownerId: owner.id })).toBe(false);
    expect(can(undefined, action, { ownerId: owner.id })).toBe(false);
  });
});

describe("can(guest.read)", () => {
  it("allows a verified guest email with an unexpired, unrevoked grant", () => {
    expect(can(owner, "guest.read", guestGrant())).toBe(true);
    expect(can({ ...owner, email: "ANA@example.com" }, "guest.read", guestGrant())).toBe(true);
  });

  it("refuses a grant issued to another user", () => {
    expect(can(owner, "guest.read", guestGrant({ guestEmail: "else@example.com" }))).toBe(false);
  });

  it("refuses an expired or revoked grant", () => {
    expect(can(owner, "guest.read", guestGrant({ expiresAt: Date.now() - 1 }))).toBe(false);
    expect(can(owner, "guest.read", guestGrant({ revokedAt: Date.now() }))).toBe(false);
  });

  it("refuses a missing user", () => {
    expect(can(null, "guest.read", guestGrant())).toBe(false);
    expect(can(undefined, "guest.read", guestGrant())).toBe(false);
  });
});

describe("can() with a missing user", () => {
  it("refuses every action in the union", () => {
    for (const action of ACTIONS) {
      const resource: OwnedResource | GuestResource = action === "guest.read" ? guestGrant() : { ownerId: owner.id };
      const answer =
        action === "guest.read"
          ? can(null, action, resource as GuestResource)
          : can(null, action as OwnedAction, resource as OwnedResource);
      expect(answer, action).toBe(false);
    }
  });
});

describe("can() with a missing resource", () => {
  it("refuses every action in the union", () => {
    const check = can as unknown as (user: typeof owner, action: Action, resource?: Resource) => boolean;
    for (const action of ACTIONS) {
      expect(check(owner, action), action).toBe(false);
    }
  });
});
