const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const start = require("./era-client-harness.cjs");
const claimed = require("../../client/eras/claimed.js");
const tags = require("../../client/eras/tags.js");

const apply = (rules, text) => rules.reduce((result, { match, replace }) => result.replace(match, replace), text);

for (const year of ["2016", "2018", "2019", "2021", "2023"]) {
    test(`the ${year} client shows made-up tags as #0001 and keeps real ones`, () => {
        const { ERA } = start(year);
        assert.equal(ERA.hasTag("0002"), false);
        assert.equal(ERA.hasTag("1234"), true);
        assert.equal(ERA.tag("0002"), "#0001");
        assert.equal(ERA.tag("0000"), "#0001");
        assert.equal(ERA.tag(null), "");
        assert.equal(ERA.tag("1234"), "#1234");
    });

    test(`the ${year} client sends friend requests by username`, () => {
        const send = (body) => {
            const { sent } = start(year).request("POST", `/v${year < 2020 ? 6 : 9}/users/@me/relationships`, body, null);
            return JSON.parse(JSON.stringify(sent.body));
        };
        assert.deepEqual(send({ username: "alice", discriminator: null }), { username: "alice", discriminator: null });
        assert.equal(send({ username: "alice", discriminator: 2 }).discriminator, null);
        assert.equal(send({ username: "alice", discriminator: 1234 }).discriminator, 1234);
    });
}

test("name tags beside a username go through the tag check", () => {
    const rules = tags(2022);
    assert.equal(apply(rules, 'null!=n?f("span",{className:null!=c?c:void 0},void 0,"#",n):null'), 'null!=n?f("span",{className:null!=c?c:void 0},void 0,window.ERA.tag(n)):null');
    assert.equal(apply(rules, 'null!=r&&null==m?(0,n.jsxs)("span",{children:["#",r]}):null'), 'null!=r&&null==m?(0,n.jsxs)("span",{children:[window.ERA.tag(r)]}):null');
    assert.equal(apply(rules, '"Enter a Username#0000"'), '"Enter a Username"');
    assert.equal(apply(rules, '{BLACK:"#000000"}'), '{BLACK:"#000000"}');
});

test("accounts without an email count as claimed", () => {
    const isClaimed = (text) => vm.runInNewContext(apply(claimed, text), { user: { email: null } });
    assert.equal(isClaimed("const x={};x.isClaimed=function(){return null!=this.email};x.isClaimed()"), true);
    assert.equal(isClaimed("new (class{isClaimed(){return null!=this.email||null!=this.phone}})().isClaimed()"), true);
    assert.equal(isClaimed("({claimed:null!=user.email}).claimed"), true);
    assert.equal(isClaimed('({isClaimed:null!=user.email&&""!==user.email}).isClaimed'), true);
    assert.equal(apply(claimed, "null!=e&&null==e.email?x.type=m.NoticeTypes.UNCLAIMED_ACCOUNT:0"), "!1?x.type=m.NoticeTypes.UNCLAIMED_ACCOUNT:0");
    assert.equal(apply(claimed, "null==e.email?a:b"), "null==e.email?a:b");
});
