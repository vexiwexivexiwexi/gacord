import { randomInt } from "node:crypto";
import { In, IsNull, LessThan, MoreThan, Not } from "typeorm";
import { HTTPError } from "lambert-server/HTTPError";
import { Badge, BadgeOrder, BadgeOrderStatus, BadgeQuote, User } from "@spacebar/database";
import { Config, emitEvent, handleFile, Snowflake } from "@spacebar/util";
import { isStaffBadge } from "./badgeSettings";
import { isSubscriptionBadge } from "./profile";
import { findSolanaPayment, isSolanaAddress, readSignature, toLamports, toSol } from "./solanaPayments";
import { quoteSol } from "./solPrice";
import { sendSystemDM } from "./systemAccounts";

export const BADGE_ORDER_STATUSES: BadgeOrderStatus[] = ["pending", "approved", "rejected"];
const MAX_PENDING_ORDERS = 3;
const DESCRIPTION_LIMIT = 64;
const MINUTE_MS = 60_000;
const QUOTE_SHOWN_MS = 15 * MINUTE_MS;
const QUOTE_PAYABLE_MS = 60 * MINUTE_MS;
const QUOTE_KEPT_MS = 7 * 24 * 60 * MINUTE_MS;
const CLOCK_SKEW_MS = 2 * MINUTE_MS;
const PAYMENT_CHECK_INTERVAL_MS = 3_000;
const UNIQUE_LAMPORTS = 100_000;

const STAFF_BADGE_TEXT = /\b(staff|moderators?|admins?|administrators?|operators?)\b/i;

const settings = () => Config.get().badgeStore;

const priceUsd = () => {
    const usd = Number(settings().priceUsd);
    return Number.isFinite(usd) && usd > 0 ? usd : null;
};

const fixedSol = () => {
    const sol = settings().fixedPriceSol?.trim();
    return sol && Number(sol) > 0 ? sol : null;
};

async function openQuote(user_id: string) {
    const address = settings().solAddress;
    const fixed = fixedSol();
    const usd = fixed ? null : priceUsd();
    if (!address || (!fixed && !usd)) return null;
    const amount_usd = usd?.toFixed(2) ?? null;
    const now = Date.now();
    const recent = await BadgeQuote.findOne({
        where: { user_id, address, tx_signature: IsNull(), created_at: MoreThan(new Date(now - QUOTE_SHOWN_MS)) },
        order: { created_at: "DESC" },
    });
    const isFixedPrice = (sol: string, quoted: string) => toLamports(quoted) / BigInt(UNIQUE_LAMPORTS) === toLamports(sol) / BigInt(UNIQUE_LAMPORTS);
    if (recent && recent.amount_usd === amount_usd && (!fixed || isFixedPrice(fixed, recent.amount_sol))) return recent;
    const price = fixed ? { amount_sol: fixed, sol_usd: null } : await quoteSol(usd!);
    if (!price) return null;
    await BadgeQuote.delete({ user_id, tx_signature: IsNull(), created_at: LessThan(new Date(now - QUOTE_KEPT_MS)) });
    return BadgeQuote.create({
        id: Snowflake.generate(),
        user_id,
        amount_sol: toSol(toLamports(price.amount_sol) + BigInt(randomInt(1, UNIQUE_LAMPORTS / 10) * 10)),
        amount_usd,
        sol_usd: price.sol_usd,
        address,
        created_at: new Date(now),
        tx_signature: null,
    }).save();
}

async function sellableBadges() {
    const orders = await BadgeOrder.find({ where: { badge_id: Not(IsNull()) }, select: { id: true, badge_id: true } });
    const personal = new Set(orders.filter((order) => BigInt(order.badge_id!) > BigInt(order.id)).map((order) => order.badge_id));
    const badges = await Badge.find({ order: { description: "ASC" } });
    return badges.filter((badge) => !isStaffBadge(badge) && !STAFF_BADGE_TEXT.test(badge.description) && !isSubscriptionBadge(badge) && !personal.has(badge.id));
}

const badgesForSale = async () => {
    const withheld = new Set(settings().notForSaleBadgeIds ?? []);
    return (await sellableBadges()).filter((badge) => !withheld.has(badge.id));
};

export const badgeStoreInfo = async (user_id: string) => {
    const { enabled, solAddress } = settings();
    const quote = enabled ? await openQuote(user_id) : null;
    return {
        enabled: enabled && !!quote,
        address: solAddress,
        amount_sol: quote?.amount_sol ?? null,
        amount_usd: fixedSol() ? null : (priceUsd()?.toFixed(2) ?? null),
        sol_usd: quote?.sol_usd ?? null,
        currency: "SOL",
        pay_before: quote ? new Date(new Date(quote.created_at).getTime() + QUOTE_PAYABLE_MS).toISOString() : null,
        badges: enabled ? (await badgesForSale()).map(({ id, description, icon }) => ({ id, description, icon })) : [],
    };
};

