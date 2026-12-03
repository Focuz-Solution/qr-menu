import { requireUser } from "@/lib/auth";
import { ruleTargets } from "../price-rules/rule-data";
import { Gifts } from "./Gifts";

// Menu → Gifts: what a Free gift price rule can give
export default async function GiftsPage() {
  const { shop } = await requireUser("menu.edit");
  const { gifts, items } = await ruleTargets(shop.id);
  return <Gifts gifts={gifts} products={items} />;
}
