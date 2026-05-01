function base64Url(bytes: ArrayBuffer) {
  const binary = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomString(bytes = 32) {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return base64Url(values.buffer);
}

export async function pkceChallenge(verifier: string) {
  const encoded = new TextEncoder().encode(verifier);
  return base64Url(await crypto.subtle.digest("SHA-256", encoded));
}
