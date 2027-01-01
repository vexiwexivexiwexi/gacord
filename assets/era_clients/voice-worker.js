const { files, module } = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const VERSION = 1;
const DAVE = { SESSION: 4, TRANSITION: 21, EXECUTE: 22, READY: 23, EPOCH: 24, SENDER: 25, KEY_PACKAGE: 26, PROPOSALS: 27, COMMIT: 28, ANNOUNCE: 29, WELCOME: 30, INVALID: 31 };

let dave;
let session;
let keys;
let encryptor;
let identity;
const localSsrcs = { audio: 0, video: 0 };
let ready = false;
const users = new Map();
const owners = new Map();
const transitions = new Set();

const definitions = {};
self.webpackChunkdiscord_app = { push: ([, modules]) => Object.assign(definitions, modules) };
const loaded = {};
const load = (id) => {
  if (loaded[id]) return loaded[id].exports;
  const entry = (loaded[id] = { exports: {} });
  definitions[id]?.(entry, entry.exports, load);
  return entry.exports;
};
load.p = "/era/voice/";
load.b = location.href;
load.r = () => {};
load.d = (target, getters) => {
  for (const name in getters) Object.defineProperty(target, name, { enumerable: true, get: getters[name] });
};

const report = (op, d) => postMessage({ op, d });
const reportBinary = (op, body) => postMessage({ op, body: new Uint8Array(body) });

const userFor = (id) => {
  let user = users.get(id);
  if (!user) {
    user = { ssrcs: {}, decryptor: new dave.Decryptor() };
    users.set(id, user);
    session.AddRecognizedUser(id);
    if (ready) user.decryptor.TransitionToKeyRatchet(session.GetKeyRatchet(id));
  }
  return user;
};

const startEpoch = () => {
  ready = false;
  transitions.clear();
  session.Init(VERSION, BigInt(identity.channelId), identity.userId, keys.GetTransientPrivateKey(VERSION));
  reportBinary(DAVE.KEY_PACKAGE, session.GetMarshalledKeyPackage());
};

const execute = (id) => {
  if (!transitions.delete(id) && id !== 0) return;
  const ratchet = session.GetKeyRatchet(identity.userId);
  if (ratchet) encryptor.SetKeyRatchet(ratchet);
  postMessage({ encrypted: Boolean(ratchet) });
};

const prepare = (id) => {
  ready = true;
  for (const [userId, { decryptor }] of users) {
    const ratchet = session.GetKeyRatchet(userId);
    if (ratchet) decryptor.TransitionToKeyRatchet(ratchet);
  }
  transitions.add(id);
  if (id === 0) execute(0);
  else report(DAVE.READY, { transition_id: id });
};

const reject = (id) => {
  report(DAVE.INVALID, { transition_id: id });
  startEpoch();
};

const handlers = {
  identity: ({ userId, channelId }) => {
    identity = { userId, channelId };
    session = new dave.Session("", "", (source, reason) => console.error("[era voice] encryption failed", source, reason));
    keys = new dave.TransientKeys();
    encryptor = new dave.Encryptor();
    encryptor.SetPassthroughMode(false);
  },
  localSsrc: (ssrcs) => {
    Object.assign(localSsrcs, ssrcs);
  },
  recognize: (ids) => {
    for (const id of ids) if (id !== identity.userId) userFor(id);
  },
  remote: ({ userId, ssrc, kind }) => {
    if (userId === identity.userId) return;
    const user = userFor(userId);
    if (owners.get(user.ssrcs[kind]) === userId) owners.delete(user.ssrcs[kind]);
    if (owners.has(ssrc)) return;
    user.ssrcs[kind] = ssrc;
    owners.set(ssrc, userId);
  },
  forget: (userId) => {
    const user = users.get(userId);
    if (!user) return;
    users.delete(userId);
    for (const ssrc of Object.values(user.ssrcs)) owners.delete(ssrc);
    session.RemoveRecognizedUser(userId);
    user.decryptor.delete();
  },
  transform,
};

const gateway = {
  [DAVE.SESSION]: startEpoch,
  [DAVE.EPOCH]: ({ epoch }) => epoch === 1 && startEpoch(),
  [DAVE.TRANSITION]: ({ transition_id }) => prepare(transition_id),
  [DAVE.EXECUTE]: ({ transition_id }) => execute(transition_id),
  [DAVE.SENDER]: (body) => session.SetExternalSender(body),
  [DAVE.PROPOSALS]: (body) => {
    const commit = session.ProcessProposals(body);
    if (commit) reportBinary(DAVE.COMMIT, commit);
  },
  [DAVE.ANNOUNCE]: (body) => {
    const id = (body[0] << 8) | body[1];
    const { failed, ignored, rosterUpdate } = session.ProcessCommit(body.slice(2));
    if (ignored) return;
    if (failed || !rosterUpdate) reject(id);
    else prepare(id);
  },
  [DAVE.WELCOME]: (body) => {
    const id = (body[0] << 8) | body[1];
    if (session.ProcessWelcome(body.slice(2))) prepare(id);
    else reject(id);
  },
};

function inHeap(frame, capacity, run) {
  const pointer = dave._malloc(capacity);
  try {
    dave.HEAPU8.set(new Uint8Array(frame.data), pointer);
    const length = run(pointer, frame.data.byteLength, capacity);
    if (!length) return false;
    frame.data = dave.HEAPU8.slice(pointer, pointer + length).buffer;
    return true;
  } finally {
    dave._free(pointer);
  }
}

const mediaType = (kind) => (kind === "video" ? dave.MediaType.Video : dave.MediaType.Audio);

function encrypt(frame, kind) {
  const ssrc = frame.getMetadata().synchronizationSource ?? localSsrcs[kind];
  const type = mediaType(kind);
  encryptor.AssignSsrcToCodec(ssrc, kind === "video" ? dave.Codec.H264 : dave.Codec.Opus);
  return inHeap(frame, encryptor.GetMaxCiphertextByteSize(type, frame.data.byteLength), (...args) => encryptor.Encrypt(type, ssrc, ...args));
}

function decrypt(frame, kind) {
  const decryptor = users.get(owners.get(frame.getMetadata().synchronizationSource))?.decryptor;
  if (!decryptor) return false;
  const type = mediaType(kind);
  return inHeap(frame, decryptor.GetMaxPlaintextByteSize(type, frame.data.byteLength), (...args) => decryptor.Decrypt(type, ...args));
}

function transform({ direction, kind, readable, writable }) {
  const run = direction === "send" ? encrypt : decrypt;
  readable
    .pipeThrough(
      new TransformStream({
        transform(frame, controller) {
          if (!session) return;
          if (!frame.data.byteLength || run(frame, kind)) controller.enqueue(frame);
        },
      }),
    )
    .pipeTo(writable)
    .catch(() => {});
}

self.onrtctransform = ({ transformer }) => transform({ ...transformer.options, readable: transformer.readable, writable: transformer.writable });

const start = (async () => {
  importScripts(...files.filter((x) => x.endsWith(".js")).map((x) => load.p + x));
  dave = await load(module).DaveModuleFactory({});
})();

let queue = start;
self.onmessage = ({ data }) => {
  queue = queue
    .then(() => (data.op === undefined ? handlers[data.type](data.value) : gateway[data.op]?.(data.d)))
    .catch((error) => {
      console.error("[era voice] encryption failed", error);
      postMessage({ failed: true });
    });
};
