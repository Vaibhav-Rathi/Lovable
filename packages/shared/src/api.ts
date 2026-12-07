import { z } from "zod";

// Request bodies for the public api. web uses the same schemas to validate forms.

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));

// ---- Sign up (3 steps) -----------------------------------------------------

/** Step 1: send a code to this email. */
export const signupStartSchema = z.object({ email });

/** Step 2: check the 6-digit code from the email. */
export const signupVerifySchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, "The code has 6 digits"),
});

/** Step 3: finish the account (the verified email comes from a cookie set in step 2). */
export const signupCompleteSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60),
  // bcrypt only looks at the first 72 bytes, so cap it there.
  password: z.string().min(8, "Use at least 8 characters").max(72),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

// ---- Projects & chat -------------------------------------------------------

export const createProjectSchema = z.object({
  prompt: z.string().trim().min(1, "Describe what you want to build").max(4000),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

export const renameProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

// ---- Response shapes ---------------------------------------------------------

export type PublicUser = { id: string; email: string; name: string | null };

export type ProjectStatus = "IDLE" | "RUNNING" | "ERROR";

export type ProjectSummary = {
  id: string;
  name: string;
  status: ProjectStatus;
  previewUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ChatMessageDto = {
  id: number;
  role: "USER" | "ASSISTANT" | "TOOL" | "ERROR";
  content: string;
  createdAt: string;
};

/** Error body every api error uses. */
export type ApiError = { error: string; issues?: unknown };

// ---- Forgot password (3 steps, like sign-up) ------------------------------------

/** Step 1: send a reset code to this email (if an account exists). */
export const passwordForgotSchema = z.object({ email });
/** Step 2: check the code. */
export const passwordVerifySchema = signupVerifySchema;
/** Step 3: the new password (the verified email comes from a cookie set in step 2). */
export const passwordResetSchema = z.object({ password: signupCompleteSchema.shape.password });

// ---- Code & live stream ---------------------------------------------------------

export type ProjectFileDto = { path: string; content: string; updatedAt: string };

/**
 * What GET /projects/:id/stream sends (Server-Sent Events), one JSON object per event.
 * The browser loads the history first (GET /messages), then listens here for what's new.
 */
export type StreamEvent =
  | { type: "status"; status: ProjectStatus; previewUrl: string | null }
  | { type: "message"; message: ChatMessageDto }
  | { type: "file"; path: string; content: string }
  | { type: "file_deleted"; path: string };
