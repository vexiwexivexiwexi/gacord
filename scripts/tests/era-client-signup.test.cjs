const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../assets/era_clients/signup.js"), "utf8");
const settle = () => new Promise((resolve) => setImmediate(resolve));

const setup = ({ captcha = { register: false }, status = 200, reply = { token: "a" } } = {}) => {
    const sent = [];
    const opened = [];
    class XMLHttpRequest {
        open(method, url) {
            Object.assign(this, { url, readyState: 1 });
        }
        addEventListener(name, run) {
            this[name] = run;
        }
        send(body) {
            sent.push({ url: this.url, body: JSON.parse(body) });
            Object.assign(this, { status, responseText: JSON.stringify(reply) });
            this.load?.();
        }
    }
    const window = { ERA: { openCurrentClient: (page) => opened.push(page) } };
    const context = {
        window,
        XMLHttpRequest,
        URL,
        setTimeout: () => 0,
        location: new URL("http://localhost/register"),
        document: {
            addEventListener() {},
            removeEventListener() {},
            body: { append() {} },
            createElement: () => ({
                remove() {},
                querySelector: () => ({
                    focus() {},
                    addEventListener(name, run) {
                        window.closePopup = run;
                    },
                }),
            }),
        },
        fetch: async () => ({ json: async () => captcha }),
    };
    vm.runInNewContext(source, context);
    return {
        ERA: window.ERA,
        sent,
        opened,
        window,
        async post(url, body) {
            const request = new XMLHttpRequest();
            request.open("POST", url);
            request.send(JSON.stringify(body));
            await settle();
        },
    };
};

test("old sign-up forms send only what the server knows", async () => {
    const { sent, opened, post } = setup();
    await post("http://localhost/api/v6/auth/register", { username: "someone", password: "secret", email: "", fingerprint: null, gift_code_sku_id: null });
    assert.deepEqual(sent, [{ url: "http://localhost/api/v6/auth/register", body: { username: "someone", password: "secret", consent: true } }]);
    assert.deepEqual(opened, []);
});

test("a refused agreement is not overruled and the check's token is sent", () => {
    const { ERA } = setup();
    assert.deepEqual(JSON.parse(JSON.stringify(ERA.signupBody({ username: "a", consent: false }, "token"))), { username: "a", consent: false, captcha_key: "token" });
});

test("old sign-up forms ask Cloudflare in a popup and a closed popup creates nothing", async () => {
    for (const token of ["proof", null]) {
        const { sent, opened, post, window } = setup({ captcha: { register: true, service: "turnstile", sitekey: "site" } });
        window.turnstile = {
            render(slot, options) {
                assert.equal(options.sitekey, "site");
                if (token) options.callback(token);
                else window.closePopup();
                return "widget";
            },
            remove() {},
        };
        await post("http://localhost/api/v6/auth/register", { username: "someone", password: "secret", consent: true });
        assert.equal(sent.length, 1);
        assert.equal(sent[0].body.captcha_key, token ?? undefined);
        assert.equal(sent[0].body.consent, token !== null);
        assert.deepEqual(opened, []);
    }
});

test("sign-up opens the current page when the old form can't finish it", async () => {
    const turnstile = setup({ captcha: { register: true, service: "turnstile" } });
    await turnstile.post("/api/auth/register", { username: "a" });
    assert.deepEqual([turnstile.sent, turnstile.opened], [[], ["/register"]]);
    const invited = setup({ status: 400, reply: { code: 50035, message: "Invalid", errors: { instance_invite: { _errors: [] } } } });
    await invited.post("/api/auth/register", { username: "a" });
    assert.deepEqual(invited.opened, ["/register"]);
    const taken = setup({ status: 400, reply: { message: "Invalid", username: ["Taken"] } });
    await taken.post("/api/auth/register", { username: "a" });
    assert.deepEqual(taken.opened, []);
});

test("other requests are left alone", async () => {
    const { sent, post } = setup();
    await post("/api/auth/login", { email: "", extra: 1 });
    assert.deepEqual(sent[0].body, { email: "", extra: 1 });
});
