import { describe, expect, it } from "vitest";
import path from "node:path";
import { isUploadedPhoto, mediaFilePath, safeUploadPrefix, sniffImage, uploadedPhotoFile, uploadsDir } from "@/lib/uploads";

const bytes = (...b: number[]) => Uint8Array.from([...b, ...Array(16).fill(0)]);

describe("sniffImage", () => {
  it("detects JPEG, PNG and WebP from their real signatures", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    expect(sniffImage(webp)).toBe("webp");
  });
  it("rejects anything else, whatever the browser claimed", () => {
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<!doctype html><script>"))).toBeNull();
    expect(sniffImage(new Uint8Array(2))).toBeNull();
  });
});

describe("mediaFilePath", () => {
  it("resolves only plain generated file names", () => {
    expect(mediaFilePath("tree-215-1790000000000-a1b2c3.jpg")).toMatch(/uploads[\\/]tree-215-1790000000000-a1b2c3\.jpg$/);
  });
  it("rejects traversal, odd extensions and uppercase tricks", () => {
    for (const n of ["../db.json", "..%2Fdb.json", "a/b.jpg", "x.svg", "x.html", "x.JPG", ".hidden.jpg", ""]) {
      expect(mediaFilePath(n)).toBeNull();
    }
  });
});

describe("safeUploadPrefix", () => {
  it("reduces any slug to a short [a-z0-9-] prefix", () => {
    expect(safeUploadPrefix("Tree-215")).toBe("tree-215");
    expect(safeUploadPrefix("../../etc/passwd")).toBe("etc-passwd");
    expect(safeUploadPrefix("עץ זית")).toBe("img");
  });
});

describe("isUploadedPhoto", () => {
  it("accepts legacy /uploads and new /media paths only", () => {
    expect(isUploadedPhoto("/uploads/carob.jpg")).toBe(true);
    expect(isUploadedPhoto("/media/tg-1-ab12cd.jpg")).toBe(true);
    expect(isUploadedPhoto("https://evil.example/x.jpg")).toBe(false);
    expect(isUploadedPhoto("/media/../db.json")).toBe(false);
  });
});

describe("uploadedPhotoFile", () => {
  it("maps a stored photo URL to its file, and nothing else", () => {
    expect(uploadedPhotoFile("/media/oak-1-ab12cd.jpg")).toBe(path.join(uploadsDir(), "oak-1-ab12cd.jpg"));
    expect(uploadedPhotoFile("/uploads/oak.jpg")).toBe(path.join(process.cwd(), "public", "uploads", "oak.jpg"));
    for (const bad of ["/media/../.env", "/uploads/../../x", "https://evil/x.jpg", "/media/", ""]) {
      expect(uploadedPhotoFile(bad), bad).toBeNull();
    }
  });
});
