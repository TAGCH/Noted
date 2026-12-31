import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Brand } from "./Brand";
import { useAuth } from "./authContext";
import { LanguageSwitch, localizeBackend, roleName, translate, useI18n } from "./i18n";
import type { LoginAccount, TrashedAccount } from "./types";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready, needsSetup, user, error } = useAuth();
  const [entered, setEntered] = useState(false);
  const hadUser = useRef(false);

  useEffect(() => {
    if (user) {
      hadUser.current = true;
      return;
    }
    if (hadUser.current) {
      hadUser.current = false;
      setEntered(false);
    }
  }, [user]);

  if (!ready) return <Landing busy error={error} />;
  if (!user && !entered) {
    return <Landing needsSetup={needsSetup} onStart={() => setEntered(true)} />;
  }
  if (!user && needsSetup) return <SetupForm onBack={() => setEntered(false)} />;
  if (!user) return <LoginForm onBack={() => setEntered(false)} />;
  return <>{children}</>;
}

function Landing({
  needsSetup,
  busy,
  error,
  onStart,
}: {
  needsSetup?: boolean;
  busy?: boolean;
  error?: string | null;
  onStart?: () => void;
}) {
  const { t } = useI18n();
  const { refreshStatus } = useAuth();
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);

  async function importProfile() {
    setImportBusy(true);
    setImportError(null);
    setImportNote(null);
    try {
      const result = await api.bootstrapImportProfile();
      if (result.cancelled) return;
      setImportNote(result.message);
      await refreshStatus();
      onStart?.();
    } catch (err) {
      setImportError(String(err));
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <div className="landing">
      <section className="landing-hero">
        <Brand className="landing-brand" />
        <p className="landing-kicker">{t("landing.kicker")}</p>
        <h1>{t("landing.title")}</h1>
        <p className="landing-lead">{t("landing.lead")}</p>
      </section>
      <section className="landing-side">
        <div className="landing-lang">
          <LanguageSwitch />
        </div>
        <h2>{t("landing.start")}</h2>
        <ul className="feature-list">
          <li>
            <span className="feature-mark" aria-hidden="true">
              <SearchIcon />
            </span>
            <span>
              <strong>{t("landing.search")}</strong>
              <small>{t("landing.searchHint")}</small>
            </span>
          </li>
          <li>
            <span className="feature-mark" aria-hidden="true">
              <NoteIcon />
            </span>
            <span>
              <strong>{t("landing.write")}</strong>
              <small>{t("landing.writeHint")}</small>
            </span>
          </li>
          <li>
            <span className="feature-mark" aria-hidden="true">
              <SparkIcon />
            </span>
            <span>
              <strong>{t("landing.ask")}</strong>
              <small>{t("landing.askHint")}</small>
            </span>
          </li>
          <li>
            <span className="feature-mark" aria-hidden="true">
              <ScanIcon />
            </span>
            <span>
              <strong>{t("landing.ocr")}</strong>
              <small>{t("landing.ocrHint")}</small>
            </span>
          </li>
        </ul>
        {(error || importError) && (
          <p className="auth-error">{localizeBackend(error || importError || "")}</p>
        )}
        {importNote && <p className="ok-msg">{localizeBackend(importNote)}</p>}
        <div className="landing-actions">
          <button type="button" className="landing-cta" disabled={busy || !onStart} onClick={onStart}>
            {busy ? t("landing.opening") : needsSetup ? t("landing.first") : t("landing.choose")}
          </button>
          <button
            type="button"
            className="secondary landing-secondary"
            disabled={busy || importBusy}
            onClick={() => void importProfile()}
          >
            {importBusy ? t("landing.importBusy") : t("landing.importProfile")}
          </button>
          <p className="landing-import-hint">{t("landing.importHint")}</p>
        </div>
      </section>
    </div>
  );
}

