import { DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { recognizeImageText, type OcrLang } from "./ocr";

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

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const takeFile = useCallback((next: File) => {
    if (!next.type.startsWith("image/")) {
      setError("เลือกได้เฉพาะไฟล์รูป");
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
        setError("อ่านข้อความจากรูปไม่เจอ ลองครอบเฉพาะส่วนที่มีตัวอักษร หรือเลือกภาษาให้ตรง");
      } else {
        setText(result.text);
        const conf = Math.round(result.confidence);
        setStatus(
          `อ่านเสร็จแล้ว · ความมั่นใจประมาณ ${conf}% — รูปไม่ได้ถูกบันทึกลงคลัง${
            conf < 70 ? " · ถ้าเพี้ยน ให้ครอบรูปให้แคบลงหรือเปลี่ยนภาษา" : ""
          }`,
        );
      }
    } catch (err) {
      setError(
        `อ่านไม่สำเร็จ: ${String(err)} — ครั้งแรกต้องโหลดไฟล์ภาษา (ใช้อินเทอร์เน็ต) ไม่ต้องติดตั้งโมเดล AI เพิ่ม`,
      );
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
        <h2>อ่านข้อความจากรูป</h2>
        <p className="meta">
          วาง screenshot, ลากรูปมาวาง หรือเลือกไฟล์ — อ่านในเครื่อง ไม่บันทึกรูป
          ครอบเฉพาะข้อความจะแม่นกว่าทั้งจอ
        </p>
        <label className="field ocr-lang">
          ภาษาในรูป
          <select value={lang} onChange={(e) => setLang(e.target.value as OcrLang)} disabled={busy}>
            <option value="auto">เดาให้อัตโนมัติ</option>
            <option value="tha+eng">ไทย + อังกฤษ</option>
            <option value="eng">อังกฤษอย่างเดียว (error log / คำสั่ง)</option>
            <option value="tha">ไทยอย่างเดียว</option>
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
            <img src={preview} alt="รูปที่จะอ่าน" />
          ) : (
            <p>ลากรูปมาวางที่นี่ หรือ Cmd+V / Ctrl+V</p>
          )}
        </div>
        <div className="ocr-actions">
          <button type="button" className="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            เลือกไฟล์
          </button>
          <button type="button" onClick={() => void runOcr()} disabled={!file || busy}>
            {busy ? "กำลังอ่าน…" : "อ่านข้อความ"}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            ปิด
          </button>
        </div>
        {status && <p className="meta">{status}</p>}
        {error && <p className="ocr-error">{error}</p>}
        {text && (
          <>
            <label className="field">
              ข้อความที่ได้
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
