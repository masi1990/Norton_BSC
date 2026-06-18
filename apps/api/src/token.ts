import jwt from "jsonwebtoken";

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET must be set to a string of at least 16 characters");
  }
  return secret;
};

export type AccessTokenPayload = {
  sub: string;
  email: string;
  role: string;
};

export const signAccessToken = (payload: AccessTokenPayload, expiresIn: jwt.SignOptions["expiresIn"] = "7d") =>
  jwt.sign(
    { sub: payload.sub, email: payload.email, role: payload.role },
    getSecret(),
    { expiresIn }
  );

export const verifyAccessToken = (token: string) => {
  const decoded = jwt.verify(token, getSecret());
  if (typeof decoded === "string" || !decoded || typeof decoded !== "object" || !("sub" in decoded)) {
    throw new Error("Invalid token");
  }
  return decoded as jwt.JwtPayload & AccessTokenPayload;
};

export type PasswordResetTokenPayload = {
  sub: string;
  purpose: "password-reset";
};

export const signPasswordResetToken = (payload: { sub: string }) =>
  jwt.sign({ sub: payload.sub, purpose: "password-reset" }, getSecret(), { expiresIn: "1h" });

export const verifyPasswordResetToken = (token: string): PasswordResetTokenPayload => {
  const decoded = jwt.verify(token, getSecret());
  if (
    typeof decoded === "string" ||
    !decoded ||
    typeof decoded !== "object" ||
    !("sub" in decoded) ||
    decoded.purpose !== "password-reset"
  ) {
    throw new Error("Invalid or expired reset link");
  }
  return decoded as jwt.JwtPayload & PasswordResetTokenPayload;
};
