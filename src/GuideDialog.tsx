import { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import guideEn from "./guide/usage-guide.en.md?raw";
import guideTh from "./guide/usage-guide.th.md?raw";
import { useI18n } from "./i18n";

/** แยกคู่มือเป็นหัวข้อตามบรรทัด ## */
function splitSections(source: string) {
  return source
    .split(/^## /m)
    .filter((part) => part.trim())
    .map((part) => {
      const [title, ...body] = part.split("\n");
      return { title: title.trim(), body: body.join("\n") };
    });
}

export function GuideDialog({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const sections = useMemo(() => splitSections(lang === "th" ? guideTh : guideEn), [lang]);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="modal-bg" onClick={onClose}>
      <div
        className="modal guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="guide-head">
          <h2 id="guide-title">{t("guide.open")}</h2>
          <button type="button" className="secondary" onClick={onClose} autoFocus>
            {t("close")}
          </button>
        </header>
        <div className="guide-layout">
          <nav className="guide-toc" aria-label={t("guide.topics")}>
            {sections.map((section, index) => (
              <button
                type="button"
                key={section.title}
                onClick={() => sectionRefs.current[index]?.scrollIntoView({ block: "start" })}
              >
                {section.title}
              </button>
            ))}
          </nav>
          <div className="guide-body markdown" tabIndex={0}>
            {sections.map((section, index) => (
              <section
                key={section.title}
                ref={(el) => {
                  sectionRefs.current[index] = el;
                }}
              >
                <h3>{section.title}</h3>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{section.body}</ReactMarkdown>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
