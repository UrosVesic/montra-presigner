const { S3Client, PutObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { randomUUID } = require("node:crypto");

const s3 = new S3Client({});
const EXPIRES_IN = 300; // seconds

// content types the frontend may upload -> file extension
const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// With an API Gateway HTTP API + JWT authorizer, the verified claims are here.
function getUser(event) {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (!claims || !claims.sub) return null;
  return {
    id: claims.sub, // stable, used for the S3 key prefix
    username: claims["cognito:username"] || claims.username || claims.email || claims.sub,
  };
}

async function createUploadUrl(event, user) {
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { message: "Invalid JSON body" });
  }

  const ext = ALLOWED_TYPES[body.contentType];
  if (!ext) {
    return json(400, {
      message: "Unsupported contentType",
      allowed: Object.keys(ALLOWED_TYPES),
    });
  }

  const file = `${randomUUID()}.${ext}`;
  const key = `receipts/${user.id}/${file}`;
  const url = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: key,
      ContentType: body.contentType,
    }),
    { expiresIn: EXPIRES_IN },
  );

  // the frontend must send the same Content-Type header on the PUT
  return json(200, { url, file, contentType: body.contentType, expiresIn: EXPIRES_IN });
}

// file name as returned by the upload endpoint: <uuid>.<ext>
const FILE_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|webp|heic|pdf)$/;

async function createDownloadUrl(event, user) {
  const file = event.queryStringParameters?.file;
  if (!file || !FILE_PATTERN.test(file)) {
    return json(400, { message: "Invalid file" });
  }

  // the key is always built from the token's user id, never from the request
  const key = `receipts/${user.id}/${file}`;
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: key }),
    { expiresIn: EXPIRES_IN },
  );
  return json(200, { url, file, expiresIn: EXPIRES_IN });
}

exports.handler = async (event) => {
  const user = getUser(event);
  if (!user) return json(401, { message: "Unauthorized" });

  console.log(JSON.stringify({ msg: "request", route: event.routeKey, user: user.username }));

  switch (event.routeKey) {
    case "POST /presign/upload":
      return createUploadUrl(event, user);
    case "GET /presign/download":
      return createDownloadUrl(event, user);
    default:
      return json(404, { message: "Not found" });
  }
};
