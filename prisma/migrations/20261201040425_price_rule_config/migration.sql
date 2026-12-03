-- AlterTable
ALTER TABLE "price_rules" ADD COLUMN     "config" JSONB NOT NULL DEFAULT '{}';
