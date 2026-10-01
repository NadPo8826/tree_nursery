import { ItemRoute, itemMetadata, itemStaticParams } from "@/components/catalog/ItemPage";

/** Non-tree products (irrigation, growing media…) — same page as trees, /product/ URLs. */
export const revalidate = 60;
export const dynamicParams = true;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return itemStaticParams("product");
}

export function generateMetadata({ params }: Props) {
  return itemMetadata("product", params);
}

export default function ProductPage({ params }: Props) {
  return <ItemRoute kind="product" params={params} />;
}
