import UsersCollection from "../models/users_schema.js";
import connectDB from "../config/db.js";
import { cookieName, findSession } from "../services/session.service.js";
// Middleware to validate request body has required fields
export const validateRequestBody = (req, res, next) => {
  if (!req.body || Object.keys(req.body).length === 0) {
    return res.status(400).json({ error: "Request body is required" });
  }
  next();
};

export const verifyAuth = async (req, res, next) => {
  const bearer = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const cookie = req.headers.cookie?.split(";").map(p => p.trim()).find(p => p.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  const token = req.headers.authorization ? bearer : cookie;

  // Reject anonymous and malformed credentials before touching MongoDB. This
  // keeps public requests fast and avoids reporting a database outage as an
  // authentication outage when there is no session to look up.
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    await connectDB();
    const session = await findSession(token);
    if (!session) return res.status(401).json({ error: "Authentication required" });
    const collection = await UsersCollection.findOne({ "users.id": session.userId });
    const user = collection?.users.find(u => String(u.id) === session.userId);
    if (!user) return res.status(401).json({ error: "Authentication required" });
    req.user = user;
    req.sessionToken = token;
    res.set("Cache-Control", "private, no-store");
    next();
  } catch (error) {
    // Log only the error class and Mongo error code; never log request headers,
    // cookies, session tokens, or database connection strings.
    console.error("Session authentication lookup failed", error?.name || "Error", error?.code || "no-code");
    res.status(503).json({ error: "Authentication is unavailable" });
  }
};
export const requireOwnUser = (req, res, next) => {
  if (String(req.params.id) !== String(req.user.id)) return res.status(403).json({ error: "Access denied" });
  next();
};

// Middleware to check if user ID exists in request params
export const validateUserExists = (req, res, next) => {
  if (!req.params.id) {
    return res.status(400).json({ error: "User ID is required in URL params" });
  }
  next();
};

// Middleware for error handling
export const errorHandler = (error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ error: "Invalid JSON request body" });
  }
  if (error?.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });

  if (error.message.includes("User Already exist")) {
    return res.status(409).json({ error: error.message });
  }

  if (error.message.includes("Invalid username or password") || error.message.includes("No User Found")) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  if (error.message.includes("User not found")) {
    return res.status(404).json({ error: error.message });
  }

  if (error.message.includes("required") || error.message.includes("must be")) {
    return res.status(400).json({ error: error.message });
  }

  res.status(500).json({ error: "Internal server error" });
};

// Middleware to validate request content-type
export const validateContentType = (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    const contentType = req.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      return res.status(400).json({
        error: "Content-Type header must be application/json",
      });
    }
  }
  next();
};

// Middleware to sanitize user input
export const sanitizeInput = (req, res, next) => {
  const sanitizeValue = (value) => {
    if (typeof value === "string") {
      return value.trim();
    }
    return value;
  };

  if (req.body && typeof req.body === "object") {
    for (let key in req.body) {
      if (key !== "password" && typeof req.body[key] === "string") {
        req.body[key] = sanitizeValue(req.body[key]);
      }
    }
  }

  next();
};
