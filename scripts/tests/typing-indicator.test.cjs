const assert = require("node:assert/strict");
const { afterEach, test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

process.env.DATABASE ||= "sqlite::memory:";
const root = path.join(__dirname, "..", "..");
const dist = (file) => path.join(root, "dist", file);
const options = { skip: !fs.existsSync(dist("api/util/utility/typingIndicator.js")) && "build first" };

const restore = [];
afterEach(() => {
    for (const undo of restore.splice(0)) undo();
});

function withEmoji(emoji, member) {
    const { Emoji, Member } = require(dist("database/index.js"));
    for (const [model, value] of [
        [Emoji, emoji],
        [Member, member],
    ]) {
        const own = Object.getOwnPropertyDescriptor(model, "findOne");
        model.findOne = async () => value;
        restore.push(() => (own ? Object.defineProperty(model, "findOne", own) : delete model.findOne));
    }
    return require(dist("api/util/utility/typingIndicator.js")).parseTypingIndicatorStyle;
}

test("a style keeps its emoji, animation and verb", options, async () => {
    const parse = withEmoji({ id: "7", animated: true, available: true, guild_id: "1" }, { id: "5" });
    assert.deepEqual(
        await parse({ emojis: [{ unicode_emoji: "🐱" }, { custom_emoji_id: "7", animated: false }, { unicode_emoji: "🔥" }], animation: 3, typing_suggestion: 7 }, "5"),
        {
            emojis: [{ unicode_emoji: "🐱" }, { custom_emoji_id: "7", animated: true }, { unicode_emoji: "🔥" }],
            animation: 3,
            typing_suggestion: 7,
        },
    );
});

test("the default style is stored as null", options, async () => {
    const parse = withEmoji(null, null);
    assert.equal(await parse(null, "5"), null);
    assert.equal(await parse({ emojis: [], animation: 0, typing_suggestion: 0 }, "5"), null);
    assert.equal(await parse({}, "5"), null);
});

test("text and emoji from other servers are refused", options, async () => {
    const emoji = { id: "7", animated: false, available: true, guild_id: "1" };
    for (const bad of ["hello", "", "🐱🐱", "<b>"]) await assert.rejects(withEmoji(emoji, { id: "5" })({ emojis: [{ unicode_emoji: bad }] }, "5"), Object, JSON.stringify(bad));
    const custom = { emojis: [{ custom_emoji_id: "7" }] };
    await assert.rejects(withEmoji(emoji, null)(custom, "5"));
    await assert.rejects(withEmoji(null, { id: "5" })(custom, "5"));
    await assert.rejects(withEmoji({ ...emoji, available: false }, { id: "5" })(custom, "5"));
    await assert.rejects(withEmoji(emoji, { id: "5" })({ emojis: [{ custom_emoji_id: "7x" }] }, "5"));
});

test("the request schema takes what the client sends and caps the rest", options, () => {
    const { validateSchema } = require(dist("schemas/Validator.js"));
    const log = console.log;
    console.log = () => {};
    const check = (typing_indicator_style) => validateSchema("UserModifySchema", { typing_indicator_style });
    const cat = { unicode_emoji: "🐱" };
    try {
        for (const value of [null, { emojis: [], animation: 0, typing_suggestion: 12 }, { emojis: [cat, cat, { custom_emoji_id: "7" }], animation: 3, typing_suggestion: 0 }])
            assert.doesNotThrow(() => check(value), JSON.stringify(value));
        for (const value of [1, "wave", { animation: 4 }, { typing_suggestion: 13 }, { typing_suggestion: -1 }, { emojis: [cat, cat, cat, cat] }])
            assert.throws(() => check(value), JSON.stringify(value));
    } finally {
        console.log = log;
    }
});

test("only the owner's user object carries the style", options, () => {
    const { User } = require(dist("database/entities/index.js"));
    const style = { emojis: [], animation: 0, typing_suggestion: 1 };
    const user = Object.assign(new User(), { id: "1", username: "cat", discriminator: "0", public_flags: 0, typing_indicator_style: style });
    assert.deepEqual(user.toPrivateUser().typing_indicator_style, style);
    assert.equal("typing_indicator_style" in user.toPublicUser(), false);
});

test("the client switches are on for everyone", options, () => {
    const source = fs.readFileSync(path.join(root, "src/util/util/ApexExperiments.ts"), "utf8");
    for (const name of ["2026-12-custom-typing-indicator-desktop", "2026-11-cti-desktop-viewer", "2026-11-cti-new-presets"])
        assert.match(source, new RegExp(`"${name}": \\{ variant: 1 \\}`));
});

test("only a save of nothing but the style skips the profile limit", options, () => {
    const { isTypingIndicatorSave } = require(dist("api/middlewares/RateLimit.js"));
    assert.equal(isTypingIndicatorSave({ typing_indicator_style: null }), true);
    for (const body of [{ typing_indicator_style: null, password: "x" }, { username: "x" }, {}, null, undefined, "typing_indicator_style"])
        assert.equal(isTypingIndicatorSave(body), false, JSON.stringify(body));
});