function SetupForm({ onBack }: { onBack: () => void }) {
  const { setupAdmin } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError(t("passwordMismatchSetup"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setupAdmin(username, displayName, password);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={onSubmit}>
        <div className="auth-tools">
          <LanguageSwitch />
        </div>
        <Brand className="auth-brand" />
        <h1>{t("setup.title")}</h1>
        <p className="gate-lead">{t("setup.lead")}</p>
        <label className="field">
          {t("displayName")}
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoFocus required />
        </label>
        <label className="field">
          {t("usernameRule")}
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <PasswordField
          label={t("passwordRule")}
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          required
        />
        <PasswordField
          label={t("confirmPasswordShort")}
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          required
        />
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <button type="submit" disabled={busy}>
          {busy ? t("creating") : t("createAndEnter")}
        </button>
        <button type="button" className="secondary gate-home-below" onClick={onBack}>
          {t("home")}
        </button>
      </form>
    </div>
  );
}

type ProfileDialog =
  | null
  | { kind: "edit"; account: LoginAccount }
  | { kind: "delete"; account: LoginAccount }
  | { kind: "trash" };

function LoginForm({ onBack }: { onBack: () => void }) {
  const { login } = useAuth();
  const [accounts, setAccounts] = useState<LoginAccount[] | null>(null);
  const [trashed, setTrashed] = useState<TrashedAccount[]>([]);
  const [passwordRequired, setPasswordRequired] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [manualUsername, setManualUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ProfileDialog>(null);
  const { t } = useI18n();

  const reload = useCallback(async () => {
    const [dir, trash] = await Promise.all([api.listLoginAccounts(), api.listTrashedAccounts()]);
    setAccounts(dir.accounts);
    setPasswordRequired(dir.password_required);
    setTrashed(trash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    reload()
      .catch((err) => {
        if (!cancelled) setLoadError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const selected = accounts?.find((a) => a.id === selectedId) ?? null;
  const others = accounts?.filter((a) => a.id !== selectedId) ?? [];
  const username = selected?.username ?? manualUsername.trim();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username) {
      setError(t("pickAccountFirst"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function choose(account: LoginAccount) {
    if (account.disabled || busy) return;
    setError(null);
    if (!passwordRequired) {
      setBusy(true);
      try {
        await login(account.username, "");
      } catch (err) {
        setError(String(err));
      } finally {
        setBusy(false);
      }
      return;
    }
    setSelectedId(account.id);
    setPassword("");
  }

  return (
    <div className="gate">
      <header className="gate-bar">
        <button type="button" className="gate-back" onClick={onBack}>
          {t("home")}
        </button>
        <Brand />
        <LanguageSwitch />
      </header>
      <div className="gate-body">
        <h1>{t("chooseProfile")}</h1>
        <p className="gate-lead">
          {passwordRequired ? t("profilePassword") : busy ? t("signingIn") : t("profileClick")}
        </p>

        {accounts === null && !loadError && <p className="gate-lead">{t("loadingProfiles")}</p>}
        {loadError && (
          <form className="auth-card" onSubmit={onSubmit}>
            <label className="field">
              {t("username")}
              <input
                value={manualUsername}
                onChange={(e) => setManualUsername(e.target.value)}
                autoFocus
                autoComplete="username"
                required
              />
            </label>
            <PasswordField
              label={t("password")}
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              required
            />
            {error && <p className="auth-error">{localizeBackend(error)}</p>}
            <button type="submit" disabled={busy || !username}>
              {busy ? t("entering") : t("enter")}
            </button>
          </form>
        )}
        {accounts && !selected && (
          <>
            {accounts.length === 0 && <p className="gate-lead">{t("noAccounts")}</p>}
            {accounts.length > 0 && (
              <div className="profile-grid" role="listbox" aria-label={t("chooseProfile")}>
                {accounts.map((account) => (
                  <ProfileTile
                    key={account.id}
                    account={account}
                    onChoose={choose}
                    disabled={busy}
                    onEdit={() => setDialog({ kind: "edit", account })}
                    onDelete={() => setDialog({ kind: "delete", account })}
                  />
                ))}
              </div>
            )}
            {error && <p className="auth-error">{localizeBackend(error)}</p>}
            <button type="button" className="profile-trash-btn" onClick={() => setDialog({ kind: "trash" })}>
              <TrashIcon />
              {trashed.length ? t("profile.trashCount", { count: trashed.length }) : t("profile.trash")}
            </button>
          </>
        )}

        {selected && (
          <form className="profile-stage" onSubmit={onSubmit}>
            <div className="profile-stage-card">
              <div className="profile-stage-id">
                <span className="avatar xl" style={{ background: avatarColor(selected.username) }}>
                  {initials(selected.display_name)}
                </span>
                <strong>{selected.display_name}</strong>
                <span className="role-pill">@{selected.username}</span>
                <span className="role-pill">{roleName(selected.role, "short")}</span>
              </div>
              <div className="profile-stage-form">
                <PasswordField
                  label={t("password")}
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                  autoFocus
                  required
                />
                {error && <p className="auth-error">{localizeBackend(error)}</p>}
                <button type="submit" disabled={busy || !password}>
                  {busy ? t("entering") : t("enter")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setSelectedId(null);
                    setPassword("");
                    setError(null);
                  }}
                >
                  {t("backToProfiles")}
                </button>
              </div>
            </div>
            {others.length > 0 && (
              <div className="profile-switch">
                <span>{t("otherProfiles")}</span>
                <div className="profile-grid compact" role="listbox" aria-label={t("switchProfile")}>
                  {others.map((account) => (
                    <ProfileTile key={account.id} account={account} onChoose={choose} compact />
                  ))}
                </div>
              </div>
            )}
          </form>
        )}
      </div>

      {dialog?.kind === "edit" && (
        <ProfileEditDialog
          account={dialog.account}
          passwordRequired={passwordRequired}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await reload();
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <ProfileDeleteDialog
          account={dialog.account}
          passwordRequired={passwordRequired}
          onClose={() => setDialog(null)}
          onDeleted={async () => {
            setDialog(null);
            if (selectedId === dialog.account.id) setSelectedId(null);
            await reload();
          }}
        />
      )}
      {dialog?.kind === "trash" && (
        <ProfileTrashDialog
          items={trashed}
          onClose={() => setDialog(null)}
          onChanged={async () => {
            await reload();
          }}
        />
      )}
    </div>
  );
}

function ProfileTile({
  account,
  onChoose,
  compact,
  disabled,
  onEdit,
  onDelete,
}: {
  account: LoginAccount;
  onChoose: (account: LoginAccount) => void;
  compact?: boolean;
  disabled?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const showActions = Boolean(onEdit || onDelete) && !compact && !account.disabled;

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest(`[data-profile-menu="${account.id}"]`)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [account.id, menuOpen]);

  return (
    <div className={`profile-card${compact ? " compact" : ""}`} data-profile-menu={account.id}>
      {showActions && (
        <div className="profile-menu">
          <button
            type="button"
            className="profile-menu-btn"
            aria-label={t("profile.menu")}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((open) => !open);
            }}
          >
            <MoreIcon />
          </button>
          {menuOpen && (
            <div className="profile-menu-pop">
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                >
                  {t("profile.edit")}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className="danger-text"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                >
                  {t("profile.delete")}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        role="option"
        className="profile-tile"
        disabled={account.disabled || disabled}
        onClick={() => onChoose(account)}
      >
        <span className={compact ? "avatar lg" : "avatar xl"} style={{ background: avatarColor(account.username) }}>
          {initials(account.display_name)}
        </span>
        <strong>{account.display_name}</strong>
        <span className="role-pill">
          {account.disabled ? translate("disabled") : roleName(account.role, "short")}
        </span>
      </button>
    </div>
  );
}

function ProfileEditDialog({
  account,
  passwordRequired,
  onClose,
  onSaved,
}: {
  account: LoginAccount;
  passwordRequired: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [displayName, setDisplayName] = useState(account.display_name);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.updateLoginAccount(account.id, displayName, password);
      await onSaved();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <h3>{t("profile.editTitle")}</h3>
        <p>{t("profile.editLead", { name: account.display_name })}</p>
        <label className="field">
          {t("displayName")}
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoFocus required />
        </label>
        {passwordRequired && (
          <PasswordField
            label={t("profile.confirmPassword")}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            required
          />
        )}
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={busy || !displayName.trim() || (passwordRequired && !password)}>
            {busy ? t("savingProfile") : t("profile.saveEdit")}
          </button>
        </div>
      </form>
    </div>
  );
}

function ProfileDeleteDialog({
  account,
  passwordRequired,
  onClose,
  onDeleted,
}: {
  account: LoginAccount;
  passwordRequired: boolean;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.trashLoginAccount(account.id, password);
      await onDeleted();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <h3>{t("profile.deleteTitle")}</h3>
        <p>{t("profile.deleteLead", { name: account.display_name })}</p>
        {passwordRequired && (
          <PasswordField
            label={t("profile.confirmPassword")}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            autoFocus
            required
          />
        )}
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="submit" className="danger" disabled={busy || (passwordRequired && !password)}>
            {busy ? t("deletingProfile") : t("profile.deleteConfirm")}
          </button>
        </div>
      </form>
    </div>
  );
}

function ProfileTrashDialog({
  items,
  onClose,
  onChanged,
}: {
  items: TrashedAccount[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { t, lang } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = items;

  async function restore(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await api.restoreTrashedAccount(id);
      await onChanged();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function purge(item: TrashedAccount) {
    if (!window.confirm(t("profile.purgeMsg", { name: item.display_name }))) return;
    setBusyId(item.id);
    setError(null);
    try {
      await api.purgeTrashedAccount(item.id);
      await onChanged();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function emptyAll() {
    if (!window.confirm(t("profile.clearTrashMsg"))) return;
    setBusyId("all");
    setError(null);
    try {
      await api.emptyAccountTrash();
      await onChanged();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal trash-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{t("profile.trash")}</h3>
        <p>{t("profile.trashLead")}</p>
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        {list.length === 0 ? (
          <p className="gate-lead">{t("profile.trashEmpty")}</p>
        ) : (
          <div>
            {list.map((item) => (
              <div key={item.id} className="trash-row">
                <div>
                  <strong>{item.display_name}</strong>
                  <div className="meta">
                    @{item.username} · {roleName(item.role, "short")} · {t("expires", { when: formatWhen(item.expires_at, lang) })}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="secondary" disabled={busyId !== null} onClick={() => void restore(item.id)}>
                    {t("restore")}
                  </button>
                  <button type="button" className="danger" disabled={busyId !== null} onClick={() => void purge(item)}>
                    {t("purge")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="modal-actions">
          {list.length > 0 && (
            <button type="button" className="danger" disabled={busyId !== null} onClick={() => void emptyAll()}>
              {t("profile.clearTrash")}
            </button>
          )}
          <button type="button" className="secondary" onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </div>
    </div>
  );
}

function formatWhen(iso: string, lang: string) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(lang === "en" ? "en-US" : "th-TH");
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  autoFocus?: boolean;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const { t } = useI18n();
  return (
    <label className="field">
      {label}
      <span className="password-wrap">
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required={required}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? t("hidePassword") : t("showPassword")}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </span>
    </label>
  );
}

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.5 10.7A3 3 0 0 0 12 15a3 3 0 0 0 2.3-1.1M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-4.1 4.8M6.1 6.3C3.8 7.9 2 12 2 12s3.5 7 10 7c1.5 0 2.9-.3 4.1-.9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 16.5 20 20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function NoteIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" stroke="currentColor" strokeWidth="1.8" />
      <path d="M14 3.5V9h5.5M8.5 13h7M8.5 16.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 7h14M10 7V5h4v2M8 7l.8 12.5h6.4L16 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="6" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="12" cy="18" r="1.7" />
    </svg>
  );
}

function ScanIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 10h8M8 14h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5 13.8 9 19.5 12 13.8 15 12 20.5 10.2 15 4.5 12 10.2 9 12 3.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

const AVATAR_COLORS = ["#2563eb", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#0369a1"];

function avatarColor(seed: string) {
  let n = 0;
  for (const ch of seed) n += ch.charCodeAt(0);
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}
