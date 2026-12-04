import mongoose from "mongoose";

const courseSchema = new mongoose.Schema(
  {
    id: { type: String },
    courseName: { type: String },
    lastPlayedAt: Date,
    videoProgress: { type: Map, of: new mongoose.Schema({ position: Number, duration: Number, updatedAt: Date }, { _id: false }), default: {} },
    current_video: {
      mimeType: { type: String },
      id: { type: String },
      name: { type: String },
    },
    current_folder: {
      mimeType: { type: String },
      id: { type: String },
      name: { type: String },
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    users: [
      {
        id: { type: String },
        firstName: { type: String },
        lastName: { type: String },
        user: { type: String },
        email: { type: String },
        country: { type: String },
        number: { type: String },
        password: { type: String },
        passwordHash: { type: String },
        courses: [courseSchema],
      },
    ],
  },
  { _id: false, versionKey: false }
);

const UsersCollection = mongoose.model("userdetails", userSchema);

export default UsersCollection;
