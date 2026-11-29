import type { CookieOptions, Response } from "express";

export const REFRESH_COOKIE = "cms_refresh";
/** Le cookie n'est envoyé qu'aux routes d'authentification. */
export const REFRESH_COOKIE_PATH = "/api/auth";

/**
 * Cookie du refresh token : HttpOnly (inaccessible au JavaScript), Secure et
 * SameSite=Strict. Les navigateurs acceptent les cookies Secure sur http://localhost.
 */
export const refreshCookieOptions = (expires: Date): CookieOptions => ({
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    expires,
});

export const setRefreshCookie = (res: Response, token: string, expires: Date): void => {
    res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(expires));
};

export const clearRefreshCookie = (res: Response): void => {
    res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: true, sameSite: "strict", path: REFRESH_COOKIE_PATH });
};
