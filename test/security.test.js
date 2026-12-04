import http from "node:http";
import { scryptSync } from "node:crypto";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { hashPassword, verifyPassword } from "../src/services/password.service.js";
import { assertCourseAccess } from "../src/services/access.service.js";
import { findSession } from "../src/services/session.service.js";
import { loginService, registerService, courseUpdateService } from "../src/services/user.service.js";
import Users from "../src/models/users_schema.js";
import usersRouter from "../src/routes/user.js";
import coursesRouter from "../src/routes/courseDetails.js";
import { saveLearningProgress, publicUser } from "../src/services/learning.service.js";
import { getCourseListService, getImageListService, getCompleteListService } from "../src/services/courseDetails.service.js";

const originalFetch = globalThis.fetch;
const localFetch = (url, options = {}) => new Promise((resolve, reject) => {
  const request = http.request(url, options, response => {
    response.resume();
    response.on("end", () => resolve({ status: response.statusCode }));
  });
  request.on("error", reject);
  request.end(options.body);
});
const originalFind = Users.findOne;
const originalUpdate = Users.updateOne;
const Session = mongoose.model("AuthSession");
const originalSessionFind = Session.findOne;
afterEach(() => {
  globalThis.fetch = originalFetch;
  Users.findOne = originalFind;
  Users.updateOne = originalUpdate;
  Session.findOne = originalSessionFind;
});
const root = "course_root_123";
const user = { id: "1", courses: [{ id: root }] };

test("learning progress validates timestamps and updates only the selected enrollment", async () => {
  process.env.COURSE_API_KEY = "test";
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ parents: [root] }) });
  const body = { video: { id: "nested_file_123", mimeType: "video/mp4", name: "Lesson" }, position: 755, duration: 1800 };
  let updates = 0;
  Users.updateOne = async (filter, update, options) => {
    updates++;
    assert.equal(filter.users.$elemMatch.id, "1");
    assert.deepEqual(options.arrayFilters, [{ "learner.id": "1" }, { "course.id": root }]);
    assert.equal(update.$set["users.$[learner].courses.$[course].videoProgress.nested_file_123"].position, 755);
    return { matchedCount: 1 };
  };
  assert.equal((await saveLearningProgress(user, root, body)).position, 755);
  for (const position of [-1, NaN, Infinity, "755", 2000]) {
    await assert.rejects(saveLearningProgress(user, root, { ...body, position }), { status: 400 });
  }
  await assert.rejects(saveLearningProgress({ id: "1", courses: [] }, root, body), { status: 403 });
  assert.equal(updates, 1);
  Users.updateOne = async () => ({ matchedCount: 0 });
  await assert.rejects(saveLearningProgress(user, root, body), { status: 403 });
});

test("learning profile flattens saved positions and excludes credentials", () => {
  const doc = new Users({ users: [{ id: "1", password: "secret", passwordHash: "secret", courses: [{ id: root, videoProgress: { nested_file_123: { position: 755, duration: 1800 } } }] }] });
  const profile = publicUser(doc.users[0]);
  assert.equal(profile.courses[0].videoProgress.nested_file_123.position, 755);
  assert.equal("password" in profile, false);
  assert.equal("passwordHash" in profile, false);
});

test("course folder requests are validated, cached, paginated and return safe upstream errors", async () => {
  process.env.COURSE_API_KEY = "test";
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    assert.equal(new URL(url).searchParams.get("q"), "'dedupe_folder_123' in parents and trashed = false");
    assert.match(new URL(url).searchParams.get("fields"), /videoMediaMetadata/);
    return { ok: true, json: async () => ({ files: [{ id: "video_file_123", name: "Lesson", mimeType: "video/mp4" }] }) };
  };
  const [first, second] = await Promise.all([
    getCourseListService("dedupe_folder_123"),
    getCourseListService("dedupe_folder_123"),
  ]);
  assert.deepEqual(second, first);
  assert.equal(calls, 1);
  await assert.rejects(getCourseListService("bad id"), { status: 400 });

  globalThis.fetch = async () => ({ ok: false, status: 403, body: { cancel: async () => {} }, json: async () => ({ error: { message: "private provider details" } }) });
  await assert.rejects(getCourseListService("failed_folder_123"), (error) => error.status === 502 && !error.message.includes("private provider"));
});

