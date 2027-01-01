import type { Request } from "express";
import { Config } from "@spacebar/util";
import { CaptchaRequiredResponse } from "@spacebar/schemas";
import type { CapContext } from "./localCap";

export interface CaptchaVerifyResult {
    success: boolean;
    "error-codes"?: string[];
}

export function captchaKeyFrom(req: Request): string | null | undefined {
    return req.get("X-Captcha-Key") || (req.body as { captcha_key?: string | null } | undefined)?.captcha_key;
}

const CORE_ENDPOINT = "/api/v9/auth/cap/";
const TURNSTILE_ENDPOINT = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const CAP_TOKEN_LIMIT = 512;
const TURNSTILE_TOKEN_LIMIT = 2048;

export function captchaService() {
    return Config.get().security.captcha.service ?? "cap";
}

export function captchaWidgetEndpoint() {
    if (captchaService() === "turnstile") return TURNSTILE_SCRIPT;
    return Config.get().register.requireCaptcha ? registrationCapEndpoint() : capEndpoint();
}

export function capEndpoint() {
    const { capMode, sitekey, secret, instance } = Config.get().security.captcha;
    if (capMode !== "standalone") return CORE_ENDPOINT;
    if (!sitekey || !secret || !instance) return null;
    return `${instance.replace(/\/+$/, "")}/${encodeURIComponent(sitekey)}/`;
}

export function capContextEndpoint(context: CapContext) {
    const endpoint = capEndpoint();
    if (endpoint !== CORE_ENDPOINT || context === "register") return endpoint;
    return `${CORE_ENDPOINT}${context}/`;
}

export function captchaEnabled() {
    const { enabled, service, sitekey, secret } = Config.get().security.captcha;
    if (!enabled) return false;
    if (service === "turnstile") return !!(sitekey && secret);
    return !!capEndpoint();
}

export function capSitekey() {
    const { service, sitekey } = Config.get().security.captcha;
    if (service === "turnstile") return sitekey!;
    return capEndpoint() === CORE_ENDPOINT ? "fosscord" : sitekey!;
}

const verifyCap = async (response: string, secret: string): Promise<CaptchaVerifyResult> => {
    const res = await fetch(`${capEndpoint()}siteverify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, response }),
        signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res) return { success: false, "error-codes": ["captcha-unreachable"] };
    const body = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        "error-codes"?: string[];
    };
    if (res.ok && body.success === true) return { success: true };
    return {
        success: false,
        "error-codes": body["error-codes"] ?? [body.error ?? "invalid-input-response"],
    };
};

const verifyTurnstile = async (response: string, secret: string): Promise<CaptchaVerifyResult> => {
    const res = await fetch(TURNSTILE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, response }),
        signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res) return { success: false, "error-codes": ["captcha-unreachable"] };
    const body = (await res.json().catch(() => ({}))) as { success?: boolean; "error-codes"?: string[] };
    return body.success === true ? { success: true } : { success: false, "error-codes": body["error-codes"] ?? ["invalid-input-response"] };
};

export async function turnstileSecretProblem(secret: string): Promise<string | null> {
    const codes = (await verifyTurnstile("settings-check", secret))["error-codes"] ?? [];
    if (codes.includes("captcha-unreachable")) return "This server can't reach Cloudflare, so nobody could sign up. Check its internet access and try again.";
    if (codes.includes("invalid-input-secret")) return "Cloudflare doesn't recognize this secret key. Copy it from the widget's settings in the Cloudflare dashboard.";
    return null;
}

const tokenUsable = (response: unknown): response is string =>
    typeof response === "string" && response.length > 0 && response.length <= (captchaService() === "turnstile" ? TURNSTILE_TOKEN_LIMIT : CAP_TOKEN_LIMIT);

export async function verifyCaptcha(response: string, consume = true, context: CapContext = "register"): Promise<CaptchaVerifyResult> {
    if (captchaService() === "turnstile") {
        const secret = Config.get().security.captcha.secret;
        if (!secret) throw new Error("Turnstile secret is not configured.");
        const result = await verifyTurnstile(response, secret);
        const codes = result["error-codes"] ?? [];
        if (codes.includes("invalid-input-secret") || codes.includes("captcha-unreachable")) console.error("[Captcha] Cloudflare Turnstile can't check anyone:", codes.join(", "));
        return result;
    }
    const endpoint = capEndpoint();
    if (!endpoint) throw new Error("Cap Standalone is not configured. It needs a server URL, site key and secret.");
    if (endpoint === CORE_ENDPOINT) {
        const { consumeRegistrationToken, registrationTokenAvailable } = await import("./localCap.js");
        return { success: await (consume ? consumeRegistrationToken(response, context) : registrationTokenAvailable(response, context)) };
    }
    return verifyCap(response, Config.get().security.captcha.secret!);
}

const challenge = (codes: string[]): CaptchaRequiredResponse => ({
    captcha_key: codes,
    captcha_sitekey: capSitekey(),
    captcha_service: captchaService(),
});

export async function checkCaptcha(required: boolean, response: string | null | undefined, context: CapContext = "register"): Promise<CaptchaRequiredResponse | null> {
    if (!required || !captchaEnabled()) return null;
    if (!tokenUsable(response)) return challenge(["captcha-required"]);
    const verify = await verifyCaptcha(response, true, context);
    return verify.success ? null : challenge(verify["error-codes"] ?? ["invalid-input-response"]);
}

export function registrationCapEndpoint() {
    if (captchaService() === "turnstile") {
        const { sitekey, secret } = Config.get().security.captcha;
        if (!sitekey || !secret) throw new Error("Turnstile sitekey and secret are required before signup can verify accounts");
        return TURNSTILE_ENDPOINT;
    }
    const endpoint = capEndpoint();
    if (!endpoint) throw new Error("Cap Standalone needs its server URL, site key and secret before signup can verify accounts");
    return endpoint;
}

export async function checkRegistrationCaptcha(response: string | null | undefined, consume = true): Promise<CaptchaRequiredResponse | null> {
    if (!Config.get().register.requireCaptcha) return null;
    registrationCapEndpoint();
    if (!tokenUsable(response)) return challenge(["captcha-required"]);
    const verified = await verifyCaptcha(response, consume);
    return verified.success ? null : challenge(verified["error-codes"] ?? ["invalid-input-response"]);
}
