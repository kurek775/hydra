/* Session cookie name */
export const COOKIE_NAME = "session";

/* Session cookie max age in seconds (4 hours) */
export const COOKIE_MAX_AGE = 60 * 60 * 4;

/* JWT expiration time string for jose SignJWT */
export const JWT_EXPIRATION = "4h";

/* Route paths used by middleware for protection logic */
export const PROTECTED_PATHS = ["/dashboard", "/teams"];
export const AUTH_PATHS = ["/login", "/register"];
