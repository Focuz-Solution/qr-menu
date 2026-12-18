import { requireUser } from "@/lib/auth";
import { variantIdAt } from "@/lib/variants";
import { prisma } from "@/lib/db";
import { MenuEditor } from "./MenuEditor";
import type { AdminItem } from "./types";

export default async function AdminMenuPage() {
  const { shop } = await requireUser("menu.edit");
  const [categories, items, sizes] = await Promise.all([
    prisma.category.findMany({
      where: { shopId: shop.id },
      orderBy: { sortOrder: "asc" },
      select: { id: true, slug: true, name: true, nameEn: true, isVisible: true },
    }),
    prisma.item.findMany({
      where: { shopId: shop.id, deletedAt: null },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, slug: true, categoryId: true, name: true, brand: true, description: true, priceCents: true, compareAtCents: true, badge: true, isAvailable: true, isVisible: true, variants: true, youtubeId: true,
        images: { orderBy: { sortOrder: "asc" }, select: { url: true } },
        sizes: { select: { sizeId: true, priceCents: true } },
        extraCategories: { select: { categoryId: true } },
      },
    }),
    prisma.size.findMany({ where: { shopId: shop.id }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <MenuEditor
      categories={categories}
      sizes={sizes}
      items={items.map(({ images, variants, extraCategories, ...item }) => ({
        ...item,
        extraCategoryIds: extraCategories.map((x) => x.categoryId),
        image: images[0]?.url ?? null,
        images: images.map((i) => i.url),
        // every variant with its id (older products: its place, saved as its id on the next save)
        variants: ((Array.isArray(variants) ? variants : []) as AdminItem["variants"]).map((v, i) => ({ ...v, id: variantIdAt(v, i) })),
      }))}
    />
  );
}
