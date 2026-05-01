export const DEFAULT_SCOPE = "openid profile email";

export type OidcClient = {
  clientId: string;
  name: string;
  redirectUris: string[];
  allowedOrigins: string[];
  postLogoutRedirectUris: string[];
  isActive: boolean;
};

export type CurrentUser = {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: "USER" | "ADMIN";
};
