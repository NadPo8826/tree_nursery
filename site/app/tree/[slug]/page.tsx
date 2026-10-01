import { ItemRoute, itemMetadata, itemStaticParams } from "@/components/catalog/ItemPage";

/** Tree pages keep their /tree/ URLs (existing rankings); products live under /product/. */
export const revalidate = 60;
export const dynamicParams = true;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return itemStaticParams("tree");
}

export function generateMetadata({ params }: Props) {
  return itemMetadata("tree", params);
}

export default function TreePage({ params }: Props) {
  return <ItemRoute kind="tree" params={params} />;
}
