import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { localizeBackend, useI18n } from "./i18n";

const OLLAMA_SITE = "https://ollama.com";

export function OllamaGuidePage({
  hidden,
  reachable,
  message,
  onRecheck,
  onOpenModels,
}: {
  hidden?: boolean;
  reachable: boolean;
  message: string;
  onRecheck: () => Promise<unknown>;
  onOpenModels: () => void;
}) {
  const { t } = useI18n();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function recheck() {
    setChecking(true);
    setError(null);
    try {
      await onRecheck();
    } catch (err) {
      setError(String(err));
    } finally {
      setChecking(false);
    }
  }

  async function openSite() {
    setError(null);
    try {
      await openUrl(OLLAMA_SITE);
    } catch (err) {
      setError(String(err));
    }
  }

  const steps = [
    { title: t("ollama.step1Title"), body: t("ollama.step1Body"), action: "site" as const },
    { title: t("ollama.step2Title"), body: t("ollama.step2Body") },
    { title: t("ollama.step3Title"), body: t("ollama.step3Body") },
    { title: t("ollama.step4Title"), body: t("ollama.step4Body"), action: "recheck" as const },
    { title: t("ollama.step5Title"), body: t("ollama.step5Body"), action: "models" as const },
  ];

  return (
    <section className={`settings-page ollama-guide${hidden ? " is-hidden" : ""}`}>
      <header className="settings-head">
        <div>
          <h2>{t("ollama.title")}</h2>
          <p>{t("ollama.lead")}</p>
        </div>
        <button type="button" className="secondary" disabled={checking} onClick={() => void recheck()}>
          {checking ? t("ollama.checking") : t("ollama.recheck")}
        </button>
      </header>

      <article className={`spec-card${reachable ? " ollama-ready" : ""}`}>
        <p className={reachable ? "ok-msg" : "settings-error"}>{localizeBackend(message)}</p>
        <p className="meta">{reachable ? t("ollama.readyHint") : t("ollama.needHint")}</p>
        <div className="guide-actions">
          {!reachable && (
            <button type="button" onClick={() => void openSite()}>
              {t("ollama.openSite")}
            </button>
          )}
          {reachable && (
            <button type="button" onClick={onOpenModels}>
              {t("ollama.goModels")}
            </button>
          )}
        </div>
      </article>

      {error && <p className="settings-error">{localizeBackend(error)}</p>}

      <h3 className="models-section">{t("ollama.steps")}</h3>
      <ol className="guide-steps">
        {steps.map((step, index) => (
          <li key={step.title} className="guide-step">
            <span className="guide-step-num">{index + 1}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.body}</p>
              {step.action === "site" && (
                <button type="button" className="secondary" onClick={() => void openSite()}>
                  {t("ollama.openSite")}
                </button>
              )}
              {step.action === "recheck" && (
                <button type="button" className="secondary" disabled={checking} onClick={() => void recheck()}>
                  {checking ? t("ollama.checking") : t("ollama.recheck")}
                </button>
              )}
              {step.action === "models" && (
                <button type="button" className="secondary" disabled={!reachable} onClick={onOpenModels}>
                  {t("ollama.goModels")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>

      <h3 className="models-section">{t("ollama.os")}</h3>
      <div className="guide-os">
        <article>
          <strong>{t("ollama.windows")}</strong>
          <p>{t("ollama.windowsBody")}</p>
        </article>
        <article>
          <strong>{t("ollama.mac")}</strong>
          <p>{t("ollama.macBody")}</p>
        </article>
        <article>
          <strong>{t("ollama.linux")}</strong>
          <p>{t("ollama.linuxBody")}</p>
        </article>
      </div>

      <article className="spec-card">
        <p>{t("ollama.noteFree")}</p>
        <p className="meta">{t("ollama.noteLocal")}</p>
        <p className="meta">{t("ollama.noteOptional")}</p>
      </article>
    </section>
  );
}
