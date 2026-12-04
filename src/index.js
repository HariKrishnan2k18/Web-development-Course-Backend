import cors from "cors";
import express from "express";
import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import userRouter from "./routes/user.js";
import connectDB, { checkDatabase } from "./config/db.js";
import courseRouter from "./routes/courseDetails.js";
import {
  errorHandler,
  validateContentType,
  sanitizeInput,
} from "./middlewares/auth.middleware.js";

dotenv.config();
const app = express();

const normalizeOrigin = (origin) => origin.trim().replace(/\/$/, "");
const defaultOrigins = [
  "https://webdevelopmentcourses.netlify.app",
  "http://localhost:3000",
  "http://localhost:5173",
];
const configuredOrigins = (process.env.FRONTEND_ORIGINS || "")
  .split(",").map(normalizeOrigin).filter((origin) => origin && origin !== "*");
const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins].map(normalizeOrigin));

const corsOptions = {
  origin(origin, callback) {
    // Reflect only a known origin. Never emit `*` for credentialed requests.
    callback(null, !origin || allowedOrigins.has(normalizeOrigin(origin)));
  },
  credentials: true,
  methods: ["GET", "HEAD", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Range"],
  exposedHeaders: ["Content-Length", "Content-Range", "Accept-Ranges"],
  maxAge: 600,
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin && !allowedOrigins.has(normalizeOrigin(req.headers.origin))) return res.status(403).json({ error: "Origin is not allowed" });
  next();
});

app.get("/health/live", (req, res) => res.json({ status: "ok" }));
app.get("/health", async (req, res) => {
  try {
    await checkDatabase();
    res.json({ status: "ok", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", database: "unavailable" });
  }
});
// Global middlewares
app.use(validateContentType);
app.use(sanitizeInput);

app.use("/users", userRouter);
app.use("/coursedetails", courseRouter);

// Keep a serverless export and only bind a port when launched locally.
export default app;

// Error handler (must be last)
app.use(errorHandler);

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  try {
    await connectDB();
    const PORT = Number(process.env.PORT) || 8000;
    app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
  } catch {
    console.error("Database connection failed; server was not started.");
    process.exitCode = 1;
  }
}
