const MAX_RESOURCE_BYTES = 2 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES = 1024 * 1024;
const CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map();

const TEXT_MIME_TYPES = new Set([
  "text/html", "application/xhtml+xml", "text/plain", "text/javascript",
  "application/javascript", "application/json", "text/css", "text/xml",
  "application/xml", "text/markdown", "text/csv", "text/tab-separated-values",
  "application/internet-shortcut", "text/x-url",
]);
const TEXT_EXTENSIONS = new Map([
  ["html", "text/html"], ["htm", "text/html"], ["xhtml", "application/xhtml+xml"],
  ["txt", "text/plain"], ["text", "text/plain"], ["md", "text/markdown"],
  ["json", "application/json"], ["js", "text/javascript"], ["mjs", "text/javascript"],
  ["jsx", "text/plain"], ["ts", "text/plain"], ["tsx", "text/plain"],
  ["css", "text/css"], ["xml", "application/xml"], ["csv", "text/csv"],
  ["tsv", "text/tab-separated-values"], ["url", "application/internet-shortcut"],
  ["log", "text/plain"], ["yaml", "text/plain"], ["yml", "text/plain"],
]);
const resourceError = (status, message) => Object.assign(new Error(message), { status });
const validDriveId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(id);

async function getDriveJson(url, timeoutMs = 12000) {
  if (!process.env.COURSE_API_KEY) throw resourceError(503, "Course services are not configured.");
  let response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }); }
  catch { throw resourceError(502, "Google Drive could not be reached."); }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) throw resourceError(404, "Course resource was not found.");
    if (response.status === 429) throw resourceError(503, "Course service is temporarily busy. Try again shortly.");
    throw resourceError(502, "Google Drive could not complete the request.");
  }
  try { return await response.json(); }
  catch { throw resourceError(502, "Google Drive returned an invalid response."); }
}

function cached(key, loader) {
  const now = Date.now();
  const previous = responseCache.get(key);
  if (previous && previous.expiresAt > now) return previous.promise;
  if (previous) responseCache.delete(key);
  const promise = Promise.resolve().then(loader).catch((error) => {
    if (responseCache.get(key)?.promise === promise) responseCache.delete(key);
    throw error;
  });
  responseCache.set(key, { promise, expiresAt: now + CACHE_TTL_MS });
  while (responseCache.size > MAX_CACHE_ENTRIES) responseCache.delete(responseCache.keys().next().value);
  return promise;
}

async function listDriveFiles(folderId, fields) {
  if (!validDriveId(folderId)) throw resourceError(400, "Invalid course folder ID.");
  return cached(`drive:${folderId}:${fields}`, async () => {
    const files = [];
    let pageToken;
    do {
      const url = new URL("https://www.googleapis.com/drive/v3/files");
      url.searchParams.set("key", process.env.COURSE_API_KEY || "");
      url.searchParams.set("q", `'${folderId}' in parents and trashed = false`);
      url.searchParams.set("fields", `nextPageToken,files(${fields})`);
      url.searchParams.set("pageSize", "1000");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const result = await getDriveJson(url);
      if (!Array.isArray(result.files)) throw resourceError(502, "Google Drive returned an invalid file list.");
      files.push(...result.files);
      if (files.length > 10000) throw resourceError(502, "Course folder contains too many files.");
      pageToken = result.nextPageToken;
    } while (pageToken);
    return files;
  });
}

export const getCourseFileContentService = async (fileId) => {
  if (!validDriveId(fileId)) throw resourceError(400, "Invalid course file ID.");
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`);
  url.searchParams.set("key", process.env.COURSE_API_KEY || "");
  url.searchParams.set("fields", "name,mimeType,size");
  const metadata = await getDriveJson(url, 15000);
  const extension = metadata.name?.split(".").pop().toLowerCase();
  const sourceMimeType = metadata.mimeType?.split(";")[0].trim().toLowerCase();
  const mimeType = TEXT_EXTENSIONS.get(extension) || sourceMimeType;
  if (!TEXT_MIME_TYPES.has(mimeType)) throw resourceError(415, "This file uses the Google Drive preview.");
  if (Number(metadata.size) > MAX_RESOURCE_BYTES) throw resourceError(413, "This file is too large for an inline text preview.");

  url.searchParams.delete("fields");
  url.searchParams.set("alt", "media");
  let response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(15000) }); }
  catch { throw resourceError(502, "Unable to load the course file from Google Drive."); }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) throw resourceError(404, "Course file was not found.");
    if (response.status === 429) throw resourceError(503, "Course service is temporarily busy. Try again shortly.");
    throw resourceError(502, "Unable to load the course file from Google Drive.");
  }
  if (Number(response.headers.get("content-length")) > MAX_RESOURCE_BYTES) {
    await response.body?.cancel();
    throw resourceError(413, "This file is too large for an inline text preview.");
  }
  const reader = response.body?.getReader();
  const chunks = [];
  let bytesRead = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
        if (bytesRead > MAX_RESOURCE_BYTES) {
          await reader.cancel();
          throw resourceError(413, "This file is too large for an inline text preview.");
        }
        chunks.push(Buffer.from(value));
      }
    } finally { reader.releaseLock(); }
  }
  return { content: Buffer.concat(chunks).toString("utf8"), mimeType, name: metadata.name };
};

export const getCourseListService = async (folderId) =>
  listDriveFiles(folderId, "id,name,mimeType,videoMediaMetadata(durationMillis)");

// Do not return Drive thumbnailLink URLs: these can contain short-lived access tokens.
export const getImageListService = async () => {
  const folderId = process.env.COURSE_IMAGE_FOLDER;
  if (!validDriveId(folderId)) throw resourceError(503, "Course images are not configured.");
  const files = await listDriveFiles(folderId, "id,name,mimeType");
  return files.map(({ id, name, mimeType }) => ({ id, name, mimeType }));
};

async function getThumbnail(thumbnailLink) {
  if (typeof thumbnailLink !== "string") return null;
  let url;
  try {
    url = new URL(thumbnailLink);
    if (url.protocol !== "https:" || !["drive.google.com", "googleusercontent.com"].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) return null;
    url.pathname = url.pathname.replace(/=s\d+(?:-[a-z0-9-]+)?$/i, "=s300");
  } catch { return null; }
  let response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(8000) }); }
  catch { return null; }
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) {
    await response.body?.cancel();
    return null;
  }
  if (Number(response.headers.get("content-length")) > MAX_THUMBNAIL_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > MAX_THUMBNAIL_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("base64");
}

export const getCompleteListService = async () => cached("course-catalog", async () => {
  const courseFolder = process.env.COURSE_FOLDER;
  const imageFolder = process.env.COURSE_IMAGE_FOLDER;
  if (!validDriveId(courseFolder) || !validDriveId(imageFolder)) throw resourceError(503, "Course catalog is not configured.");
  const [courses, images] = await Promise.all([
    listDriveFiles(courseFolder, "id,name,mimeType"),
    listDriveFiles(imageFolder, "id,name,mimeType,thumbnailLink"),
  ]);
  const imageByName = new Map(images.map((image) => [image.name?.replace(/\.(jpg|jpeg|png|webp|gif|bmp|tiff|svg|heic|avif)$/i, ""), image]));
  const results = [];
  for (let i = 0; i < courses.length; i += 4) {
    const batch = await Promise.all(courses.slice(i, i + 4).map(async (course) => {
      const match = imageByName.get(course.name);
      return { ...course, image: match ? await getThumbnail(match.thumbnailLink) : null, mimeType: "image/jpeg" };
    }));
    results.push(...batch);
  }
  return results;
});
