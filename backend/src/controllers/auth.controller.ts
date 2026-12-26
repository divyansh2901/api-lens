import { Request, Response } from "express";
import * as authService from "../services/auth.service.js";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

export async function signup(req: Request, res: Response): Promise<void> {
  const result = await authService.signup(req.body);

  // 201 Created — a new resource (user) was created
  res.status(201).json({
    success: true,
    data: result,
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body);

  // 200 OK — login doesn't create a new resource
  res.status(200).json({
    success: true,
    data: result,
  });
}

export function googleStart(_req: Request, res: Response): void {
  const state = jwt.sign({ purpose: "google-oauth" }, env.JWT_SECRET, { expiresIn: "10m" });
  res.redirect(authService.googleAuthorizationUrl(state));
}

export async function googleCallback(req: Request, res: Response): Promise<void> {
  const redirectError = (code: string) => res.redirect(`${env.FRONTEND_URL}/login?oauth_error=${encodeURIComponent(code)}`);
  try {
    if (typeof req.query.error === "string") return redirectError("Google login was cancelled");
    const state = typeof req.query.state === "string" ? jwt.verify(req.query.state, env.JWT_SECRET) as { purpose?: string } : null;
    if (!state || state.purpose !== "google-oauth") return redirectError("Invalid Google login state");
    if (typeof req.query.code !== "string") return redirectError("Google authorization code is missing");
    const result = await authService.loginWithGoogle(req.query.code);
    const hash = `#oauth_token=${encodeURIComponent(result.token)}&oauth_user=${encodeURIComponent(JSON.stringify(result.user))}`;
    res.redirect(`${env.FRONTEND_URL}/oauth/callback${hash}`);
  } catch (error) {
    return redirectError(error instanceof AppError ? error.message : "Google login failed");
  }
}
