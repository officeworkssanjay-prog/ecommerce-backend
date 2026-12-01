import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";
import { env } from "../config/env";

const uniq = Date.now().toString(36);
const email = `reset-${uniq}@example.com`;
const inactiveEmail = `reset-off-${uniq}@example.com`;
const adminEmail = `reset-admin-${uniq}@example.com`;
const actingAdminEmail = `reset-actor-${uniq}@example.com`;
const unknownEmail = `reset-none-${uniq}@example.com`;
const emails = [email, inactiveEmail, adminEmail, actingAdminEmail, unknownEmail];
const MISSING = "00000000-0000-4000-8000-000000000000";
const OLD = "OldPassw0rd";

let admin: ReturnType<typeof request.agent>;
let userId: string;
let inactiveId: string;
let otherAdminId: string;
let adminId: string;

const forgot = (address: string) => request(app).post("/api/auth/forgot-password").send({ email: address });
const reset = (token: string, password: string, passwordConfirmation = password) =>
  request(app).post("/api/auth/reset-password").send({ token, password, passwordConfirmation });
const login = (password: string) => request(app).post("/api/auth/login").send({ email, password });
const me = (token: string) => request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
const link = (id = userId) => admin.post(`/api/admin/users/${id}/reset-link`);
const inbox = (address: string) => prisma.contactMessage.findMany({ where: { email: address }, orderBy: { createdAt: "asc" } });
const settle = () => new Promise((r) => setTimeout(r, 700)); // the inbox write happens after the response
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

beforeAll(async () => {
  const password = await bcrypt.hash(OLD, 10);
  const make = async (address: string, extra = {}) =>
    (await prisma.user.create({ data: { name: "Reset Test", email: address, password, ...extra } })).id;
  userId = await make(email, { phone: "+919800000000" });
  inactiveId = await make(inactiveEmail, { status: false });
  otherAdminId = await make(adminEmail, { role: "ADMIN" });
  adminId = await make(actingAdminEmail, { role: "ADMIN" });

  admin = request.agent(app);
  expect((await admin.post("/api/auth/login").send({ email: actingAdminEmail, password: OLD })).status).toBe(200);
});

beforeEach(async () => {
  await prisma.user.update({ where: { id: userId }, data: { status: true, password: await bcrypt.hash(OLD, 10) } });
});

