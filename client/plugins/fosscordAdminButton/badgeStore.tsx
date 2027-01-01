import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Heading } from "@components/Heading";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, RestAPI, showToast, TextInput, useEffect, useState } from "@webpack/common";

import { PaymentNotice } from "../fosscordCore/ui";

type StoreBadge = { id: string; description: string; icon: string };
type Store = {
    enabled: boolean;
    address: string;
    amount_sol: string | null;
    amount_usd: string | null;
    sol_usd: string | null;
    currency: string;
    pay_before: string | null;
    badges: StoreBadge[];
};
type Order = { id: string; description: string; icon: string; amount_sol: string; amount_usd?: string | null; status: "pending" | "approved" | "rejected"; created_at: string };

const MAX_ICON_BYTES = 1024 * 1024;
const STATUS_LABEL: Record<Order["status"], string> = { pending: "Waiting for review", approved: "Approved", rejected: "Not approved" };
const STATUS_COLOR: Record<Order["status"], string> = {
    pending: "var(--text-warning, #f0b232)",
    approved: "var(--text-positive, #23a55a)",
    rejected: "var(--text-danger, #f23f43)",
};

const readImage = (file: File) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the image"));
        reader.readAsDataURL(file);
    });

const errorText = (error: unknown) => {
    const body = (error as { body?: { message?: string } })?.body;
    return body?.message ?? (error instanceof Error ? error.message : "Something went wrong, try again.");
};

function CopyRow({ label, value }: { label: string; value: string }) {
    return (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
                <Heading tag="h5" className={Margins.bottom8}>
                    {label}
                </Heading>
                <code
                    style={{
                        display: "block",
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "var(--background-secondary, #2b2d31)",
                        color: "var(--text-default, #dbdee1)",
                        wordBreak: "break-all",
                        userSelect: "all",
                    }}
                >
                    {value}
                </code>
            </div>
            <Button
                size="small"
                variant="secondary"
                style={{ alignSelf: "flex-end" }}
                onClick={() => copyToClipboard(value).then(() => showToast({ text: `Copied ${label.toLowerCase()}`, variant: "success" } as never))}
            >
                Copy
            </Button>
        </div>
    );
}

