// Helpers for the studio's Outlook/Word HTML emails. Word splits words across tags
// (<span>Κ</span><span>αλησπέρα</span>), so text is searched on what the reader sees.

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntity(entity: string): string {
  const name = entity.slice(1, -1);
  if (name.startsWith("#x")) return String.fromCodePoint(parseInt(name.slice(2), 16));
  if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
  return ENTITIES[name] ?? entity;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type VisibleChar = { char: string; start: number; end: number };

// Every visible character of the body with its position in the html; runs of whitespace
// count as one space (as the browser shows them)
function visibleChars(html: string): VisibleChar[] {
  const out: VisibleChar[] = [];
  const bodyStart = Math.max(0, html.search(/<body[\s>]/i));
  const token = /<!--[\s\S]*?-->|<(style|script|head)\b[\s\S]*?<\/\1>|<[^>]*>|&#?\w+;|[\s\S]/giy;
  token.lastIndex = bodyStart;
  let m: RegExpExecArray | null;
  while ((m = token.exec(html))) {
    const t = m[0];
    if (t.startsWith("<")) continue;
    let char = t.length > 1 ? decodeEntity(t) : t;
    if (/\s/.test(char)) {
      if (out.length && out[out.length - 1].char === " ") continue;
      char = " ";
    }
    out.push({ char, start: m.index, end: m.index + t.length });
  }
  return out;
}

// Replaces text as the reader sees it, keeping the tags around it (so bold stays bold).
// `to` is html. Returns null when the text isn't there.
export function replaceVisibleText(html: string, from: string, to: string): string | null {
  const chars = visibleChars(html);
  const text = chars.map((c) => c.char).join("");
  const at = text.indexOf(from.replace(/\s+/g, " "));
  if (at === -1) return null;
  const hit = chars.slice(at, at + from.replace(/\s+/g, " ").length);
  let out = html;
  // Right to left so earlier positions stay valid
  for (let i = hit.length - 1; i >= 0; i--) {
    out = out.slice(0, hit[i].start) + (i === 0 ? to : "") + out.slice(hit[i].end);
  }
  return out;
}

// Plain-text version, sent next to the html for mail apps that don't show html
export function htmlToText(html: string): string {
  const body = html.slice(Math.max(0, html.search(/<body[\s>]/i)));
  return body
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, inner: string) => {
      const label = inner.replace(/<[^>]*>/g, "").trim();
      return /^(https?:|mailto:|tel:)/i.test(href) && !label.includes(href.replace(/^(mailto:|tel:)/i, ""))
        ? `${label} (${href.replace(/^mailto:/i, "")})`
        : label;
    })
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li|\/table)\b[^>]*>/gi, "\n")
    .replace(/<\/td>/gi, "  ")
    .replace(/<[^>]*>/g, "")
    .replace(/&#?\w+;/g, decodeEntity)
    .replace(/​/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// cid:... images in a template's html
export function referencedCids(html: string): Set<string> {
  return new Set([...html.matchAll(/["']cid:([^"']+)["']/gi)].map((m) => m[1]));
}

// Marks the <base> the CRM adds to its previews, so it can be taken out again
export const PREVIEW_BASE = '<base target="_blank" data-crm-preview>';

// Turns the html the in-CRM editor returns (the browser's version of the preview) back into the
// template as it is stored and sent:
// - images shown from /api/template-images/<id> become cid:<cid> again
// - Outlook's "<![if !vml]>...<![endif]>" blocks, which the browser turned into comments, are restored
// - what came before <html> in the original (line breaks, doctype) is kept
// - scripts and on...= handlers are dropped (the editor never adds them)
// Throws on an image id that isn't one of the template's images.
export function htmlFromEditor(
  original: string,
  edited: string,
  images: { id: string; cid: string }[],
): string {
  const cidOf = new Map(images.map((i) => [i.id, i.cid]));
  const html = edited
    .replace(/<base\b[^>]*data-crm-preview[^>]*>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:https?:\/\/[^"'\s()]*?)?\/api\/template-images\/(\w+)/g, (_, id: string) => {
      const cid = cidOf.get(id);
      if (!cid) throw new Error(`Unknown template image ${id}`);
      return `cid:${cid}`;
    })
    // A real conditional comment keeps "<![endif]" inside it; these two forms only come from <![if ...]> / <![endif]>
    .replace(/<!--(\[if [^\]>]*\])-->/g, "<!$1>")
    .replace(/<!--\[endif\]-->/g, "<![endif]>");
  const start = original.search(/<html[\s>]/i);
  return (start > 0 ? original.slice(0, start) : "") + html.slice(Math.max(0, html.search(/<html[\s>]/i)));
}
