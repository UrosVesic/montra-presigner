# montra-uploader

Lambda (Node.js) that returns S3 presigned URLs for receipt images.

- `POST /presign/upload` body `{ "contentType": "image/jpeg" }` -> `{ url, key }` (PUT URL)
- `GET /presign/download?key=receipts/<userId>/<file>` -> `{ url }` (GET URL)

The user comes from the Cognito JWT claims that API Gateway's JWT authorizer
puts in `event.requestContext.authorizer.jwt.claims` (`sub` is used for the key prefix).
Keys are always `receipts/<sub>/<uuid>.<ext>`, so users can only access their own folder.

Env: `BUCKET_NAME`.

Infra (function, role, bucket, API) lives in `montra-infra`.

## Build

```bash
npm install
npm run package   # -> function.zip
```
