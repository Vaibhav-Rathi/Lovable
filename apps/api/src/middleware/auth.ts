import { prisma } from "@repo/db";
import { INTERNAL_SECRET_HEADER } from "@repo/shared";
import type { NextFunction, Request, Response } from "express";
import { env } from "../env.js";
import { clearSessionCookie, readSessionCookie } from "../lib/auth.js";
import { HttpError } from "../lib/http-error.js";

// Make `req.userId` known to TypeScript.
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** The logged-in user's id, or null (no cookie, expired, user deleted, or password changed since). */
export async function sessionUserId(req: Request, res: Response): Promise<string | null> {
  const session = await readSessionCookie(req.cookies ?? {});
  if (!session) return null;

  // The user must still exist, and the session must be newer than their last password
  // change (a password reset logs out every other device).
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { passwordChangedAt: true },
  });
  const changedAt = user?.passwordChangedAt ? Math.floor(user.passwordChangedAt.getTime() / 1000) : 0;
  if (!user || session.issuedAt < changedAt) {
    clearSessionCookie(res);
    return null;
  }
  return session.userId;
}

/** Only logged-in users. Sets req.userId. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const userId = await sessionUserId(req, res);
  if (!userId) throw new HttpError(401, "Please log in.");
  req.userId = userId;
  next();
}

/** Use inside routes behind requireAuth. */
export function userIdOf(req: Request) {
  if (!req.userId) throw new HttpError(401, "Please log in.");
  return req.userId;
}

/** Only our own services (the agent). */
export function requireInternal(req: Request, _res: Response, next: NextFunction) {
  if (req.header(INTERNAL_SECRET_HEADER) !== env.INTERNAL_SECRET) throw new HttpError(401, "Unauthorized");
  next();
}
