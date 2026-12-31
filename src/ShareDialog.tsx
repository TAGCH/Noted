import { useEffect, useState } from "react";
import { api } from "./api";
import { localizeBackend, roleName, useI18n } from "./i18n";
import type { LoginAccount } from "./types";

export function ShareDialog({
  title,
  path,
  meId,
  sharedWith,
  onClose,
  onSaved,
}: {
  title: string;
  path: string;
  meId: string;
  sharedWith: string[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<LoginAccount[] | null>(null);
  const [picked, setPicked] = useState(() => new Set(sharedWith));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listLoginAccounts()
      .then((dir) => setAccounts(dir.accounts.filter((a) => a.id !== meId)))
      .catch((e) => setError(String(e)));
  }, [meId]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.shareNote(path, [...picked]);
      await onSaved();
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={busy ? undefined : onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h3>{t("share.title", { title })}</h3>
        <p className="meta">{t("share.lead")}</p>
        {accounts?.length === 0 && <p className="empty">{t("share.nobody")}</p>}
        <div className="pick-list">
          {accounts?.map((a) => (
            <label key={a.id} className="pick-row">
              <input type="checkbox" checked={picked.has(a.id)} onChange={() => toggle(a.id)} />
              <span>
                <strong>{a.display_name}</strong>
                <small>
                  @{a.username} · {roleName(a.role, "short")}
                  {a.disabled ? t("disabledMark") : ""}
                </small>
              </span>
            </label>
          ))}
        </div>
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={busy || !accounts?.length}>
            {t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
