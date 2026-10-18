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
  let existingUser = userCollection.users.find(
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
          id: userCollection.users.length + 1,
          firstName: first_name,
          lastName: last_name,
          email: email,
          password: password,
          country: country,
          number: number,
          ...object,
        },
      },
    },
  );

  return object;
};

export const loginService = async (credentials) => {
  validateLoginData(credentials);

  const { user, password } = credentials;

  const userCollection = await UsersCollection.findOne({});
  let userData = userCollection.users.find(
    (e) => e.user === user && e.password === password,
  );

  if (!userData) {
    throw new Error("No User Found");
  }

  const { _id, password: _, ...remaining } = userData.toObject();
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

  const userIndex = doc.users.findIndex((u) => u.id === userId);
  if (userIndex === -1) {
    throw new Error("User not found in array");
  }

  const user = doc.users[userIndex];
  const courseIndex = user.courses.findIndex((c) => c.id == courseId);

  if (courseIndex !== -1) {
    user.courses[courseIndex] = course;
  } else {
    user.courses.push(course);
  }

  await doc.save();
  return doc.users[userIndex];
};
