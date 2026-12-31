import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { PasswordField } from "./PasswordField";
import { localizeBackend, roleName, useI18n } from "./i18n";
import type { AuthUser, DeletionPlan, LoginAccount } from "./types";

function SuccessorSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: LoginAccount[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="field">
      {t("admin.successor")}
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">{t("admin.choose")}</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.display_name} (@{a.username}) · {roleName(a.role, "short")}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DeleteAccountDialog({
  account,
  onClose,
  onDeleted,
}: {
  account: { id: string; username: string; display_name: string };
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [passwordRequired, setPasswordRequired] = useState(true);
  const [mode, setMode] = useState<"transfer" | "all">("transfer");
  const [successor, setSuccessor] = useState("");
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.deletionPlan(account.id), api.listLoginAccounts()])
      .then(([next, dir]) => {
        setPlan(next);
        setPasswordRequired(next.is_admin || dir.password_required);
      })
      .catch((e) => setError(String(e)));
  }, [account.id]);

  const canTransfer = Boolean(plan && plan.members.length > 0 && plan.successors.length > 0);
  const transferring = canTransfer && mode === "transfer";
  const ready =
    plan !== null &&
    (!passwordRequired || password !== "") &&
    (!plan.is_admin || typed.trim() === plan.confirm_text) &&
    (!transferring || successor !== "");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!plan || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount({
        accountId: account.id,
        password,
        confirm: typed,
        successorId: transferring ? successor : null,
        expectedMembers: transferring ? [] : plan.members.map((m) => m.id),
      });
      await onDeleted();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={busy ? undefined : onClose}>
      <form className="modal delete-modal" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <h3>{t("del.title", { name: account.display_name })}</h3>
        {plan && (
          <>
            <p>{t("del.lead", { count: plan.own_notes })}</p>
            {canTransfer && (
              <div className="pick-list" role="radiogroup" aria-label={t("del.choice")}>
                <label className="pick-row">
                  <input type="radio" name="mode" checked={mode === "transfer"} onChange={() => setMode("transfer")} />
                  <span>
                    <strong>{t("del.transfer")}</strong>
                    <small>{t("del.transferHint")}</small>
                  </span>
                </label>
                <label className="pick-row">
                  <input type="radio" name="mode" checked={mode === "all"} onChange={() => setMode("all")} />
                  <span>
                    <strong>{t("del.all", { count: plan.members.length + 1 })}</strong>
                    <small>{t("del.allHint")}</small>
                  </span>
                </label>
              </div>
            )}
            {transferring && (
              <SuccessorSelect accounts={plan.successors} value={successor} onChange={setSuccessor} />
            )}
            {!transferring && plan.members.length > 0 && (
              <div className="danger-box">
                <strong>{t("del.members", { count: plan.members.length, notes: plan.member_notes })}</strong>
                <ul>
                  {plan.members.map((m) => (
                    <li key={m.id}>
                      {m.display_name} (@{m.username}) · {roleName(m.role, "short")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {plan.last_admin && !transferring && <p className="danger-text">{t("del.last")}</p>}
            {passwordRequired && (
              <PasswordField
                label={plan.is_admin ? t("del.ownPassword") : t("del.password")}
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                required
              />
            )}
            {plan.is_admin && (
              <label className="field">
                <span>
                  {t("del.type")} <code>{plan.confirm_text}</code>
                </span>
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
              </label>
            )}
          </>
        )}
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </button>
          <button type="submit" className="danger" disabled={busy || !ready}>
            {busy ? t("deletingProfile") : t("profile.delete")}
          </button>
        </div>
      </form>
    </div>
  );
}

export function TransferAdminDialog({
  me,
  token,
  onClose,
  onDone,
}: {
  me: AuthUser;
  token: string;
  onClose: () => void;
  onDone: (user: AuthUser) => void;
}) {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<LoginAccount[] | null>(null);
  const [successor, setSuccessor] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .deletionPlan(me.id)
      .then((plan) => setAccounts(plan.successors))
      .catch((e) => setError(String(e)));
  }, [me.id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api.transferAdmin(token, successor, password));
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={busy ? undefined : onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <h3>{t("admin.transfer")}</h3>
        <p>{t("admin.transferLead")}</p>
        {accounts?.length === 0 ? (
          <p className="empty">{t("admin.nobody")}</p>
        ) : (
          <>
            <SuccessorSelect accounts={accounts ?? []} value={successor} onChange={setSuccessor} />
            <PasswordField
              label={t("del.ownPassword")}
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              required
            />
          </>
        )}
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={busy || !successor || !password}>
            {t("admin.transfer")}
          </button>
        </div>
      </form>
    </div>
  );
}
