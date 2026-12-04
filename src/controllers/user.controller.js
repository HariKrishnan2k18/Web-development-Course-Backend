import { createSession, deleteSession, cookieName, cookieOptions } from "../services/session.service.js";
import connectDB from "../config/db.js";
import {
  registerService,
  loginService,
  courseUpdateService,
} from "../services/user.service.js";

export const registerController = async (req, res) => {
  try {
    await connectDB();
    const result = await registerService(req.body);
    res.status(200).json({ message: result });
  } catch (err) {
    const status = err.status || (err.message.includes("User Already exist") ? 409 : err.name?.startsWith("Mongo") ? 503 : 400);
    res.status(status).json({ message: status === 503 ? "Database is unavailable" : err.message });
  }
};

export const loginController = async (req, res) => {
  try {
    await connectDB();
    const result = await loginService(req.body);
    const token = await createSession(result.id);
    res.cookie(cookieName, token, { ...cookieOptions(), maxAge: 8 * 60 * 60 * 1000 });
    res.set("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (err) {
    const status = err.status || (err.message.includes("Invalid username or password") ? 401 : err.name?.startsWith("Mongo") ? 503 : 400);
    res.status(status).json({ message: status === 503 ? "Database is unavailable" : err.message });
  }
};

export const courseUpdateController = async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await courseUpdateService(userId, req.body.courses);
    res.status(200).json({
      message: "Course progress updated successfully",
      data: result,
    });
  } catch (err) {
    res.status(err.status || 400).json({ message: err.message });
  }
};

export const logoutController = async (req, res) => {
  try {
    await deleteSession(req.sessionToken);
    res.clearCookie(cookieName, cookieOptions());
    res.status(204).end();
  } catch { res.status(503).json({ error: "Unable to sign out" }); }
};
