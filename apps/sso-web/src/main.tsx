import React, { FormEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";

type User = {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: "USER" | "ADMIN";
  isActive?: boolean;
};

type Client = {
  clientId: string;
  name: string;
  redirectUris: string[];
  allowedOrigins: string[];
  postLogoutRedirectUris: string[];
  isActive: boolean;
};

type AuditLog = {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
};

const apiBase = import.meta.env.VITE_SSO_API_ORIGIN ?? window.location.origin;

function getReturnTo() {
  const url = new URL(window.location.href);
  return url.searchParams.get("returnTo") ?? "/";
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    credentials: "include",
    headers: { "content-type": "application/json", ...init?.headers },
    ...init
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

function AuthPanel() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ username: "", password: "", displayName: "", email: "" });
  const returnTo = getReturnTo();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await api<{ redirectTo: string }>(mode === "login" ? "/login" : "/register", {
        method: "POST",
        body: JSON.stringify({ ...form, returnTo })
      });
      const target = result.redirectTo.startsWith("/") ? `${apiBase}${result.redirectTo}` : result.redirectTo;
      if (target === "/" || target === `${apiBase}/`) {
        window.location.assign(window.location.origin);
      } else {
        window.location.assign(target);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "提交失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="brand-mark">SSO</div>
        <p className="eyebrow">统一登录中心</p>
        <h1>登录后即可访问内部应用。</h1>
        <p className="lead">使用你的内部账号登录。登录成功后，已接入的应用会自动完成身份验证，无需重复输入密码。</p>
        <div className="trust-card">
          <span>登录后返回</span>
          <strong>{returnTo}</strong>
        </div>
      </section>

      <section className="auth-card">
        <div className="mode-switch">
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")} type="button">登录</button>
          <button className={mode === "register" ? "active" : ""} onClick={() => setMode("register")} type="button">注册</button>
        </div>
        <h2>{mode === "login" ? "欢迎回来" : "创建内部账号"}</h2>
        <p>{mode === "login" ? "输入账号密码继续访问。" : "填写信息创建账号，邮箱将用于识别你的身份。"}</p>
        <form onSubmit={submit}>
          {mode === "register" && (
            <label>
              显示名称
              <input required value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} placeholder="例如 Kuank" />
            </label>
          )}
          <label>
            用户名
            <input required value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder="user" />
          </label>
          {mode === "register" && (
            <label>
              邮箱
              <input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@example.com" />
            </label>
          )}
          <label>
            密码
            <input required type="password" minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="至少 8 位" />
          </label>
          {error && <div className="error-box">{error}</div>}
          <button className="primary" disabled={loading}>{loading ? "处理中..." : mode === "login" ? "登录并继续" : "注册并继续"}</button>
        </form>
      </section>
    </main>
  );
}

function AccountPage({ user }: { user: User }) {
  const [summary, setSummary] = useState<{ users: User[]; clients: Client[]; auditLogs: AuditLog[] } | null>(null);
  const [clientForm, setClientForm] = useState({ name: "", redirectUri: "", origin: "" });
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (user.role !== "ADMIN") return;
    api<typeof summary>("/api/admin/summary").then(setSummary).catch((error) => setMessage(error.message));
  }, [user.role]);

  async function createClient(event: FormEvent) {
    event.preventDefault();
    const client = await api<Client>("/api/admin/clients", {
      method: "POST",
      body: JSON.stringify({
        name: clientForm.name,
        redirectUris: [clientForm.redirectUri],
        allowedOrigins: [clientForm.origin],
        postLogoutRedirectUris: [clientForm.origin + "/"]
      })
    });
    setMessage(`已创建 ${client.clientId}`);
    const next = await api<typeof summary>("/api/admin/summary");
    setSummary(next);
  }

  async function toggleUser(target: User, isActive: boolean) {
    await api(`/api/admin/users/${target.id}`, { method: "PATCH", body: JSON.stringify({ isActive }) });
    setSummary(await api<typeof summary>("/api/admin/summary"));
  }

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <div>
          <span className="eyebrow">Account center</span>
          <h1>{user.displayName}</h1>
        </div>
        <button onClick={() => window.location.assign(`${apiBase}/logout?post_logout_redirect_uri=${encodeURIComponent(window.location.origin + "/login")}`)}>退出登录</button>
      </header>

      <section className="dashboard-grid">
        <article className="metric-card">
          <span>Username</span>
          <strong>{user.username}</strong>
          <small>{user.role}</small>
        </article>
        <article className="metric-card wide">
          <span>How apps connect</span>
          <pre>{`createSsoClient({ issuer: "${apiBase}", clientId, redirectUri }).login()`}</pre>
        </article>
      </section>

      {user.role === "ADMIN" && summary && (
        <section className="admin-layout">
          <article className="admin-card">
            <h2>创建 Client</h2>
            <form onSubmit={createClient}>
              <input required placeholder="应用名称" value={clientForm.name} onChange={(event) => setClientForm({ ...clientForm, name: event.target.value })} />
              <input required placeholder="Redirect URI" value={clientForm.redirectUri} onChange={(event) => setClientForm({ ...clientForm, redirectUri: event.target.value })} />
              <input required placeholder="Allowed Origin" value={clientForm.origin} onChange={(event) => setClientForm({ ...clientForm, origin: event.target.value })} />
              <button className="primary">创建并生成接入信息</button>
            </form>
            {message && <div className="success-box">{message}</div>}
          </article>

          <article className="admin-card">
            <h2>Clients</h2>
            <div className="list">
              {summary.clients.map((client) => (
                <div className="list-row" key={client.clientId}>
                  <div><strong>{client.name}</strong><small>{client.clientId}</small></div>
                  <code>{client.redirectUris[0]}</code>
                </div>
              ))}
            </div>
          </article>

          <article className="admin-card">
            <h2>Users</h2>
            <div className="list">
              {summary.users.map((item) => (
                <div className="list-row" key={item.id}>
                  <div><strong>{item.displayName}</strong><small>{item.username} · {item.role}</small></div>
                  <button className="small" disabled={item.id === user.id} onClick={() => toggleUser(item, !item.isActive)}>{item.isActive === false ? "启用" : "禁用"}</button>
                </div>
              ))}
            </div>
          </article>

          <article className="admin-card">
            <h2>Audit</h2>
            <div className="list compact">
              {summary.auditLogs.map((log) => <div className="list-row" key={log.id}><strong>{log.action}</strong><small>{new Date(log.createdAt).toLocaleString()}</small></div>)}
            </div>
          </article>
        </section>
      )}
    </main>
  );
}

function App() {
  const [user, setUser] = useState<User | null | undefined>();
  useEffect(() => {
    api<{ user: User | null }>("/session").then((result) => setUser(result.user)).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <div className="loading-screen">Loading secure session...</div>;
  if (!user || window.location.pathname === "/login" || window.location.pathname === "/register") return <AuthPanel />;
  return <AccountPage user={user} />;
}

createRoot(document.getElementById("root")!).render(<App />);
