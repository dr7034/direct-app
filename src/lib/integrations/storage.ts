import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
export async function documentUrl(key: string) {
  if (!process.env.S3_BUCKET) throw new Error("S3 storage is not configured.");
  const client = new S3Client({
    region: process.env.AWS_REGION ?? "eu-west-2",
  });
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key,
      ResponseContentDisposition: "inline",
    }),
    { expiresIn: 60 },
  );
}
