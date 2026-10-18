const MAX_RESOURCE_BYTES = 2 * 1024 * 1024;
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

const checkDriveResponse = (response) => {
  if (response.ok) return;
  if (response.status === 404) throw resourceError(404, "Course file was not found.");
  if (response.status === 401 || response.status === 403) {
    throw resourceError(403, "This course file is not available for preview.");
  }
  throw resourceError(502, "Unable to load the course file from Google Drive.");
};

export const getCourseFileContentService = async (fileId) => {
  if (typeof fileId !== "string" || !/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) {
    throw resourceError(400, "Invalid course file ID.");
  }
  if (!process.env.COURSE_API_KEY) {
    throw resourceError(503, "Course file previews are not configured.");
  }

  const url = new URL(`https://www.googleapis.com/drive/v3/files/${fileId}`);
  url.searchParams.set("key", process.env.COURSE_API_KEY);
  url.searchParams.set("fields", "name,mimeType,size");
  const signal = AbortSignal.timeout(15000);

  try {
    const metadataResponse = await fetch(url, { signal });
    checkDriveResponse(metadataResponse);
    const metadata = await metadataResponse.json();
    const extension = metadata.name?.split(".").pop().toLowerCase();
    const sourceMimeType = metadata.mimeType?.split(";")[0].trim().toLowerCase();
    const mimeType = TEXT_EXTENSIONS.get(extension) || sourceMimeType;
    if (!TEXT_MIME_TYPES.has(mimeType)) {
      throw resourceError(415, "This file uses the Google Drive preview.");
    }
    if (Number(metadata.size) > MAX_RESOURCE_BYTES) {
      throw resourceError(413, "This file is too large for an inline text preview.");
    }

    url.searchParams.delete("fields");
    url.searchParams.set("alt", "media");
    const contentResponse = await fetch(url, { signal });
    checkDriveResponse(contentResponse);
    if (Number(contentResponse.headers.get("content-length")) > MAX_RESOURCE_BYTES) {
      await contentResponse.body?.cancel();
      throw resourceError(413, "This file is too large for an inline text preview.");
    }

    // Enforce the cap while streaming, even when Drive omits Content-Length.
    const reader = contentResponse.body?.getReader();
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
      } finally {
        reader.releaseLock();
      }
    }

    return {
      content: Buffer.concat(chunks).toString("utf8"),
      mimeType,
      name: metadata.name,
    };
  } catch (error) {
    if ([400, 403, 404, 413, 415, 502, 503].includes(error.status)) throw error;
    // Fetch errors may contain the upstream URL (and its API key).
    throw resourceError(502, "Unable to load the course file from Google Drive.");
  }
};

export const getCourseListService = async (folderId) => {
  // Ask Drive for the source duration used by its preview player.  Previously
  // the client only received a file name and had to guess each video's length.
  const url = `https://www.googleapis.com/drive/v3/files?q='${folderId}' in parents&key=${process.env.COURSE_API_KEY}&fields=files(id,name,mimeType,videoMediaMetadata(durationMillis))`;
  const response = await fetch(url).then((res) => {
    return res.json();
  });
  return response.files;
};

export const getImageListService = async () => {
  const url = `https://www.googleapis.com/drive/v3/files?q='${process.env.COURSE_IMAGE_FOLDER}' in parents&key=${process.env.COURSE_API_KEY}&fields=files(id,name,mimeType,thumbnailLink)`;
  const response = await fetch(url).then((res) => {
    return res.json();
  });
  return response.files;
};

export const getCompleteListService = async () => {
  try {
    const getUrl = (folderId, isImage) =>
      `https://www.googleapis.com/drive/v3/files?q='${folderId}'+in+parents&key=${
        process.env.COURSE_API_KEY
      }&fields=files(${isImage ? "thumbnailLink" : "id"},name,mimeType)`;

    // 1️⃣ Get course list
    const folderRes = await fetch(getUrl(process.env.COURSE_FOLDER));
    const folderData = await folderRes.json();

    // 2️⃣ Get image list (with thumbnailLink)
    const imageRes = await fetch(getUrl(process.env.COURSE_IMAGE_FOLDER, true));
    const imageData = await imageRes.json();

    // 3️⃣ Match course with image using your logic
    const finalData = await Promise.all(
      folderData.files.map(async (course) => {
        const courseImage = imageData.files.find(
          (img) =>
            img.name?.replace(
              /\.(jpg|jpeg|png|webp|gif|bmp|tiff|svg|heic|avif)$/i,
              "",
            ) === course.name,
        );

        // 4️⃣ Convert thumbnailLink → base64 blob (safe)
        let blob = null;

        if (courseImage?.thumbnailLink) {
          try {
            const thumbRes = await fetch(
              courseImage.thumbnailLink.replace("=s220", "=s300"),
            );
            const buffer = Buffer.from(await thumbRes.arrayBuffer());
            blob = buffer.toString("base64");
          } catch (err) {
            console.log("Thumbnail error:", courseImage.thumbnailLink);
          }
        }

        return {
          ...course,
          image: blob, // base64 instead of Google URL
          mimeType: "image/jpeg",
        };
      }),
    );

    return finalData;
  } catch (error) {
    console.error("Error fetching course list:", error);
    throw error;
  }
};
