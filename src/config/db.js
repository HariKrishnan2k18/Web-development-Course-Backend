import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const connectDB = async (req, res) => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (mongoose.connection.readyState === 2) return mongoose.connection.asPromise();
  if (connectionPromise) return connectionPromise;
  if (!process.env.MONGODB_URL) throw new Error("Database is not configured");

  connectionPromise = mongoose.connect(process.env.MONGODB_URL, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
  }).then(() => mongoose.connection).catch(() => {
    throw new Error("Database is unavailable");
  }).finally(() => { connectionPromise = null; });
  return connectionPromise;
};

let connectionPromise = null;

export async function checkDatabase() {
  const connection = await connectDB();
  await connection.db.command({ ping: 1 });
  return true;
}

export default connectDB;
