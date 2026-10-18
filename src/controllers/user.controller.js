import {
  registerService,
  loginService,
  courseUpdateService,
} from "../services/user.service.js";

export const registerController = async (req, res) => {
  try {
    const result = await registerService(req.body);
    res.status(200).json({ message: result });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const loginController = async (req, res) => {
  try {
    const result = await loginService(req.body);
    res.status(200).json(result);
  } catch (err) {
    res.status(404).json({ message: err.message });
  }
};

export const courseUpdateController = async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const result = await courseUpdateService(userId, req.body.courses);
    res.status(200).json({
      message: "Course added or updated successfully",
      data: result,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
