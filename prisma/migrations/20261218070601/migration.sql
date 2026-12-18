-- CreateTable
CREATE TABLE "item_categories" (
    "item_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "item_categories_pkey" PRIMARY KEY ("item_id","category_id")
);

-- CreateIndex
CREATE INDEX "item_categories_category_id_idx" ON "item_categories"("category_id");

-- AddForeignKey
ALTER TABLE "item_categories" ADD CONSTRAINT "item_categories_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_categories" ADD CONSTRAINT "item_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
