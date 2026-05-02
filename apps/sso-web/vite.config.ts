import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiOrigin = env.VITE_SSO_API_ORIGIN || "http://localhost:6001";

  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": apiOrigin,
        "/session": apiOrigin,
        "/login": apiOrigin,
        "/register": apiOrigin,
        "/logout": apiOrigin
      }
    }
  };
});
