import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { cambodiaToday } from "@/lib/price-rules";
import { otherRules, ruleTargets, shopRule } from "../rule-data";
import { RuleForm } from "../RuleForm";

// Price rules → Edit rule
export default async function EditRulePage({ params }: PageProps<"/admin/price-rules/[id]">) {
  const { shop } = await requireUser("menu.edit");
  const { id } = await params;
  const rule = await shopRule(shop.id, id);
  if (!rule) notFound();
  const [targets, others] = await Promise.all([ruleTargets(shop.id), otherRules(shop.id, rule.id)]);
  return <RuleForm key={rule.id} rule={rule} targets={targets} others={others} today={cambodiaToday()} />;
}
