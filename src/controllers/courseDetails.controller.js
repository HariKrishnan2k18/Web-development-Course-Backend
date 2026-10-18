import {
  getCourseListService,
  getImageListService,
  getCompleteListService,
  getCourseFileContentService,
} from "../services/courseDetails.service.js";

export const getCourseFileContentController = async (req, res) => {
  try {
    const result = await getCourseFileContentService(req.params.fileId);
    res.set("Cache-Control", "no-store");
    res.json(result);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
};

export const getCourseListController = async (req, res) => {
  try {
    const { folderId } = req.body;
    const result = await getCourseListService(folderId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const getImageListController = async (req, res) => {
  try {
    const result = await getImageListService();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const getCompleteListController = async (req, res) => {
  try {
    const result = await getCompleteListService();
    res.json(result);
  } catch (err) {
    console.error("Error fetching course list:", err);
    res.status(500).json({ error: "Failed to fetch courses" });
  }
};
