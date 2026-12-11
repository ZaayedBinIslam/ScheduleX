import { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth/next";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import CredentialsProvider from "next-auth/providers/credentials";
import { NextResponse as ServerResponse } from "next/server";
import { db } from "@/lib/db";
import bcrypt from "bcrypt";
import { normalizeRole, type UserRole } from "@/lib/roles";

export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  role: UserRole;
  organization: string | null;
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await db.user.findUnique({
          where: {
            email: credentials.email.trim().toLowerCase(),
          },
        });

        if (!user || !user.passwordHash) {
          return null;
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.passwordHash
        );

        if (!isPasswordValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: normalizeRole(user.role),
          organization: user.organization,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = normalizeRole(user.role);
        token.organization = user.organization ?? null;
        token.invalidated = false;
        return token;
      }

      if (token.id) {
        try {
          const fresh = await db.user.findUnique({
            where: { id: token.id },
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              organization: true,
            },
          });
          if (!fresh) {
            token.invalidated = true;
          } else {
            token.name = fresh.name;
            token.email = fresh.email;
            token.role = normalizeRole(fresh.role);
            token.organization = fresh.organization ?? null;
            token.invalidated = false;
          }
        } catch {
          // Keep existing token data on transient DB network errors.
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.invalidated) {
        // Clear user identity if account was deleted by an Admin
        session.user = {
          id: "",
          name: null,
          email: null,
          role: "student",
          organization: null,
        };
        return session;
      }
      if (token && session.user) {
        session.user.id = (token.id as string) ?? "";
        session.user.role = token.role ?? "scheduler";
        session.user.organization = token.organization ?? null;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return null;

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      organization: true,
    },
  });
  if (!user) return null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role),
    organization: user.organization,
  };
}

export async function getSessionUserId(): Promise<string | null> {
  const user = await getSessionUser();
  return user?.id ?? null;
}

export async function requireAuth(): Promise<
  | { user: SessionUser; error: null }
  | { user: null; error: ServerResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      error: ServerResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export async function requireRole(
  allowed: UserRole[]
): Promise<
  | { user: SessionUser; error: null }
  | { user: null; error: ServerResponse }
> {
  const auth = await requireAuth();
  if (auth.error) return auth;
  if (!allowed.includes(auth.user.role)) {
    return {
      user: null,
      error: ServerResponse.json(
        {
          error: `Forbidden: requires ${allowed.join(" or ")} role`,
        },
        { status: 403 }
      ),
    };
  }
  return auth;
}
