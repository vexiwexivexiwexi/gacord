const FETCH_TIMEOUT_MS = 10_000;
const LAMPORT_DIGITS = 9;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export type SolanaPayment = { received: Map<string, bigint>; paid_at: Date };

export const toLamports = (sol: string) => {
    const [whole, fraction = ""] = sol.split(".");
    return BigInt(whole || "0") * 10n ** BigInt(LAMPORT_DIGITS) + BigInt(fraction.padEnd(LAMPORT_DIGITS, "0").slice(0, LAMPORT_DIGITS));
};

export const toSol = (lamports: bigint) => {
    const text = lamports.toString().padStart(LAMPORT_DIGITS + 1, "0");
    return `${text.slice(0, -LAMPORT_DIGITS)}.${text.slice(-LAMPORT_DIGITS)}`.replace(/\.?0+$/, "");
};

export const readSignature = (value: unknown) => {
    if (typeof value !== "string") return null;
    const text = value.trim();
    const signature = text.match(/\/tx\/([1-9A-HJ-NP-Za-km-z]+)/)?.[1] ?? text;
    return SIGNATURE.test(signature) ? signature : null;
};

export const isSolanaAddress = (address: string) => {
    if (!ADDRESS.test(address)) return false;
    const value = [...address].reduce((sum, char) => sum * 58n + BigInt(ALPHABET.indexOf(char)), 0n);
    const leadingZeros = address.match(/^1*/)![0].length;
    const bytes = value === 0n ? 0 : Math.ceil(value.toString(16).length / 2);
    return leadingZeros + bytes === 32;
};

type RpcTransaction = {
    blockTime?: number | null;
    meta?: { err: unknown; preBalances: number[]; postBalances: number[] } | null;
    transaction?: { message?: { accountKeys?: ({ pubkey: string } | string)[] } };
};

export async function findSolanaPayment(rpcUrl: string, signature: string, fetcher: typeof fetch = fetch): Promise<SolanaPayment | "missing" | "failed"> {
    const response = await fetcher(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "getTransaction",
            params: [signature, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 0 }],
        }),
    });
    if (!response.ok) throw new Error(`Solana RPC answered ${response.status}`);
    const { result, error } = (await response.json()) as { result?: RpcTransaction | null; error?: { code?: number; message?: string } };
    if (error?.code === -32602) return "missing";
    if (error || result === undefined) throw new Error(error?.message ?? "Solana RPC sent no result");
    if (!result?.meta || !result.blockTime) return "missing";
    if (result.meta.err) return "failed";
    const { preBalances, postBalances } = result.meta;
    const keys = result.transaction?.message?.accountKeys ?? [];
    const received = new Map(keys.map((key, index) => [typeof key === "string" ? key : key.pubkey, BigInt(postBalances[index] ?? 0) - BigInt(preBalances[index] ?? 0)] as const));
    return { received, paid_at: new Date(result.blockTime * 1000) };
}
