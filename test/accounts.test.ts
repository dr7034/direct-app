import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { createLocalDb, type Database } from "../src/lib/db";
import { seedDemo } from "../src/lib/db/seed";
import {
  accountActor,
  accountSnapshot,
  createLocalAccount,
  ensureAccount,
  registerRole,
  saveAccount,
  saveRegistration,
  selectAccountRole,
  type Identity,
} from "../src/lib/domain/accounts";
import { executeCommand, getSnapshot } from "../src/lib/domain/service";
import { providerSnapshot } from "../src/lib/domain/providers";
import { CASE_ID } from "../src/lib/domain/types";
import * as t from "../src/lib/db/schema";
const clients: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
});
async function setup() {
  const { db, client } = await createLocalDb();
  clients.push(client);
  await seedDemo(db);
  return db;
}
async function identity(
  db: Database,
  name = "Taylor Sample",
): Promise<Identity> {
  const a = await createLocalAccount(db, {
    name,
    email: `${randomUUID()}@example.invalid`,
    phone: "",
  });
  return { id: a.id, name: a.name, email: a.email, kind: "local" };
}
const buyer = {
  locations: "Edinburgh and Leith",
  bedrooms: 2,
  movingWhen: "Within 3 months",
  maxBudget: 35000000,
  chain: "No chain",
  funding: "Mortgage",
};
const seller = {
  address: "12 Fictional Lane",
  postcode: "eh1 1aa",
  propertyType: "Flat",
  relationship: "Sole owner",
  sellingWhen: "Within 6 months",
  notes: "Local test property only.",
};
const provider = {
  name: "Fictional Property Studio",
  description: "Photography and floorplans for sample workflow tests.",
  coverage: "Edinburgh",
  contactEmail: "studio@example.invalid",
};
async function add(
  db: Database,
  i: Identity,
  role: string,
  details: Record<string, unknown>,
  local = true,
) {
  return registerRole(
    db,
    i,
    {
      role,
      details,
      confirmed: true,
      version: (await accountSnapshot(db, i)).account.version,
    },
    local,
  );
}
test("One account can register all three profiles; buyer and provider identities and records remain separate", async () => {
  const db = await setup(),
    i = await identity(db);
  await add(db, i, "buyer", buyer);
  const b = await accountActor(db, i);
  assert.equal(b?.role, "buyer");
  assert.equal((await getSnapshot(db, b)).profile?.maxBudget, 35000000);
  assert.equal((await getSnapshot(db, b)).profile?.shared, false);
  assert.equal((await getSnapshot(db, b)).offers.length, 0);
  await add(db, i, "provider", provider);
  const p = await accountActor(db, i);
  assert.equal(p?.role, "provider");
  assert.notEqual(b?.id, p?.id);
  const work = await providerSnapshot(db, p!);
  assert.equal(work.provider.status, "draft");
  assert.equal(work.jobs.length, 0);
  assert.equal(work.quotes.length, 0);
  assert.doesNotMatch(
    JSON.stringify(work),
    /maxBudget|spendCap|minCounter|35000000/,
  );
  await add(db, i, "seller", seller);
  assert.equal(await accountActor(db, i), null);
  const s = await accountSnapshot(db, i);
  assert.equal(s.roles.length, 3);
  assert.equal(
    s.roles.find((r) => r.role === "seller")?.status,
    "ownership_review",
  );
  assert.equal(
    s.roles.find((r) => r.role === "seller")?.details.postcode,
    "EH1 1AA",
  );
  assert.equal(
    (await selectAccountRole(db, i, "buyer")).href,
    "/workspace/overview",
  );
  assert.equal((await accountActor(db, i))?.id, b?.id);
  assert.equal((await selectAccountRole(db, i, "provider")).href, "/provider");
  assert.equal((await accountActor(db, i))?.id, p?.id);
});
test("Registration cannot claim an existing sale, assign staff roles or activate another account’s profile", async () => {
  const db = await setup(),
    i = await identity(db);
  await add(db, i, "seller", seller);
  const member = await db
    .select()
    .from(t.memberships)
    .where(eq(t.memberships.userId, i.id));
  assert.equal(member.length, 0);
  await assert.rejects(
    executeCommand(
      db,
      { id: i.id, name: i.name, role: "seller", initials: "TS" },
      {
        type: "authorise_quote",
        payload: { id: "quote-1" },
        idempotencyKey: randomUUID(),
      },
    ),
    /do not have access/,
  );
  await assert.rejects(add(db, i, "operations", {}));
  await assert.rejects(add(db, i, "solicitor", {}));
  await assert.rejects(
    selectAccountRole(db, i, "buyer"),
    /Complete this profile/,
  );
  const other = await identity(db, "Other Sample");
  await add(db, other, "buyer", buyer);
  assert.equal((await accountSnapshot(db, i)).buyer, null);
  const foreign = (await accountSnapshot(db, other)).roles[0];
  await assert.rejects(
    saveRegistration(db, i, {
      accountId: other.id,
      role: "buyer",
      version: foreign.version,
      details: {
        locations: "Glasgow",
        bedrooms: 1,
        movingWhen: "Just exploring",
      },
    }),
    /profile changed/,
  );
  assert.equal(
    (await accountSnapshot(db, other)).roles[0].details.locations,
    "Edinburgh and Leith",
  );
});
test("Role registration is atomic and rejects duplicate or stale submissions without extra memberships", async () => {
  const db = await setup(),
    i = await identity(db);
  const input = { role: "buyer", details: buyer, confirmed: true, version: 1 };
  await registerRole(db, i, input, true);
  await assert.rejects(registerRole(db, i, input, true), /profile changed/);
  await assert.rejects(add(db, i, "buyer", buyer), /already exists/);
  const s = await accountSnapshot(db, i);
  assert.equal(s.roles.length, 1);
  await assert.rejects(
    add(db, i, "provider", { ...provider, contactEmail: "invalid" }),
  );
  assert.equal((await accountSnapshot(db, i)).roles.length, 1);
  assert.equal(
    (await db.select().from(t.providers).where(eq(t.providers.userId, i.id)))
      .length,
    0,
  );
});
test("Updating contact and role details is scoped and versioned without changing email or verified status", async () => {
  const db = await setup(),
    i = await identity(db);
  await add(db, i, "buyer", buyer);
  const s = await accountSnapshot(db, i);
  await saveAccount(db, i, {
    version: s.account.version,
    name: "Taylor Updated",
    phone: "07123 456789",
    email: "hijack@example.invalid",
    activeRole: "operations",
  });
  assert.equal((await accountSnapshot(db, i)).account.email, i.email);
  assert.equal((await accountActor(db, i))?.name, "Taylor Updated");
  await assert.rejects(
    saveAccount(db, i, {
      version: s.account.version,
      name: "Stale Name",
      phone: "",
    }),
    /profile changed/,
  );
  await saveRegistration(db, i, {
    role: "buyer",
    version: 1,
    details: {
      locations: "Glasgow",
      bedrooms: 3,
      movingWhen: "Within 6 months",
      status: "verified",
    },
  });
  const current = await accountSnapshot(db, i);
  assert.equal(current.roles[0].details.locations, "Glasgow");
  assert.equal(current.roles[0].status, "active");
  assert.equal(current.buyer?.readiness, "Not yet verified");
  await assert.rejects(
    saveRegistration(db, i, {
      role: "buyer",
      version: 1,
      details: {
        locations: "Dundee",
        bedrooms: 2,
        movingWhen: "Within 6 months",
      },
    }),
    /profile changed/,
  );
});
test("Remote registration records profiles without granting sample case memberships or accepting client-supplied approval", async () => {
  const db = await setup();
  const i: Identity = {
    id: `neon-${randomUUID()}`,
    name: "Remote User",
    email: `${randomUUID()}@example.invalid`,
    kind: "neon",
  };
  await ensureAccount(db, i);
  await add(db, i, "buyer", buyer, false);
  assert.equal(await accountActor(db, i), null);
  await add(
    db,
    i,
    "provider",
    { ...provider, status: "approved", actorId: "operations", local: true },
    false,
  );
  const s = await accountSnapshot(db, i);
  assert.ok(s.roles.every((r) => r.status === "awaiting_case"));
  assert.equal(s.provider?.status, "draft");
  assert.equal((await selectAccountRole(db, i, "provider")).href, "/profile");
  for (const r of s.roles)
    assert.equal(
      (
        await db
          .select()
          .from(t.memberships)
          .where(eq(t.memberships.userId, r.actorId!))
      ).length,
      0,
    );
});
test("Neon onboarding preserves an existing independently assigned membership without granting one from email", async () => {
  const db = await setup();
  const i: Identity = {
    id: `neon-${randomUUID()}`,
    name: "Verified Sample Owner",
    email: `${randomUUID()}@example.invalid`,
    kind: "neon",
  };
  await ensureAccount(db, i);
  await db
    .insert(t.actors)
    .values({ id: i.id, accountId: i.id, role: "seller" });
  await db
    .insert(t.memberships)
    .values({ caseId: CASE_ID, userId: i.id, role: "seller", name: i.name });
  const s = await accountSnapshot(db, i);
  assert.equal(s.actor?.role, "seller");
  assert.equal(s.roles[0].status, "active");
  assert.equal(s.roles[0].actorId, i.id);
  const attacker: Identity = { ...i, id: randomUUID() };
  await assert.rejects(ensureAccount(db, attacker), /already linked/);
  assert.equal(await accountActor(db, attacker), null);
});
test("Local email uniqueness is case-insensitive and reseeding preserves registered roles and edited contacts", async () => {
  const db = await setup();
  await createLocalAccount(db, {
    name: "Email Test",
    email: "UPPER@example.invalid",
  });
  await assert.rejects(
    createLocalAccount(db, {
      name: "Email Test Again",
      email: "upper@example.invalid",
    }),
    /already uses that email/,
  );
  const i: Identity = {
    id: "buyer",
    name: "Sam Taylor",
    email: "buyer@sample.direct.invalid",
    kind: "sample",
  };
  await add(db, i, "provider", provider);
  const before = await accountSnapshot(db, i);
  await saveAccount(db, i, {
    version: before.account.version,
    name: "Sam Profile Test",
    phone: "",
  });
  await seedDemo(db);
  const after = await accountSnapshot(db, i);
  assert.equal(after.account.name, "Sam Profile Test");
  assert.equal(after.account.activeRole, "provider");
  assert.equal(after.roles.length, 2);
  assert.equal(after.provider?.id, before.provider?.id);
});