test("public course image listing omits token-bearing Drive thumbnail links", async () => {
  process.env.COURSE_IMAGE_FOLDER = "images_folder_123";
  globalThis.fetch = async (url) => {
    assert.doesNotMatch(new URL(url).searchParams.get("fields"), /thumbnailLink/);
    return { ok: true, json: async () => ({ files: [{ id: "image_file_123", name: "Course.jpg", mimeType: "image/jpeg", thumbnailLink: "https://lh3.googleusercontent.com/private-token" }] }) };
  };
  assert.deepEqual(await getImageListService(), [{ id: "image_file_123", name: "Course.jpg", mimeType: "image/jpeg" }]);
});

test("salted password hashes verify correctly and reject plaintext", async () => {
  const hash = await hashPassword(" secret123 ");
  assert.notEqual(hash, await hashPassword(" secret123 "));
  assert.equal(await verifyPassword(" secret123 ", hash), true);
  assert.equal(await verifyPassword("secret123", hash), false);
  assert.equal(await verifyPassword("secret123", "secret123"), false);
  assert.equal(await verifyPassword("secret123", "scrypt$broken"), false);
  const salt = "ab".repeat(16);
  const key = scryptSync("existing-password", salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  assert.equal(await verifyPassword("existing-password", `scrypt$16384$8$1$${salt}$${key}`), true);
  assert.equal(await verifyPassword("wrong", `scrypt$16384$8$1$${salt}$${key}`), false);
  assert.equal(await verifyPassword("existing-password", `scrypt$999999999$8$1$${salt}$${key}`), false);
  const migratedKey = scryptSync("existing-password", salt, 64, { N: 32768, r: 8, p: 3, maxmem: 160 * 1024 * 1024 }).toString("hex");
  const migratedHash = `scrypt$32768$8$3$${salt}$${migratedKey}`;
  assert.equal(await verifyPassword("existing-password", migratedHash), true);
  Users.findOne = async () => ({ users: [{ user: "migrated", passwordHash: migratedHash, toObject: () => ({ user: "migrated", passwordHash: migratedHash }) }] });
  assert.deepEqual(await loginService({ user: "migrated", password: "existing-password" }), { user: "migrated" });
});

test("registration stores only a hash; login does not return it", async () => {
  Users.findOne = async () => null;
  let stored;
  Users.updateOne = async (_, update) => { stored = update.$addToSet.users; };
  await registerService({ first_name: "A", last_name: "B", user_name: "alice", email: "a@example.com", country: "IN", number: "1234567890", password: "password123" });
  assert.equal(await verifyPassword("password123", stored.passwordHash), true);
  Users.findOne = async () => ({ users: [{ ...stored, toObject: () => stored }] });
  assert.equal("password" in await loginService({ user: "alice", password: "password123" }), false);
  assert.equal("passwordHash" in await loginService({ user: "alice", password: "password123" }), false);
  await assert.rejects(loginService({ user: "alice", password: "wrong" }));
});

test("ancestry allows enrolled descendants, rejects outsiders, cycles, injection and untrusted enrollments", async () => {
  process.env.COURSE_API_KEY = "test";
  globalThis.fetch = async (url) => ({ ok: true, json: async () => ({ parents: url.pathname.endsWith("nested_file_123") ? ["nested_folder_123"] : [root] }) });
  await assertCourseAccess(user, "nested_file_123");
  await assert.rejects(assertCourseAccess({ courses: [] }, root), { status: 403 });
  await assert.rejects(assertCourseAccess(user, "x' or trashed=false"), { status: 400 });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ parents: ["unrelated_123"] }) });
  await assert.rejects(assertCourseAccess(user, "outside_file_123"), { status: 403 });
  await assert.rejects(assertCourseAccess(user, root, "other_course_123"), { status: 403 });
  globalThis.fetch = async () => { throw new Error("upstream failed"); };
  await assert.rejects(assertCourseAccess(user, "outside_file_123"), { status: 502 });
});

