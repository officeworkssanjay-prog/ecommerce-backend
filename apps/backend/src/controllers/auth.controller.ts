import { CookieOptions, Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { prisma, Role } from "@ecommerce/database";
import { ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from "@ecommerce/shared-types";
import { env } from "../config/env";
import { audit } from "../services/audit.service";
import { createResetLink, recordResetRequest, resetPassword } from "../services/password-reset.service";
import { AppError } from "../utils/errors";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax",
  path: "/",
};

/** Signs the user in on this response. `v` ties the session to the current password (see `authenticate`). */
export function issueSession(res: Response, user: { id: string; email: string; role: string; tokenVersion: number }) {
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role, v: user.tokenVersion }, env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.cookie("auth_token", token, { ...cookieOptions, maxAge: SEVEN_DAYS_MS });
  return token;
}

// Compared against when the email is unknown so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

/** Handlers run behind `validate()` + `asyncHandler()`, so req.body is already parsed. */
export class AuthController {
  static async register(req: Request, res: Response) {
    const { name, email, password } = req.body as RegisterInput;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw AppError.conflict("Email address is already registered");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, password: hashedPassword, role: Role.USER },
    });

    const token = issueSession(res, user);

    return res.status(201).json({
      success: true,
      message: "Registration successful",
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar },
    });
  }

  static async login(req: Request, res: Response) {
    const { email, password } = req.body as LoginInput;

    const user = await prisma.user.findUnique({ where: { email } });
    const isMatch = await bcrypt.compare(password, user?.password || DUMMY_HASH);

    if (!user || !user.password || !isMatch) {
      throw AppError.unauthorized("Invalid email or password");
    }

    if (!user.status) {
      throw AppError.forbidden("Your account has been deactivated. Please contact support.");
    }

    const token = issueSession(res, user);

    return res.json({
      success: true,
      message: "Login successful",
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, avatar: user.avatar },
    });
  }

  static async me(req: Request, res: Response) {
    return res.json({ success: true, user: req.user });
  }

  static async logout(_req: Request, res: Response) {
    res.clearCookie("auth_token", cookieOptions);
    return res.json({ success: true, message: "Logged out successfully" });
  }

  /** Same answer, after the same single lookup, whether or not the account exists. */
  static async forgotPassword(req: Request, res: Response) {
    const { email } = req.body as ForgotPasswordInput;
    const user = await prisma.user.findUnique({ where: { email } });

    if (user?.status) {
      // Not awaited: the extra work must not show up in the response time.
      recordResetRequest(user).catch((err) => console.error("Could not record password reset request:", err));
    }

    return res.json({
      success: true,
      message: "If an account exists for this email, our team will contact you with a link to set a new password.",
    });
  }

  static async resetPassword(req: Request, res: Response) {
    const { token, password } = req.body as ResetPasswordInput;
    await resetPassword(token, password);
    return res.json({ success: true, message: "Password updated. Please sign in with your new password." });
  }

  /** Admin only: the token is shown once, the web app turns it into a link. */
  static async createResetLink(req: Request, res: Response) {
    const data = await createResetLink(req.user!, req.params.id);
    const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { email: true } });
    // The token is a secret link: only the fact that one was made is recorded.
    await audit(req, { action: "user.reset_link", entityType: "user", entityId: req.params.id, summary: `Password reset link created for ${user?.email ?? "a deleted account"}` });
    res.set("Cache-Control", "no-store");
    return res.status(201).json({ success: true, message: "Reset link created", data });
  }
}
