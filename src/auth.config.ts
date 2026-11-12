import type { NextAuthConfig } from "next-auth";
import type { UserRole } from "@/types/next-auth";

export const DEFAULT_SESSION_SECONDS = 12 * 60 * 60; // 12 hours
export const REMEMBER_SESSION_SECONDS = 7 * 24 * 60 * 60; // 7 days

const isProduction = process.env.NODE_ENV === "production";

export const AUTH_COOKIE_NAMES = {
  sessionToken: isProduction
    ? "__Secure-authjs.session-token"
    : "authjs.session-token",
  callbackUrl: isProduction
    ? "__Secure-authjs.callback-url"
    : "authjs.callback-url",
  csrfToken: isProduction ? "__Host-authjs.csrf-token" : "authjs.csrf-token",
} as const;

export const authConfig: NextAuthConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: REMEMBER_SESSION_SECONDS,
    updateAge: 60 * 60,
  },
  useSecureCookies: isProduction,
  cookies: {
    sessionToken: {
      name: AUTH_COOKIE_NAMES.sessionToken,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    callbackUrl: {
      name: AUTH_COOKIE_NAMES.callbackUrl,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
    csrfToken: {
      name: AUTH_COOKIE_NAMES.csrfToken,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProduction,
      },
    },
  },
  trustHost: true,
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        const rememberMe = Boolean(user.rememberMe);
        const ttlMs =
          (rememberMe ? REMEMBER_SESSION_SECONDS : DEFAULT_SESSION_SECONDS) *
          1000;

        token.id = user.id;
        token.username = user.username;
        token.name = user.name;
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 1;
        token.rememberMe = rememberMe;
        token.sessionExpiresAt = Date.now() + ttlMs;
        return token;
      }

      if (
        typeof token.sessionExpiresAt === "number" &&
        Date.now() > token.sessionExpiresAt
      ) {
        return null;
      }

      return token;
    },
    session({ session, token }) {
      if (session.user && token) {
        session.user.id = token.id as string;
        session.user.username = token.username as string;
        session.user.name = (token.name as string) ?? "";
        session.user.role = token.role as UserRole;
        session.user.sessionVersion = Number(token.sessionVersion ?? 1);
        session.user.rememberMe = Boolean(token.rememberMe);
      }
      if (typeof token?.sessionExpiresAt === "number") {
        (session as { expires: string }).expires = new Date(
          token.sessionExpiresAt
        ).toISOString();
      }
      return session;
    },
  },
};
