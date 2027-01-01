import { useEffect, useState } from "react";
import { api } from "./api";
import { localizeBackend, roleName, useI18n } from "./i18n";
import { inheritedGrants } from "./shares";
import type { Grant, LoginAccount, Shares } from "./types";

export type ShareTarget = { kind: "note" | "category"; path: string; title: string };

export function ShareDialog({
  target,
  meId,
  shares,
  onClose,
  onSaved,
}: {
  target: ShareTarget;
  meId: string;
  shares: Shares;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<LoginAccount[] | null>(null);
  const [grants, setGrants] = useState<Record<string, Grant>>(() => ({ ...shares[target.path] }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCategory = target.kind === "category";
  const inherited = inheritedGrants(target.path, shares);

  useEffect(() => {
    api
      .listLoginAccounts()
      .then((dir) => setAccounts(dir.accounts.filter((a) => a.id !== meId)))
      .catch((e) => setError(String(e)));
  }, [meId]);

  function setRole(id: string, role: string) {
    setGrants((prev) => {
      const next = { ...prev };
      if (role === "none") delete next[id];
      else next[id] = { edit: role === "edit", export: prev[id]?.export ?? true };
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.shareItem(target.path, grants);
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
        <h3>{t(isCategory ? "share.titleCat" : "share.title", { title: target.title })}</h3>
        <p className="meta">{t(isCategory ? "share.leadCat" : "share.lead")}</p>
        {accounts?.length === 0 && <p className="empty">{t("share.nobody")}</p>}
        <div className="pick-list">
          {accounts?.map((a) => {
            const grant = grants[a.id];
            const above = inherited.get(a.id);
            return (
              <div key={a.id} className={`share-row${grant ? " on" : ""}`}>
                <div className="share-row-main">
                  <span className="share-who">
                    <strong>{a.display_name}</strong>
                    <small>
                      @{a.username} · {roleName(a.role, "short")}
                      {a.disabled ? t("disabledMark") : ""}
                    </small>
                  </span>
                  <select
                    value={grant ? (grant.edit ? "edit" : "view") : "none"}
                    aria-label={t("share.roleOf", { name: a.display_name })}
                    onChange={(e) => setRole(a.id, e.target.value)}
                  >
                    <option value="none">{t("share.none")}</option>
                    <option value="view">{t("share.view")}</option>
                    <option value="edit">{t(isCategory ? "share.editCat" : "share.edit")}</option>
                  </select>
                </div>
                {grant && (
                  <label className="share-export">
                    <input
                      type="checkbox"
                      checked={grant.export}
                      onChange={(e) =>
                        setGrants((prev) => ({ ...prev, [a.id]: { ...grant, export: e.target.checked } }))
                      }
                    />
                    {t("share.allowExport")}
                  </label>
                )}
                {above && (
                  <small>
                    {t("share.inherited", {
                      from: above.from,
                      role: [
                        t(above.grant.edit ? "share.edit" : "share.view"),
                        ...(above.grant.export ? [t("share.allowExport")] : []),
                      ].join(" · "),
                    })}
                  </small>
                )}
              </div>
            );
          })}
        </div>
        <p className="meta">{t("share.ownerOnly")}</p>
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
