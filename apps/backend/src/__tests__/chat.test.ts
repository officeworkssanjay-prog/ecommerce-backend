import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";
import { ChatController } from "../controllers/chat.controller";

const uniq = Date.now().toString(36);
const userIds: string[] = [];
const agents = {
  admin: request.agent(app),
  admin2: request.agent(app),
  buyerA: request.agent(app),
  buyerB: request.agent(app),
};
type Who = keyof typeof agents;
let adminId: string;
let admin2Id: string;
let aId: string;
let bId: string;

type Row = { partner: { id: string; status?: boolean; email?: string }; lastMessage: { message: string }; unseenCount: number };
const send = (from: Who, receiverId: string, message: string) => agents[from].post("/api/chat/send").send({ receiverId, message });
const texts = async (as: Who, partnerId: string): Promise<string[]> =>
  (await agents[as].get(`/api/chat/messages/${partnerId}`)).body.data.map((m: { message: string }) => m.message);
const conversation = async (as: Who, partnerId: string): Promise<Row | undefined> =>
  (await agents[as].get("/api/chat/conversations")).body.data.find((c: Row) => c.partner.id === partnerId);
const totalUnread = async (): Promise<number> => (await agents.admin.get("/api/chat/unread-count")).body.data.unread;

async function createUser(name: string, role: "USER" | "ADMIN") {
  const user = await prisma.user.create({
    data: { name, role, email: `${name.toLowerCase().replace(" ", "-")}-${uniq}@example.com`, password: await bcrypt.hash("Passw0rd1", 4) },
  });
  userIds.push(user.id);
  return user;
}

async function login(who: Who, email: string, password = "Passw0rd1") {
  const res = await agents[who].post("/api/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.user.id as string;
}

beforeAll(async () => {
  const a = await createUser("Chat A", "USER");
  const b = await createUser("Chat B", "USER");
  const second = await createUser("Chat Admin", "ADMIN");
  [aId, bId, admin2Id] = [a.id, b.id, second.id];

  adminId = await login("admin", "admin@sawariyajewels.com", "admin123");
  await login("admin2", second.email);
  await login("buyerA", a.email);
  await login("buyerB", b.email);
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // cascades their chats
  await prisma.$disconnect();
});

describe("shared support inbox", () => {
  it("shows a customer's thread to every admin and shares the unread state", async () => {
    const before = await totalUnread();
    expect((await send("buyerA", adminId, "Question one")).status).toBe(201);
    expect((await send("buyerA", admin2Id, "Question two")).status).toBe(201);

    expect(await totalUnread()).toBe(before + 2);
    for (const who of ["admin", "admin2"] as const) {
      expect(await conversation(who, aId)).toMatchObject({ unseenCount: 2, lastMessage: { message: "Question two" }, partner: { status: true } });
    }

    expect(await texts("admin2", aId)).toEqual(["Question one", "Question two"]);
    expect((await conversation("admin", aId))!.unseenCount).toBe(0);
    expect(await totalUnread()).toBe(before);
  });

  it("delivers replies from any admin to the customer and marks them seen", async () => {
    await send("admin", aId, "Reply from admin one");
    await send("admin2", aId, "Reply from admin two");
    const mine = (await agents.buyerA.get("/api/chat/conversations")).body.data;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ unseenCount: 2, partner: { role: "ADMIN" }, lastMessage: { message: "Reply from admin two" } });
    expect(mine[0].partner).not.toHaveProperty("email");

    // An admin reading the thread does not mark the admins' replies as seen by the customer.
    await texts("admin", aId);
    expect(await prisma.chat.count({ where: { receiverId: aId, seen: false } })).toBe(2);

    expect(await texts("buyerA", adminId)).toEqual(["Question one", "Question two", "Reply from admin one", "Reply from admin two"]);
    expect(await prisma.chat.count({ where: { receiverId: aId, seen: false } })).toBe(0);
  });

  it("does not let a customer's own read clear the support unread count", async () => {
    await send("buyerB", adminId, "Waiting for help");
    await texts("buyerB", adminId);
    expect((await conversation("admin", bId))!.unseenCount).toBe(1);
  });
});

describe("privacy and validation", () => {
  it("keeps buyers out of each other's conversations", async () => {
    expect((await agents.buyerB.get(`/api/chat/messages/${aId}`)).status).toBe(403);
    expect((await send("buyerB", aId, "hi")).status).toBe(403);
    expect(await texts("buyerB", adminId)).toEqual(["Waiting for help"]);
    expect((await agents.buyerB.get("/api/chat/conversations")).body.data).toHaveLength(1);
  });

  it("protects the unread count and rejects bad recipients", async () => {
    expect((await request(app).get("/api/chat/unread-count")).status).toBe(401);
    expect((await agents.buyerA.get("/api/chat/unread-count")).status).toBe(403);
    expect((await agents.admin.get("/api/chat/messages/nope")).status).toBe(400);
    expect((await agents.admin.get("/api/chat/messages/00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await send("admin", admin2Id, "hi")).status).toBe(400);
    expect((await send("admin", adminId, "hi")).status).toBe(400);
    expect((await send("admin", aId, "   ")).status).toBe(400);
  });
});

describe("long threads", () => {
  it("returns the newest 500 in reading order and counts every unread message", async () => {
    const start = Date.now();
    await prisma.chat.createMany({
      data: Array.from({ length: 600 }, (_, i) => ({ senderId: aId, receiverId: adminId, message: `bulk ${i}`, createdAt: new Date(start + i) })),
    });
    expect((await conversation("admin", aId))!.unseenCount).toBe(600);
    expect((await conversation("admin", bId))!.unseenCount).toBe(1); // not pushed out by the busy thread

    // Called directly: supertest resets connections on responses this large (about 170 KB) on some Windows machines.
    let list: string[] = [];
    const res = { json: (body: { data: { message: string }[] }) => (list = body.data.map((m) => m.message)) };
    await ChatController.getMessages(
      { user: { id: adminId, role: "ADMIN" }, params: { receiverId: aId } } as unknown as Request,
      res as unknown as Response
    );
    expect(list).toHaveLength(500);
    expect(list[0]).toBe("bulk 100");
    expect(list[499]).toBe("bulk 599");
    expect((await conversation("admin", aId))!.unseenCount).toBe(0);
  });
});

describe("deactivated accounts", () => {
  it("keeps a deactivated customer's history readable but refuses replies", async () => {
    await prisma.user.update({ where: { id: bId }, data: { status: false } });
    expect((await conversation("admin", bId))!.partner.status).toBe(false);
    const thread = await agents.admin.get(`/api/chat/messages/${bId}`);
    expect(thread.status).toBe(200);
    expect(thread.body.data).toHaveLength(1);
    expect(thread.body.partner).toMatchObject({ id: bId, status: false });
    expect((await send("admin", bId, "hello?")).status).toBe(409);
    expect((await agents.buyerB.get(`/api/chat/messages/${adminId}`)).status).toBe(401);
  });

  it("still lets a customer read and write when that admin was deactivated", async () => {
    await prisma.user.update({ where: { id: admin2Id }, data: { status: false } });
    await prisma.chat.deleteMany({ where: { message: { startsWith: "bulk " }, senderId: aId } }); // keep the response small
    expect((await agents.buyerA.get(`/api/chat/messages/${admin2Id}`)).status).toBe(200);
    expect((await send("buyerA", admin2Id, "Anyone there?")).status).toBe(201);
    expect((await conversation("admin", aId))!.unseenCount).toBe(1);
  });
});
