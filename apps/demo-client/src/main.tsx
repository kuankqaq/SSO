import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createSsoClient } from "@internal-sso/client";
import { sso as ssoConfig } from "./auth";
import "./styles.css";

type UserInfo = {
  sub: string;
  preferred_username: string;
  name: string;
  email: string;
};

function App() {
  const sso = useMemo(() => createSsoClient(ssoConfig), []);
  const [user, setUser] = useState<UserInfo | null>(() => {
    const saved = localStorage.getItem("demo-user");
    return saved ? JSON.parse(saved) : null;
  });
  const [status, setStatus] = useState("Ready to connect with Internal SSO");

  useEffect(() => {
    if (window.location.pathname !== "/callback") return;
    async function exchange() {
      try {
        setStatus("Exchanging authorization code...");
        const callback = sso.handleCallback();
        const response = await fetch(`${ssoConfig.issuer}/token`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            grant_type: "authorization_code",
            code: callback.code,
            client_id: callback.clientId,
            redirect_uri: callback.redirectUri,
            code_verifier: callback.codeVerifier
          })
        });
        if (!response.ok) throw new Error("Token exchange failed");
        const tokens = await response.json();
        localStorage.setItem("demo-access-token", tokens.access_token);
        const userResponse = await fetch(`${ssoConfig.issuer}/userinfo`, {
          headers: { authorization: `Bearer ${tokens.access_token}` }
        });
        const nextUser = await userResponse.json();
        localStorage.setItem("demo-user", JSON.stringify(nextUser));
        setUser(nextUser);
        window.history.replaceState({}, "", "/");
        setStatus("Signed in through SSO");
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "SSO callback failed");
      }
    }
    exchange();
  }, [sso]);

  function clearLocalSession() {
    localStorage.removeItem("demo-access-token");
    localStorage.removeItem("demo-user");
    setUser(null);
    setStatus("Local client session cleared. SSO cookie is still available.");
  }

  return (
    <main className="shell">
      <section className="hero">
        <div className="eyebrow">Demo business app</div>
        <h1>One redirect, then silent access everywhere.</h1>
        <p>这个示例业务应用使用授权码 + PKCE 接入统一 SSO。首次登录后，清掉本地状态再点登录，会看到无感跳转回来。</p>
        <div className="actions">
          <button onClick={() => sso.login()}>通过 SSO 登录</button>
          <button className="ghost" onClick={clearLocalSession}>清理本地登录态</button>
          <button className="ghost" onClick={() => sso.logout()}>退出 SSO</button>
        </div>
      </section>

      <aside className="panel">
        <span className="status">{status}</span>
        {user ? (
          <div className="profile">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{user.name}</strong>
              <small>{user.preferred_username}</small>
            </div>
          </div>
        ) : (
          <div className="empty">No local client session yet.</div>
        )}
        <pre>{`const sso = createSsoClient({
  issuer: "${ssoConfig.issuer}",
  clientId: "${ssoConfig.clientId}",
  redirectUri: "${ssoConfig.redirectUri}"
});
await sso.login();`}</pre>
      </aside>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
