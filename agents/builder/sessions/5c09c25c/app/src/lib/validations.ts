import { z } from "zod";

/* Registration form schema — requires email, strong password, and matching confirmation */
export const registerSchema = z
  .object({
    email: z.string().email("Invalid email address").max(255),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128)
      .regex(/[a-z]/, "Password must contain at least one lowercase letter")
      .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
      .regex(/[0-9]/, "Password must contain at least one digit")
      .regex(
        /[^a-zA-Z0-9]/,
        "Password must contain at least one special character"
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/* Login form schema — requires email and password */
export const loginSchema = z.object({
  email: z.string().email("Invalid email address").max(255),
  password: z.string().min(1, "Password is required").max(128),
});

/* Team create/update schema — name required (max 100), optional description (max 500) */
export const teamSchema = z.object({
  name: z
    .string()
    .min(1, "Name is required")
    .max(100, "Name must be 100 characters or less"),
  description: z
    .string()
    .max(500, "Description must be 500 characters or less")
    .optional()
    .default(""),
});

/* Member create/update schema — name, email, and role (admin or member) */
export const memberSchema = z.object({
  name: z
    .string()
    .min(1, "Name is required")
    .max(100, "Name must be 100 characters or less"),
  email: z.string().email("Invalid email address").max(255),
  role: z.enum(["admin", "member"], {
    errorMap: () => ({ message: "Role must be admin or member" }),
  }),
});

/* JWT payload schema — validates decoded JWT claims to prevent type confusion */
export const jwtPayloadSchema = z.object({
  userId: z.number().int().positive(),
  email: z.string().email(),
  jti: z.string().uuid(),
});

/* Validated session type derived from JWT payload schema */
export type SessionPayload = z.infer<typeof jwtPayloadSchema>;

/* Validates a positive integer ID parameter — used for teamId and memberId */
export function validateId(value: unknown): number | null {
  if (typeof value !== "number") return null;
  if (!Number.isInteger(value) || value <= 0) return null;
  return value;
}
