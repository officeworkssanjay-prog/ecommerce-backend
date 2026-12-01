import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { prisma, Prisma } from "@ecommerce/database";
import { AuthUserSession } from "@ecommerce/shared-types";
import { AppError } from "../utils/errors";

const RESET_REQUEST_SUBJECT = "Password reset request";

/** Public contact messages must not pass for a reset request, or block a real one (see the duplicate check below). */
export const publicSubject = (subject?: string | null) => (subject && /pass\s*word|reset/i.test(subject) ? `Contact form: ${subject}` : subject || null);

const HOUR_MS = 60 * 60 * 1000;
const LINK_LIFETIME_MS = HOUR_MS;
// One message for expired, used, unknown and deactivated, so a guess learns nothing.
const BAD_LINK = "This reset link is invalid or has expired. Please request a new one.";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Makes concurrent requests about one account run one after another. Always taken before touching its reset rows. */
async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

/** Puts a request in the admin inbox, unless one is still unread or was made in the last hour. */
export async function recordResetRequest(user: { id: string; name: string; email: string; role: string }) {
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    const recent = await tx.contactMessage.findFirst({
      where: {
        email: user.email,
        subject: RESET_REQUEST_SUBJECT,
        OR: [{ isRead: false }, { createdAt: { gt: new Date(Date.now() - HOUR_MS) } }],
      },
      select: { id: true },
    });
    if (recent) return;

    const action =
      user.role === "ADMIN"
        ? "This is an admin account: for safety, nobody can create a reset link for another admin."
        : "Check who they are first, then create a link under Customers > Reset link. Send it only to the email or phone shown there, never to contact details given in a message.";
    await tx.contactMessage.create({
      data: {
        name: user.name,
        email: user.email,
        subject: RESET_REQUEST_SUBJECT,
        message: `A password reset was requested for this account.\n\n${action}`,
      },
    });
  });
}

/** Creates a one-time link token. The token itself is returned once and never stored. */
export async function createResetLink(actor: AuthUserSession, userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + LINK_LIFETIME_MS);

  await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, status: true } });
    if (!user) throw AppError.notFound("User not found");
    if (user.role === "ADMIN" && userId !== actor.id) {
      throw AppError.forbidden("You cannot create a reset link for another admin account");
    }
    if (!user.status) throw AppError.badRequest("This account is deactivated. Activate it before creating a reset link.");

    await tx.passwordReset.deleteMany({ where: { userId, usedAt: null } });
    await tx.passwordReset.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  });

  return { token, expiresAt };
}

/** Uses up a link: sets the new password and signs the account out everywhere. */
export async function resetPassword(token: string, newPassword: string) {
  const tokenHash = hashToken(token);
  const usable = () => ({ tokenHash, usedAt: null, expiresAt: { gt: new Date() }, user: { status: true } });

  // Cheap check first, so junk tokens don't cost a bcrypt hash.
  const link = await prisma.passwordReset.findFirst({ where: usable(), select: { userId: true } });
  if (!link) throw AppError.badRequest(BAD_LINK);

  const password = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, link.userId);
    const consumed = await tx.passwordReset.updateMany({ where: usable(), data: { usedAt: new Date() } });
    if (consumed.count !== 1) throw AppError.badRequest(BAD_LINK);
    await tx.user.update({ where: { id: link.userId }, data: { password, tokenVersion: { increment: 1 } } });
    await tx.passwordReset.deleteMany({ where: { userId: link.userId, usedAt: null } });
  });
}
