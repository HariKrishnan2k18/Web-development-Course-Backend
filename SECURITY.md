# Security rollout

1. Back up the database and stop the old server. Run `node scripts/migrate-passwords.js` with `MONGODB_URL` configured before starting the updated server. The migration hashes existing plaintext values in place and can be rerun. Login deliberately rejects plaintext records. Protect or retire old backups containing plaintext passwords.
2. Audit existing `users[].courses` against trusted enrollment records: the previous API let users add arbitrary courses. This array is now the server-managed enrollment authority. New enrollments must be provisioned by a trusted administrative/payment process; the progress endpoint can no longer enroll users.
3. Set `FRONTEND_ORIGINS` to the exact comma-separated frontend origins. Defaults support localhost ports 3000 and 5173. Production requires HTTPS and `NODE_ENV=production`. Host frontend and API on the same site (for example app.example.com and api.example.com), or proxy the API through the frontend origin, because session cookies use SameSite=Lax.
4. Deploy frontend and backend together. Users must sign in again. Sessions last eight hours, are stored hashed in MongoDB, and can be revoked with authenticated `POST /users/logout`. MongoDB TTL cleanup is supplemented with an expiry check on every request.

Catalog and image listings are public so visitors can browse before signing in. Folder contents, text previews and video streams require authentication, enrollment and server-verified Drive ancestry. Progress updates require ownership and membership in the specific enrolled course. Password hashes are excluded from login and progress responses.

These checks protect this application's API. Publicly shared Drive files and Drive preview URLs remain accessible directly according to Google's sharing settings. To protect the underlying content too, remove public sharing and replace API-key/public-preview access with an authenticated server-side Drive integration. Existing public links cannot be made private by application middleware.

Run `npm test` for the security regression suite. Tests use mocked database/Drive boundaries and do not modify production data.
