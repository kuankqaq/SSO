import { pkceChallenge, randomString } from "./pkce.js";
import { setStoredValue, takeStoredValue } from "./storage.js";

export type SsoClientConfig = {
  issuer: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
};

export function createSsoClient(config: SsoClientConfig) {
  const scope = config.scope ?? "openid profile email";

  async function getAuthorizeUrl(extra?: { prompt?: "none" }) {
    const verifier = randomString(48);
    const state = randomString(24);
    const challenge = await pkceChallenge(verifier);
    setStoredValue("code_verifier", verifier);
    setStoredValue("state", state);

    const url = new URL("/authorize", config.issuer);
    url.searchParams.set("client_id", config.clientId);
    url.searchParams.set("redirect_uri", config.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", scope);
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    if (extra?.prompt) url.searchParams.set("prompt", extra.prompt);
    return url.toString();
  }

  return {
    async login() {
      window.location.assign(await getAuthorizeUrl());
    },
    getAuthorizeUrl,
    handleCallback(search = window.location.search) {
      const params = new URLSearchParams(search);
      const error = params.get("error");
      if (error) throw new Error(error);
      const code = params.get("code");
      const state = params.get("state");
      const expectedState = takeStoredValue("state");
      const codeVerifier = takeStoredValue("code_verifier");
      if (!code || !state || !expectedState || !codeVerifier || state !== expectedState) {
        throw new Error("Invalid SSO callback");
      }
      return { code, codeVerifier, redirectUri: config.redirectUri, clientId: config.clientId };
    },
    logout(postLogoutRedirectUri = window.location.origin + "/") {
      const url = new URL("/logout", config.issuer);
      url.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
      window.location.assign(url.toString());
    }
  };
}
