import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./authContext";
import { LanguageSwitch, roleName, translate, useI18n, localizeBackend } from "./i18n";
import type { LoginAccount } from "./types";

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
  return (
    <div className="landing">
      <div className="landing-lang">
        <LanguageSwitch />
      </div>
      <section className="landing-hero">
        <div className="brand landing-brand">
          Support<span>KB</span>
        </div>
        <p className="landing-kicker">Technical Support</p>
        <h1>{t("landing.title")}</h1>
        <p>{t("landing.lead")}</p>
      </section>
      <section className="landing-side">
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
        </ul>
        {error && <p className="auth-error">{localizeBackend(error)}</p>}
        <button type="button" className="landing-cta" disabled={busy || !onStart} onClick={onStart}>
          {busy ? t("landing.opening") : needsSetup ? t("landing.first") : t("landing.choose")}
        </button>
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
          <button type="button" className="gate-back" onClick={onBack}>
            {t("home")}
          </button>
          <LanguageSwitch />
        </div>
        <div className="brand auth-brand">
          Support<span>KB</span>
        </div>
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
      </form>
    </div>
  );
}

function LoginForm({ onBack }: { onBack: () => void }) {
  const { login } = useAuth();
  const [accounts, setAccounts] = useState<LoginAccount[] | null>(null);
  const [passwordRequired, setPasswordRequired] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [manualUsername, setManualUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;
    api
      .listLoginAccounts()
      .then((dir) => {
        if (!cancelled) {
          setAccounts(dir.accounts);
          setPasswordRequired(dir.password_required);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        <div className="brand">
          Support<span>KB</span>
        </div>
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
        {accounts && accounts.length === 0 && <p className="gate-lead">{t("noAccounts")}</p>}

        {accounts && accounts.length > 0 && !selected && (
          <>
            <div className="profile-grid" role="listbox" aria-label={t("chooseProfile")}>
              {accounts.map((account) => (
                <ProfileTile key={account.id} account={account} onChoose={choose} disabled={busy} />
              ))}
            </div>
            {error && <p className="auth-error">{localizeBackend(error)}</p>}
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
    </div>
  );
}

function ProfileTile({
  account,
  onChoose,
  compact,
  disabled,
}: {
  account: LoginAccount;
  onChoose: (account: LoginAccount) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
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
  );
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