function useBadgeStore() {
    const [store, setStore] = useState<Store | null>(null);
    const [orders, setOrders] = useState<Order[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [description, setDescription] = useState("");
    const [signature, setSignature] = useState("");
    const [icon, setIcon] = useState<string | null>(null);
    const [mode, setMode] = useState<"custom" | "existing">("custom");
    const [badgeId, setBadgeId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [sent, setSent] = useState<string | null>(null);

    const load = () =>
        RestAPI.get({ url: "/users/@me/badge-orders" })
            .then((res: { body: { store: Store; orders: Order[] } }) => {
                setLoadError(null);
                setStore(res.body.store);
                setOrders(res.body.orders);
            })
            .catch((err: unknown) => setLoadError(errorText(err)));

    useEffect(() => {
        load();
    }, []);

    const pickIcon = async (file?: File | null) => {
        setError(null);
        if (!file) return;
        if (!file.type.startsWith("image/")) return setError("Pick a PNG, JPG, GIF or WebP image.");
        if (file.size > MAX_ICON_BYTES) return setError("The image has to be under 1 MB.");
        setIcon(await readImage(file));
    };

    const submit = async () => {
        setError(null);
        setSubmitting(true);
        try {
            await RestAPI.post({
                url: "/users/@me/badge-orders",
                body: { ...(mode === "existing" ? { badge_id: badgeId } : { description, icon_data: icon }), tx_signature: signature.trim() },
            });
            setSent(
                mode === "existing"
                    ? "Your payment was found and the badge is on your profile."
                    : "Your payment was found and your order is in. Staff check the text and image, and you'll get a message from the official account when it's on your profile.",
            );
            setDescription("");
            setSignature("");
            setIcon(null);
            setBadgeId(null);
            await load();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setSubmitting(false);
        }
    };

    const chosen = mode === "existing" ? !!badgeId : !!description.trim() && !!icon;
    const ready = !!store?.enabled && chosen && !!signature.trim() && !submitting;

    const content = (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {loadError && <Paragraph style={{ color: "var(--text-danger, #f23f43)" }}>{loadError}</Paragraph>}
            {!store && !loadError && <Paragraph>Loading…</Paragraph>}
            {store && !store.enabled && (
                <Paragraph>
                    {store.amount_usd && !store.amount_sol ? "The SOL price couldn't be fetched right now. Try again in a minute." : "Custom badges aren't for sale right now."}
                </Paragraph>
            )}
            {store?.enabled && sent && (
                <Card variant="success" defaultPadding className={Margins.bottom16}>
                    {sent}
                </Card>
            )}
            {store?.enabled && !sent && (
                <>
                    <Paragraph className={Margins.bottom16}>
                        {store.amount_usd && (
                            <>
                                A badge costs <strong>${store.amount_usd}</strong>.{" "}
                            </>
                        )}
                        Send exactly <strong>{store.amount_sol} SOL</strong>
                        {store.sol_usd ? ` (1 SOL ≈ $${store.sol_usd})` : ""} to the address below. The last digits are only for you, so don't round it, and check that your wallet
                        or exchange doesn't take its fee out of the amount. Then paste the transaction signature and press I've Paid.
                        {store.pay_before && ` Pay before ${new Date(store.pay_before).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`}
                    </Paragraph>
                    <PaymentNotice recipient="the people who run this instance" />
                    <CopyRow label="Amount (SOL)" value={store.amount_sol ?? ""} />
                    <CopyRow label="Solana address" value={store.address} />
                    <div role="group" aria-label="Badge type" style={{ display: "flex", gap: 8, margin: "4px 0 16px" }}>
                        <Button size="small" variant={mode === "custom" ? "primary" : "secondary"} aria-pressed={mode === "custom"} onClick={() => setMode("custom")}>
                            Make My Own
                        </Button>
                        <Button size="small" variant={mode === "existing" ? "primary" : "secondary"} aria-pressed={mode === "existing"} onClick={() => setMode("existing")}>
                            Existing Badge
                        </Button>
                    </div>
                    {mode === "existing" && (
                        <div role="group" aria-label="Badges for sale" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
                            {!store.badges.length && <Paragraph>No existing badges are for sale right now.</Paragraph>}
                            {store.badges.map((badge) => (
                                <button
                                    key={badge.id}
                                    type="button"
                                    aria-pressed={badgeId === badge.id}
                                    onClick={() => setBadgeId(badge.id)}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        padding: "8px 12px",
                                        borderRadius: 8,
                                        border: `2px solid ${badgeId === badge.id ? "var(--brand-500, #5865f2)" : "transparent"}`,
                                        background: "var(--background-secondary, #2b2d31)",
                                        color: "var(--text-default, #dbdee1)",
                                        cursor: "pointer",
                                    }}
                                >
                                    <img src={`/badge-icons/${badge.icon}.png`} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />
                                    {badge.description}
                                </button>
                            ))}
                        </div>
                    )}
                    {mode === "custom" && (
                        <>
                            <Heading tag="h5" className={Margins.bottom8}>
                                Badge text
                            </Heading>
                            <TextInput placeholder="Shown when someone hovers your badge" value={description} maxLength={64} onChange={setDescription} />
                            <Heading tag="h5" className={Margins.top16}>
                                Badge image
                            </Heading>
                            <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "8px 0" }}>
                                <div
                                    style={{
                                        width: 48,
                                        height: 48,
                                        borderRadius: 8,
                                        background: "var(--background-secondary, #2b2d31)",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    {icon ? <img src={icon} alt="" style={{ width: 32, height: 32, objectFit: "contain" }} /> : null}
                                </div>
                                <label style={{ cursor: "pointer" }}>
                                    <span style={{ color: "var(--text-link, #00a8fc)" }}>{icon ? "Change image" : "Choose an image"}</span>
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/gif,image/webp"
                                        style={{ display: "none" }}
                                        onChange={(event) => pickIcon(event.currentTarget.files?.[0])}
                                    />
                                </label>
                            </div>
                            <Paragraph className={Margins.bottom16}>A square image works best. It shows at 22px on profiles. Max 1 MB.</Paragraph>
                        </>
                    )}
                    <Heading tag="h5" className={Margins.bottom8}>
                        Transaction signature
                    </Heading>
                    <TextInput placeholder="Your wallet shows this after you pay" value={signature} onChange={setSignature} />
                    {error && <Paragraph style={{ color: "var(--text-danger, #f23f43)", marginTop: 8 }}>{error}</Paragraph>}
                </>
            )}
            {orders.length > 0 && (
                <div className={Margins.top16}>
                    <Heading tag="h5" className={Margins.bottom8}>
                        Your orders
                    </Heading>
                    {orders.map((order) => (
                        <div key={order.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                            <img src={`/badge-icons/${order.icon}.png`} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />
                            <span style={{ flex: 1, color: "var(--text-default, #dbdee1)" }}>{order.description}</span>
                            <span style={{ color: STATUS_COLOR[order.status], fontSize: 12 }}>{STATUS_LABEL[order.status]}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );

    return { content, buying: !!store?.enabled && !sent, ready, submit, submitLabel: submitting ? "Waiting for the blockchain…" : "I've Paid" };
}

function BadgeStoreModal(props: RenderModalProps) {
    const { content, buying, ready, submit, submitLabel } = useBadgeStore();
    return (
        <Modal
            {...props}
            size="md"
            title="Buy a Badge"
            actions={
                buying
                    ? [
                          { text: "Cancel", variant: "secondary", onClick: props.onClose },
                          { text: submitLabel, variant: "primary", onClick: submit, disabled: !ready },
                      ]
                    : [{ text: "Close", variant: "primary", onClick: props.onClose }]
            }
        >
            {content}
        </Modal>
    );
}

export function BadgeStorePanel() {
    const { content, buying, ready, submit, submitLabel } = useBadgeStore();
    return (
        <>
            {content}
            {buying && (
                <Button className={Margins.top16} disabled={!ready} onClick={submit}>
                    {submitLabel}
                </Button>
            )}
        </>
    );
}

export const openBadgeStore = () => openModal((props: RenderModalProps) => <BadgeStoreModal {...props} />);
