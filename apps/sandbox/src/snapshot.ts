// Saving / restoring a project's code to / from S3.
//
// The AWS keys live ONLY here, in this service. They are never put inside the
// E2B sandbox: that VM runs code written by an LLM, so anything inside it
// should be treated as public.
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Sandbox } from "e2b";
import { env, s3Enabled } from "./env.js";
import { APP_DIR } from "./constants.js";

const TMP_TAR = "/tmp/snapshot.tar.gz";

const s3 = s3Enabled
  ? new S3Client({
      region: env.AWS_REGION,
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY!,
      },
    })
  : null;

/** Where a project's latest code lives in the bucket. */
export const snapshotKey = (projectId: string) => `projects/${projectId}/latest.tar.gz`;

/**
 * Zip the app folder inside the sandbox (without node_modules) and upload it to S3.
 * Returns the S3 key, or null when S3 isn't configured yet.
 */
export async function saveSnapshot(sandbox: Sandbox, projectId: string): Promise<string | null> {
  if (!s3) {
    console.warn(`[snapshot] S3 not configured, skipping save for project ${projectId}`);
    return null;
  }

  // 1. tar the code inside the VM
  await sandbox.commands.run(
    `tar -czf ${TMP_TAR} --exclude=node_modules --exclude=dist --exclude=.vite -C ${APP_DIR} .`,
  );
  // 2. pull the tar file out of the VM into this process
  const bytes = await sandbox.files.read(TMP_TAR, { format: "bytes" });
  // 3. upload it
  const key = snapshotKey(projectId);
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: bytes,
      ContentType: "application/gzip",
    }),
  );
  console.log(`[snapshot] saved project ${projectId} -> s3://${env.S3_BUCKET}/${key} (${bytes.length} bytes)`);
  return key;
}

/** Delete the project's saved code from S3 (when the project is deleted). */
export async function deleteSnapshot(projectId: string): Promise<boolean> {
  if (!s3) return false;
  await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: snapshotKey(projectId) }));
  console.log(`[snapshot] deleted s3://${env.S3_BUCKET}/${snapshotKey(projectId)}`);
  return true;
}

/**
 * If the project has a snapshot in S3, unpack it over the template's starter app
 * and install any extra npm packages it needs. Returns true if something was restored.
 */
export async function restoreSnapshot(sandbox: Sandbox, projectId: string): Promise<boolean> {
  if (!s3) return false;

  let bytes: Uint8Array;
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: snapshotKey(projectId) }));
    bytes = await res.Body!.transformToByteArray();
  } catch (err) {
    if (err instanceof NoSuchKey) return false; // brand new project, nothing saved yet
    throw err;
  }

  await sandbox.files.write(TMP_TAR, bytes);
  await sandbox.commands.run(`tar -xzf ${TMP_TAR} -C ${APP_DIR}`);
  // node_modules isn't in the snapshot; the template has the base packages,
  // this adds whatever the agent installed on top.
  await sandbox.commands.run("npm install", { cwd: APP_DIR, timeoutMs: 5 * 60_000 });
  console.log(`[snapshot] restored project ${projectId} (${bytes.length} bytes)`);
  return true;
}
