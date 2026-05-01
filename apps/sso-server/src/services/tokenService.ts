import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { generateKeyPairSync } from "node:crypto";
import path from "node:path";
import { exportJWK, importPKCS8, importSPKI, SignJWT, jwtVerify, type JWK } from "jose";
import { config } from "../config.js";

const kid = "internal-sso-main-key";
const keys = await loadKeys();
const publicJwk = await exportJWK(keys.publicKey);

async function loadKeys() {
  const privateKeyPath = path.resolve(process.cwd(), config.SSO_JWT_PRIVATE_KEY_PATH);
  const publicKeyPath = path.resolve(process.cwd(), config.SSO_JWT_PUBLIC_KEY_PATH);

  if (!existsSync(privateKeyPath) || !existsSync(publicKeyPath)) {
    const keyPair = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicExponent: 0x10001,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" }
    });
    await mkdir(path.dirname(privateKeyPath), { recursive: true });
    await writeFile(privateKeyPath, keyPair.privateKey, { mode: 0o600 });
    await writeFile(publicKeyPath, keyPair.publicKey, { mode: 0o644 });
  }

  const [privatePem, publicPem] = await Promise.all([
    readFile(privateKeyPath, "utf8"),
    readFile(publicKeyPath, "utf8")
  ]);

  return {
    privateKey: await importPKCS8(privatePem, "RS256"),
    publicKey: await importSPKI(publicPem, "RS256")
  };
}

export async function jwks() {
  return { keys: [{ ...publicJwk, kid, alg: "RS256", use: "sig" } satisfies JWK] };
}

export async function signIdToken(input: {
  subject: string;
  audience: string;
  username: string;
  displayName: string;
  email?: string | null;
}) {
  return new SignJWT({
    preferred_username: input.username,
    name: input.displayName,
    email: input.email ?? undefined
  })
    .setProtectedHeader({ alg: "RS256", kid })
    .setIssuer(config.SSO_ISSUER)
    .setAudience(input.audience)
    .setSubject(input.subject)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(keys.privateKey);
}

export async function signAccessToken(input: { subject: string; audience: string; scope: string }) {
  return new SignJWT({ scope: input.scope })
    .setProtectedHeader({ alg: "RS256", kid })
    .setIssuer(config.SSO_ISSUER)
    .setAudience(input.audience)
    .setSubject(input.subject)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(keys.privateKey);
}

export async function verifyAccessToken(token: string) {
  return jwtVerify(token, keys.publicKey, { issuer: config.SSO_ISSUER });
}
