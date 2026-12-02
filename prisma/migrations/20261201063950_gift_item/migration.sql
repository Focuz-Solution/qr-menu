/*
  Warnings:

  - A unique constraint covering the columns `[item_id]` on the table `gifts` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "gifts" ADD COLUMN     "item_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "gifts_item_id_key" ON "gifts"("item_id");

-- AddForeignKey
ALTER TABLE "gifts" ADD CONSTRAINT "gifts_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