afterAll(async () => {
  await settle();
  await prisma.contactMessage.deleteMany({ where: { email: { in: emails } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe("asking for a reset", () => {
  it("answers identically and only records requests for active accounts", async () => {
    const answers = [await forgot(email.toUpperCase()), await forgot(unknownEmail), await forgot(inactiveEmail)];
    for (const a of answers) {
      expect(a.status).toBe(200);
      expect(a.body).toEqual(answers[0].body);
    }
    await vi.waitFor(async () => expect(await inbox(email)).toHaveLength(1), { timeout: 5000 });
    await settle();
    expect(await inbox(unknownEmail)).toHaveLength(0);
    expect(await inbox(inactiveEmail)).toHaveLength(0);
    const [message] = await inbox(email);
    expect(message).toMatchObject({ subject: "Password reset request", isRead: false });
    // Staff use the details under Customers, so an inbox message never carries contact details.
    expect(message.message).not.toContain("+919800000000");
  });

  it("is not confused with, or blocked by, a forged contact message", async () => {
    await prisma.contactMessage.deleteMany({ where: { email } });
    const forged = await request(app).post("/api/storefront/contact").send({ name: "Forger", email, subject: " password RESET request", message: "Please send the link to another number" });
    expect(forged.status).toBe(200);
    expect((await inbox(email))[0].subject).toBe("Contact form: password RESET request");
    await forgot(email);
    await vi.waitFor(async () => expect(await inbox(email)).toHaveLength(2), { timeout: 5000 });
    await prisma.contactMessage.deleteMany({ where: { email, subject: { startsWith: "Contact form" } } });
  });

  it("shows admins the registered phone", async () => {
    const users = (await admin.get("/api/admin/users")).body.data as { id: string; phone: string | null }[];
    expect(users.find((u) => u.id === userId)?.phone).toBe("+919800000000");
  });

  it("does not repeat a request that is unread or under an hour old", async () => {
    const [first] = await inbox(email);
    const ages = [
      { isRead: false, createdAt: new Date(Date.now() - 5 * 3600_000), expected: 1 },
      { isRead: true, createdAt: new Date(), expected: 1 },
      { isRead: true, createdAt: new Date(Date.now() - 61 * 60_000), expected: 2 },
    ];
    for (const { expected, ...data } of ages) {
      await prisma.contactMessage.update({ where: { id: first.id }, data });
      await Promise.all([forgot(email), forgot(email), forgot(email)]);
      await settle();
      expect(await inbox(email)).toHaveLength(expected);
    }
  });

  it("validates the email", async () => {
    expect((await forgot("nope")).status).toBe(400);
  });
});

describe("creating a link", () => {
  it("is for admins only", async () => {
    expect((await request(app).post(`/api/admin/users/${userId}/reset-link`)).status).toBe(401);
    const { token } = (await login(OLD)).body;
    expect((await request(app).post(`/api/admin/users/${userId}/reset-link`).set("Authorization", `Bearer ${token}`)).status).toBe(403);
  });

  it("returns the token once, stores only its hash and expires in an hour", async () => {
    const res = await link();
    expect(res.status).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(res.body.data).sort()).toEqual(["expiresAt", "token"]);
    const { token, expiresAt } = res.body.data;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(Math.abs(new Date(expiresAt).getTime() - Date.now() - 3600_000)).toBeLessThan(30_000);
    const rows = await prisma.passwordReset.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(hash(token));
  });

  it("keeps only the newest link, even for simultaneous clicks", async () => {
    const old = (await link()).body.data.token;
    await Promise.all([link(), link(), link()]);
    expect(await prisma.passwordReset.count({ where: { userId, usedAt: null } })).toBe(1);
    expect((await reset(old, "BrandNew1")).status).toBe(400);
  });

  it("refuses deactivated users, other admins and unknown ids; allows yourself", async () => {
    expect((await link(inactiveId)).status).toBe(400);
    expect((await link(otherAdminId)).status).toBe(403);
    expect((await link(MISSING)).status).toBe(404);
    expect((await link("not-an-id")).status).toBe(400);
    expect((await link(adminId)).status).toBe(201);
  });
});

describe("using a link", () => {
  it("sets the password once and signs out every session", async () => {
    const session = (await login(OLD)).body.token;
    expect((await me(session)).status).toBe(200);

    const { token } = (await link()).body.data;
    expect((await reset(token, "weak")).status).toBe(400);
    expect((await reset(token, "BrandNew1", "Different1")).body.errors.passwordConfirmation).toBeTruthy();

    const done = await reset(token, "BrandNew1");
    expect(done.status).toBe(200);
    expect(done.headers["set-cookie"]).toBeUndefined();
    expect((await me(session)).status).toBe(401);
    expect((await login(OLD)).status).toBe(401);
    const fresh = await login("BrandNew1");
    expect(fresh.status).toBe(200);
    expect((await me(fresh.body.token)).status).toBe(200);

    expect((await reset(token, "Another1A")).status).toBe(400);
  });

  it("lets only one of several simultaneous uses win", async () => {
    const { token } = (await link()).body.data;
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).tokenVersion;
    const statuses = (await Promise.all(["First1Pass", "Second1Pass", "Third1Pass"].map((p) => reset(token, p)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 400, 400]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).tokenVersion).toBe(before + 1);
  });

  it("gives one answer for unknown, used, expired and deactivated", async () => {
    const bodies = [(await reset(randomBytes(32).toString("hex"), "BrandNew1")).body];

    const used = (await link()).body.data.token;
    await reset(used, "BrandNew1");
    bodies.push((await reset(used, "BrandNew2")).body);

    const expired = (await link()).body.data.token;
    await prisma.passwordReset.update({ where: { tokenHash: hash(expired) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    bodies.push((await reset(expired, "BrandNew3")).body);

    const off = (await link()).body.data.token;
    await prisma.user.update({ where: { id: userId }, data: { status: false } });
    bodies.push((await reset(off, "BrandNew4")).body);

    expect(bodies[0]).toMatchObject({ success: false, message: expect.stringContaining("invalid or has expired") });
    for (const b of bodies) expect(b).toEqual(bodies[0]);
  });
});

describe("sessions", () => {
  const sign = (v?: number) => jwt.sign({ id: userId, email, role: "USER", ...(v !== undefined && { v }) }, env.JWT_SECRET, { expiresIn: "1h" });

  it("keeps accepting sessions from before versions existed until the password changes", async () => {
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: 0 } });
    expect((await me(sign())).status).toBe(200);
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: 1 } });
    expect((await me(sign())).status).toBe(401);
    expect((await me(sign(1))).status).toBe(200);
    expect((await me(sign(2))).status).toBe(401);
  });

  it("changing the password keeps this device signed in, ends the others and kills open reset links", async () => {
    const here = request.agent(app);
    const other = request.agent(app);
    for (const a of [here, other]) expect((await a.post("/api/auth/login").send({ email, password: OLD })).status).toBe(200);
    const { token } = (await link()).body.data;

    const res = await here.post("/api/user/change-password").send({ currentPassword: OLD, newPassword: "Changed1Pass" });
    expect(res.status).toBe(200);
    expect((await here.get("/api/auth/me")).status).toBe(200);
    expect((await other.get("/api/auth/me")).status).toBe(401);
    expect((await me(res.body.token)).status).toBe(200);
    expect((await reset(token, "BrandNew1")).status).toBe(400);
    expect((await login("Changed1Pass")).status).toBe(200);
  });
});
