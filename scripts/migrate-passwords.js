import "dotenv/config";
import mongoose from "mongoose";
import UsersCollection from "../src/models/users_schema.js";
import { hashPassword, isPasswordHash } from "../src/services/password.service.js";

// Run during maintenance, with a backup. Conditional updates make reruns safe.
try {
  await mongoose.connect(process.env.MONGODB_URL);
  let migrated = 0;
  for await (const doc of UsersCollection.collection.find({})) {
    for (const user of doc.users || []) {
      if (isPasswordHash(user.passwordHash) || isPasswordHash(user.password)) continue;
      if (typeof user.password !== "string" || !user.password) throw new Error("Account requires password reset before migration.");
      const result = await UsersCollection.collection.updateOne(
        { _id: doc._id, users: { $elemMatch: { id: user.id, password: user.password } } },
        { $set: { "users.$.password": await hashPassword(user.password) } },
      );
      migrated += result.modifiedCount;
    }
  }
  console.log(`Migrated ${migrated} password(s).`);
} catch {
  console.error("Password migration failed. Resolve database access or invalid accounts before retrying.");
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
