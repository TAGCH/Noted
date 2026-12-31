import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { DeleteAccountDialog, TransferAdminDialog } from "./AccountDialogs";
import { useAuth } from "./authContext";
import { EXTENSIONS, type ExtensionId } from "./extensions";
import { localizeBackend, translate, useI18n, roleName, type MsgKey } from "./i18n";
import type { AuthUser, TransferResult } from "./types";

function extText(id: string, part: "name" | "desc") {
  return translate(`ext.${id}.${part}` as MsgKey);
}

export function SettingsPage({ hidden, onContentImported }: { hidden?: boolean; onContentImported?: () => void }) {
  const { user, token, isAdmin, refreshUser, logout } = useAuth();
  const [tab, setTab] = useState<"extensions" | "account" | "users">("extensions");
  const [error, setError] = useState<string | null>(null);

  const { t } = useI18n();
  if (!user || !token) return null;

  return (
    <section className={`settings-page${hidden ? " is-hidden" : ""}`}>
      <header className="settings-head">
        <div>
          <h2>{t("nav.settings")}</h2>
          <p>{t("settings.lead")}</p>
        </div>
        <div className="view-tabs">
          <button type="button" className={tab === "extensions" ? "tab on" : "tab"} onClick={() => setTab("extensions")}>
            {t("tab.extensions")}
          </button>
          <button type="button" className={tab === "account" ? "tab on" : "tab"} onClick={() => setTab("account")}>
            {t("tab.account")}
          </button>
          {isAdmin && (
            <button type="button" className={tab === "users" ? "tab on" : "tab"} onClick={() => setTab("users")}>
              {t("tab.users")}
            </button>
          )}
        </div>
      </header>
      {error && <p className="settings-error">{localizeBackend(error)}</p>}
      {tab === "extensions" && (
        <ExtensionsPanel
          token={token}
          user={user}
          isAdmin={isAdmin}
          onUpdated={(next) => {
            setError(null);
            refreshUser(next);
          }}
          onError={setError}
          onContentImported={onContentImported}
          onSignedOut={() => {
            void logout();
          }}
        />
      )}
      {tab === "account" && (
        <>
          <AccountPanel token={token} user={user} onError={setError} />
          <DangerZone token={token} user={user} isAdmin={isAdmin} />
        </>
      )}
      {tab === "users" && isAdmin && (
        <UsersPanel token={token} me={user} onError={setError} onMeUpdated={refreshUser} />
      )}
    </section>
  );
}

