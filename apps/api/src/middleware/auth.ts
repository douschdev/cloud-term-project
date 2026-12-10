import type { MiddlewareHandler } from "hono";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AuthUser } from "../types.ts";

export type TokenVerifier = (token: string) => Promise<AuthUser>;

export function createEntraTokenVerifier(
  tenantId: string,
  clientId: string
): TokenVerifier {
  if (!tenantId || !clientId) {
    throw new Error("ENTRA_TENANT_ID and ENTRA_CLIENT_ID must be configured for Entra auth");
  }

  const jwksUri = new URL(
    `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`
  );
  const jwks = createRemoteJWKSet(jwksUri);
  const validIssuers = [
    `https://login.microsoftonline.com/${tenantId}/v2.0`,
    `https://sts.windows.net/${tenantId}/`,
  ];
  const validAudiences = [`api://${clientId}`, clientId];

  return async (token: string): Promise<AuthUser> => {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: validIssuers,
      audience: validAudiences,
    });

    const userId = String(payload.oid ?? payload.sub ?? "");
    if (!userId) {
      throw new Error("Token does not contain a valid user identifier (oid/sub)");
    }

    const name =
      typeof payload.name === "string"
        ? payload.name
        : typeof payload.preferred_username === "string"
          ? payload.preferred_username
          : "Entra User";

    const email =
      typeof payload.preferred_username === "string"
        ? payload.preferred_username
        : typeof payload.email === "string"
          ? payload.email
          : undefined;

    return { id: userId, name, email };
  };
}

export function createAuthMiddleware(
  verifyToken: TokenVerifier
): MiddlewareHandler<{ Variables: { user: AuthUser } }> {
  return async (c, next) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return c.json({ error: "Missing or invalid Authorization header" }, 401);
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return c.json({ error: "Empty bearer token" }, 401);
    }

    try {
      const user = await verifyToken(token);
      c.set("user", user);
      await next();
    } catch (err) {
      console.error("Entra JWT validation failed:", err);
      return c.json({ error: "Invalid or expired Microsoft Entra ID token" }, 401);
    }
  };
}
