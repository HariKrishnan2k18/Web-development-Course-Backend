import cors from "cors";
import express from "express";
import dotenv from "dotenv";
import userRouter from "./routes/user.js";
import connectDB from "./config/db.js";
import courseRouter from "./routes/courseDetails.js";
import {
  errorHandler,
  validateContentType,
  sanitizeInput,
} from "./middlewares/auth.middleware.js";

const app = express();
app.use(express.json());
dotenv.config();

app.use(
  cors({
    origin: "*",
    credentials: true,
  }),
);

// Global middlewares
app.use(validateContentType);
app.use(sanitizeInput);

app.use("/users", userRouter);
app.use("/coursedetails", courseRouter);

// Error handler (must be last)
app.use(errorHandler);

connectDB();

const PORT = 8000;
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
