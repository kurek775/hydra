import { SignJWT, jwtVerify } from "jose";
import { hash, compare } from "bcryptjs";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { COOKIE_NAME, COOKIE_MAX_AGE, JWT_EXPIRATION } from "./constants";
import { jwtPayloadSchema } from "./validations";
import { prisma } from "./prisma";

/* Known default/weak secrets that should be rejected at runtime */
const KNOWN_DEFAULTS = [
  "secret",
  "jwt_secret",
  "your-secret-key",
  "change-me",
  "password",
  "default",
  "supersecret",
  "my-secret",
  "jwt-secret",
  "changeme",
];

/* Lazy-initialized JWT secret — validates on first use (defense-in-depth after instrumentation.ts) */
let _jwtSecret: Uint8Array | null = null;

function getJwtSecret(): Uint8Array {
  if (_jwtSecret) return _jwtSecret;

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("FATAL: JWT_SECRET environment variable is not set.");
  }
  if (secret.length < 32) {
    throw new Error("FATAL: JWT_SECRET must be at least 32 characters long.");
  }
  if (KNOWN_DEFAULTS.includes(secret.toLowerCase())) {
    throw new Error(
      "FATAL: JWT_SECRET matches a known default value. Use a cryptographically random secret."
    );
  }

  _jwtSecret = new TextEncoder().encode(secret);
  return _jwtSecret;
}

/* Hash a plaintext password with bcrypt (12 rounds) */
export async function hashPassword(password: string): Promise<string> {
  return hash(password, 12);
}

/* Compare a plaintext password against a bcrypt hash */
export async function verifyPassword(
  password: string,
  hashed: string
): Promise<boolean> {
  return compare(password, hashed);
}

/* Create a signed JWT with a unique jti claim and set it as an httpOnly session cookie */
export async function createSession(
  userId: number,
  email: string
): Promise<string> {
  const jti = randomUUID();
  const token = await new SignJWT({ userId, email, jti })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(JWT_EXPIRATION)
    .sign(getJwtSecret());

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });

  return token;
}

/* Read and verify the session cookie, returning the validated payload or null */
export async function getSession(): Promise<{
  userId: number;
  email: string;
} | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const parsed = jwtPayloadSchema.safeParse(payload);
    if (!parsed.success) return null;

    /* Check token revocation denylist */
    const revoked = await prisma.revokedToken.findUnique({
      where: { jti: parsed.data.jti },
    });
    if (revoked) return null;

    return { userId: parsed.data.userId, email: parsed.data.email };
  } catch {
    return null;
  }
}

/* Delete the session cookie and revoke the token */
export async function deleteSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (token) {
    /* Revoke the token so it cannot be reused even if intercepted */
    try {
      const { payload } = await jwtVerify(token, getJwtSecret());
      const parsed = jwtPayloadSchema.safeParse(payload);
      if (parsed.success) {
        const expiresAt = new Date(
          (payload.exp ?? Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE) * 1000
        );
        await prisma.revokedToken.create({
          data: { jti: parsed.data.jti, expiresAt },
        });
      }
    } catch {
      /* Token may already be expired — still delete the cookie */
    }
  }

  cookieStore.delete(COOKIE_NAME);
}

/* Verify a JWT from a request cookie (for middleware — does not use next/headers) */
export async function verifySessionToken(
  token: string
): Promise<{ userId: number; email: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const parsed = jwtPayloadSchema.safeParse(payload);
    if (!parsed.success) return null;

    /* Check token revocation denylist */
    const revoked = await prisma.revokedToken.findUnique({
      where: { jti: parsed.data.jti },
    });
    if (revoked) return null;

    return { userId: parsed.data.userId, email: parsed.data.email };
  } catch {
    return null;
  }
}
