import Image from "next/image";
import type { ItemKind } from "@/lib/types";

const placeholders: Record<ItemKind, string> = {
  tree: "linear-gradient(170deg,#9aa884,#55614a 70%,#3e4836)",
  product: "linear-gradient(170deg,#efe6cc,#d9c99d)",
};

/**
 * A catalog photo filling its (positioned) box via next/image, or the
 * placeholder art until the owner uploads one. `alt` is "" where the
 * item's name is printed right next to the image.
 */
export function ItemImage({
  src,
  alt,
  sizes,
  kind = "tree",
  priority = false,
  className = "",
}: {
  src: string | undefined;
  alt: string;
  sizes: string;
  kind?: ItemKind;
  priority?: boolean;
  className?: string;
}) {
  if (!src) {
    return (
      <div
        {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
        className={`absolute inset-0 ${className}`}
        style={{ backgroundImage: placeholders[kind] }}
      />
    );
  }
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={`object-cover ${className}`} />;
}
