import {
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
} from "@azure/msal-browser";

export interface AuthSessionUser {
  id: string;
  name: string;
  email: string;
}

const isDevBypass = import.meta.env.VITE_AUTH_MODE === "dev";
const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID ?? "";
const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID ?? "common";
const apiScope =
  import.meta.env.VITE_ENTRA_API_SCOPE ||
  (clientId ? `api://${clientId}/access_as_user` : "");

let msalInstance: PublicClientApplication | null = null;
let initPromise: Promise<void> | null = null;

function getMsalInstance(): PublicClientApplication {
  if (!msalInstance) {
    if (!clientId) {
      throw new Error(
        "VITE_ENTRA_CLIENT_ID tanımlı değil. Lütfen Entra ID ortam değişkenlerini kontrol edin."
      );
    }
    msalInstance = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenantId}`,
        redirectUri: `${window.location.origin}/`,
      },
      cache: {
        cacheLocation: "sessionStorage",
      },
    });
  }
  return msalInstance;
}

export async function initializeAuth(): Promise<AuthSessionUser | null> {
  if (isDevBypass) {
    return {
      id: "dev-user-001",
      name: "Local Dev User",
      email: "dev@receiptbox.local",
    };
  }
  if (!clientId) {
    return null;
  }

  const pca = getMsalInstance();
  if (!initPromise) {
    initPromise = pca.initialize().then(async () => {
      await pca.handleRedirectPromise();
    });
  }
  await initPromise;

  const account = pca.getActiveAccount() ?? pca.getAllAccounts()[0];
  if (!account) return null;

  pca.setActiveAccount(account);
  return toSessionUser(account);
}

export async function signInWithEntra(): Promise<AuthSessionUser> {
  if (isDevBypass) {
    return {
      id: "dev-user-001",
      name: "Local Dev User",
      email: "dev@receiptbox.local",
    };
  }

  const pca = getMsalInstance();
  if (!initPromise) {
    initPromise = pca.initialize();
  }
  await initPromise;

  const scopes = apiScope ? ["openid", "profile", apiScope] : ["openid", "profile"];
  const result = await pca.loginPopup({ scopes });
  if (!result.account) {
    throw new Error("Microsoft Entra ID oturum hesabı alınamadı.");
  }
  pca.setActiveAccount(result.account);
  return toSessionUser(result.account);
}

export async function signOutFromEntra(): Promise<void> {
  if (isDevBypass) return;
  const pca = getMsalInstance();
  const account = pca.getActiveAccount() ?? pca.getAllAccounts()[0];
  if (account) {
    await pca.logoutPopup({ account });
  }
}

export async function getAccessToken(): Promise<string> {
  if (isDevBypass) {
    return "dev-local-token";
  }

  const pca = getMsalInstance();
  const account = pca.getActiveAccount() ?? pca.getAllAccounts()[0];
  if (!account) {
    throw new Error("Oturum açık değil.");
  }

  const scopes = apiScope ? [apiScope] : ["openid", "profile"];
  try {
    const res = await pca.acquireTokenSilent({ account, scopes });
    return res.accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) {
      const res = await pca.acquireTokenPopup({ account, scopes });
      return res.accessToken;
    }
    throw err;
  }
}

export function isEntraConfigured(): boolean {
  return isDevBypass || Boolean(clientId);
}

function toSessionUser(account: AccountInfo): AuthSessionUser {
  return {
    id: account.localAccountId || account.homeAccountId,
    name: account.name || account.username,
    email: account.username,
  };
}
