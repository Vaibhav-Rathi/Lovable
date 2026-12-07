// Sending email through SMTP (Gmail) with Nodemailer.
import type { OtpRole } from "@repo/db";
import nodemailer from "nodemailer";
import { env } from "../env.js";

const transporter = nodemailer.createTransport({
  host: env.EMAIL_HOST,
  port: env.EMAIL_PORT,
  secure: env.EMAIL_PORT === 465, // 465 = TLS from the start; 587 = upgrade with STARTTLS
  requireTLS: env.EMAIL_PORT !== 465, // never send the password unencrypted
  auth: { user: env.EMAIL_USER, pass: env.EMAIL_PASSWORD },
});

const from = env.EMAIL_FROM ?? `"Lovable" <${env.EMAIL_USER}>`;

/** Check the SMTP login works (called once at startup). */
export const verifyMailer = () => transporter.verify();
export const closeMailer = () => transporter.close();

const copy: Record<OtpRole, { subject: string; title: string; intro: string; ignore: string }> = {
  REGISTER: {
    subject: "is your sign-up code",
    title: "Your sign-up code",
    intro: "Enter this code to continue creating your account:",
    ignore: "If you didn't try to sign up, you can ignore this email.",
  },
  RESET: {
    subject: "is your password reset code",
    title: "Reset your password",
    intro: "Enter this code to choose a new password:",
    ignore: "If you didn't ask to reset your password, ignore this email. Your password stays the same.",
  },
};

export async function sendOtpEmail(to: string, code: string, role: OtpRole) {
  const c = copy[role];
  await transporter.sendMail({
    from,
    to,
    subject: `${code} ${c.subject}`,
    text: `${c.intro} ${code}\n\nIt expires in 10 minutes. ${c.ignore}`,
    html: `
      <div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px">
        <h2 style="margin:0 0 8px">${c.title}</h2>
        <p style="color:#555;margin:0 0 16px">${c.intro}</p>
        <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px;background:#f4f4f5;border-radius:8px;text-align:center">${code}</div>
        <p style="color:#888;font-size:13px;margin:16px 0 0">It expires in 10 minutes. ${c.ignore}</p>
      </div>`,
  });
}
