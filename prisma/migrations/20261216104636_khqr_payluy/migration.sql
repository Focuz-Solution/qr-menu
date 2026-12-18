/*
  Warnings:

  - A unique constraint covering the columns `[payluy_payment_id]` on the table `orders` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'khqr';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "paid_at" TIMESTAMP(3),
ADD COLUMN     "payluy_payment_id" TEXT;

-- AlterTable
ALTER TABLE "shop_settings" ADD COLUMN     "khqr_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payluy_merchant" TEXT;

-- CreateTable
CREATE TABLE "payluy_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "order_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payluy_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "orders_payluy_payment_id_key" ON "orders"("payluy_payment_id");
