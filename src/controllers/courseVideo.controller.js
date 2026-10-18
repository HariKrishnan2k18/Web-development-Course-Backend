import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const streamCourseVideo = async (req, res) => {
  const { fileId } = req.params;
  const range = req.headers.range;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return res.status(400).json({ error: "Invalid course file ID." });
  if (range && !/^bytes=(\d+-\d*|-\d+)$/.test(range)) return res.status(400).json({ error: "Invalid video range." });
  if (!process.env.COURSE_API_KEY) return res.status(503).json({ error: "Video streaming is not configured." });

  const controller = new AbortController();
  const abort = () => controller.abort();
  res.on("close", abort);
  // Bound connection setup without imposing a time limit on video playback.
  const timeout = setTimeout(abort, 20000);
  try {
    const url = new URL(`https://www.googleapis.com/drive/v3/files/${fileId}`);
    url.searchParams.set("key", process.env.COURSE_API_KEY);
    url.searchParams.set("fields", "mimeType");
    const metadata = await fetch(url, { signal: controller.signal });
    if (!metadata.ok) {
      await metadata.body?.cancel();
      return res.status([403, 404].includes(metadata.status) ? metadata.status : 502).json({ error: "Video is unavailable." });
    }
    const { mimeType } = await metadata.json();
    if (!mimeType?.startsWith("video/")) return res.status(415).json({ error: "This file is not a video." });
    url.searchParams.delete("fields");
    url.searchParams.set("alt", "media");
    const upstream = await fetch(url, {
      signal: controller.signal,
      method: req.method === "HEAD" ? "HEAD" : "GET",
      headers: range ? { Range: range } : {},
    });
    clearTimeout(timeout);
    if (upstream.status === 416) {
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) res.set("Content-Range", contentRange);
      await upstream.body?.cancel();
      return res.status(416).end();
    }
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return res.status([403, 404].includes(upstream.status) ? upstream.status : 502).json({ error: "Unable to stream this video." });
    }
    res.status(upstream.status);
    res.set({ "Content-Type": mimeType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    for (const header of ["content-length", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(header);
      if (value) res.set(header, value);
    }
    if (req.method === "HEAD" || !upstream.body) return res.end();
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.headersSent && !res.destroyed) res.status(502).json({ error: "Unable to stream this video. Try the Drive preview." });
    else if (!res.destroyed) res.destroy();
  } finally {
    clearTimeout(timeout);
    res.off("close", abort);
  }
};
