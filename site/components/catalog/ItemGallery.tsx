"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { ItemKind } from "@/lib/types";
import { ItemImage } from "./ItemImage";

/** Item-page photos: the main stage plus a thumbnail strip that swaps it. */
export function ItemGallery({
  photos,
  nameHe,
  kind,
  badges,
}: {
  photos: string[];
  nameHe: string;
  kind: ItemKind;
  badges?: ReactNode;
}) {
  const [active, setActive] = useState(0);
  return (
    <div>
      <div className="relative h-[360px] overflow-hidden rounded-[24px_24px_24px_84px] bg-sand md:h-[520px]">
        <ItemImage
          src={photos[active]}
          alt={photos.length > 1 ? `${nameHe} — תמונה ${active + 1} מתוך ${photos.length}` : nameHe}
          sizes="(min-width: 1280px) 560px, (min-width: 768px) 45vw, 100vw"
          kind={kind}
          priority
        />
        {badges}
      </div>
      {photos.length > 1 && (
        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto">
          {photos.map((photo, i) => (
            <button
              key={photo}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`הצגת תמונה ${i + 1}`}
              aria-pressed={i === active}
              className={`relative size-16 shrink-0 overflow-hidden rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-deep ${
                i === active ? "ring-2 ring-clay-deep" : "opacity-80 hover:opacity-100"
              }`}
            >
              <Image src={photo} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
