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

type ClientForm = {
  clientId?: string;
  name: string;
  redirectUris: string[];
  allowedOrigins: string[];
  postLogoutRedirectUris: string[];
  isActive: boolean;
};

const emptyClientForm: ClientForm = {
  name: "",
  redirectUris: [""],
  allowedOrigins: [""],
  postLogoutRedirectUris: [""],
  isActive: true
};

const apiBase = import.meta.env.VITE_SSO_API_ORIGIN ?? window.location.origin;

function getReturnTo() {
  const url = new URL(window.location.href);
  return url.searchParams.get("returnTo") ?? "/";
}

function compactUrls(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function toClientForm(client: Client): ClientForm {
  return {
    clientId: client.clientId,
    name: client.name,
    redirectUris: client.redirectUris.length ? client.redirectUris : [""],
    allowedOrigins: client.allowedOrigins.length ? client.allowedOrigins : [""],
    postLogoutRedirectUris: client.postLogoutRedirectUris.length ? client.postLogoutRedirectUris : [""],
    isActive: client.isActive
  };
}

function initial(name: string) {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

function formatLogAction(action: string) {
  return action.replace(/[._]/g, " ");
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    credentials: "include",
    headers: { "content-type": "application/json", ...init?.headers },
    ...init
  });
  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json") ? await response.json().catch(() => ({})) : null;
  if (!data) throw new Error(`API did not return JSON: ${response.status} ${response.statusText}`);
  if (!response.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

function RoleBadge({ role }: { role: "USER" | "ADMIN" }) {
  return (
    <span className={`role-badge ${role.toLowerCase()}`}>
      <span className="dot" />
      {role === "ADMIN" ? "管理员" : "成员"}
    </span>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <span className={`status-pill ${active ? "active" : "inactive"}`}>
      <span className="dot" style={{ width: 5, height: 5, borderRadius: "50%", background: "currentColor" }} />
      {active ? "启用" : "停用"}
    </span>
  );
}

function UrlListField({
  label,
  values,
  placeholder,
  required = false,
  onChange
}: {
  label: string;
  values: string[];
  placeholder: string;
  required?: boolean;
  onChange: (values: string[]) => void;
}) {
  function updateAt(index: number, value: string) {
    onChange(values.map((item, currentIndex) => (currentIndex === index ? value : item)));
  }

  function removeAt(index: number) {
    onChange(values.length === 1 ? [""] : values.filter((_, currentIndex) => currentIndex !== index));
  }

  return (
    <label>
      {label}
      <div className="url-list">
        {values.map((value, index) => (
          <div className="url-row" key={index}>
            <input
              required={required && index === 0}
              placeholder={placeholder}
              value={value}
              onChange={(event) => updateAt(index, event.target.value)}
            />
            <button className="icon-button" type="button" onClick={() => removeAt(index)} aria-label={`删除 ${label}`}>
              −
            </button>
          </div>
        ))}
        <button className="ghost-button" type="button" onClick={() => onChange([...values, ""])}>
          + 添加一条
        </button>
      </div>
    </label>
  );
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
        <p className="lead">
          使用内部账号登录。登录成功后，已接入的应用会自动完成身份验证，无需重复输入密码。
        </p>
        <div className="trust-card">
          <span>登录后返回</span>
          <strong>{returnTo}</strong>
        </div>
      </section>

      <section className="auth-card">
        <div className="mode-switch">
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")} type="button">
            登录
          </button>
          <button className={mode === "register" ? "active" : ""} onClick={() => setMode("register")} type="button">
            注册
          </button>
        </div>
        <h2>{mode === "login" ? "欢迎回来" : "创建内部账号"}</h2>
        <p className="subhead">
          {mode === "login" ? "输入账号密码继续访问。" : "填写信息创建账号，邮箱将用于识别你的身份。"}
        </p>
        <form onSubmit={submit}>
          {mode === "register" && (
            <label>
              显示名称
              <input
                required
                value={form.displayName}
                onChange={(event) => setForm({ ...form, displayName: event.target.value })}
                placeholder="例如 Kuank"
              />
            </label>
          )}
          <label>
            用户名
            <input
              required
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              placeholder="user"
            />
          </label>
          {mode === "register" && (
            <label>
              邮箱
              <input
                required
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="name@example.com"
              />
            </label>
          )}
          <label>
            密码
            <input
              required
              type="password"
              minLength={8}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="至少 8 位"
            />
          </label>
          {error && <div className="error-box">{error}</div>}
          <button className="primary" disabled={loading}>
            {loading ? "处理中..." : mode === "login" ? "登录并继续" : "注册并继续"}
          </button>
        </form>
      </section>
    </main>
  );
}

function AccountPage({ user }: { user: User }) {
  const [summary, setSummary] = useState<{ users: User[]; clients: Client[]; auditLogs: AuditLog[] } | null>(null);
  const [clientForm, setClientForm] = useState<ClientForm>(emptyClientForm);
  const [message, setMessage] = useState("");

  async function refreshSummary() {
    setSummary(await api<typeof summary>("/api/admin/summary"));
  }

  useEffect(() => {
    if (user.role !== "ADMIN") return;
    refreshSummary().catch((error) => setMessage(error.message));
  }, [user.role]);

  async function saveClient(event: FormEvent) {
    event.preventDefault();
    const payload = {
      name: clientForm.name,
      redirectUris: compactUrls(clientForm.redirectUris),
      allowedOrigins: compactUrls(clientForm.allowedOrigins),
      postLogoutRedirectUris: compactUrls(clientForm.postLogoutRedirectUris),
      isActive: clientForm.isActive
    };
    const editingClientId = clientForm.clientId;
    const client = await api<Client>(
      editingClientId ? `/api/admin/clients/${encodeURIComponent(editingClientId)}` : "/api/admin/clients",
      {
        method: clientForm.clientId ? "PATCH" : "POST",
        body: JSON.stringify(payload)
      }
    );
    setMessage(editingClientId ? `已更新 ${editingClientId}` : `已创建 ${client.clientId}`);
    setClientForm(emptyClientForm);
    await refreshSummary();
  }

  async function toggleUser(target: User, isActive: boolean) {
    await api(`/api/admin/users/${target.id}`, { method: "PATCH", body: JSON.stringify({ isActive }) });
    await refreshSummary();
  }

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="brand-mark">SSO</div>
          <span className="brand-name">Internal SSO</span>
        </div>
        <div className="topbar-user">
          <div className="user-chip">
            <div className="avatar">{initial(user.displayName)}</div>
            <div className="user-meta">
              <strong>{user.displayName}</strong>
              <small>{user.username}</small>
            </div>
            <RoleBadge role={user.role} />
          </div>
          <button
            className="logout-btn"
            onClick={() =>
              window.location.assign(
                `${apiBase}/logout?post_logout_redirect_uri=${encodeURIComponent(window.location.origin + "/login")}`
              )
            }
          >
            退出登录
          </button>
        </div>
      </header>

      <section className="greeting">
        <span className="eyebrow">Account center</span>
        <h1>你好，{user.displayName}</h1>
      </section>

      <section className="info-row">
        <article className="metric-card">
          <span className="label">用户名</span>
          <span className="value">{user.username}</span>
        </article>
        <article className="metric-card">
          <span className="label">邮箱</span>
          <span className="value-mono">{user.email}</span>
        </article>
        <article className="metric-card">
          <span className="label">角色</span>
          <span className="value">
            <RoleBadge role={user.role} />
          </span>
        </article>
      </section>

      <section className="snippet-card" style={{ marginBottom: 24 }}>
        <div className="label">
          <span>业务系统接入示例</span>
          <code style={{ fontSize: 11, color: "var(--text-tertiary)" }}>JavaScript</code>
        </div>
        <pre>
          <span className="tok-key">import</span> {"{ createSsoClient }"} <span className="tok-key">from</span>{" "}
          <span className="tok-str">"@internal-sso/client"</span>;{"\n\n"}
          <span className="tok-key">const</span> sso = <span className="tok-fn">createSsoClient</span>({"{"}{"\n"}
          {"  "}issuer: <span className="tok-str">"{apiBase}"</span>,{"\n"}
          {"  "}clientId: <span className="tok-str">"demo-client"</span>,{"\n"}
          {"  "}redirectUri: <span className="tok-str">"https://app.example.com/callback"</span>,{"\n"}
          {"  "}scope: <span className="tok-str">"openid profile email"</span>{"\n"}
          {"}"});{"\n\n"}
          <span className="tok-key">await</span> sso.<span className="tok-fn">login</span>();
        </pre>
      </section>

      {user.role === "ADMIN" && summary && (
        <section className="admin-section">
          <h2 className="section-title">管理</h2>
          <div className="admin-grid">
            <article className="admin-card">
              <div className="card-heading">
                <h2>{clientForm.clientId ? "编辑 Client" : "创建 Client"}</h2>
                {clientForm.clientId && (
                  <button className="ghost" type="button" onClick={() => setClientForm(emptyClientForm)}>
                    新建
                  </button>
                )}
              </div>
              <form onSubmit={saveClient}>
                <label>
                  应用名称
                  <input
                    required
                    placeholder="例如 Demo Client"
                    value={clientForm.name}
                    onChange={(event) => setClientForm({ ...clientForm, name: event.target.value })}
                  />
                </label>
                <UrlListField
                  required
                  label="Redirect URI"
                  placeholder="https://app.example.com/callback"
                  values={clientForm.redirectUris}
                  onChange={(redirectUris) => setClientForm({ ...clientForm, redirectUris })}
                />
                <UrlListField
                  required
                  label="Allowed Origin"
                  placeholder="https://app.example.com"
                  values={clientForm.allowedOrigins}
                  onChange={(allowedOrigins) => setClientForm({ ...clientForm, allowedOrigins })}
                />
                <UrlListField
                  label="Logout Redirect URI"
                  placeholder="https://app.example.com/"
                  values={clientForm.postLogoutRedirectUris}
                  onChange={(postLogoutRedirectUris) => setClientForm({ ...clientForm, postLogoutRedirectUris })}
                />
                <label className="switch-row">
                  <input
                    type="checkbox"
                    checked={clientForm.isActive}
                    onChange={(event) => setClientForm({ ...clientForm, isActive: event.target.checked })}
                  />
                  启用 Client
                </label>
                <button className="primary" type="submit">
                  {clientForm.clientId ? "保存修改" : "创建并生成接入信息"}
                </button>
              </form>
              {message && <div className="success-box">{message}</div>}
            </article>

            <article className="admin-card">
              <div className="card-heading">
                <h2>Clients</h2>
                <span style={{ color: "var(--text-tertiary)", fontSize: 12 }}>{summary.clients.length}</span>
              </div>
              {summary.clients.length === 0 ? (
                <div className="empty-state">暂无 Client</div>
              ) : (
                <div className="list">
                  {summary.clients.map((client) => (
                    <div className="list-row client-row" key={client.clientId}>
                      <div className="row-main">
                        <strong>{client.name}</strong>
                        <small>{client.clientId}</small>
                        <div className="uri-stack">
                          {client.redirectUris.map((uri) => (
                            <code key={uri}>{uri}</code>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
                        <StatusPill active={client.isActive} />
                        <button className="small" onClick={() => setClientForm(toClientForm(client))}>
                          编辑
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="admin-card">
              <div className="card-heading">
                <h2>Users</h2>
                <span style={{ color: "var(--text-tertiary)", fontSize: 12 }}>{summary.users.length}</span>
              </div>
              {summary.users.length === 0 ? (
                <div className="empty-state">暂无用户</div>
              ) : (
                <div className="list">
                  {summary.users.map((item) => (
                    <div className="list-row" key={item.id}>
                      <div className="row-main">
                        <strong>{item.displayName}</strong>
                        <small>
                          {item.username} · {item.email}
                        </small>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <RoleBadge role={item.role} />
                        <button
                          className="small"
                          disabled={item.id === user.id}
                          onClick={() => toggleUser(item, !item.isActive)}
                        >
                          {item.isActive === false ? "启用" : "禁用"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="admin-card">
              <div className="card-heading">
                <h2>Audit</h2>
                <span style={{ color: "var(--text-tertiary)", fontSize: 12 }}>{summary.auditLogs.length}</span>
              </div>
              {summary.auditLogs.length === 0 ? (
                <div className="empty-state">暂无审计记录</div>
              ) : (
                <div className="list compact">
                  {summary.auditLogs.map((log) => (
                    <div className="list-row" key={log.id}>
                      <div className="row-main">
                        <strong>{formatLogAction(log.action)}</strong>
                        <small>{new Date(log.createdAt).toLocaleString()}</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>
        </section>
      )}
    </main>
  );
}

function App() {
  const [user, setUser] = useState<User | null | undefined>();
  useEffect(() => {
    api<{ user: User | null }>("/session")
      .then((result) => setUser(result.user))
      .catch(() => setUser(null));
  }, []);

  if (user === undefined) return <div className="loading-screen">Loading secure session...</div>;
  if (!user || window.location.pathname === "/login" || window.location.pathname === "/register")
    return <AuthPanel />;
  return <AccountPage user={user} />;
}

createRoot(document.getElementById("root")!).render(<App />);
