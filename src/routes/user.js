import express from "express";
import UsersCollection from "../models/users_schema.js";
import {
  courseUpdateController,
  loginController,
  registerController,
} from "../controllers/user.controller.js";
import {
  validateRequestBody,
  validateUserExists,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.post("/register", validateRequestBody, registerController);

router.post("/", validateRequestBody, loginController);

router.patch(
  "/:id",
  validateRequestBody,
  validateUserExists,
  courseUpdateController,
);

export default router;
