import { requireUser } from "@/lib/auth";
import { cambodiaToday } from "@/lib/price-rules";
import { otherRules, ruleTargets } from "../rule-data";
import { RuleForm } from "../RuleForm";

// Price rules → Add rule
export default async function NewRulePage() {
  const { shop } = await requireUser("menu.edit");
  const [targets, others] = await Promise.all([ruleTargets(shop.id), otherRules(shop.id)]);
  return <RuleForm targets={targets} others={others} today={cambodiaToday()} />;
}