test("progress cannot add enrollments or leak passwords", async () => {
  const account = { ...user, password: "private", passwordHash: "private", toObject() { return { ...this }; } };
  let saves = 0;
  Users.findOne = async () => ({ users: [account], save: async () => { saves++; } });
  await assert.rejects(courseUpdateService("1", { id: "other_course_123" }), { status: 403 });
  assert.equal(saves, 0);
  const result = await courseUpdateService("1", { id: root, password: "injected" });
  assert.equal("password" in result, false);
  assert.equal("passwordHash" in result, false);
  assert.equal(saves, 1);
});

test("missing Drive parents uses paginated enrolled-root traversal, without trusting client membership", async () => {
  process.env.COURSE_API_KEY = "test";
  globalThis.fetch = async (url) => {
    if (!url.searchParams.has("q")) return { ok: true, json: async () => ({ trashed: false }) };
    const query = url.searchParams.get("q");
    let data;
    if (query.includes(root)) {
      data = url.searchParams.has("pageToken")
        ? { files: [{ id: "missing_nested_folder_123", mimeType: "application/vnd.google-apps.folder" }] }
        : { files: [], nextPageToken: "second" };
    } else {
      data = { files: [{ id: "missing_nested_file_123", mimeType: "video/mp4" }] };
    }
    return { ok: true, json: async () => data };
  };
  await assertCourseAccess(user, "missing_nested_folder_123");
  await assertCourseAccess(user, "missing_nested_file_123", root);
  await assert.rejects(assertCourseAccess(user, "unrelated_file_456"), { status: 403 });
  await assert.rejects(assertCourseAccess(user, "missing_nested_file_123", "other_course_123"), { status: 403 });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ trashed: true }) });
  await assert.rejects(assertCourseAccess(user, "trashed_file_12345"), { status: 403 });
});

test("session query enforces expiry and hashes bearer secrets", async () => {
  Session.findOne = async (query) => {
    assert.notEqual(query.tokenHash, "a".repeat(64));
    assert.ok(query.expiresAt.$gt instanceof Date);
    return null;
  };
  assert.equal(await findSession("a".repeat(64)), null);
  assert.equal(await findSession("forged"), null);
});

test("protected routes reject anonymous and forged requests; identity blocks another user's update", async () => {
  const app = express();
  app.use(express.json());
  app.use("/users", usersRouter);
  app.use("/coursedetails", coursesRouter);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // Public discovery must work before login, without touching session storage.
    Session.findOne = async () => { throw new Error("Public catalog must not require a session"); };
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ files: [] }) });
    for (const path of ["/coursedetails/list", "/coursedetails/images"]) {
      assert.equal((await localFetch(base + path)).status, 200, path);
    }
    for (const [method, path] of [["POST", "/coursedetails"], ["GET", "/coursedetails/files/nested_file_123/video"], ["HEAD", "/coursedetails/files/nested_file_123/video"], ["GET", "/coursedetails/files/nested_file_123/content"], ["PATCH", "/users/1"]]) {
      const response = await localFetch(base + path, { method });
      assert.equal(response.status, 401, path);
    }
    Session.findOne = async () => null;
    assert.equal((await localFetch(base + "/coursedetails/files/nested_file_123/content", { headers: { Authorization: `Bearer ${"a".repeat(64)}` } })).status, 401);
    Session.findOne = async () => ({ userId: "1" });
    Users.findOne = async () => ({ users: [user] });
    const headers = { Cookie: `udemy_session=${"a".repeat(64)}`, "Content-Type": "application/json" };
    assert.equal((await localFetch(base + "/users/2", { method: "PATCH", headers, body: JSON.stringify({ courses: { id: root } }) })).status, 403);
    Users.findOne = async () => ({ users: [{ id: "1", courses: [] }] });
    assert.equal((await localFetch(base + "/coursedetails/files/nested_file_123/content", { headers })).status, 403);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
