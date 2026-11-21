const { S3Client, PutObjectCommand, GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { randomUUID } = require("node:crypto");

// WHEN_REQUIRED: don't bake a CRC32 of an empty body into presigned PUT URLs
const s3 = new S3Client({ requestChecksumCalculation: "WHEN_REQUIRED" });
const EXPIRES_IN = 300; // seconds

// content types the frontend may upload -> file extension
const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

// IANA region ids only (e.g. Europe/Berlin), so daylight saving is applied correctly downstream
const isValidTimeZone = (tz) => {
  if (typeof tz !== "string" || (!tz.includes("/") && tz !== "UTC")) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// With an API Gateway HTTP API + JWT authorizer, the verified claims are here.
function getUser(event) {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (!claims?.sub) return null;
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

  // the uploader's time zone; the receipt processor reads times without an offset in it
  if (body.timeZone !== undefined && !isValidTimeZone(body.timeZone)) {
    return json(400, { message: "timeZone must be an IANA zone id, e.g. Europe/Berlin" });
  }

  const fileId = `${randomUUID()}.${ext}`;
  const key = `receipts/${user.id}/${fileId}`;
  const url = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: key,
      ContentType: body.contentType,
      ...(body.timeZone && { Metadata: { tz: body.timeZone } }),
    }),
    // sign content-type (and tz) so the client must upload with exactly these headers;
    // x-amz-meta-tz must stay a header, not be hoisted into the query string
    {
      expiresIn: EXPIRES_IN,
      signableHeaders: new Set(["content-type", ...(body.timeZone ? ["x-amz-meta-tz"] : [])]),
      unhoistableHeaders: new Set(["x-amz-meta-tz"]),
    },
  );

  // the frontend must send the same Content-Type (and x-amz-meta-tz, if timeZone was given) on the PUT
  return json(200, {
    url,
    fileId,
    contentType: body.contentType,
    ...(body.timeZone && { headers: { "x-amz-meta-tz": body.timeZone } }),
    expiresIn: EXPIRES_IN,
  });
}

// fileId as returned by the upload endpoint: <uuid>.<ext>
const FILE_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|webp|heic|pdf)$/;

async function createDownloadUrl(event, user) {
  const fileId = event.pathParameters?.fileId;
  if (!fileId || !FILE_PATTERN.test(fileId)) {
    return json(400, { message: "Invalid fileId" });
  }

  // the key is always built from the token's user id, never from the request
  const key = `receipts/${user.id}/${fileId}`;
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: key }),
    { expiresIn: EXPIRES_IN },
  );
  return json(200, { url, fileId, expiresIn: EXPIRES_IN });
}

exports.handler = async (event) => {
  const user = getUser(event);
  if (!user) return json(401, { message: "Unauthorized" });

  console.log(JSON.stringify({ msg: "request", route: event.routeKey, user: user.username }));

  switch (event.routeKey) {
    case "POST /presign/upload":
      return createUploadUrl(event, user);
    case "GET /presign/{fileId}/download":
      return createDownloadUrl(event, user);
    default:
      return json(404, { message: "Not found" });
  }
};
