# montra-presigner

Lambda (Node.js) that returns S3 presigned URLs for receipt images.

- `POST /presign/upload` body `{ "contentType": "image/jpeg" }` -> `{ url, file }` (PUT URL; `file` is `<uuid>.<ext>`)
- `GET /presign/download?file=<uuid>.<ext>` -> `{ url }` (GET URL)

The user comes from the Cognito JWT claims that API Gateway's JWT authorizer
puts in `event.requestContext.authorizer.jwt.claims` (`sub` is used for the key prefix).
The S3 key is always built server-side as `receipts/<sub>/<file>` from the token; the client never sends a user id or path, so users can only access their own folder.

Env: `BUCKET_NAME`.

Infra (function, role, bucket, API) lives in `montra-infra`.

## Build

```bash
npm install
npm run package   # -> function.zip
```
