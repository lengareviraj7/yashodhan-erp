import "next-auth";
import "next-auth/jwt";

export type UserRole =
  | "ADMIN"
  | "STAFF"
  | "MANAGER"
  | "BILLING"
  | "ACCOUNTANT";

declare module "next-auth" {
  interface User {
    id: string;
    username: string;
    name: string;
    role: UserRole;
    sessionVersion: number;
    rememberMe?: boolean;
  }

  interface Session {
    user: {
      id: string;
      username: string;
      name: string;
      role: UserRole;
      sessionVersion: number;
      rememberMe?: boolean;
      sessionExpiresAt?: number;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    username: string;
    role: UserRole;
    sessionVersion: number;
    rememberMe?: boolean;
    sessionExpiresAt?: number;
  }
}
