# web

Next.js + React + Tailwind. Dark-only. Talks **only** to `api` (cookies, `credentials: "include"`).

| Route | |
| --- | --- |
| `/` | Hero + prompt box (+ recent projects). Logged out: the prompt is kept, you sign up, then the project is created. |
| `/signup`, `/login`, `/forgot-password` | Email-code flows; all support `?next=` (only same-site paths are allowed) |
| `/projects` | Your projects: open, rename, delete |
| `/projects/[id]` | Editor: chat (left) + Preview / Code (right), live via SSE, Stop button, heartbeat |

```
lib/        api.ts (fetch helper), auth.tsx (AuthProvider, useRequireAuth), use-project.ts (history + live
            stream + reconnect catch-up), use-heartbeat.ts, highlight.ts (Shiki), navigation.ts, config.ts (APP_NAME)
components/ ui/ (button, dialog, header, user menu...), auth/, projects/, editor/ (chat, preview, code)
app/globals.css  theme colors (change the brand gradient here)
```

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL
pnpm dev                     # http://localhost:3000
```
