import { DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { recognizeImageText, type OcrLang } from "./ocr";
import { useI18n } from "./i18n";

export function OcrDialog({
  insertLabel,
  onInsert,
  onClose,
}: {
  insertLabel: string;
  onInsert: (text: string) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [lang, setLang] = useState<OcrLang>("auto");
  const { t } = useI18n();

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const takeFile = useCallback((next: File) => {
    if (!next.type.startsWith("image/")) {
      setError(t("ocr.onlyImage"));
      return;
    }
    setError(null);
    setText("");
    setStatus("");
    setFile(next);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(next);
    });
  }, []);

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const item = Array.from(e.clipboardData?.items ?? []).find((it) => it.type.startsWith("image/"));
      const pasted = item?.getAsFile();
      if (!pasted) return;
      e.preventDefault();
      takeFile(pasted);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) takeFile(dropped);
  }

  async function runOcr() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await recognizeImageText(
        file,
        (label, progress) => {
          const pct = Math.round(progress * 100);
          setStatus(pct > 0 && pct < 100 ? `${label} ${pct}%` : label);
        },
        lang,
      );
      if (!result.text) {
        setText("");
        setError(t("ocr.none"));
      } else {
        setText(result.text);
        const conf = Math.round(result.confidence);
        setStatus(`${t("ocr.done", { conf })}${conf < 70 ? t("ocr.low") : ""}`);
      }
    } catch (err) {
      setError(t("ocr.fail", { error: String(err) }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg stacked" onClick={onClose}>
      <div
        className="modal ocr-modal"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <h2>{t("ocr")}</h2>
        <p className="meta">{t("ocr.lead")}</p>
        <label className="field ocr-lang">
          {t("ocr.lang")}
          <select value={lang} onChange={(e) => setLang(e.target.value as OcrLang)} disabled={busy}>
            <option value="auto">{t("ocr.auto")}</option>
            <option value="tha+eng">{t("ocr.both")}</option>
            <option value="eng">{t("ocr.eng")}</option>
            <option value="tha">{t("ocr.tha")}</option>
          </select>
        </label>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) takeFile(chosen);
            e.target.value = "";
          }}
        />
        <div className={`ocr-drop${over ? " over" : ""}`}>
          {preview ? (
            <img src={preview} alt={t("ocr.previewAlt")} />
          ) : (
            <p>{t("ocr.drop")}</p>
          )}
        </div>
        <div className="ocr-actions">
          <button type="button" className="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            {t("ocr.choose")}
          </button>
          <button type="button" onClick={() => void runOcr()} disabled={!file || busy}>
            {busy ? t("ocr.reading") : t("ocr.read")}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            {t("close")}
          </button>
        </div>
        {status && <p className="meta">{status}</p>}
        {error && <p className="ocr-error">{error}</p>}
        {text && (
          <>
            <label className="field">
              {t("ocr.result")}
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} />
            </label>
            <button
              type="button"
              onClick={() => {
                onInsert(text.trim());
                onClose();
              }}
            >
              {insertLabel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
