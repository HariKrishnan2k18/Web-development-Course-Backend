// Middleware to validate request body has required fields
export const validateRequestBody = (req, res, next) => {
  if (!req.body || Object.keys(req.body).length === 0) {
    return res.status(400).json({ error: "Request body is required" });
  }
  next();
};

// Middleware to verify user authentication token (optional - based on your needs)
export const verifyAuth = (req, res, next) => {
  try {
    // You can add JWT or session verification logic here
    // For now, this is a placeholder for future authentication
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      // If no token is required for your current setup, you can comment this out
      // return res.status(401).json({ error: "No token provided" });
    }

    // Add user info to request if token exists
    if (token) {
      // TODO: Verify token and extract user info
      // req.user = decodedToken;
    }

    next();
  } catch (err) {
    res.status(401).json({ error: "Authentication failed" });
  }
};

// Middleware to check if user ID exists in request params
export const validateUserExists = (req, res, next) => {
  if (!req.params.id) {
    return res.status(400).json({ error: "User ID is required in URL params" });
  }
  next();
};

// Middleware for error handling
export const errorHandler = (error, req, res, next) => {
  console.error("Error:", error.message);

  if (error.message.includes("User Already exist")) {
    return res.status(409).json({ error: error.message });
  }

  if (error.message.includes("No User Found")) {
    return res.status(401).json({ error: error.message });
  }

  if (error.message.includes("User not found")) {
    return res.status(404).json({ error: error.message });
  }

  if (error.message.includes("required") || error.message.includes("must be")) {
    return res.status(400).json({ error: error.message });
  }

  res.status(500).json({ error: "Internal server error" });
};

// Middleware to validate request content-type
export const validateContentType = (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    const contentType = req.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      return res.status(400).json({
        error: "Content-Type header must be application/json",
      });
    }
  }
  next();
};

// Middleware to sanitize user input
export const sanitizeInput = (req, res, next) => {
  const sanitizeValue = (value) => {
    if (typeof value === "string") {
      return value.trim();
    }
    return value;
  };

  if (req.body && typeof req.body === "object") {
    for (let key in req.body) {
      if (typeof req.body[key] === "string") {
        req.body[key] = sanitizeValue(req.body[key]);
      }
    }
  }

  next();
};
