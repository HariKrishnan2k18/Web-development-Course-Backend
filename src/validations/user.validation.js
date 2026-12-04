export const validateRegisterData = (userData) => {
  const { first_name, last_name, user_name, email, country, number, password } =
    userData;

  const errors = [];

  // Validate first_name
  if (
    !first_name ||
    typeof first_name !== "string" ||
    first_name.trim() === ""
  ) {
    errors.push("First name is required and must be a non-empty string");
  }

  // Validate last_name
  if (!last_name || typeof last_name !== "string" || last_name.trim() === "") {
    errors.push("Last name is required and must be a non-empty string");
  }

  // Validate user_name
  if (!user_name || typeof user_name !== "string" || user_name.trim() === "") {
    errors.push("Username is required and must be a non-empty string");
  }
  if (user_name && user_name.length < 3) {
    errors.push("Username must be at least 3 characters long");
  }

  // Validate email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    errors.push("Valid email address is required");
  }

  // Validate country
  if (!country || typeof country !== "string" || country.trim() === "") {
    errors.push("Country is required and must be a non-empty string");
  }

  // Validate number (phone)
  if (!number || typeof number !== "string") {
    errors.push("Phone number is required and must be a string");
  }
  if (number && number.length < 10) {
    errors.push("Phone number must be at least 10 digits");
  }

  // Validate password
  if (!password || typeof password !== "string" || (password.length < 8 || password.length > 1024)) {
    errors.push("Password is required and must be between 8 and 1024 characters long");
  }

  if (errors.length > 0) {
    throw new Error(errors.join(", "));
  }

  return true;
};

export const validateLoginData = (credentials) => {
  const { user, password } = credentials;

  const errors = [];

  // Validate user (username)
  if (!user || typeof user !== "string" || user.trim() === "") {
    errors.push("Username is required");
  }

  // Validate password
  if (!password || typeof password !== "string" || password === "" || password.length > 1024) {
    errors.push("Password is required");
  }

  if (errors.length > 0) {
    throw new Error(errors.join(", "));
  }

  return true;
};

export const validateCourseData = (course) => {
  const errors = [];

  // Validate course object exists
  if (!course || typeof course !== "object") {
    throw new Error("Course object is required");
  }

  // Validate course id
  if (
    !course.id ||
    (typeof course.id !== "string" && typeof course.id !== "number")
  ) {
    errors.push("Course ID is required and must be a string or number");
  }

  if (errors.length > 0) {
    throw new Error(errors.join(", "));
  }

  return true;
};

export const validateUserId = (userId) => {
  if (!userId || (typeof userId !== "string" && typeof userId !== "number")) {
    throw new Error("User ID is required and must be a string or number");
  }
  return true;
};