export const badgeStoreSettings = async () => {
    const { enabled, solAddress, priceUsd: price_usd, fixedPriceSol, notForSaleBadgeIds } = settings();
    const withheld = new Set(notForSaleBadgeIds ?? []);
    return {
        enabled,
        sol_address: solAddress,
        price_usd,
        fixed_price_sol: fixedPriceSol,
        badges: (await sellableBadges()).map(({ id, description, icon }) => ({ id, description, icon, for_sale: !withheld.has(id) })),
    };
};

const cleanPrice = (value: unknown, name: string, decimals: number) => {
    const text = typeof value === "number" || typeof value === "string" ? String(value).trim() : "";
    if (!new RegExp(`^\\d{1,9}(?:\\.\\d{1,${decimals}})?$`).test(text) || !(Number(text) > 0)) throw new HTTPError(`${name} must be a price above 0`, 400);
    return text;
};

export async function updateBadgeStore(body: { enabled?: unknown; sol_address?: unknown; price_usd?: unknown; fixed_price_sol?: unknown; not_for_sale?: unknown }) {
    const next: Partial<ReturnType<typeof settings>> = {};
    if (body.enabled !== undefined) {
        if (typeof body.enabled !== "boolean") throw new HTTPError("enabled must be true or false", 400);
        next.enabled = body.enabled;
    }
    if (body.sol_address !== undefined) {
        const address = typeof body.sol_address === "string" ? body.sol_address.trim() : "";
        if (!isSolanaAddress(address)) throw new HTTPError("That isn't a valid Solana address", 400);
        next.solAddress = address;
    }
    if (body.price_usd !== undefined) next.priceUsd = cleanPrice(body.price_usd, "price_usd", 2);
    if (body.fixed_price_sol !== undefined)
        next.fixedPriceSol = body.fixed_price_sol === null || body.fixed_price_sol === "" ? null : cleanPrice(body.fixed_price_sol, "fixed_price_sol", 4);
    if (body.not_for_sale !== undefined) {
        if (!Array.isArray(body.not_for_sale) || body.not_for_sale.some((id) => typeof id !== "string" || !/^\d{1,20}$/.test(id)))
            throw new HTTPError("not_for_sale must be a list of badge ids", 400);
        Config.get().badgeStore.notForSaleBadgeIds = [...new Set(body.not_for_sale as string[])];
    }
    await Config.set({ badgeStore: next } as unknown as Parameters<typeof Config.set>[0]);
    return badgeStoreSettings();
}

const pickUser = (user?: User | null) =>
    user ? { id: user.id, username: user.username, discriminator: user.discriminator, global_name: user.global_name ?? null, avatar: user.avatar ?? null } : null;

export async function describeBadgeOrders(orders: BadgeOrder[]) {
    const ids = [...new Set(orders.flatMap((order) => [order.user_id, order.reviewed_by]).filter((id): id is string => !!id))];
    const users = ids.length ? await User.find({ where: { id: In(ids) }, select: { id: true, username: true, discriminator: true, global_name: true, avatar: true } }) : [];
    const byId = new Map(users.map((user) => [user.id, user]));
    return orders.map((order) => ({
        id: order.id,
        user: pickUser(byId.get(order.user_id)) ?? { id: order.user_id },
        description: order.description,
        icon: order.icon,
        amount_sol: order.amount_sol,
        amount_usd: order.amount_usd,
        address: order.address,
        tx_signature: order.tx_signature,
        status: order.status,
        created_at: order.created_at.toISOString(),
        reviewed_at: order.reviewed_at?.toISOString() ?? null,
        reviewed_by: order.reviewed_by ? (pickUser(byId.get(order.reviewed_by)) ?? { id: order.reviewed_by }) : null,
        badge_id: order.badge_id,
        payment_verified_at: order.payment_verified_at?.toISOString() ?? null,
    }));
}

export const describeBadgeOrder = async (order: BadgeOrder) => (await describeBadgeOrders([order]))[0];

async function findReviewer() {
    const username = settings().reviewerUsername?.trim();
    if (!username) return null;
    const matches = await User.find({ where: { username }, order: { created_at: "ASC" }, select: { id: true, username: true, discriminator: true, bot: true } });
    return matches.find((user) => !user.bot && user.discriminator === "0") ?? matches.find((user) => !user.bot) ?? null;
}

