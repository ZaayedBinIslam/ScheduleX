import NextAuth, { DefaultSession } from "next-auth";
import type { UserRole } from "@/lib/roles";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      organization?: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    role?: string | null;
    organization?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    organization?: string | null;
    invalidated?: boolean;
  }
}
