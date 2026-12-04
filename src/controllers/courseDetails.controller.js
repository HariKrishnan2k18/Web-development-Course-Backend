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
    res.status(error.status || 502).json({ error: error.status ? error.message : "Unable to load the course file." });
  }
};

export const getCourseListController = async (req, res) => {
  try {
    const { folderId } = req.body;
    const result = await getCourseListService(folderId);
    res.json(result);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.status ? err.message : "Unable to load course content." });
  }
};

export const getImageListController = async (req, res) => {
  try {
    const result = await getImageListService();
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    res.json(result);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.status ? err.message : "Unable to load course images." });
  }
};

export const getCompleteListController = async (req, res) => {
  try {
    const result = await getCompleteListService();
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    res.json(result);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.status ? err.message : "Unable to load courses." });
  }
};
