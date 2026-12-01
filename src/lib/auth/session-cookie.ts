/** O Auth.js usa o nome do cookie como salt do JWT. A impersonação deve usar o mesmo. */
export const SESSION_COOKIE_NAME = "authjs.session-token";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
export const IMPERSONATOR_COOKIE = "wordpane.impersonator";

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: true,
  ...(process.env.AUTH_COOKIE_DOMAIN ? { domain: process.env.AUTH_COOKIE_DOMAIN } : {}),
};
