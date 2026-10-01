"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { uploadItemPhotoAction } from "@/app/admin/catalog/actions";

const MAX_PHOTOS = 12;
const MAX_EDGE = 2000;

/**
 * Phone photos are often 4–8MB; shrink to ≤2000px JPEG in the browser so
 * uploads stay fast and under the 5MB server cap. Falls back to the
 * original file if the browser can't decode it.
 */
async function downscale(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Item photos: the first is the catalog photo; reorder, remove, add from camera or gallery. */
export function PhotoManager({
  photos,
  onChange,
  label,
}: {
  photos: string[];
  /** Updater form: uploads finish later, so they add to the list as it is then. */
  onChange: (update: (current: string[]) => string[]) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    try {
      for (const file of [...files].slice(0, MAX_PHOTOS - photos.length)) {
        const fd = new FormData();
        fd.set("photo", await downscale(file), file.name.replace(/\.\w+$/, ".jpg"));
        fd.set("label", label || "item");
        const res = await uploadItemPhotoAction(fd);
        // each photo joins as soon as it's stored — a later failure doesn't lose it
        if (res.url) onChange((current) => (current.length < MAX_PHOTOS ? [...current, res.url!] : current));
        else setError(res.error ?? "ההעלאה נכשלה");
      }
    } catch {
      setError("ההעלאה נכשלה — בדקו את החיבור ונסו שוב");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const move = (i: number) => {
    const next = [...photos];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(() => next);
  };

  return (
    <div>
      <div className="no-scrollbar -mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1 pb-1">
        {photos.map((url, i) => (
          <div key={url} className="w-24 shrink-0">
            <div className={`relative size-24 overflow-hidden rounded-[14px] bg-sand ${i === 0 ? "ring-2 ring-clay-deep" : ""}`}>
              <Image src={url} alt={i === 0 ? "תמונה ראשית" : `תמונה ${i + 1}`} fill sizes="96px" className="object-cover" />
              {i === 0 && (
                <span className="absolute bottom-1.5 start-1.5 rounded-lg bg-clay-deep px-1.5 text-[11px] font-bold text-white">ראשית</span>
              )}
            </div>
            <div className="mt-1 flex justify-between">
              <button
                type="button"
                disabled={i === 0}
                onClick={() => move(i)}
                aria-label={i === 1 ? "הפיכה לתמונה הראשית" : "הזזה קדימה"}
                className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-sand disabled:opacity-30"
              >
                <span aria-hidden>→</span>
              </button>
              <button
                type="button"
                onClick={() => onChange((current) => current.filter((p) => p !== url))}
                aria-label={`הסרת תמונה ${i + 1}`}
                className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-sand"
              >
                <span aria-hidden>✕</span>
              </button>
            </div>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <label
            className={`flex size-24 shrink-0 cursor-pointer flex-col items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-clay-deep text-center text-[13px] font-bold text-clay-deep has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-clay-deep ${busy ? "opacity-60" : ""}`}
          >
            {busy ? "מעלה…" : "+ תמונה"}
            <span className="text-[11px] font-normal">מצלמה או גלריה</span>
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              disabled={busy}
              onChange={(e) => upload(e.target.files)}
              className="sr-only"
            />
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-clay-deep">
          {error}
        </p>
      )}
    </div>
  );
}