const iconUrl = (icon: string) => `${(Config.get().cdn.endpointPublic ?? "").replace(/\/$/, "")}/badge-icons/${icon}.png`;

async function notifyReviewer(order: BadgeOrder, buyer: User, origin: string) {
    const reviewer = await findReviewer();
    if (!reviewer) return;
    const content = [
        `**${order.badge_id ? "Badge sold" : "New custom badge order"}** ${order.badge_id ? "to" : "from"} **${buyer.global_name || buyer.username}** (@${buyer.username}, \`${buyer.id}\`)`,
        `Badge text: ${order.description}`,
        `Badge image: ${iconUrl(order.icon)}`,
        `Paid: **${order.amount_sol} SOL**${order.amount_usd ? ` ($${order.amount_usd})` : ""} to \`${order.address}\`, checked on the Solana blockchain`,
        `Transaction: https://solscan.io/tx/${order.tx_signature}`,
        order.badge_id ? "It's already on their profile." : `Check the text and image, then approve or reject it here: ${origin}/admin/#/badge-orders`,
    ].join("\n");
    await sendSystemDM("official", reviewer.id, { content });
}

const paymentChecks = new Map<string, number>();
export const resetPaymentChecks = () => paymentChecks.clear();

const limitPaymentChecks = (user_id: string) => {
    const now = Date.now();
    for (const [id, at] of paymentChecks) if (now - at > PAYMENT_CHECK_INTERVAL_MS) paymentChecks.delete(id);
    if (paymentChecks.has(user_id)) throw new HTTPError("Wait a few seconds before checking again", 429);
    paymentChecks.set(user_id, now);
};

export const paymentWait = { timeoutMs: 75_000, intervalMs: 4_000 };
const awaitingPayment = new Set<string>();

async function waitForPayment(signature: string) {
    const deadline = Date.now() + paymentWait.timeoutMs;
    for (;;) {
        const last = Date.now() + paymentWait.intervalMs > deadline;
        try {
            const payment = await findSolanaPayment(settings().solanaRpcUrl, signature);
            if (payment !== "missing" || last) return payment;
        } catch (error) {
            if (last) throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, paymentWait.intervalMs));
    }
}

async function findPaidQuote(user_id: string, signature: string) {
    if (await BadgeQuote.exists({ where: { tx_signature: signature } })) throw new HTTPError("This transaction was already used for a badge", 400);
    if (awaitingPayment.has(user_id)) throw new HTTPError("Your payment is still being confirmed", 429);
    limitPaymentChecks(user_id);
    awaitingPayment.add(user_id);
    const payment = await waitForPayment(signature)
        .catch((error) => {
            console.error("[Badge store] couldn't check a payment", error);
            throw new HTTPError("The Solana network couldn't be checked right now. Nothing was ordered, so try again in a minute with the same transaction", 503);
        })
        .finally(() => awaitingPayment.delete(user_id));
    if (payment === "missing")
        throw new HTTPError("That transaction isn't on the Solana blockchain yet. New payments take about a minute to show up, so check the signature and try again", 400);
    if (payment === "failed") throw new HTTPError("That transaction failed, so nothing was paid", 400);
    const quotes = await BadgeQuote.find({ where: { user_id, tx_signature: IsNull() } });
    const paid = quotes.filter((quote) => payment.received.get(quote.address) === toLamports(quote.amount_sol));
    if (!paid.length) throw new HTTPError("That transaction didn't send your exact amount to the address shown. If you did pay, contact staff with the transaction signature", 400);
    const quote = paid.find((item) => {
        const quoted = new Date(item.created_at).getTime();
        const at = payment.paid_at.getTime();
        return at >= quoted - CLOCK_SKEW_MS && at <= quoted + QUOTE_PAYABLE_MS;
    });
    if (!quote) throw new HTTPError("That payment was made after the price ran out. Contact staff with the transaction signature", 400);
    return quote;
}

async function claimQuote(quote: BadgeQuote, signature: string) {
    const claimed = await BadgeQuote.update({ id: quote.id, tx_signature: IsNull() }, { tx_signature: signature }).catch(async (error) => {
        if (await BadgeQuote.exists({ where: { tx_signature: signature } })) return null;
        throw error;
    });
    if (!claimed?.affected) throw new HTTPError("This transaction was already used for a badge", 400);
}

