import { randomBytes, createHash } from "node:crypto";
import mongoose from "mongoose";

const Session = mongoose.model("AuthSession", new mongoose.Schema({
  tokenHash: { type: String, unique: true, required: true },
  userId: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}));
export const cookieName = "udemy_session";
export const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
});
const digest = (token) => createHash("sha256").update(token).digest("hex");
export async function createSession(userId) {
  const token = randomBytes(32).toString("hex");
  await Session.create({ tokenHash: digest(token), userId: String(userId), expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000) });
  return token;
}
export async function findSession(token) {
  if (!/^[a-f0-9]{64}$/.test(token || "")) return null;
  return Session.findOne({ tokenHash: digest(token), expiresAt: { $gt: new Date() } });
}
export async function deleteSession(token) {
  if (token) await Session.deleteOne({ tokenHash: digest(token) });
}
