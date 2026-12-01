import { Request, Response } from "express";
import { Prisma, prisma } from "@ecommerce/database";
import { AppError } from "../utils/errors";

const partnerSelect = { id: true, name: true, avatar: true, role: true } as const;
/** Admins also see who they are talking to and whether the account still works. */
const customerSelect = { ...partnerSelect, email: true, status: true } as const;
const senderSelect = { id: true, name: true, avatar: true } as const;
const lastMessageSelect = { id: true, message: true, senderId: true, seen: true, createdAt: true } as const;

/** Newest messages returned for one thread. */
const THREAD_LIMIT = 500;
/** Most recent conversations listed; older ones are still listed while they have unread messages. */
const CONVERSATION_LIMIT = 200;

/**
 * Chat is support messaging. All admins share one inbox: a customer's thread is every message between
 * that customer and any admin. Buyers can never read or message each other.
 */
const threadOf = (customerId: string): Prisma.ChatWhereInput => ({
  OR: [
    { senderId: customerId, receiver: { role: "ADMIN" } },
    { receiverId: customerId, sender: { role: "ADMIN" } },
  ],
});

/** Customer messages no admin has opened yet: from everyone, or from one customer. */
const unseenBySupport = (customerId?: string): Prisma.ChatWhereInput => ({
  seen: false,
  receiver: { role: "ADMIN" },
  ...(customerId ? { senderId: customerId } : { sender: { role: "USER" } }),
});

const unseenByCustomer = (customerId: string): Prisma.ChatWhereInput => ({
  seen: false,
  receiverId: customerId,
  sender: { role: "ADMIN" },
});

/** The other side of a conversation. Deactivated accounts are included so their history stays readable. */
async function findPartner(currentUser: NonNullable<Request["user"]>, partnerId: string) {
  if (partnerId === currentUser.id) throw AppError.badRequest("You cannot message yourself");
  const partner = await prisma.user.findUnique({ where: { id: partnerId }, select: customerSelect });
  if (!partner) throw AppError.notFound("Recipient not found");
  if (currentUser.role === "ADMIN") {
    if (partner.role !== "USER") throw AppError.badRequest("You can only message customers");
  } else if (partner.role !== "ADMIN") {
    throw AppError.forbidden("You can only message the store support team");
  }
  return partner;
}

const findSupportAgent = () =>
  prisma.user.findFirst({ where: { role: "ADMIN", status: true }, orderBy: { createdAt: "asc" }, select: partnerSelect });

interface ConversationRow {
  customerId: string;
  id: string;
  message: string;
  senderId: string;
  seen: boolean;
  createdAt: Date;
  unseenCount: number;
}

/** One row per customer (latest message + unread count), worked out by the database. */
async function supportConversations() {
  const rows = await prisma.$queryRaw<ConversationRow[]>`
    WITH thread AS NOT MATERIALIZED (
      SELECT c."id", c."createdAt",
             CASE WHEN s."role" = 'USER' THEN c."senderId" ELSE c."receiverId" END AS "customerId",
             (s."role" = 'USER' AND NOT c."seen") AS "unseen"
      FROM "Chat" c
      JOIN "User" s ON s."id" = c."senderId"
      JOIN "User" r ON r."id" = c."receiverId"
      WHERE (s."role" = 'USER' AND r."role" = 'ADMIN') OR (s."role" = 'ADMIN' AND r."role" = 'USER')
    ),
    latest AS (
      SELECT DISTINCT ON ("customerId") "customerId", "id", "createdAt"
      FROM thread
      ORDER BY "customerId", "createdAt" DESC, "id" DESC
    ),
    unread AS (
      SELECT "customerId", COUNT(*)::int AS "unseenCount" FROM thread WHERE "unseen" GROUP BY "customerId"
    ),
    ranked AS (
      SELECT latest.*, COALESCE(unread."unseenCount", 0) AS "unseenCount",
             ROW_NUMBER() OVER (ORDER BY latest."createdAt" DESC, latest."id" DESC) AS "rank"
      FROM latest LEFT JOIN unread USING ("customerId")
    )
    SELECT ranked."customerId", c."id", c."message", c."senderId", c."seen", c."createdAt", ranked."unseenCount"
    FROM ranked JOIN "Chat" c ON c."id" = ranked."id"
    WHERE "rank" <= ${CONVERSATION_LIMIT} OR "unseenCount" > 0
    ORDER BY "rank"
  `;

  const customers = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.customerId) } }, select: customerSelect });
  const byId = new Map(customers.map((c) => [c.id, c]));
  return rows.flatMap(({ customerId, unseenCount, ...lastMessage }) => {
    const partner = byId.get(customerId);
    return partner ? [{ partner, lastMessage, unseenCount }] : []; // account deleted between the two queries
  });
}

/** A buyer has a single conversation: the store. */
async function buyerConversations(customerId: string) {
  const latest = await prisma.chat.findFirst({
    where: threadOf(customerId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { ...lastMessageSelect, sender: { select: partnerSelect }, receiver: { select: partnerSelect } },
  });
  if (!latest) return [];
  const { sender, receiver, ...lastMessage } = latest;
  const [agent, unseenCount] = await Promise.all([findSupportAgent(), prisma.chat.count({ where: unseenByCustomer(customerId) })]);
  return [{ partner: agent ?? (sender.id === customerId ? receiver : sender), lastMessage, unseenCount }];
}

export class ChatController {
  /** The store admin a buyer should message (the earliest active admin account). */
  static async getSupportAgent(_req: Request, res: Response) {
    const admin = await findSupportAgent();
    if (!admin) throw AppError.notFound("Support is not available right now");
    return res.json({ success: true, data: admin });
  }

  static async getConversations(req: Request, res: Response) {
    const data = req.user!.role === "ADMIN" ? await supportConversations() : await buyerConversations(req.user!.id);
    return res.json({ success: true, data });
  }

  /** Admin only: total for the sidebar badge. */
  static async getUnreadCount(_req: Request, res: Response) {
    const unread = await prisma.chat.count({ where: unseenBySupport() });
    return res.json({ success: true, data: { unread } });
  }

  static async getMessages(req: Request, res: Response) {
    const currentUser = req.user!;
    const asAdmin = currentUser.role === "ADMIN";
    const partner = await findPartner(currentUser, req.params.receiverId);
    const customerId = asAdmin ? partner.id : currentUser.id;

    await prisma.chat.updateMany({
      where: asAdmin ? unseenBySupport(customerId) : unseenByCustomer(customerId),
      data: { seen: true },
    });

    // Newest first so the limit drops the oldest, then flipped back into reading order.
    const messages = await prisma.chat.findMany({
      where: threadOf(customerId),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: THREAD_LIMIT,
      include: { sender: { select: senderSelect } },
    });

    return res.json({ success: true, data: messages.reverse(), ...(asAdmin && { partner }) });
  }

  static async sendMessage(req: Request, res: Response) {
    const { receiverId, message } = req.body as { receiverId: string; message: string };
    const partner = await findPartner(req.user!, receiverId);
    // A buyer's message still reaches the shared inbox if that one admin account was deactivated meanwhile.
    if (partner.role === "USER" && !partner.status) {
      throw AppError.conflict("This customer's account is deactivated, so they cannot receive messages");
    }

    const chat = await prisma.chat.create({
      data: { senderId: req.user!.id, receiverId, message, seen: false },
      include: { sender: { select: senderSelect }, receiver: { select: senderSelect } },
    });

    return res.status(201).json({ success: true, message: "Message sent", data: chat });
  }
}
