import { verifyAuth } from "../middlewares/auth.middleware.js";
import { requireCourseAccess } from "../services/access.service.js";
import express from "express";
import { streamCourseVideo } from "../controllers/courseVideo.controller.js";
import {
  getCourseListController,
  getImageListController,
  getCompleteListController,
  getCourseFileContentController,
} from "../controllers/courseDetails.controller.js";

const router = express.Router();

// Catalog metadata is public; lesson content below requires enrollment.
router.get("/images", getImageListController);
router.get("/list", getCompleteListController);

router.use(verifyAuth);

router.get("/files/:fileId/video", requireCourseAccess(req => req.params.fileId), streamCourseVideo);

router.post("/", requireCourseAccess(req => req.body?.folderId), getCourseListController);

router.get("/files/:fileId/content", requireCourseAccess(req => req.params.fileId), getCourseFileContentController);

export default router;
