"use client";

import { useEffect, useRef, useState } from "react";

const TOOL = "rounded border border-stone-300 bg-white px-2.5 py-1 text-sm hover:bg-stone-100 disabled:opacity-50";

// Edit a designed (Outlook) email in place: click into the text and type, as in a word processor.
// On submit the edited html goes into the "html" field.
export function HtmlEditor({ templateKey, preview }: { templateKey: string; preview: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const htmlField = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // The image last clicked in the email (a DOM node, so a ref) and its size, for the toolbar
  const image = useRef<HTMLImageElement | null>(null);
  const [imageInfo, setImageInfo] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doc = () => frame.current?.contentDocument ?? null;

  // Documents already set up (the load event and the mount check below can both see the same one)
  const ready = useRef(new WeakSet<Document>());

  function onLoad() {
    const d = doc();
    if (!d || ready.current.has(d)) return;
    ready.current.add(d);
    d.designMode = "on";
    d.addEventListener("input", () => setDirty(true));
    d.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      image.current = target.tagName === "IMG" ? (target as HTMLImageElement) : null;
      setImageInfo(image.current ? `${image.current.width}×${image.current.height}` : null);
    });
    image.current = null;
    setImageInfo(null);
    setDirty(false);
  }

  // The page is rendered on the server, so the frame may finish loading before React listens for it
  useEffect(() => {
    const d = doc();
    if (d?.readyState === "complete" && d.body?.childElementCount) onLoad();
  });

  // Fill the hidden fields right before the form is submitted (runs before React's onSubmit)
  useEffect(() => {
    const form = htmlField.current?.form;
    if (!form) return;
    const sync = () => {
      const d = doc();
      if (!d || !htmlField.current) return;
      htmlField.current.value = d.documentElement.outerHTML;
    };
    form.addEventListener("submit", sync);
    return () => form.removeEventListener("submit", sync);
  }, []);

  // A new preview (after saving or restoring) reloads the frame; until then, warn before leaving
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function exec(command: string, value?: string) {
    frame.current?.contentWindow?.focus();
    doc()?.execCommand(command, false, value);
    setDirty(true);
  }

  function link() {
    const d = doc();
    const current = d?.getSelection()?.anchorNode?.parentElement?.closest("a")?.getAttribute("href") ?? "https://";
    const href = window.prompt("Διεύθυνση συνδέσμου (https://..., mailto:... ή tel:...)", current);
    if (href === null) return;
    if (!href.trim()) exec("unlink");
    else exec("createLink", href.trim());
  }

  async function replaceImage(file: File) {
    const img = image.current;
    if (!img) return;
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("templateKey", templateKey);
      body.set("file", file);
      const res = await fetch("/api/template-images", { method: "POST", body });
      const out = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !out.id) throw new Error(out.error ?? "Η μεταφόρτωση απέτυχε.");
      // Outlook for Windows shows its own copy of the picture (a VML shape inside a comment); the
      // image names it in v:shapes. Point that copy to the new picture too.
      const shape = img.getAttribute("v:shapes");
      const d = doc();
      if (shape && d) {
        const comments = d.createTreeWalker(d.documentElement, NodeFilter.SHOW_COMMENT);
        for (let c = comments.nextNode() as Comment | null; c; c = comments.nextNode() as Comment | null) {
          const at = c.data.indexOf(`id="${shape}"`);
          if (at === -1) continue;
          const rest = c.data.slice(at).replace(
            /(<v:imagedata\b[^>]*?\bsrc=["'])[^"']*/i,
            `$1/api/template-images/${out.id}`,
          );
          c.data = c.data.slice(0, at) + rest;
          break;
        }
      }
      img.removeAttribute("srcset");
      img.onload = () => {
        // Keep the width of the layout; the height follows the new picture's proportions
        const ratio = img.naturalHeight / img.naturalWidth;
        const width = Number(img.getAttribute("width")) || img.width;
        if (img.hasAttribute("height")) img.setAttribute("height", String(Math.round(width * ratio)));
        if (img.style.height) img.style.height = `${Math.round(img.getBoundingClientRect().width * ratio)}px`;
        img.onload = null;
      };
      img.src = `/api/template-images/${out.id}`;
      setDirty(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Η μεταφόρτωση απέτυχε.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the text selection in the email

  return (
    <div className="space-y-2">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 rounded border border-stone-200 bg-stone-50 p-1.5">
        <button type="button" className={`${TOOL} font-bold`} onMouseDown={keep} onClick={() => exec("bold")} title="Έντονα">
          B
        </button>
        <button type="button" className={`${TOOL} italic`} onMouseDown={keep} onClick={() => exec("italic")} title="Πλάγια">
          I
        </button>
        <button type="button" className={`${TOOL} underline`} onMouseDown={keep} onClick={() => exec("underline")} title="Υπογράμμιση">
          U
        </button>
        <button type="button" className={TOOL} onMouseDown={keep} onClick={link} title="Σύνδεσμος (κενό = αφαίρεση)">
          Σύνδεσμος
        </button>
        <span className="mx-1 h-5 w-px bg-stone-300" />
        <button type="button" className={TOOL} onMouseDown={keep} onClick={() => exec("undo")} title="Αναίρεση (Ctrl+Z)">
          ↶
        </button>
        <button type="button" className={TOOL} onMouseDown={keep} onClick={() => exec("redo")} title="Επανάληψη (Ctrl+Y)">
          ↷
        </button>
        <span className="mx-1 h-5 w-px bg-stone-300" />
        <button
          type="button"
          className={TOOL}
          disabled={!imageInfo || uploading}
          onClick={() => fileInput.current?.click()}
          title={imageInfo ? undefined : "Κάντε κλικ σε μια εικόνα του email πρώτα"}
        >
          {uploading ? "Ανέβασμα..." : "Αλλαγή εικόνας"}
        </button>
        <span className="text-xs text-stone-500">
          {imageInfo ? `Επιλεγμένη εικόνα ${imageInfo}` : "Κάντε κλικ στο κείμενο για να το αλλάξετε"}
        </span>
        {dirty && <span className="ml-auto text-xs font-medium text-amber-700">Μη αποθηκευμένες αλλαγές</span>}
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && replaceImage(e.target.files[0])}
        />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <iframe
        ref={frame}
        title="Επεξεργασία email"
        srcDoc={preview}
        onLoad={onLoad}
        sandbox="allow-same-origin allow-popups"
        className="h-[75vh] w-full rounded border border-stone-300 bg-white"
      />
      <input ref={htmlField} type="hidden" name="html" />
      <p className="text-xs text-stone-500">
        Αλλαγές γίνονται εδώ, στο ίδιο το email: κείμενο, ημερομηνίες, τιμές, σύνδεσμοι, εικόνες. Κάθε αποθήκευση κρατά την
        προηγούμενη μορφή στις «Προηγούμενες εκδόσεις» (κάτω).
      </p>
    </div>
  );
}
