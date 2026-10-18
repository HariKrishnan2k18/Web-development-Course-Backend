import express from "express";
import { streamCourseVideo } from "../controllers/courseVideo.controller.js";
import {
  getCourseListController,
  getImageListController,
  getCompleteListController,
  getCourseFileContentController,
} from "../controllers/courseDetails.controller.js";

const router = express.Router();

router.get("/files/:fileId/video", streamCourseVideo);

router.post("/", getCourseListController);

router.get("/images", getImageListController);

router.get("/list", getCompleteListController);

router.get("/files/:fileId/content", getCourseFileContentController);

export default router;
