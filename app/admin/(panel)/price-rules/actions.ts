"use server";

import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { PriceRuleType } from "@/lib/generated/prisma/enums";
import { MAX_BUNDLE, MAX_DEAL_QTY, MAX_QTY_STEPS, MIN_BUNDLE, type QtyStep, type SpendStep } from "@/lib/price-rules";
import { PROVINCES } from "@/lib/provinces";
import { revalidateShop } from "@/lib/revalidate-shop";
import type { ErrorCode, Result } from "@/lib/result";
import { dealQty, RULE_TYPES, type RuleInput, saleValue, stepFrom, type StepInput, typedSale, typedSpend, typedStep } from "./types";

// Price rules admin, current shop only. Rules change what customers pay, so every save rebuilds its pages.

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_TARGETS = 10_000;

/** the Deal section, checked, as it is saved (PriceRule.config): only this shop's products; problems go into `fields` */
async function checkDeal(shopId: string, type: PriceRuleType, input: RuleInput["deal"] | undefined, fields: Record<string, ErrorCode>): Promise<Prisma.InputJsonObject> {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const config: Record<string, Prisma.InputJsonValue> = {};

  const isGift = type === "free_gift";
  const byAmount = isGift && input?.by === "amount";
  if (isGift) {
    config.by = byAmount ? "amount" : "items";
    const gift = text(input?.gift);
    const fromGifts = input?.giftFrom === "gift";
    const found = !UUID.test(gift)
      ? null
      : fromGifts
        ? await prisma.gift.findFirst({ where: { shopId, id: gift, OR: [{ itemId: null }, { item: { deletedAt: null } }] }, select: { id: true } })
        : await prisma.item.findFirst({ where: { shopId, id: gift, deletedAt: null }, select: { id: true } });
    if (found) Object.assign(config, { giftFrom: fromGifts ? "gift" : "product", giftId: found.id });
    else fields.gift = "required";
    if (byAmount) {
      const amount = saleValue("amount", text(input?.amount));
      if (amount) Object.assign(config, amount);
      else fields.amount = text(input?.amount) ? "badPrice" : "required";
    }
  }
  if (type === "quantity_discount" || type === "spend_save") {
    const spend = type === "spend_save";
    const typed = (Array.isArray(input?.steps) ? input.steps : []).slice(0, MAX_QTY_STEPS).map((s): StepInput => ({ from: text(s?.from), value: text(s?.value), mode: s?.mode === "amount" ? "amount" : "percent" }));
    const steps: { step: QtyStep | SpendStep; from: number; i: number }[] = [];
    typed.forEach((s, i) => {
      const fromOk = spend ? saleValue("amount", s.from) : stepFrom(s.from);
      const valueOk = saleValue(s.mode, s.value);
      if (!fromOk) fields[`steps.${i}.from`] = !s.from ? "required" : spend ? "badPrice" : "badQty";
      if (!valueOk) fields[`steps.${i}.value`] = !s.value ? "required" : s.mode === "percent" ? "badPercent" : "badPrice";
      const step = spend ? typedSpend(s) : typedStep(s);
      if (step) steps.push({ step, from: "from" in step ? step.from : step.fromCents, i });
      else if (fromOk && valueOk) fields[`steps.${i}.value`] = "spendDiscountTooBig";
    });
    if (!typed.length) fields.steps = "required";
    steps.sort((a, b) => a.from - b.from);
    steps.forEach(({ step, from, i }, n) => {
      const before = steps[n - 1];
      if (!before) return;
      const was = before.step;
      if (before.from === from) fields[`steps.${i}.from`] = spend ? "duplicateStep" : "duplicateQty";
      // a bigger step must give a bigger discount (only comparable when both are % or both are $)
      else if (("percent" in was && "percent" in step && step.percent <= was.percent) || ("cents" in was && "cents" in step && step.cents <= was.cents)) fields[`steps.${i}.value`] = "stepNotBigger";
    });
    config.steps = steps.map((s) => s.step);
    if (spend) return config; // the whole order counts, no products to pick
  }
  if (type === "bundle_price") {
    const typed = (Array.isArray(input?.set) ? input.set : []).slice(0, MAX_BUNDLE).map((x) => ({ id: text(x?.id), qty: text(x?.qty) }));
    const known = new Set((await prisma.item.findMany({ where: { shopId, id: { in: typed.map((x) => x.id).filter((id) => UUID.test(id)) }, deletedAt: null }, select: { id: true } })).map((x) => x.id));
    typed.forEach((x, i) => {
      if (!known.has(x.id)) fields[`set.${i}.id`] = "required";
      else if (typed.findIndex((y) => y.id === x.id) < i) fields[`set.${i}.id`] = "duplicateProduct";
      if (!dealQty(x.qty)) fields[`set.${i}.qty`] = x.qty ? "badDealQty" : "required";
    });
    if (typed.length < MIN_BUNDLE) fields.set = "bundleTooSmall";
    const amount = saleValue("amount", text(input?.amount));
    if (amount) Object.assign(config, amount);
    else fields.amount = text(input?.amount) ? "badPrice" : "required";
    config.set = typed.map((x) => ({ id: x.id, qty: dealQty(x.qty) ?? 0 }));
    return config; // its products are the set
  }
  if (type === "free_delivery") {
    const has = input?.has === "items" ? "items" : "amount";
    const typed = text(has === "items" ? input?.buy : input?.amount);
    const value = has === "items" ? dealQty(typed) : saleValue("amount", typed);
    if (value) Object.assign(config, typeof value === "number" ? { buy: value } : value);
    else fields[has === "items" ? "buy" : "amount"] = !typed ? "required" : has === "items" ? "badDealQty" : "badPrice";
    const provinces = PROVINCES.map((p) => p.code).filter((code) => Array.isArray(input?.provinces) && input.provinces.includes(code));
    if (!provinces.length) fields.provinces = "pickSome";
    return { ...config, has, provinces }; // the whole order counts, no products to pick
  }
  if (type === "set_price") {
    const buy = stepFrom(text(input?.buy));
    const amount = saleValue("amount", text(input?.amount));
    if (buy) config.buy = buy;
    else fields.buy = text(input?.buy) ? "badQty" : "required";
    if (amount) Object.assign(config, amount);
    else fields.amount = text(input?.amount) ? "badPrice" : "required";
  }
  if (isGift || type === "buy_x_get_y" || type === "buy_x_next_percent") {
    for (const k of byAmount ? (["get"] as const) : type === "buy_x_get_y" ? (["buy"] as const) : (["buy", "get"] as const)) {
      const n = dealQty(text(input?.[k]));
      if (n) config[k] = n;
      else fields[k] = text(input?.[k]) ? "badDealQty" : "required";
    }
  }
  // the products given free, each once, with how many; "get" = their total
  if (type === "buy_x_get_y") {
    const typed = (Array.isArray(input?.frees) ? input.frees : []).slice(0, MAX_BUNDLE).map((x) => ({ id: text(x?.id), qty: text(x?.qty) }));
    const known = new Set((await prisma.item.findMany({ where: { shopId, id: { in: typed.map((x) => x.id).filter((id) => UUID.test(id)) }, deletedAt: null }, select: { id: true } })).map((x) => x.id));
    typed.forEach((x, i) => {
      if (!known.has(x.id)) fields[`frees.${i}.id`] = "required";
      else if (typed.findIndex((y) => y.id === x.id) < i) fields[`frees.${i}.id`] = "duplicateProduct";
      if (!dealQty(x.qty)) fields[`frees.${i}.qty`] = x.qty ? "badDealQty" : "required";
    });
    const get = typed.reduce((n, x) => n + (dealQty(x.qty) ?? 0), 0);
    if (!typed.length) fields.frees = "required";
    else if (get > MAX_DEAL_QTY) fields.frees = "badDealQty";
    Object.assign(config, { get, freeItems: typed.map((x) => ({ id: x.id, qty: dealQty(x.qty) ?? 0 })) });
  }
  if (type === "sale_price" || type === "buy_x_next_percent") {
    // dollars off and a new price only exist for Sale price
    const mode = type === "sale_price" && (input?.mode === "amount" || input?.mode === "price") ? input.mode : "percent";
    const typed = text(input?.value);
    const value = typedSale(mode, typed);
    if (value) Object.assign(config, value);
    else fields.value = !typed ? "required" : mode === "percent" ? "badPercent" : "badPrice";
  }

  if (byAmount) return config; // the whole order counts, no products to pick

  const sent = (Array.isArray(input?.ids) ? input.ids : []).filter((id) => typeof id === "string" && UUID.test(id)).slice(0, MAX_TARGETS);
  const found = await prisma.item.findMany({ where: { shopId, id: { in: sent }, deletedAt: null }, select: { id: true } });
  if (!found.length) fields.ids = "pickSome";
  return { ...config, scope: "items", ids: found.map((x) => x.id) };
}

