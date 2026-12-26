import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";
import type { SignupInput, LoginInput } from "../validators/auth.validators.js";

/**
 * Auth Service — contains ALL the business logic for authentication.
 *
 * WHY A SERVICE?
 * The layered architecture pattern separates concerns:
 *   Route → Controller → Service → Database
 *
 * - Routes: define URL paths
 * - Controllers: handle HTTP concerns (req, res, status codes)
 * - Services: contain the actual business logic
 * - Database: Prisma handles data access
 *
 * The controller should NEVER contain password hashing, JWT signing,
 * or database queries. It just calls the service and sends the response.
 */

// JWT secret from environment — never hardcode this
/**
 * Generates a JWT token for a given user ID.
 *
 * WHAT IS JWT?
 * JSON Web Token — a signed string that encodes a payload.
 * After login, we send this token to the client. The client includes
 * it in the Authorization header of subsequent requests. Our auth
 * middleware verifies the signature to identify the user.
 *
 * WHY userId ONLY?
 * The JWT should contain the minimum required claims. We only need
 * to identify WHO is making the request. Don't put email, name,
 * roles, etc. in the JWT unless absolutely necessary — the token
 * travels with every request and can be decoded by anyone (it's
 * signed, not encrypted).
 */
function generateToken(userId: string): string {
  return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: "7d" });
}

/**
 * Signup — create a new user account.
 *
 * FLOW:
 * 1. Check if email already exists (prevent duplicate accounts)
 * 2. Hash the password with bcrypt (NEVER store plaintext passwords)
 * 3. Create the user in the database
 * 4. Generate a JWT so the user is logged in immediately after signup
 * 5. Return token + user info (without the password hash!)
 *
 * WHY BCRYPT?
 * bcrypt is a one-way hash specifically designed for passwords.
 * It's intentionally slow (configurable via salt rounds) to make
 * brute-force attacks expensive. The salt is built into the hash,
 * so even identical passwords produce different hashes.
 *
 * SALT ROUNDS (10):
 * Each increment doubles the computation time.
 * 10 rounds ≈ ~100ms per hash — fast enough for login,
 * slow enough to resist brute force.
 */
export async function signup(data: SignupInput) {
  // 1. Check for existing user
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
  });

  if (existingUser) {
    throw new AppError(409, "EMAIL_EXISTS", "Email is already registered");
  }

  // 2. Hash the password (10 salt rounds)
  const passwordHash = await bcrypt.hash(data.password, 10);

  // 3. Create the user
  const user = await prisma.user.create({
    data: {
      email: data.email,
      passwordHash,
    },
  });

  // 4. Generate JWT
  const token = generateToken(user.id);

  // 5. Return — NEVER include passwordHash in the response
  return {
    token,
    user: {
      id: user.id,
      email: user.email,
    },
  };
}

/**
 * Login — authenticate an existing user.
 *
 * FLOW:
 * 1. Find user by email
 * 2. Compare the provided password against the stored hash
 * 3. If valid, generate a JWT
 * 4. Return token + user info
 *
 * SECURITY NOTE — GENERIC ERROR MESSAGES:
 * We use "Invalid email or password" for BOTH cases (user not found
 * AND wrong password). This prevents attackers from discovering which
 * emails are registered in the system (enumeration attack).
 */
export async function login(data: LoginInput) {
  // 1. Find user by email
  const user = await prisma.user.findUnique({
    where: { email: data.email },
  });

  // 2. User not found — use generic error message
  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  // 3. Compare password with stored hash
  const isPasswordValid = user.passwordHash ? await bcrypt.compare(data.password, user.passwordHash) : false;

  if (!isPasswordValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  // 4. Generate JWT
  const token = generateToken(user.id);

  // 5. Return — NEVER include passwordHash
  return {
    token,
    user: {
      id: user.id,
      email: user.email,
    },
  };
}

export function googleAuthorizationUrl(state: string): string {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new AppError(503, "GOOGLE_AUTH_NOT_CONFIGURED", "Google login is not configured");
  const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: env.GOOGLE_REDIRECT_URI, response_type: "code", scope: "openid email profile", access_type: "offline", prompt: "select_account", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function loginWithGoogle(code: string) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new AppError(503, "GOOGLE_AUTH_NOT_CONFIGURED", "Google login is not configured");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: env.GOOGLE_REDIRECT_URI, grant_type: "authorization_code" }) });
  if (!tokenResponse.ok) throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google authorization could not be completed");
  const tokenData = await tokenResponse.json() as { access_token?: string };
  if (!tokenData.access_token) throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google authorization could not be completed");
  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${tokenData.access_token}` } });
  if (!profileResponse.ok) throw new AppError(401, "GOOGLE_AUTH_FAILED", "Google profile could not be verified");
  const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean };
  if (!profile.sub || !profile.email || profile.email_verified !== true) throw new AppError(401, "GOOGLE_EMAIL_UNVERIFIED", "A verified Google email is required");
  const email = profile.email.toLowerCase();
  let user = await prisma.user.findUnique({ where: { googleId: profile.sub } });
  if (!user) {
    user = await prisma.user.findUnique({ where: { email } });
    user = user ? await prisma.user.update({ where: { id: user.id }, data: { googleId: profile.sub } }) : await prisma.user.create({ data: { email, googleId: profile.sub } });
  }
  return { token: generateToken(user.id), user: { id: user.id, email: user.email } };
}
