const fail = (status, message) => Object.assign(new Error(message), { status });
export const validDriveId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(id);
const verifiedMembership = new Map();

function rememberMembership(key) {
  verifiedMembership.set(key, Date.now() + 15_000);
  while (verifiedMembership.size > 5000) verifiedMembership.delete(verifiedMembership.keys().next().value);
}

// Public Drive metadata may omit parents. Prove membership in the opposite
// direction using Drive's children query, starting only from enrolled roots.
async function isDescendantOfRoots(roots, resourceId) {
  const folders = [...roots].filter(validDriveId);
  const visited = new Set();
  let requests = 0;
  while (folders.length) {
    const folder = folders.shift();
    if (visited.has(folder)) continue;
    visited.add(folder);
    let pageToken;
    do {
      if (++requests > 200) throw fail(503, "Course membership verification exceeded its limit.");
      const url = new URL("https://www.googleapis.com/drive/v3/files");
      url.searchParams.set("key", process.env.COURSE_API_KEY);
      url.searchParams.set("q", `'${folder}' in parents and trashed = false`);
      url.searchParams.set("fields", "nextPageToken,files(id,mimeType)");
      url.searchParams.set("pageSize", "1000");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      let response;
      try { response = await fetch(url, { signal: AbortSignal.timeout(10000) }); }
      catch { throw fail(502, "Unable to verify course access."); }
      if (!response.ok) throw fail(502, "Unable to verify course access.");
      const data = await response.json();
      if (!Array.isArray(data.files)) throw fail(502, "Unable to verify course access.");
      for (const file of data.files) {
        if (!validDriveId(file.id)) continue;
        if (file.id === resourceId) return true;
        if (file.mimeType === "application/vnd.google-apps.folder") folders.push(file.id);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
  }
  return false;
}

// Trust only persisted enrollments and Drive's parent graph, never client metadata.
export async function assertCourseAccess(user, resourceId, courseId) {
  if (!validDriveId(resourceId)) throw fail(400, "Invalid course resource ID.");
  const roots = new Set((user.courses || []).map((c) => String(c.id)));
  if (courseId !== undefined) {
    if (!roots.has(String(courseId))) throw fail(403, "Course enrollment required.");
    roots.clear();
    roots.add(String(courseId));
  }
  if (!roots.size) throw fail(403, "Course enrollment required.");
  const cacheKey = `${[...roots].sort().join(",")}:${resourceId}`;
  const cachedExpiry = verifiedMembership.get(cacheKey);
  if (cachedExpiry && cachedExpiry > Date.now()) return;
  if (cachedExpiry) verifiedMembership.delete(cacheKey);
  const pending = [resourceId];
  const seen = new Set();
  let missingParents = false;
  while (pending.length && seen.size < 100) {
    const id = pending.shift();
    if (roots.has(id)) {
      rememberMembership(cacheKey);
      return;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (!process.env.COURSE_API_KEY) throw fail(503, "Course access is not configured.");
    const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`);
    url.searchParams.set("key", process.env.COURSE_API_KEY);
    url.searchParams.set("fields", "parents,trashed");
    let response;
    try { response = await fetch(url, { signal: AbortSignal.timeout(10000) }); }
    catch { throw fail(502, "Unable to verify course access."); }
    if (!response.ok) throw fail(response.status === 404 ? 404 : 502, "Unable to verify course access.");
    const metadata = await response.json();
    if (metadata.trashed) throw fail(403, "Resource is not available.");
    if (!Array.isArray(metadata.parents) || metadata.parents.length === 0) missingParents = true;
    if (!metadata.trashed && Array.isArray(metadata.parents)) pending.push(...metadata.parents.filter(validDriveId));
  }
  if (missingParents && await isDescendantOfRoots(roots, resourceId)) {
    rememberMembership(cacheKey);
    return;
  }
  throw fail(403, "Resource does not belong to an enrolled course.");
}

export const requireCourseAccess = (getId) => async (req, res, next) => {
  try { await assertCourseAccess(req.user, getId(req)); next(); }
  catch (error) { res.status(error.status || 502).json({ error: error.status ? error.message : "Unable to verify course access." }); }
};
