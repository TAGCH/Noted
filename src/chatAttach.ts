import { translate } from "./i18n";
import { recognizeImageText } from "./ocr";

export const CHAT_ACCEPT =
  "image/png,image/jpeg,image/gif,image/webp,image/bmp,.txt,.md,.log,.csv,.json,.xml,.html,.eml,.conf,.ini,.yaml,.yml";

const TEXT_EXT = new Set([
  "txt",
  "md",
  "log",
  "csv",
  "json",
  "xml",
  "html",
  "htm",
  "eml",
  "conf",
  "ini",
  "yaml",
  "yml",
]);

const MAX_FILES = 4;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_CHARS = 12000;

export type PendingAttach = {
  id: string;
  file: File;
  name: string;
  kind: "image" | "file";
  previewUrl?: string;
};

export function isChatImage(file: File) {
  return file.type.startsWith("image/");
}

export function isChatTextFile(file: File) {
  if (file.type.startsWith("text/")) return true;
  const ext = extOf(file.name);
  return TEXT_EXT.has(ext);
}

export function validateChatFiles(incoming: File[], already: number): { ok: File[]; error?: string } {
  if (already + incoming.length > MAX_FILES) {
    return { ok: [], error: translate("attach.limit", { count: MAX_FILES }) };
  }
  const ok: File[] = [];
  for (const file of incoming) {
    if (file.size > MAX_BYTES) {
      return { ok: [], error: translate("attach.big", { name: file.name }) };
    }
    if (isChatImage(file) || isChatTextFile(file)) {
      ok.push(file);
      continue;
    }
    return {
      ok: [],
      error: translate("attach.unsupported", { name: file.name }),
    };
  }
  return { ok };
}

export function toPending(file: File): PendingAttach {
  const kind = isChatImage(file) ? "image" : "file";
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name}`,
    file,
    name: file.name || (kind === "image" ? "screenshot.png" : "file.txt"),
    kind,
    previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
  };
}

export function revokePending(items: PendingAttach[]) {
  for (const item of items) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }
}

export async function extractAttachText(
  item: PendingAttach,
  onProgress?: (label: string) => void,
): Promise<string> {
  if (item.kind === "image") {
    onProgress?.(translate("attach.readingImage", { name: item.name }));
    try {
      const { text } = await recognizeImageText(item.file, (label) => onProgress?.(label));
      if (!text) {
        return translate("attach.imageEmpty", { name: item.name });
      }
      return clip(text, MAX_CHARS);
    } catch (err) {
      return translate("attach.imageFail", { name: item.name, error: String(err) });
    }
  }
  onProgress?.(translate("attach.readingFile", { name: item.name }));
  const raw = await item.file.text();
  if (looksBinary(raw)) {
    return translate("attach.notText", { name: item.name });
  }
  return clip(raw, MAX_CHARS);
}

export function buildChatPayload(question: string, parts: { name: string; kind: string; text: string }[]) {
  const q = question.trim();
  if (parts.length === 0) return q;
  const blocks = parts.map((p) => {
    const label = p.kind === "image" ? translate("attach.imageLabel") : translate("attach.fileLabel");
    return `### ${label}: ${p.name}\n${p.text}`;
  });
  if (!q) {
    return `${translate("attach.prompt")}\n\n${blocks.join("\n\n")}`;
  }
  return `${q}\n\n---\n${translate("attach.section")}\n\n${blocks.join("\n\n")}`;
}

function extOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function clip(text: string, max: number) {
  const trimmed = text.replace(/\0/g, "").trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}\n${translate("attach.clipped", { count: max })}`;
}

function looksBinary(text: string) {
  if (text.includes("\0")) return true;
  const sample = text.slice(0, 800);
  if (!sample) return true;
  const weird = [...sample].filter((ch) => {
    const code = ch.charCodeAt(0);
    return code < 9 || (code > 13 && code < 32);
  }).length;
  return weird / sample.length > 0.05;
}
