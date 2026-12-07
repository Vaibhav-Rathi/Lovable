// One-time email codes. role REGISTER = sign-up, RESET = forgot password.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { prisma, type OtpRole } from "@repo/db";
import { env, isProd } from "../env.js";
import { HttpError } from "./http-error.js";
import { sendOtpEmail } from "./mailer.js";

export const OTP_TTL_MS = 10 * 60_000; // code valid for 10 minutes
export const OTP_RESEND_MS = 60_000; // wait 60s before sending another
export const OTP_MAX_ATTEMPTS = 5; // wrong guesses before the code is burned

/** A random 6-digit code, e.g. "042917". */
const generateOtp = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

/** We store a keyed hash, never the code itself (a leaked database row is useless). */
const hashOtp = (email: string, role: OtpRole, code: string) =>
  createHmac("sha256", env.JWT_SECRET).update(`${role}:${email}:${code}`).digest("hex");

/** Compare in constant time, so response timing doesn't leak how much of the code was right. */
function otpMatches(email: string, role: OtpRole, code: string, storedHash: string) {
  const a = Buffer.from(hashOtp(email, role, code), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Create a code and email it. Returns false (sends nothing) if one was sent
 * less than 60s ago, otherwise true.
 */
export async function issueOtp(email: string, role: OtpRole): Promise<{ sent: boolean; waitSec: number }> {
  const where = { email_role: { email, role } };
  const existing = await prisma.emailOtp.findUnique({ where });
  if (existing) {
    const waitMs = existing.sentAt.getTime() + OTP_RESEND_MS - Date.now();
    if (waitMs > 0) return { sent: false, waitSec: Math.ceil(waitMs / 1000) };
  }

  const code = generateOtp();
  const data = { codeHash: hashOtp(email, role, code), attempts: 0, expiresAt: new Date(Date.now() + OTP_TTL_MS), sentAt: new Date() };
  await prisma.emailOtp.upsert({ where, create: { email, role, ...data }, update: data });

  try {
    await sendOtpEmail(email, code, role);
  } catch (err) {
    console.error("[api] sending OTP email failed", err);
    await prisma.emailOtp.delete({ where }).catch(() => {});
    throw new HttpError(502, "We couldn't send the email. Check the address and try again.");
  }
  if (!isProd) console.log(`[api] (dev only) ${role} code for ${email}: ${code}`);
  return { sent: true, waitSec: 0 };
}

/** Check a code. Throws a helpful 400 if it's wrong; burns it if it's right. */
export async function checkOtp(email: string, role: OtpRole, code: string) {
  const where = { email_role: { email, role } };
  const otp = await prisma.emailOtp.findUnique({ where });
  if (!otp || otp.expiresAt < new Date()) {
    throw new HttpError(400, "This code is no longer valid. Request a new one.");
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw new HttpError(400, "Too many wrong codes. Request a new one.");
  }
  if (!otpMatches(email, role, code, otp.codeHash)) {
    const { attempts } = await prisma.emailOtp.update({ where, data: { attempts: { increment: 1 } } });
    const left = OTP_MAX_ATTEMPTS - attempts;
    throw new HttpError(400, left > 0 ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Request a new one.");
  }
  await prisma.emailOtp.delete({ where });
}

/** Expired codes are useless: delete them every hour. */
export function startOtpCleanup() {
  const clean = () =>
    prisma.emailOtp
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .then(({ count }) => count && console.log(`[api] cleaned up ${count} expired email code(s)`))
      .catch((err) => console.error("[api] OTP cleanup failed", err));
  void clean();
  return setInterval(clean, 60 * 60_000);
}
