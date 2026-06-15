import { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";
import { verifyAccessToken } from "./token.js";
import { normalizeAppRole } from "./app-roles.js";

export type RequestUser = {
  id: string;
  role: string;
};

/** Canonical role name for permission checks (legacy Staff / PMChampion normalized). */
export const normalizeRoleName = (role: string) => normalizeAppRole(role);

const ROLE_INHERITANCE_RANK: Record<string, number> = {
  Employee: 0,
  Manager: 1,
  CEO: 2,
  SystemAdmin: 3
};

const hasRequiredRole = (userRole: string, requiredRole: string): boolean => {
  const normalizedUserRole = normalizeRoleName(userRole);
  const normalizedRequiredRole = normalizeRoleName(requiredRole);
  const userRank = ROLE_INHERITANCE_RANK[normalizedUserRole];
  const requiredRank = ROLE_INHERITANCE_RANK[normalizedRequiredRole];
  if (userRank === undefined || requiredRank === undefined) {
    return normalizedUserRole === normalizedRequiredRole;
  }
  return userRank >= requiredRank;
};

declare module "express-serve-static-core" {
  interface Request {
    user?: RequestUser;
  }
}

export const allowDevAuthHeaders = () =>
  process.env.NODE_ENV === "test" || process.env.ALLOW_DEV_AUTH_HEADERS === "1";

export const withUserContext = (req: Request, res: Response, next: NextFunction) => {
  void (async () => {
    try {
      const auth = req.header("authorization");
      if (auth?.toLowerCase().startsWith("bearer ")) {
        const token = auth.slice(7).trim();
        try {
          const payload = verifyAccessToken(token);
          const sub = payload.sub;
          if (typeof sub === "string") {
            const user = await prisma.user.findUnique({
              where: { id: sub },
              include: { role: true }
            });
            if (user) {
              req.user = { id: user.id, role: normalizeRoleName(user.role.name) };
            }
          }
        } catch {
          // invalid or expired token — do not set user, do not fall back to dev headers
        }
        return next();
      }
      if (allowDevAuthHeaders()) {
        const id = req.header("x-user-id");
        const role = req.header("x-user-role");
        if (id && role) {
          req.user = { id, role: normalizeRoleName(role) };
        }
      }
      return next();
    } catch (err) {
      return next(err);
    }
  })();
};

export const requireUser = (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
};

export const requireRole =
  (roles: string[]) => (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const userRole = normalizeRoleName(req.user.role);
    const allowed = new Set(roles.map((role) => normalizeRoleName(role))).has(userRole);
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    req.user = { ...req.user, role: userRole };
    next();
  };

export const requireMinRole =
  (role: string) => (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const userRole = normalizeRoleName(req.user.role);
    if (!hasRequiredRole(userRole, role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    req.user = { ...req.user, role: userRole };
    next();
  };