function ExtensionsPanel({
  token,
  user,
  isAdmin,
  onUpdated,
  onError,
  onContentImported,
  onSignedOut,
}: {
  token: string;
  user: AuthUser;
  isAdmin: boolean;
  onUpdated: (user: AuthUser) => void;
  onError: (msg: string | null) => void;
  onContentImported?: () => void;
  onSignedOut: () => void;
}) {
  const enabled = new Set(user.enabled_extensions);
  const [busy, setBusy] = useState<string | null>(null);
  const { t } = useI18n();

  async function toggle(id: ExtensionId) {
    const next = enabled.has(id)
      ? user.enabled_extensions.filter((x) => x !== id)
      : [...user.enabled_extensions, id];
    setBusy(id);
    onError(null);
    try {
      const updated = await api.setUserExtensions(token, next);
      onUpdated(updated);
    } catch (e) {
      onError(String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      {isAdmin && (
        <p className="meta settings-note">
          {t("ext.note")}
        </p>
      )}
    <div className="ext-grid">
      {EXTENSIONS.map((ext) => {
        const on = enabled.has(ext.id);
        return (
          <article key={ext.id} className={`ext-card${on ? " on" : ""}`}>
            <div>
              <h3>{extText(ext.id, "name")}</h3>
              <p>{extText(ext.id, "desc")}</p>
            </div>
            <button
              type="button"
              className={`switch${on ? " on" : ""}`}
              role="switch"
              aria-checked={on}
              aria-label={extText(ext.id, "name")}
              disabled={busy === ext.id}
              onClick={() => void toggle(ext.id)}
            >
              <span className="switch-knob" />
            </button>
          </article>
        );
      })}
    </div>
      <TransferCard token={token} isAdmin={isAdmin} onContentImported={onContentImported} onProfile={(result) => {
        if (!result.still_signed_in) {
          onSignedOut();
          return;
        }
        if (result.user) onUpdated(result.user);
      }} />
    </div>
  );
}

function TransferCard({
  token,
  isAdmin,
  onContentImported,
  onProfile,
}: {
  token: string;
  isAdmin: boolean;
  onContentImported?: () => void;
  onProfile: (result: TransferResult) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  async function run(id: string, action: () => Promise<TransferResult>) {
    setBusy(id);
    setNote(null);
    setError(null);
    try {
      const result = await action();
      if (result.cancelled) return;
      setNote(result.message);
      if (result.kind === "content" && id === "import") onContentImported?.();
      if (result.kind === "profile") onProfile(result);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="ext-card transfer-card">
      <div>
        <h3>{t("transfer.title")}</h3>
        <p>{isAdmin ? t("transfer.leadAdmin") : t("transfer.lead")}</p>
      </div>
      <div className="transfer-actions">
        <button type="button" disabled={busy !== null} onClick={() => void run("content", () => api.exportContent(token))}>
          {busy === "content" ? t("transfer.contentBusy") : t("transfer.content")}
        </button>
        {isAdmin && (
          <button type="button" className="secondary" disabled={busy !== null} onClick={() => void run("profile", () => api.exportProfile(token))}>
            {busy === "profile" ? t("transfer.profileBusy") : t("transfer.profile")}
          </button>
        )}
        <button type="button" className="secondary" disabled={busy !== null} onClick={() => void run("import", () => api.importTransfer(token))}>
          {busy === "import" ? t("transfer.importBusy") : t("transfer.import")}
        </button>
      </div>
      {note && <p className="ok-msg">{localizeBackend(note)}</p>}
      {error && <p className="settings-error">{localizeBackend(error)}</p>}
    </article>
  );
}

function AccountPanel({
  token,
  user,
  onError,
}: {
  token: string;
  user: AuthUser;
  onError: (msg: string | null) => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const { t } = useI18n();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      onError(translate("passwordMismatch"));
      return;
    }
    setBusy(true);
    setOk(false);
    onError(null);
    try {
      await api.changePassword(token, { currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      setOk(true);
    } catch (err) {
      onError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="settings-form" onSubmit={onSubmit}>
      <div className="account-card">
        <div className="avatar lg">{initials(user.display_name)}</div>
        <div>
          <strong>{user.display_name}</strong>
          <div className="meta">
            @{user.username} · {roleName(user.role)}
          </div>
        </div>
      </div>
      <h3>{t("changePassword")}</h3>
      <label className="field">
        {t("currentPassword")}
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </label>
      <label className="field">
        {t("newPassword")}
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </label>
      <label className="field">
        {t("confirmPassword")}
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      {ok && <p className="ok-msg">{t("passwordChanged")}</p>}
      <button type="submit" disabled={busy}>
        {busy ? t("savingPassword") : t("savePassword")}
      </button>
    </form>
  );
}

function DangerZone({ token, user, isAdmin }: { token: string; user: AuthUser; isAdmin: boolean }) {
  const { refreshUser, refreshStatus } = useAuth();
  const [dialog, setDialog] = useState<"delete" | "transfer" | null>(null);
  const { t } = useI18n();
  return (
    <section className="danger-zone">
      {isAdmin && (
        <div>
          <strong>{t("admin.transfer")}</strong>
          <p className="meta">{t("admin.transferLead")}</p>
          <button type="button" className="secondary" onClick={() => setDialog("transfer")}>
            {t("admin.transfer")}
          </button>
        </div>
      )}
      <div>
        <strong>{t("del.mine")}</strong>
        <p className="meta">{isAdmin ? t("del.mineAdmin") : t("del.mineLead")}</p>
        <button type="button" className="danger" onClick={() => setDialog("delete")}>
          {t("del.mine")}
        </button>
      </div>
      {dialog === "delete" && (
        <DeleteAccountDialog account={user} onClose={() => setDialog(null)} onDeleted={refreshStatus} />
      )}
      {dialog === "transfer" && (
        <TransferAdminDialog
          me={user}
          token={token}
          onClose={() => setDialog(null)}
          onDone={(next) => {
            setDialog(null);
            refreshUser(next);
          }}
        />
      )}
    </section>
  );
}

function LoginPolicyCard({ token }: { token: string }) {
  const [required, setRequired] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;
    api
      .listLoginAccounts()
      .then((dir) => {
        if (!cancelled) setRequired(dir.password_required);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(next: boolean) {
    if (next === required) return;
    setBusy(true);
    setSaved(null);
    setError(null);
    try {
      const value = await api.setPasswordRequired(token, next);
      setRequired(value);
      setSaved(value ? t("policy.on") : t("policy.off"));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="ext-card policy-card">
      <div>
        <h3>{t("policy.title")}</h3>
        <p>{t("policy.lead")}</p>
        {saved && <p className="ok-msg">{localizeBackend(saved)}</p>}
        {error && <p className="settings-error">{localizeBackend(error)}</p>}
      </div>
      <div className="policy-actions">
        <button type="button" className={required ? "" : "secondary"} disabled={busy || required === null} onClick={() => void save(true)}>
          {t("policy.required")}
        </button>
        <button
          type="button"
          className={required === false ? "" : "secondary"}
          disabled={busy || required === null}
          onClick={() => void save(false)}
        >
          {t("policy.optional")}
        </button>
      </div>
    </article>
  );
}

function UsersPanel({
  token,
  me,
  onError,
  onMeUpdated,
}: {
  token: string;
  me: AuthUser;
  onError: (msg: string | null) => void;
  onMeUpdated: (user: AuthUser) => void;
}) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("agent");
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();

  async function reload() {
    setUsers(await api.listUsers(token));
  }

  useEffect(() => {
    reload().catch((e) => onError(String(e)));
  }, [token]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError(null);
    try {
      await api.createUser(token, { username, displayName, password, role });
      setUsername("");
      setDisplayName("");
      setPassword("");
      setRole("agent");
      await reload();
    } catch (err) {
      onError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="users-panel">
      <LoginPolicyCard token={token} />
      <form className="settings-form create-user" onSubmit={onCreate}>
        <h3>{t("addUser")}</h3>
        <div className="form-row">
          <label className="field">
            {t("displayName")}
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          </label>
          <label className="field">
            {t("username")}
            <input value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            {t("password")}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="field">
            {t("role")}
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="agent">{t("role.agent")}</option>
              <option value="admin">{t("role.admin")}</option>
            </select>
          </label>
        </div>
        <button type="submit" disabled={busy}>
          {t("createAccount")}
        </button>
      </form>
      <div className="user-list">
        {users.map((u) => (
          <article key={u.id} className={`user-row${u.disabled ? " off" : ""}`}>
            <div className="avatar">{initials(u.display_name)}</div>
            <div className="user-row-main">
              <strong>
                {u.display_name}
                {u.id === me.id ? t("you") : ""}
              </strong>
              <div className="meta">
                @{u.username} · {roleName(u.role, "short")}
                {u.disabled ? t("disabledMark") : ""}
              </div>
              <div className="ext-mini">
                {EXTENSIONS.map((ext) => {
                  const on = u.enabled_extensions.includes(ext.id);
                  return (
                    <button
                      key={ext.id}
                      type="button"
                      className={`ext-chip${on ? " on" : ""}`}
                      title={extText(ext.id, "desc")}
                      onClick={async () => {
                        onError(null);
                        try {
                          const next = on
                            ? u.enabled_extensions.filter((id) => id !== ext.id)
                            : [...u.enabled_extensions, ext.id];
                          const updated = await api.setUserExtensions(token, next, u.id);
                          if (updated.id === me.id) onMeUpdated(updated);
                          await reload();
                        } catch (e) {
                          onError(String(e));
                        }
                      }}
                    >
                      {extText(ext.id, "name")}
                    </button>
                  );
                })}
              </div>
            </div>
            {u.id !== me.id && (
              <button
                type="button"
                className={u.disabled ? "" : "secondary"}
                onClick={async () => {
                  onError(null);
                  try {
                    const next = await api.setUserDisabled(token, u.id, !u.disabled);
                    if (next.id === me.id) onMeUpdated(next);
                    await reload();
                  } catch (e) {
                    onError(String(e));
                  }
                }}
              >
                {u.disabled ? t("enable") : t("disable")}
              </button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}
