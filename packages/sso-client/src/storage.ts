const prefix = "internal-sso:";

export function setStoredValue(key: string, value: string) {
  sessionStorage.setItem(`${prefix}${key}`, value);
}

export function takeStoredValue(key: string) {
  const storageKey = `${prefix}${key}`;
  const value = sessionStorage.getItem(storageKey);
  sessionStorage.removeItem(storageKey);
  return value;
}
