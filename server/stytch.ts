import * as stytch from "stytch";
import type { Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import type { UserProfile } from "@shared/schema";

let _stytchClient: stytch.Client | null = null;

export function getStytchClient(): stytch.Client | null {
  if (_stytchClient) return _stytchClient;
  const projectId = process.env.STYTCH_PROJECT_ID;
  const secret = process.env.STYTCH_SECRET;
  if (!projectId || !secret) return null;
  _stytchClient = new stytch.Client({
    project_id: projectId,
    secret: secret,
  });
  return _stytchClient;
}

export function isStytchConfigured(): boolean {
  return !!(process.env.STYTCH_PROJECT_ID && process.env.STYTCH_SECRET);
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        stytchUserId: string;
        email: string;
        sessionToken: string;
        profile: UserProfile;
      };
    }
  }
}

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  const cookieToken = req.headers.cookie
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("stytch_session="))
    ?.split("=")[1];
  if (cookieToken) return cookieToken;
  return null;
}

async function getOrCreateProfile(email: string): Promise<UserProfile> {
  const normalizedEmail = email.toLowerCase();
  let profile = await storage.getUserProfileByEmail(normalizedEmail);
  if (!profile) {
    profile = await storage.createUserProfile({ email: normalizedEmail });
  }
  return profile;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const client = getStytchClient();
  if (!client) {
    return res
      .status(503)
      .json({ message: "Authentication service not configured" });
  }

  const token = extractSessionToken(req);
  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const authResponse = await client.sessions.authenticate({
      session_token: token,
    });

    const stytchUser = authResponse.user;
    const email = stytchUser.emails?.[0]?.email;
    if (!email) {
      return res
        .status(401)
        .json({ message: "No email associated with this account" });
    }

    const profile = await getOrCreateProfile(email);

    req.auth = {
      stytchUserId: stytchUser.user_id,
      email: email.toLowerCase(),
      sessionToken: authResponse.session_token,
      profile,
    };

    next();
  } catch (err: any) {
    console.error("Stytch session validation failed:", err.error_type || err.message);
    return res.status(401).json({ message: "Invalid or expired session" });
  }
}

export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const client = getStytchClient();
  const token = extractSessionToken(req);

  if (!client || !token) {
    return next();
  }

  try {
    const authResponse = await client.sessions.authenticate({
      session_token: token,
    });

    const stytchUser = authResponse.user;
    const email = stytchUser.emails?.[0]?.email;
    if (email) {
      const profile = await getOrCreateProfile(email);
      req.auth = {
        stytchUserId: stytchUser.user_id,
        email: email.toLowerCase(),
        sessionToken: authResponse.session_token,
        profile,
      };
    }
  } catch {
  }

  next();
}
