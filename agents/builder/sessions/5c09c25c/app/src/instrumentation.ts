/* Next.js instrumentation — runs once on server startup before any requests are handled */

/* Known default/weak secrets that must be rejected */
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

/* Validate JWT_SECRET on startup — crashes the process if missing, too short, or a known default */
export async function register() {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error(
      "FATAL: JWT_SECRET environment variable is not set. The application cannot start without it."
    );
  }

  if (secret.length < 32) {
    throw new Error(
      "FATAL: JWT_SECRET must be at least 32 characters long. Current length: " +
        secret.length
    );
  }

  if (KNOWN_DEFAULTS.includes(secret.toLowerCase())) {
    throw new Error(
      "FATAL: JWT_SECRET matches a known default value. Use a cryptographically random secret (e.g. openssl rand -base64 32)."
    );
  }
}
