-- CreateEnum
CREATE TYPE "PriceRuleType" AS ENUM ('buy_x_get_y', 'buy_x_next_percent', 'free_gift', 'quantity_discount', 'set_price', 'bundle_price', 'spend_save', 'free_delivery', 'sale_price');

-- CreateTable
CREATE TABLE "price_rules" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "PriceRuleType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starts_on" DATE,
    "ends_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "price_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_rules_shop_id_created_at_idx" ON "price_rules"("shop_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "price_rules" ADD CONSTRAINT "price_rules_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
