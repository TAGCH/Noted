import { FormEvent, useState } from "react";
import { useAuth } from "./authContext";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready, needsSetup, user, error } = useAuth();

  if (!ready) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div className="brand auth-brand">
            Support<span>KB</span>
          </div>
          <p className="meta">กำลังเปิดแอป…</p>
          {error && <p className="auth-error">{error}</p>}
        </div>
      </div>
    );
  }

  if (needsSetup) return <SetupForm />;
  if (!user) return <LoginForm />;
  return <>{children}</>;
}

function SetupForm() {
  const { setupAdmin } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("รหัสผ่านไม่ตรงกัน");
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
        <div className="brand auth-brand">
          Support<span>KB</span>
        </div>
        <h1>สร้างผู้ดูแลระบบ</h1>
        <p className="meta">ครั้งแรกบนเครื่องนี้ — บัญชีอยู่บนเครื่องคุณ ไม่ขึ้นอินเทอร์เน็ต</p>
        <label className="field">
          ชื่อที่แสดง
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoFocus required />
        </label>
        <label className="field">
          ชื่อผู้ใช้ (a-z, 0-9)
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          รหัสผ่าน (อย่างน้อย 6 ตัว)
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        <label className="field">
          ยืนยันรหัสผ่าน
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            required
          />
        </label>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "กำลังสร้าง…" : "สร้างบัญชีแล้วเข้าใช้งาน"}
        </button>
      </form>
    </div>
  );
}

function LoginForm() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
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

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={onSubmit}>
        <div className="brand auth-brand">
          Support<span>KB</span>
        </div>
        <h1>เข้าสู่ระบบ</h1>
        <p className="meta">บัญชีในเครื่องนี้ · ปิดแอปแล้วต้องล็อกอินใหม่</p>
        <label className="field">
          ชื่อผู้ใช้
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
        </label>
        <label className="field">
          รหัสผ่าน
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "กำลังเข้า…" : "เข้าสู่ระบบ"}
        </button>
      </form>
    </div>
  );
}
