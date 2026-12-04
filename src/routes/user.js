import express from "express";
import { publicUser, saveLearningProgress } from "../services/learning.service.js";

import {
  courseUpdateController,
  logoutController,
  loginController,
  registerController,
} from "../controllers/user.controller.js";
import {
  verifyAuth,
  requireOwnUser,
  validateRequestBody,
  validateUserExists,
} from "../middlewares/auth.middleware.js";

const router = express.Router();


router.get("/me", verifyAuth, (req, res) => res.json(publicUser(req.user)));
router.patch("/me/learning/:courseId/progress", verifyAuth, async (req, res) => {
  try { res.json(await saveLearningProgress(req.user, req.params.courseId, req.body)); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : "Unable to save progress" }); }
});

router.post("/register", validateRequestBody, registerController);

router.post("/", validateRequestBody, loginController);

router.patch(
  "/:id",
  verifyAuth,
  requireOwnUser,
  validateRequestBody,
  validateUserExists,
  courseUpdateController,
);

router.post("/logout", verifyAuth, logoutController);
export default router;
