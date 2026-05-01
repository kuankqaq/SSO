export const sso = {
  issuer: import.meta.env.VITE_SSO_ISSUER ?? "http://0.0.0.0:6001",
  clientId: import.meta.env.VITE_SSO_CLIENT_ID ?? "demo-client",
  redirectUri: import.meta.env.VITE_SSO_REDIRECT_URI ?? "http://0.0.0.0:5174/callback"
};