export async function createBadgeOrder(user_id: string, body: { description?: unknown; icon_data?: unknown; badge_id?: unknown; tx_signature?: unknown }, origin: string) {
    const { enabled, solAddress } = settings();
    if (!enabled || !solAddress) throw new HTTPError("Custom badges aren't for sale right now", 403);
    const buyer = await User.findOneOrFail({ where: { id: user_id } });
    const existing = body.badge_id == null ? null : (await badgesForSale()).find((badge) => badge.id === body.badge_id);
    if (existing === undefined) throw new HTTPError("This badge isn't for sale", 400);
    if (existing && buyer.badge_ids?.includes(existing.id)) throw new HTTPError("You already have this badge", 400);
    const description = existing?.description ?? (typeof body.description === "string" ? body.description.trim().replace(/\s+/g, " ") : "");
    if (!existing && (!description || description.length > DESCRIPTION_LIMIT)) throw new HTTPError(`description must be 1 to ${DESCRIPTION_LIMIT} characters`, 400);
    if (!existing && (typeof body.icon_data !== "string" || !body.icon_data.startsWith("data:image/"))) throw new HTTPError("icon_data must be a data: URI image", 400);
    const signature = readSignature(body.tx_signature);
    if (!signature) throw new HTTPError("Paste the signature of your Solana transaction. Your wallet shows it after you pay", 400);
    if (!existing && (await BadgeOrder.count({ where: { user_id, status: "pending" } })) >= MAX_PENDING_ORDERS)
        throw new HTTPError(`You already have ${MAX_PENDING_ORDERS} badge orders waiting for review`, 400);
    const quote = await findPaidQuote(user_id, signature);
    const icon = existing?.icon ?? (await handleFile("/badge-icons", body.icon_data as string));
    if (!icon) throw new HTTPError("icon_data must be a data: URI image", 400);
    await claimQuote(quote, signature);
    const order = await BadgeOrder.create({
        id: Snowflake.generate(),
        user_id,
        description,
        icon,
        amount_sol: quote.amount_sol,
        amount_usd: quote.amount_usd,
        address: quote.address,
        tx_signature: signature,
        status: "pending",
        created_at: new Date(),
        reviewed_at: null,
        reviewed_by: null,
        badge_id: existing?.id ?? null,
        payment_verified_at: new Date(),
    })
        .save()
        .catch(async (error) => {
            await BadgeQuote.update({ id: quote.id }, { tx_signature: null });
            throw error;
        });
    const placed = existing ? await reviewBadgeOrder(order.id, null, "approve") : order;
    await notifyReviewer(placed, buyer, origin).catch((error) => console.error("[Badge store] couldn't message the reviewer", error));
    return placed;
}

export async function reviewBadgeOrder(order_id: string, reviewer_id: string | null, action: "approve" | "reject", note?: string | null) {
    const order = await BadgeOrder.findOne({ where: { id: order_id } });
    if (!order) throw new HTTPError("Unknown badge order", 404);
    if (order.status !== "pending") throw new HTTPError(`This order was already ${order.status}`, 400);
    const claimed = await BadgeOrder.createQueryBuilder()
        .update()
        .set({ status: action === "approve" ? "approved" : "rejected", reviewed_at: new Date(), reviewed_by: reviewer_id })
        .where({ id: order_id, status: "pending" })
        .execute();
    if (!claimed.affected) throw new HTTPError("This order was already reviewed", 400);
    const extra = note?.trim() ? `\n\nNote from staff: ${note.trim()}` : "";
    if (action === "approve") {
        const badge =
            (order.badge_id ? await Badge.findOne({ where: { id: order.badge_id } }) : null) ??
            (await Badge.create({ id: Snowflake.generate(), description: order.description, icon: order.icon }).save());
        await BadgeOrder.update({ id: order_id }, { badge_id: badge.id });
        const user = await User.findOne({ where: { id: order.user_id } });
        if (user) {
            user.badge_ids = [...(user.badge_ids ?? []).filter((id) => id !== badge.id), badge.id];
            await User.update({ id: user.id }, { badge_ids: user.badge_ids });
            await emitEvent({ event: "USER_UPDATE", user_id: user.id, data: user.toPrivateUser() });
        }
        sendSystemDM("official", order.user_id, {
            content: `Your badge **${order.description}** ${order.badge_id ? "is paid for" : "was approved"} and is now on your profile. Thanks for your support!${extra}`,
        }).catch((error) => console.error("[Badge store] couldn't message the buyer", error));
    } else {
        sendSystemDM("official", order.user_id, {
            content: `Your custom badge order **${order.description}** wasn't approved.${extra || " If you already sent the payment, contact staff with the transaction signature so they can look again."}`,
        }).catch((error) => console.error("[Badge store] couldn't message the buyer", error));
    }
    return BadgeOrder.findOneOrFail({ where: { id: order_id } });
}
