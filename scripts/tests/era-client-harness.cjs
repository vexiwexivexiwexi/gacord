const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../assets/era_clients", file), "utf8");

const browserStorage = (entries = {}) =>
    Object.create(
        {
            getItem(key) {
                return Object.hasOwn(this, key) ? this[key] : null;
            },
            setItem(key, value) {
                this[key] = String(value);
            },
            removeItem(key) {
                delete this[key];
            },
        },
        Object.getOwnPropertyDescriptors(entries),
    );

module.exports = (year, voice = { files: [], module: 1 }, microphone = async () => "stream", saved = {}, fetch = async (url) => ({ url }), extra = {}) => {
    const popups = [];
    const alerts = [];
    const nativeStorage = browserStorage(saved);
    const workers = [];
    const requests = [];
    const sockets = [];
    class XMLHttpRequest {
        get responseText() {
            return this.raw;
        }
        open(method, url) {
            Object.assign(this, { verb: method, url, readyState: 1, status: 200 });
        }
        send(body) {
            requests.push({ method: this.verb, url: this.url, body: body && JSON.parse(body) });
        }
    }
    class WebSocket {
        static OPEN = 1;
        constructor(url) {
            Object.assign(this, { url: String(url), readyState: 1, sent: [] });
            sockets.push(this);
        }
        send(data) {
            this.sent.push(JSON.parse(data));
        }
        close(code) {
            this.closed = code;
        }
    }
    class Worker {
        constructor() {
            this.messages = [];
            workers.push(this);
        }
        postMessage(message) {
            this.messages.push(message);
        }
        terminate() {}
    }
    const location = new URL("http://localhost/channels/@me");
    const context = {
        ...extra,
        localStorage: nativeStorage,
        XMLHttpRequest,
        WebSocket,
        Worker,
        RTCRtpScriptTransform: class {},
        RTCPeerConnection: class {},
        fetch,
        open: (url) => {
            const popup = { location: url, close: () => (popup.closed = true) };
            popups.push(popup);
            return popup;
        },
        alert: (text) => alerts.push(text),
        URL,
        location,
        FormData,
        console,
        history: { pushState() {}, replaceState() {} },
        navigator: { platform: "test", mediaDevices: { getUserMedia: (wanted) => microphone(wanted) } },
        MediaStreamTrack: class {},
        setTimeout: (run) => run(),
        clearTimeout() {},
        setInterval: () => 0,
        clearInterval() {},
        document: {
            head: { append() {} },
            createElement: () => ({ append() {} }),
            addEventListener() {},
            querySelector: () => null,
            querySelectorAll: () => [],
        },
        addEventListener() {},
        File,
    };
    context.window = context;
    context.ERA = { year, current: "2026", years: ["2015", "2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"], voice, cdnHost: "localhost" };
    context.GLOBAL_ENV = {};
    for (const file of ["voice.js", "video.js", "stage.js", "presence.js", "core.js", "cosmetics.js", "conversations.js", "modern.js", "secure.js", "late.js", `${year}.js`])
        vm.runInNewContext(read(file), context);
    const request = (method, url, body, response, status = 200) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, `http://localhost/api${url}`);
        xhr.send(body && JSON.stringify(body));
        Object.assign(xhr, { readyState: 4, status, raw: JSON.stringify(response ?? {}) });
        return { sent: requests.at(-1), received: JSON.parse(xhr.responseText) };
    };
    const gateway = () => {
        const client = new context.WebSocket("ws://localhost/");
        const received = [];
        client.onmessage = ({ data }) => received.push(JSON.parse(data));
        const socket = sockets.at(-1);
        const server = (packet) => socket.onmessage({ data: JSON.stringify(packet) });
        return { client, received, server, sent: socket.sent };
    };
    const voiceSocket = () => {
        context.ERA.voiceEndpoint("voice.example.com/voice");
        const client = new context.WebSocket("ws://voice.example.com:1");
        const received = [];
        client.onmessage = ({ data }) => received.push(JSON.parse(data));
        const socket = sockets.at(-1);
        const server = (packet) => socket.onmessage({ data: JSON.stringify(packet) });
        return { client, received, server, socket, worker: workers.at(-1) };
    };
    return {
        request,
        gateway,
        voiceSocket,
        sockets,
        alerts,
        popups,
        open: context.window.open,
        navigator: context.navigator,
        ERA: context.ERA,
        storage: context.localStorage,
        nativeStorage,
    };
};
