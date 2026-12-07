// Syntax highlighting for the code view (Shiki), loaded only when first needed.
// Uses Shiki's JavaScript regex engine, so no WebAssembly file has to be served.
import type { createHighlighter } from "shiki/bundle/web";

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>;

const LANGS = ["tsx", "typescript", "javascript", "jsx", "css", "html", "json", "markdown"] as const;
const THEME = "github-dark-default";

let highlighter: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  highlighter ??= (async () => {
    const [{ createHighlighter }, { createJavaScriptRegexEngine }] = await Promise.all([
      import("shiki/bundle/web"),
      import("shiki/engine/javascript"),
    ]);
    return createHighlighter({ themes: [THEME], langs: [...LANGS], engine: createJavaScriptRegexEngine() });
  })();
  return highlighter;
}

const byExtension: Record<string, (typeof LANGS)[number]> = {
  tsx: "tsx", ts: "typescript", js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
  css: "css", html: "html", json: "json", md: "markdown",
};

/** Returns HTML (Shiki escapes the code, so this is safe to insert). */
export async function highlight(code: string, path: string) {
  const lang = byExtension[path.split(".").pop()?.toLowerCase() ?? ""];
  const h = await getHighlighter();
  return h.codeToHtml(code, { lang: lang ?? "text", theme: THEME });
}
