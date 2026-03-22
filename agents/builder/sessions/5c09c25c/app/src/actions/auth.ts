"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  getSession,
} from "@/lib/auth";
import { registerSchema, loginSchema } from "@/lib/validations";
import {
  checkLoginRateLimit,
  checkRegisterRateLimit,
} from "@/lib/rate-limit";

/* Extract client IP from request headers for rate limiting */
async function getClientIp(): Promise<string> {
  const headersList = await headers();
  return (
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown"
  );
}

/* Register a new user — rate-limited, validates input, hashes password, creates session */
export async function register(formData: FormData) {
  const ip = await getClientIp();
  const rateCheck = checkRegisterRateLimit(ip);
  if (!rateCheck.allowed) {
    return {
      error: `Too many registration attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { email, password } = parsed.data;

  /* Check if email is already taken */
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { error: "An account with this email already exists" };
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { email, passwordHash },
  });

  await createSession(user.id, user.email);
  redirect("/dashboard");
}

/* Log in an existing user — rate-limited, validates credentials, creates session */
export async function login(formData: FormData) {
  const ip = await getClientIp();
  const rateCheck = checkLoginRateLimit(ip);
  if (!rateCheck.allowed) {
    return {
      error: `Too many login attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return { error: "Invalid email or password" };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return { error: "Invalid email or password" };
  }

  await createSession(user.id, user.email);
  redirect("/dashboard");
}

/* Log out the current user — revokes token, deletes session cookie, redirects to login */
export async function logout() {
  const session = await getSession();
  if (session) {
    await deleteSession();
  }
  redirect("/login");
}
