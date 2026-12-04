import Users from "../models/users_schema.js";
import { assertCourseAccess, validDriveId } from "./access.service.js";

export const publicUser = (user) => {
  const { password, passwordHash, _id, ...safe } = user.toObject({ flattenMaps: true });
  return safe;
};

export async function saveLearningProgress(user, courseId, body) {
  const { video, folder, position, duration } = body || {};
  if (!validDriveId(courseId) || !validDriveId(video?.id) || !video.mimeType?.startsWith("video/") ||
      !Number.isFinite(position) || !Number.isFinite(duration) || position < 0 || duration <= 0 || duration > 604800 || position > duration) {
    throw Object.assign(new Error("Invalid video progress"), { status: 400 });
  }
  await assertCourseAccess(user, video.id, courseId);
  if (folder) await assertCourseAccess(user, folder.id, courseId);
  const now = new Date();
  const prefix = "users.$[learner].courses.$[course]";
  const pick = (file) => ({ id: file.id, name: String(file.name || "").slice(0, 500), mimeType: file.mimeType });
  const fields = {
    [`${prefix}.current_video`]: pick(video),
    [`${prefix}.lastPlayedAt`]: now,
    [`${prefix}.videoProgress.${video.id}`]: { position, duration, updatedAt: now },
  };
  if (folder) fields[`${prefix}.current_folder`] = pick(folder);
  const result = await Users.updateOne(
    { users: { $elemMatch: { id: String(user.id), "courses.id": courseId } } },
    { $set: fields },
    { arrayFilters: [{ "learner.id": String(user.id) }, { "course.id": courseId }] },
  );
  if (!result.matchedCount) throw Object.assign(new Error("Course enrollment required"), { status: 403 });
  return { position, duration, updatedAt: now };
}
