# montra-presigner

Lambda (Node.js) that returns S3 presigned URLs for receipt images.

- `POST /presign/upload` body `{ "contentType": "image/jpeg", "timeZone": "Europe/Berlin" }` -> `{ url, fileId, headers }` (PUT URL; `fileId` is `<uuid>.<ext>`).
  `timeZone` (optional IANA id, from the browser's `Intl.DateTimeFormat().resolvedOptions().timeZone`) is stored as `tz` object metadata; the receipt processor reads receipt times without an offset in it (UTC if missing). The PUT must send `Content-Type` and, when `timeZone` was given, the returned `x-amz-meta-tz` header.
- `GET /presign/{fileId}/download` -> `{ url }` (GET URL)

The user comes from the Cognito JWT claims that API Gateway's JWT authorizer
puts in `event.requestContext.authorizer.jwt.claims` (`sub` is used for the key prefix).
The S3 key is always built server-side as `receipts/<sub>/<fileId>` from the token; the client never sends a user id or path, so users can only access their own folder.

Env: `BUCKET_NAME`.

Infra (function, role, bucket, API) lives in `montra-infra`.

## Build

```bash
npm install
npm run package   # -> function.zip
```
