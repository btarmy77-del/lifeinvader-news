import type { NextFunction, Request, Response } from 'express';
import { verifyJwt, type JwtPayload } from '../crypto.js';

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export const AUTH_COOKIE_NAME = 'li_session';

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const header = req.headers.authorization;
  const bearerToken =
    header && header.startsWith('Bearer ') ? header.slice(7).trim() : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.user = payload;
  next();
}
