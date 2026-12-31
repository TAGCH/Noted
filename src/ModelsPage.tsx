import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { localizeBackend, tryTranslate, useI18n } from "./i18n";
import type { AiModelBoard, AiModelCard, MachineSpec } from "./types";

export function ModelsPage({
  hidden,
  onChanged,
  onOpenGuide,
}: {
  hidden?: boolean;
  onChanged?: () => void;
  onOpenGuide?: () => void;
}) {
  const { t } = useI18n();
  const [board, setBoard] = useState<AiModelBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      setBoard(await api.aiModelBoard());
    } catch (err) {
      setError(String(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!hidden) void load();
  }, [hidden, load]);

  async function activate(model: AiModelCard) {
    if (model.verdict === "no") return;
    if (model.verdict === "tight" && !window.confirm(t("models.tightConfirm"))) return;
    setBusyId(model.id);
    setError(null);
    setNote(null);
    try {
      if (!model.installed) {
        setNote(t("models.installing"));
        await api.pullAiModel(model.id);
      }
      const message = await api.setAiModel(model.id);
      setNote(message);
      await load();
      onChanged?.();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  const chat = board?.models.filter((m) => m.kind !== "embed") ?? [];
  const embed = board?.models.filter((m) => m.kind === "embed") ?? [];

  return (
    <section className={`settings-page models-page${hidden ? " is-hidden" : ""}`}>
      <header className="settings-head">
        <div>
          <h2>{t("models.title")}</h2>
          <p>{t("models.lead")}</p>
        </div>
        <button type="button" className="secondary" disabled={checking} onClick={() => void load()}>
          {checking ? t("models.checking") : t("models.recheck")}
        </button>
      </header>

      {board && (
        <article className="spec-card">
          {board.machine.checked ? (
            <p>
              {t("models.specRam", { ram: board.machine.ram_gb })}
              {" · "}
              {t("models.specFree", { ram: board.machine.available_ram_gb })}
              {" · "}
              {t("models.specCpu", { cores: board.machine.cpu_cores })}
            </p>
          ) : (
            <p>{t("models.specFail")}</p>
          )}
          <p className={board.ollama_ok ? "ok-msg" : "settings-error"}>{localizeBackend(board.ollama_message)}</p>
          {!board.ollama_ok && <p className="meta">{t("models.needOllama")}</p>}
          {!board.ollama_ok && onOpenGuide && (
            <div className="guide-actions">
              <button type="button" className="secondary" onClick={onOpenGuide}>
                {t("models.openGuide")}
              </button>
            </div>
          )}
        </article>
      )}

      {error && <p className="settings-error">{localizeBackend(error)}</p>}
      {note && <p className="ok-msg">{localizeBackend(note)}</p>}

      {!board && checking && <p className="meta">{t("models.checking")}</p>}
      {board && chat.length === 0 && embed.length === 0 && <p className="meta">{t("models.empty")}</p>}

      {board && chat.length > 0 && (
        <>
          <h3 className="models-section">{t("models.chat")}</h3>
          <div className="model-grid">
            {chat.map((model) => (
              <ModelCard
                key={model.id}
                model={model}
                machine={board.machine}
                busy={busyId === model.id}
                disabled={Boolean(busyId) || !board.ollama_ok}
                onUse={() => void activate(model)}
              />
            ))}
          </div>
        </>
      )}
      {board && embed.length > 0 && (
        <>
          <h3 className="models-section">{t("models.embed")}</h3>
          <div className="model-grid">
            {embed.map((model) => (
              <ModelCard
                key={model.id}
                model={model}
                machine={board.machine}
                busy={busyId === model.id}
                disabled={Boolean(busyId) || !board.ollama_ok}
                onUse={() => void activate(model)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function ModelCard({
  model,
  machine,
  busy,
  disabled,
  onUse,
}: {
  model: AiModelCard;
  machine: MachineSpec;
  busy: boolean;
  disabled: boolean;
  onUse: () => void;
}) {
  const { t } = useI18n();
  const desc = tryTranslate(`model.${model.id}.desc`);
  const blocked = model.verdict === "no";
  const reason =
    tryTranslate(`models.reason.${model.verdict}`, { ram: machine.ram_gb, need: model.min_ram_gb }) ??
    localizeBackend(model.verdict_reason);
  const label = model.active
    ? t("models.active")
    : busy
      ? model.installed
        ? t("models.using")
        : t("models.installing")
      : model.installed
        ? t("models.use")
        : t("models.installUse");
  return (
    <article className={`model-card${model.active ? " on" : ""}${blocked ? " blocked" : ""}`}>
      <div className="model-card-top">
        <strong>{model.id}</strong>
        <span className={`verdict ${model.verdict}`}>
          {tryTranslate(`models.verdict.${model.verdict}`) ?? model.verdict}
        </span>
      </div>
      {desc && <p>{desc}</p>}
      <p className="meta">
        {model.params} · {t("models.needRam", { ram: model.min_ram_gb })} · {t("models.size", { size: model.size_gb })}
      </p>
      <p className="meta">{reason}</p>
      <div className="model-card-foot">
        <span className="role-pill">{model.installed ? t("models.installed") : t("models.missing")}</span>
        {model.active ? (
          <span className="role-pill on">{t("models.active")}</span>
        ) : (
          <button type="button" disabled={disabled || blocked || busy} title={blocked ? t("models.blocked") : undefined} onClick={onUse}>
            {label}
          </button>
        )}
      </div>
    </article>
  );
}
