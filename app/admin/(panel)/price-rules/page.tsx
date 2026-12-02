import { getFormatter, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cambodiaToday, dayText, isApplied, ruleStatus } from "@/lib/price-rules";
import { PriceRules } from "./PriceRules";

/** this month and the 11 before it (Cambodia), "YYYY-MM", newest first */
function lastMonths(today: string) {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}

export default async function PriceRulesPage() {
  const { shop } = await requireUser("menu.edit");
  const rules = await prisma.priceRule.findMany({
    where: { shopId: shop.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, type: true, isActive: true, startsOn: true, endsOn: true, config: true },
  });
  const today = cambodiaToday();
  const list = rules.map(({ config, ...r }) => {
    const rule = { ...r, startsOn: dayText(r.startsOn), endsOn: dayText(r.endsOn) };
    return { ...rule, status: ruleStatus(rule, today), applied: isApplied(r.type, config) };
  });
  // named here, not in the browser: some browsers have no Khmer month names and would show English ones.
  // no-break space: month and year stay on one line in the cards
  const [format, t] = await Promise.all([getFormatter(), getTranslations("admin.priceRules")]);
  const monthName = (m: string) => t("monthYear", { month: format.dateTime(new Date(`${m}-01`), { month: "long" }), year: m.slice(0, 4) }).replaceAll(" ", "\u00a0");
  return (
    <PriceRules
      rules={list}
      // ponytail: orders / discount not counted yet (any month); needs the rule and its discount saved on each order
      months={lastMonths(today).map((m) => ({ value: m, name: monthName(m), orders: 0, discountCents: 0 }))}
      stats={{
        total: list.length,
        running: list.filter((r) => r.status === "running").length,
      }}
    />
  );
}
