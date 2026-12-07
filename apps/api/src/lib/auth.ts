// Passwords, login cookies, and the short "email verified" cookies used during
// sign-up and password reset.
import bcrypt from "bcryptjs";
import type { CookieOptions, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { env, isProd } from "../env.js";

// ---- Passwords --------------------------------------------------------------

export const hashPassword = (password: string) => bcrypt.hash(password, 10);
export const checkPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

// ---- Signed tokens (JWT) ----------------------------------------------------

const key = new TextEncoder().encode(env.JWT_SECRET);

async function sign(purpose: string, subject: string, expiresIn: string) {
  return new SignJWT({ purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

/** Returns the token's payload if it is genuine, unexpired and for `purpose`; else null. */
async function verify(token: string | undefined, purpose: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.purpose === purpose && payload.sub ? payload : null;
  } catch {
    return null;
  }
}

// ---- Cookies ------------------------------------------------------------------
// httpOnly: JavaScript in the browser can't read them (protects against XSS stealing them).
// sameSite "lax": not sent on requests started by OTHER websites (protects against CSRF).

const base: CookieOptions = { httpOnly: true, secure: isProd, sameSite: "lax" };

// Session = "logged in", 30 days.
const SESSION_COOKIE = "session";
const SESSION_DAYS = 30;

export async function setSessionCookie(res: Response, userId: string) {
  const token = await sign("session", userId, `${SESSION_DAYS}d`);
  res.cookie(SESSION_COOKIE, token, { ...base, path: "/", maxAge: SESSION_DAYS * 86_400_000 });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { ...base, path: "/" });
}

/** The logged-in user's id and when the session was created (seconds), or null. */
export async function readSessionCookie(cookies: Record<string, string>) {
  const payload = await verify(cookies[SESSION_COOKIE], "session");
  return payload ? { userId: payload.sub!, issuedAt: payload.iat ?? 0 } : null;
}

// "Email verified" = step 2 -> step 3 of sign-up / password reset, 15 minutes.
// Each lives only on its own path, so the browser sends it only to that flow's routes.
type Verified = "signup" | "reset";
const VERIFIED_PATH: Record<Verified, string> = { signup: "/auth/signup", reset: "/auth/password" };

export async function setVerifiedCookie(res: Response, purpose: Verified, email: string) {
  const token = await sign(purpose, email, "15m");
  res.cookie(purpose, token, { ...base, path: VERIFIED_PATH[purpose], maxAge: 15 * 60_000 });
}

export function clearVerifiedCookie(res: Response, purpose: Verified) {
  res.clearCookie(purpose, { ...base, path: VERIFIED_PATH[purpose] });
}

/** The verified email, or null. */
export async function readVerifiedCookie(cookies: Record<string, string>, purpose: Verified) {
  return (await verify(cookies[purpose], purpose))?.sub ?? null;
}