/** "" → null, a real "YYYY-MM-DD" day → Date (UTC midnight, saved as a plain date), anything else → undefined */
function day(v: unknown) {
  if (v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(v);
  return !Number.isNaN(+d) && d.toISOString().startsWith(v) ? d : undefined;
}

/** add a rule (id = null) or change one */
export async function saveRule(id: string | null, input: RuleInput): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const fields: Record<string, ErrorCode> = {};
  const name = typeof input?.name === "string" ? input.name.trim().slice(0, 80) : "";
  const type = RULE_TYPES.find((x) => x === input?.type);
  const startsOn = day(input?.startsOn);
  const endsOn = day(input?.endsOn);
  if (!name) fields.name = "required";
  if (!type) fields.type = "required";
  // both days are required (rules saved before that may have none)
  if (!startsOn) fields.startsOn = "required";
  if (!endsOn) fields.endsOn = "required";
  else if (startsOn && endsOn < startsOn) fields.endsOn = "badDates";
  const deal = type ? await checkDeal(shop.id, type, input?.deal, fields) : {};
  const config: Prisma.InputJsonObject = { ...deal };
  if (!type || Object.keys(fields).length) return { ok: false, error: "invalid", fields };

  const data = { name, type, isActive: input.isActive !== false, startsOn, endsOn, config };
  if (id === null) await prisma.priceRule.create({ data: { ...data, shopId: shop.id } });
  else {
    const { count } = await prisma.priceRule.updateMany({ where: { id: String(id), shopId: shop.id }, data });
    if (!count) return { ok: false, error: "notFound" };
  }
  await revalidateShop(shop.id);
  return { ok: true };
}

/** enable / disable (off = paused) */
export async function setRuleActive(id: string, isActive: boolean): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const { count } = await prisma.priceRule.updateMany({ where: { id: String(id), shopId: shop.id }, data: { isActive: !!isActive } });
  if (!count) return { ok: false, error: "notFound" };
  await revalidateShop(shop.id);
  return { ok: true };
}

export async function deleteRule(id: string): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const { count } = await prisma.priceRule.deleteMany({ where: { id: String(id), shopId: shop.id } });
  if (!count) return { ok: false, error: "notFound" };
  await revalidateShop(shop.id);
  return { ok: true };
}
