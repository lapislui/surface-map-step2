import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { UPLOADS_PREFIX, blobEnabled } from "@/lib/surface/blob";
import { UPLOAD_ID, safeRelPath } from "@/lib/surface/upload";

// Issues short-lived tokens so the browser can upload a scan folder straight to
// the private Blob store (files are too big to pass through a function). The
// whole app, this route included, is behind the password in src/proxy.ts.

const MAX_FILE = 500 * 1024 * 1024;

export async function POST(request: Request) {
  if (!blobEnabled()) return Response.json({ error: "Uploads are not configured on this server." }, { status: 404 });
  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const [root, uploadId, ...rest] = pathname.split("/");
        if (`${root}/` !== UPLOADS_PREFIX || !UPLOAD_ID.test(uploadId ?? "") || !safeRelPath(rest.join("/")))
          throw new Error("Invalid upload path.");
        return {
          maximumSizeInBytes: MAX_FILE,
          addRandomSuffix: false,
          allowOverwrite: true,
          validUntil: Date.now() + 60 * 60 * 1000,
        };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Upload failed." }, { status: 400 });
  }
}
