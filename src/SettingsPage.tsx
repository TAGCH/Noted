import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { useAuth } from "./authContext";
import { EXTENSIONS, type ExtensionId } from "./extensions";
import type { AuthUser, TransferResult } from "./types";

export function SettingsPage({ hidden, onContentImported }: { hidden?: boolean; onContentImported?: () => void }) {
  const { user, token, isAdmin, refreshUser, logout } = useAuth();
  const [tab, setTab] = useState<"extensions" | "account" | "users">("extensions");
  const [error, setError] = useState<string | null>(null);

  if (!user || !token) return null;

  return (
    <section className={`settings-page${hidden ? " is-hidden" : ""}`}>
      <header className="settings-head">
        <div>
          <h2>ตั้งค่า</h2>
          <p>บัญชีในเครื่อง · ส่วนขยายเปิด-ปิดได้ต่อผู้ใช้</p>
        </div>
        <div className="view-tabs">
          <button type="button" className={tab === "extensions" ? "tab on" : "tab"} onClick={() => setTab("extensions")}>
            ส่วนขยาย
          </button>
          <button type="button" className={tab === "account" ? "tab on" : "tab"} onClick={() => setTab("account")}>
            บัญชี
          </button>
          {isAdmin && (
            <button type="button" className={tab === "users" ? "tab on" : "tab"} onClick={() => setTab("users")}>
              ผู้ใช้
            </button>
          )}
        </div>
      </header>
      {error && <p className="settings-error">{error}</p>}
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
      {tab === "account" && <AccountPanel token={token} user={user} onError={setError} />}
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
          สวิตช์ด้านล่างมีผลกับบัญชีที่ล็อกอินอยู่ ชุดของเจ้าหน้าที่แต่ละคนตั้งได้ที่แท็บ ผู้ใช้
        </p>
      )}
    <div className="ext-grid">
      {EXTENSIONS.map((ext) => {
        const on = enabled.has(ext.id);
        return (
          <article key={ext.id} className={`ext-card${on ? " on" : ""}`}>
            <div>
              <h3>{ext.name}</h3>
              <p>{ext.description}</p>
            </div>
            <button
              type="button"
              className={`switch${on ? " on" : ""}`}
              role="switch"
              aria-checked={on}
              aria-label={ext.name}
              disabled={busy === ext.id}
              onClick={() => void toggle(ext.id)}
            >
              <span className="switch-knob" />
            </button>
          </article>
        );
      })}
    </div>
    {isAdmin && (
      <TransferCard token={token} onContentImported={onContentImported} onProfile={(result) => {
        if (!result.still_signed_in) {
          onSignedOut();
          return;
        }
        if (result.user) onUpdated(result.user);
      }} />
    )}
    </div>
  );
}

function TransferCard({
  token,
  onContentImported,
  onProfile,
}: {
  token: string;
  onContentImported?: () => void;
  onProfile: (result: TransferResult) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        <h3>นำเข้าและส่งออก</h3>
        <p>ส่งออกคลังคู่มือหรือบัญชีบนเครื่องนี้ แล้วนำไฟล์เดิมกลับเข้ามาได้ เนื้อหาที่ชื่อซ้ำจะถูกเขียนทับ</p>
      </div>
      <div className="transfer-actions">
        <button type="button" disabled={busy !== null} onClick={() => void run("content", () => api.exportContent(token))}>
          {busy === "content" ? "กำลังส่งออก…" : "ส่งออกเนื้อหา"}
        </button>
        <button type="button" className="secondary" disabled={busy !== null} onClick={() => void run("profile", () => api.exportProfile(token))}>
          {busy === "profile" ? "กำลังส่งออก…" : "ส่งออกโปรไฟล์"}
        </button>
        <button type="button" className="secondary" disabled={busy !== null} onClick={() => void run("import", () => api.importTransfer(token))}>
          {busy === "import" ? "กำลังนำเข้า…" : "นำเข้า"}
        </button>
      </div>
      {note && <p className="ok-msg">{note}</p>}
      {error && <p className="settings-error">{error}</p>}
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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      onError("รหัสผ่านใหม่ไม่ตรงกัน");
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
            @{user.username} · {user.role === "admin" ? "ผู้ดูแลระบบ" : "เจ้าหน้าที่"}
          </div>
        </div>
      </div>
      <h3>เปลี่ยนรหัสผ่าน</h3>
      <label className="field">
        รหัสผ่านปัจจุบัน
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </label>
      <label className="field">
        รหัสผ่านใหม่
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </label>
      <label className="field">
        ยืนยันรหัสผ่านใหม่
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      {ok && <p className="ok-msg">เปลี่ยนรหัสผ่านแล้ว</p>}
      <button type="submit" disabled={busy}>
        {busy ? "กำลังบันทึก…" : "บันทึกรหัสผ่าน"}
      </button>
    </form>
  );
}

function LoginPolicyCard({ token }: { token: string }) {
  const [required, setRequired] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setSaved(value ? "เปิดใช้รหัสผ่านแล้ว" : "ปิดรหัสผ่านแล้ว กดโปรไฟล์แล้วเข้าได้เลย");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="ext-card policy-card">
      <div>
        <h3>รหัสผ่านตอนเข้าใช้งาน</h3>
        <p>
          เปิดอยู่ต้องใส่รหัสหลังเลือกโปรไฟล์ ปิดแล้วกดโปรไฟล์เพื่อเข้าได้ทันที รหัสที่ตั้งไว้ยังอยู่
          พอเปิดกลับมาใช้รหัสเดิมได้
        </p>
        {saved && <p className="ok-msg">{saved}</p>}
        {error && <p className="settings-error">{error}</p>}
      </div>
      <div className="policy-actions">
        <button type="button" className={required ? "" : "secondary"} disabled={busy || required === null} onClick={() => void save(true)}>
          ต้องใช้รหัส
        </button>
        <button
          type="button"
          className={required === false ? "" : "secondary"}
          disabled={busy || required === null}
          onClick={() => void save(false)}
        >
          ไม่ต้องใช้รหัส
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
        <h3>เพิ่มผู้ใช้</h3>
        <div className="form-row">
          <label className="field">
            ชื่อที่แสดง
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          </label>
          <label className="field">
            ชื่อผู้ใช้
            <input value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            รหัสผ่าน
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="field">
            บทบาท
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="agent">เจ้าหน้าที่</option>
              <option value="admin">ผู้ดูแลระบบ</option>
            </select>
          </label>
        </div>
        <button type="submit" disabled={busy}>
          สร้างบัญชี
        </button>
      </form>
      <div className="user-list">
        {users.map((u) => (
          <article key={u.id} className={`user-row${u.disabled ? " off" : ""}`}>
            <div className="avatar">{initials(u.display_name)}</div>
            <div className="user-row-main">
              <strong>
                {u.display_name}
                {u.id === me.id ? " (คุณ)" : ""}
              </strong>
              <div className="meta">
                @{u.username} · {u.role === "admin" ? "ผู้ดูแล" : "เจ้าหน้าที่"}
                {u.disabled ? " · ปิดใช้งาน" : ""}
              </div>
              <div className="ext-mini">
                {EXTENSIONS.map((ext) => {
                  const on = u.enabled_extensions.includes(ext.id);
                  return (
                    <button
                      key={ext.id}
                      type="button"
                      className={`ext-chip${on ? " on" : ""}`}
                      title={ext.description}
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
                      {ext.name}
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
                {u.disabled ? "เปิดใช้" : "ปิดใช้"}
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
