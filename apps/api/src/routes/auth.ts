// Sign up (email -> code -> name + password), forgot password (email -> code -> new
// password), log in, log out, who am I.
import { prisma } from "@repo/db";
import {
  loginSchema,
  passwordForgotSchema,
  passwordResetSchema,
  passwordVerifySchema,
  signupCompleteSchema,
  signupStartSchema,
  signupVerifySchema,
} from "@repo/shared";
import { Router, type Request } from "express";
import {
  checkPassword,
  clearSessionCookie,
  clearVerifiedCookie,
  hashPassword,
  readVerifiedCookie,
  setSessionCookie,
  setVerifiedCookie,
} from "../lib/auth.js";
import { toUser } from "../lib/dto.js";
import { HttpError } from "../lib/http-error.js";
import { checkOtp, issueOtp } from "../lib/otp.js";
import { assertUnder, hit, resetLimit } from "../lib/rate-limit.js";
import { sessionUserId } from "../middleware/auth.js";

export const authRoutes = Router();

const ip = (req: Request) => req.ip ?? "unknown";

// Attempt limits (counted in Redis, per IP address or per email).
const LIMITS = {
  emailsPerIp: { limit: 10, windowSec: 60 * 60 }, // sign-up / reset emails: 10 per hour per IP
  loginsPerIp: { limit: 30, windowSec: 15 * 60 }, // any login attempt: 30 per 15 min per IP
  failedLoginsPerEmail: { limit: 10, windowSec: 15 * 60 }, // wrong passwords: 10 per 15 min per account
};

// =============================================================================
// Sign up
// =============================================================================

/** Step 1: email -> we send a REGISTER code. */
authRoutes.post("/signup/start", async (req, res) => {
  await hit(`email:${ip(req)}`, LIMITS.emailsPerIp.limit, LIMITS.emailsPerIp.windowSec);
  const { email } = signupStartSchema.parse(req.body);

  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, "An account with this email already exists. Log in instead.");
  }
  const { sent, waitSec } = await issueOtp(email, "REGISTER");
  if (!sent) throw new HttpError(429, `Wait ${waitSec}s before asking for a new code.`);
  res.json({ ok: true, email });
});

/** Step 2: check the code -> 15-min "email verified" cookie. */
authRoutes.post("/signup/verify", async (req, res) => {
  const { email, code } = signupVerifySchema.parse(req.body);
  await checkOtp(email, "REGISTER", code);
  await setVerifiedCookie(res, "signup", email);
  res.json({ ok: true, email });
});

/** Step 3: name + password -> account created + logged in. */
authRoutes.post("/signup/complete", async (req, res) => {
  const email = await readVerifiedCookie(req.cookies ?? {}, "signup");
  if (!email) throw new HttpError(401, "Verify your email first (the code may have timed out).");
  const { name, password } = signupCompleteSchema.parse(req.body);

  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, "An account with this email already exists. Log in instead.");
  }
  const user = await prisma.user.create({
    data: { email, name, passwordHash: await hashPassword(password) },
  });

  clearVerifiedCookie(res, "signup");
  await setSessionCookie(res, user.id); // logged in straight away
  res.status(201).json({ user: toUser(user) });
});

// =============================================================================
// Forgot password
// =============================================================================

/**
 * Step 1: email -> we send a RESET code, if that account exists.
 * The answer is the same either way, so nobody can use this to find out who has an account.
 */
authRoutes.post("/password/forgot", async (req, res) => {
  await hit(`email:${ip(req)}`, LIMITS.emailsPerIp.limit, LIMITS.emailsPerIp.windowSec);
  const { email } = passwordForgotSchema.parse(req.body);

  if (await prisma.user.findUnique({ where: { email } })) {
    await issueOtp(email, "RESET"); // (a resend within 60s silently does nothing)
  }
  res.json({ ok: true, email, message: "If an account exists for this email, we sent a code." });
});

/** Step 2: check the code -> 15-min "email verified" cookie for the reset. */
authRoutes.post("/password/verify", async (req, res) => {
  const { email, code } = passwordVerifySchema.parse(req.body);
  await checkOtp(email, "RESET", code);
  await setVerifiedCookie(res, "reset", email);
  res.json({ ok: true, email });
});

/** Step 3: new password -> saved, every other device logged out, this one logged in. */
authRoutes.post("/password/reset", async (req, res) => {
  const email = await readVerifiedCookie(req.cookies ?? {}, "reset");
  if (!email) throw new HttpError(401, "Verify your email first (the code may have timed out).");
  const { password } = passwordResetSchema.parse(req.body);

  const user = await prisma.user
    .update({
      where: { email },
      data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
    })
    .catch(() => {
      throw new HttpError(401, "Account not found.");
    });

  await resetLimit(`login-fail:${email}`); // a fresh start for the login limit
  clearVerifiedCookie(res, "reset");
  await setSessionCookie(res, user.id);
  res.json({ user: toUser(user) });
});

// =============================================================================
// Log in / out
// =============================================================================

authRoutes.post("/login", async (req, res) => {
  await hit(`login:${ip(req)}`, LIMITS.loginsPerIp.limit, LIMITS.loginsPerIp.windowSec);
  const { email, password } = loginSchema.parse(req.body);
  await assertUnder(`login-fail:${email}`, LIMITS.failedLoginsPerEmail.limit);

  const user = await prisma.user.findUnique({ where: { email } });
  // Same message for "no such user" and "wrong password": don't reveal which emails exist.
  if (!user || !(await checkPassword(password, user.passwordHash))) {
    await hit(`login-fail:${email}`, Number.MAX_SAFE_INTEGER, LIMITS.failedLoginsPerEmail.windowSec);
    throw new HttpError(401, "Wrong email or password.");
  }

  await resetLimit(`login-fail:${email}`);
  await setSessionCookie(res, user.id);
  res.json({ user: toUser(user) });
});

authRoutes.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

/** Who is logged in? { user } or { user: null }. (200 either way: "logged out" isn't an error.) */
authRoutes.get("/me", async (req, res) => {
  const userId = await sessionUserId(req, res);
  const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;
  res.json({ user: user ? toUser(user) : null });
});
