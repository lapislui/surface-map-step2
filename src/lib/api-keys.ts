export interface UserApiKeys {
  VT_API_KEY: string;
  GITHUB_TOKEN: string;
}

export const API_KEYS_STORAGE_KEY = "surface-map:api-keys";
export const API_KEYS_CONFIGURED_KEY = "surface-map:api-keys-configured";

export function loadStoredApiKeys(): UserApiKeys {
  if (typeof window === "undefined") {
    return { VT_API_KEY: "", GITHUB_TOKEN: "" };
  }
  try {
    const raw = window.localStorage.getItem(API_KEYS_STORAGE_KEY);
    if (!raw) return { VT_API_KEY: "", GITHUB_TOKEN: "" };
    const parsed = JSON.parse(raw) as Partial<UserApiKeys>;
    return {
      VT_API_KEY: typeof parsed.VT_API_KEY === "string" ? parsed.VT_API_KEY : "",
      GITHUB_TOKEN: typeof parsed.GITHUB_TOKEN === "string" ? parsed.GITHUB_TOKEN : "",
    };
  } catch {
    return { VT_API_KEY: "", GITHUB_TOKEN: "" };
  }
}

export function isApiKeysConfigured(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(API_KEYS_CONFIGURED_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveStoredApiKeys(keys: UserApiKeys): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(keys));
    window.localStorage.setItem(API_KEYS_CONFIGURED_KEY, "true");
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredApiKeys(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(API_KEYS_STORAGE_KEY);
    window.localStorage.setItem(API_KEYS_CONFIGURED_KEY, "true");
  } catch {
    // Ignore storage errors
  }
}
