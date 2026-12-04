import { hashPassword, verifyPassword } from "./password.service.js";
import { assertCourseAccess } from "./access.service.js";
import { randomUUID } from "node:crypto";
import UsersCollection from "../models/users_schema.js";
import {
  validateRegisterData,
  validateLoginData,
  validateCourseData,
  validateUserId,
} from "../validations/user.validation.js";

export const registerService = async (userData) => {
  validateRegisterData(userData);

  const { first_name, last_name, user_name, email, country, number, password } =
    userData;

  const userCollection = await UsersCollection.findOne({});
  let existingUser = (userCollection?.users || []).find(
    (e) => e.user === user_name || e.email === email || e.number === number,
  );

  if (existingUser) {
    throw new Error("User Already exist");
  }

  const object = {
    user: user_name,
    courses: [],
  };

  await UsersCollection.updateOne(
    {},
    {
      $addToSet: {
        users: {
          id: randomUUID(),
          firstName: first_name,
          lastName: last_name,
          email: email,
          passwordHash: await hashPassword(password),
          country: country,
          number: number,
          ...object,
        },
      },
    },
    { upsert: true },
  );

  return object;
};

export const loginService = async (credentials) => {
  validateLoginData(credentials);

  const { user, password } = credentials;

  const userCollection = await UsersCollection.findOne({});
  const userData = userCollection?.users.find(e => e.user === user);

  if (!userData || !(await verifyPassword(password, userData.passwordHash ?? userData.password))) {
    throw new Error("Invalid username or password");
  }

  const { _id, password: _, passwordHash: _hash, ...remaining } = userData.toObject();
  return remaining;
};

export const courseUpdateService = async (userId, course) => {
  validateUserId(userId);
  validateCourseData(course);

  const courseId = course.id;

  const doc = await UsersCollection.findOne({ "users.id": userId });

  if (!doc) {
    throw new Error("User not found");
  }

  const userIndex = doc.users.findIndex((u) => String(u.id) === String(userId));
  if (userIndex === -1) {
    throw new Error("User not found in array");
  }

  const user = doc.users[userIndex];
  const courseIndex = user.courses.findIndex((c) => c.id == courseId);

  if (courseIndex === -1) throw Object.assign(new Error("Course enrollment required"), { status: 403 });
  for (const field of ["current_video", "current_folder"]) {
    if (course[field] !== undefined) await assertCourseAccess(user, course[field]?.id, courseId);
  }
  for (const field of ["current_video", "current_folder"]) {
    if (course[field] !== undefined) user.courses[courseIndex][field] = course[field];
  }
  await doc.save();
  const { password: _, passwordHash: _hash, _id, ...safeUser } = doc.users[userIndex].toObject();
  return safeUser;
};
