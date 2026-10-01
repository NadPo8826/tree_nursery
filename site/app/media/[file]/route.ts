import { promises as fs } from "fs";
import { mediaContentType, mediaFilePath } from "@/lib/uploads";

/**
 * Serves photos uploaded after startup (see lib/uploads.ts). Only
 * generated file names resolve; names are unique, so caching is forever.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const filePath = mediaFilePath(file);
  if (!filePath) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(filePath);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mediaContentType(file),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
