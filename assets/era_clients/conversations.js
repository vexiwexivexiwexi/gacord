(() => {
  const ERA = window.ERA;
  const API = `${location.origin}/api/v9`;
  const { channels } = ERA;
  const THREADS = new Set([10, 11, 12]);
  const FORUMS = new Set([15, 16]);
  const REPLY = 19;
  const THREAD_CREATED = 18;
  const THREAD_STARTER = 21;
  const REQUIRES_TAG = 1 << 4;
  const TITLE_LENGTH = 100;
  const EXCERPT_LENGTH = 140;
  const PAGE = 50;
  const NEAR_BOTTOM = 160;
  const MARK = "\u21b3 ";
  const STYLE = `
form:has(>.era-bar.shown){flex-wrap:wrap}
.era-reply{display:flex;align-items:center;gap:6px;max-width:100%;margin:0 0 3px;font-size:13px;line-height:18px;color:#87909c;overflow:hidden;white-space:nowrap;cursor:pointer}
.era-reply:before{content:"";flex:none;width:18px;height:7px;margin-top:6px;border:solid rgba(120,130,145,.6);border-width:2px 0 0 2px;border-top-left-radius:5px}
.era-reply img{flex:none;width:16px;height:16px;border-radius:50%}
.era-reply b{flex:none;font-weight:600}
.era-reply span{overflow:hidden;text-overflow:ellipsis}
.era-reply:hover b,.era-reply:hover span{text-decoration:underline}
[class*=messageCompact]>.era-reply,[class*=messageCompact]>div>.era-thread,.compact .message>.era-reply,.compact .message>div>.era-thread{margin-left:50px}
.era-reply.gone{cursor:default;font-style:italic}
.era-reply.gone span{text-decoration:none}
.era-thread{display:inline-flex;align-items:baseline;gap:8px;max-width:100%;margin:4px 0;padding:6px 10px;border:1px solid rgba(120,130,145,.3);border-radius:4px;background:rgba(120,130,145,.1);font-size:14px;line-height:18px;cursor:pointer}
.era-thread b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:#7289da}
.era-thread span{flex:none;font-size:12px;color:#87909c}
.era-thread:hover b{text-decoration:underline}
.era-bar{display:none;box-sizing:border-box;flex:0 0 100%;width:100%;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;padding:8px 12px;border-radius:5px;background:rgba(120,130,145,.14);font-size:13px;line-height:18px;color:#87909c}
.era-bar.shown{display:flex}
.era-bar span{flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.era-bar b{font-weight:600;color:#7289da}
.era-bar button{flex:none;padding:2px 8px;border:0;border-radius:3px;background:rgba(120,130,145,.25);color:inherit;font:inherit;cursor:pointer}
.era-bar button:hover{filter:brightness(1.2)}
.era-bar button[aria-pressed=true]{background:#7289da;color:#fff}
.era-ask{position:fixed;z-index:10000;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7)}
.era-ask form{box-sizing:border-box;width:400px;max-width:90%;margin:0;padding:20px;border-radius:5px;background:#36393f;color:#dcddde;font-size:14px}
.era-ask h2{margin:0 0 14px;font-size:17px;font-weight:600;color:#fff}
.era-ask input{box-sizing:border-box;width:100%;height:38px;padding:0 10px;border:1px solid rgba(0,0,0,.4);border-radius:3px;background:#2f3136;color:#fff;font:inherit;outline:0}
.era-ask div{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.era-ask button{height:34px;padding:0 16px;border:0;border-radius:3px;background:#7289da;color:#fff;font:inherit;cursor:pointer}
.era-ask button.quiet{background:transparent}
`;

  const replies = new Map();
  const links = new Map();
  const joined = new Set();
  const loaded = new Map();
  const chosenTags = new Map();
  const nonces = new Map();
  const bar = { element: null, channelId: null };
  const answering = { channelId: null, message: null, mention: true };
  const native = { replies: false, threads: false, errors: false };
  let client = { userId: () => null, show: () => {}, hide: () => {} };

  const typeOf = (id) => channels.get(id)?.type;
  const isThread = (id) => THREADS.has(typeOf(id));
  const isForum = (id) => FORUMS.has(typeOf(id));
  const plural = (count) => (count ? `${count} ${count === 1 ? "message" : "messages"}` : "No messages yet");
  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const request = async (method, path, body) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: ERA.token, ...(body ? { "content-type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
    const value = await response.json().catch(() => null);
    if (!response.ok) throw new Error(problem(value));
    return value;
  };
  const problem = (value) => {
    const find = (x) => (x && typeof x === "object" ? (x._errors?.[0]?.message ?? Object.values(x).map(find).find(Boolean)) : null);
    return find(value?.errors) ?? value?.message ?? "That didn't work. Try again.";
  };
  const attempt = async (action) => {
    try {
      await action();
    } catch (error) {
      alert(error.message);
    }
  };
  const excerpt = (value) => {
    const names = new Map((value.mentions ?? []).map((x) => [x.id, x.username]));
    const text = (value.content ?? "")
      .replace(/<@!?(\d+)>/g, (match, id) => `@${names.get(id) ?? "someone"}`)
      .replace(/<#(\d+)>/g, (match, id) => `#${channels.get(id)?.name ?? "channel"}`)
      .replace(/<@&\d+>/g, "@role")
      .replace(/<a?(:\w+:)\d+>/g, "$1")
      .replace(/\|\|[\s\S]+?\|\|/g, "[spoiler]")
      .replace(/\*\*|__|~~|`/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) return text.slice(0, EXCERPT_LENGTH);
    if (value.attachments?.length) return "Click to see attachment";
    if (value.sticker_items?.length) return `[sticker: ${value.sticker_items[0].name}]`;
    return "Click to see message";
  };
  const avatar = (author) =>
    author.avatar && author.avatar.length > 20 ? `${location.protocol}//${ERA.cdnHost}/avatars/${author.id}/${author.avatar}.png?size=32` : null;
  const linkTo = (thread, forum) => ({ id: thread.id, name: thread.name, count: thread.message_count ?? 0, forum, parent: thread.parent_id });

  const note = (value) => {
    if (native.threads) return value;
    if (value.type === THREAD_STARTER) {
      if (!value.referenced_message) return { ...value, type: 0, content: "The first message of this thread was deleted." };
      const { thread, ...first } = value.referenced_message;
      return { ...first, id: value.id, channel_id: value.channel_id, guild_id: value.guild_id };
    }
    if (value.type === THREAD_CREATED && value.message_reference) {
      links.set(value.id, { id: value.message_reference.channel_id, name: value.content });
      return { ...value, type: 0, content: "started a thread." };
    }
    if (!native.replies && value.type === REPLY && value.message_reference && value.referenced_message !== undefined) {
      const target = value.referenced_message;
      replies.set(value.id, {
        channelId: value.message_reference.channel_id ?? value.channel_id,
        id: value.message_reference.message_id,
        author: target?.author && { name: target.author.username, avatar: avatar(target.author) },
        text: target ? excerpt(target) : "Original message was deleted",
      });
    }
    if (!value.thread) return value;
    const { thread, ...rest } = value;
    links.set(value.id, linkTo(thread));
    return rest;
  };

  const asChannel = (value) => {
    if (native.threads || !THREADS.has(value?.type)) return value;
    const parent = channels.get(value.parent_id);
    return {
      ...value,
      type: 0,
      name: `${MARK}${value.name}`,
      topic: parent ? `Thread in #${parent.name}` : null,
      parent_id: parent?.parent_id ?? null,
      position: parent?.position ?? 0,
      nsfw: parent?.nsfw ?? false,
      permission_overwrites: parent?.permission_overwrites ?? [],
    };
  };
  const show = (thread) => {
    const known = channels.has(thread.id);
    channels.set(thread.id, { ...channels.get(thread.id), ...thread });
    client.show(channels.get(thread.id), known);
    draw();
  };
  const hide = (id) => {
    const thread = channels.get(id);
    if (!thread) return;
    if (location.pathname.split("/")[3] === id) ERA.goTo(thread.guild_id, thread.parent_id);
    channels.delete(id);
    client.hide(thread);
  };
  const openThread = (id) =>
    attempt(async () => {
      if (!channels.has(id)) {
        const thread = await request("GET", `/channels/${id}`);
        const member = await request("GET", `/channels/${id}/thread-members/@me`).catch(() => null);
        if (member) joined.add(id);
        show(thread);
      }
      ERA.goTo(channels.get(id).guild_id, id);
    });
  const post = (thread, message) => {
    const content = message?.content ?? "";
    links.set(thread.id, linkTo(thread, true));
    return { ...(message ?? { id: thread.id, type: 0, author: thread.owner?.user ?? { id: thread.owner_id, username: "Unknown", discriminator: "0000" }, timestamp: thread.thread_metadata?.create_timestamp }), content: content || (message?.attachments?.length || message?.embeds?.length ? "" : "The first message was deleted."), id: thread.id, channel_id: thread.parent_id, thread: undefined };
  };
  const newPost = (channelId, value, files) => {
    const lines = (value.content ?? "").trim().split("\n");
    const name = (lines[0].replace(/^[#>*_~`|\s]+|[*_~`|\s]+$/g, "") || files[0]?.name || "New post").slice(0, TITLE_LENGTH);
    const rest = lines.slice(1).join("\n").trim();
    nonces.set(channelId, value.nonce);
    return { name, applied_tags: [...(chosenTags.get(channelId) ?? [])], message: { content: rest || lines[0] || undefined, ...(value.attachments ? { attachments: value.attachments } : {}) } };
  };
  const outgoing = (channelId, value) => {
    if (answering.channelId !== channelId) return value;
    const { message, mention } = answering;
    stopReplying();
    return {
      ...value,
      message_reference: { channel_id: channelId, message_id: message.id },
      allowed_mentions: { parse: ["users", "roles", "everyone"], replied_user: mention },
    };
  };

  const stopReplying = () => {
    Object.assign(answering, { channelId: null, message: null, mention: true });
    draw();
  };
  const startReplying = (message) => {
    Object.assign(answering, { channelId: message.channel_id, message, mention: message.author.id !== client.userId() });
    draw();
    setTimeout(() => document.querySelector("form textarea,form [role=textbox]")?.focus(), 50);
  };
  const ask = (title, value, button) =>
    new Promise((resolve) => {
      const input = el("input", { value, maxLength: TITLE_LENGTH });
      const done = (answer) => {
        overlay.remove();
        resolve(answer);
      };
      const overlay = el(
        "div",
        { className: "era-ask", onmousedown: (event) => event.target === overlay && done(null), oncancel: () => done(null) },
        el(
          "form",
          { onsubmit: (event) => (event.preventDefault(), input.value.trim() && done(input.value.trim())) },
          el("h2", { textContent: title }),
          input,
          el("div", {}, el("button", { type: "button", className: "quiet", textContent: "Cancel", onclick: () => done(null) }), el("button", { textContent: button })),
        ),
      );
      document.body.append(overlay);
      input.focus();
      input.select();
    });
  const startThread = async (message) => {
    const name = await ask("Create Thread", excerpt(message).slice(0, 40), "Create Thread");
    if (!name) return;
    attempt(async () => {
      const thread = await request("POST", `/channels/${message.channel_id}/messages/${message.id}/threads`, { name });
      joined.add(thread.id);
      show(thread);
      ERA.goTo(thread.guild_id, thread.id);
    });
  };

  const fillBar = () => {
    const { channelId } = bar;
    const channel = channels.get(channelId);
    if (answering.channelId === channelId && answering.message)
      return [
        el("span", {}, "Replying to ", el("b", { textContent: answering.message.nick || answering.message.author.username })),
        el("button", { type: "button", textContent: `@ ${answering.mention ? "ON" : "OFF"}`, title: "Mention them in the reply", ariaPressed: String(answering.mention), onclick: () => ((answering.mention = !answering.mention), draw()) }),
        el("button", { type: "button", textContent: "Cancel", onclick: stopReplying }),
      ];
    if (THREADS.has(channel?.type) && !native.threads) {
      const parent = channels.get(channel.parent_id);
      const member = joined.has(channelId);
      return [
        el("span", {}, "Thread in ", el("b", { textContent: `#${parent?.name ?? "channel"}` })),
        parent && el("button", { type: "button", textContent: `Back to #${parent.name}`, onclick: () => ERA.goTo(channel.guild_id, parent.id) }),
        el("button", {
          type: "button",
          textContent: member ? "Leave Thread" : "Join Thread",
          onclick: () =>
            attempt(async () => {
              await request(member ? "DELETE" : "POST", `/channels/${channelId}/thread-members/@me`);
              if (!member) return joined.add(channelId), draw();
              joined.delete(channelId);
              hide(channelId);
            }),
        }),
      ];
    }
    if (FORUMS.has(channel?.type)) {
      const chosen = chosenTags.get(channelId) ?? new Set();
      const tags = channel.available_tags ?? [];
      const needsTag = channel.flags & REQUIRES_TAG && !chosen.size;
      return [
        el("span", { textContent: `Write here to start a new post. The first line is its title.${needsTag ? " Pick a tag first." : ""}` }),
        ...tags.map((tag) =>
          el("button", {
            type: "button",
            textContent: tag.name,
            ariaPressed: String(chosen.has(tag.id)),
            onclick: () => {
              if (!chosen.delete(tag.id)) chosen.add(tag.id);
              chosenTags.set(channelId, chosen);
              draw();
            },
          }),
        ),
      ];
    }
    return [];
  };
  const settle = () => {
    const row = [...document.querySelectorAll(".message-text,[class*=contentCozy],[class*=messageCompact]")].pop();
    let list = row?.parentElement;
    while (list && !(list.scrollHeight > list.clientHeight && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement;
    if (list && list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM) list.scrollTop = list.scrollHeight;
  };
  const draw = () => {
    if (!bar.element) return;
    const content = fillBar().filter(Boolean);
    bar.element.replaceChildren(...content);
    bar.element.classList.toggle("shown", content.length > 0);
    settle();
  };

  document.head.append(el("style", { textContent: STYLE }));
  for (const name of ["keydown", "keypress", "keyup"])
    window.addEventListener(
      name,
      (event) => {
        const dialog = event.target.closest?.(".era-ask");
        if (!dialog) return;
        event.stopImmediatePropagation();
        if (name === "keydown" && event.key === "Escape") dialog.dispatchEvent(new Event("cancel"));
      },
      true,
    );
  document.addEventListener("keydown", ({ key }) => key === "Escape" && answering.channelId && stopReplying());

  ERA.goTo = (guildId, channelId) =>
    ERA.router.makePath ? ERA.router.transitionTo("channel", { guildId: guildId || "@me", channelId }) : ERA.router.transitionTo(`/channels/${guildId || "@me"}/${channelId}`);
  ERA.canDelete = ({ message, canDelete }) => canDelete || message.author.id === client.userId() || message.state === "SEND_FAILED";
  ERA.jump = (channelId, messageId) => {
    if (location.pathname.split("/")[3] !== channelId) ERA.goTo(channels.get(channelId)?.guild_id, channelId);
    if (ERA.messageActions) ERA.messageActions.jumpToMessage(channelId, messageId, true);
    else document.getElementById(`era-${messageId}`)?.parentElement.scrollIntoView({ block: "center" });
  };
  ERA.above = (message) => {
    const h = ERA.createElement;
    const content = quoted(message);
    return ERA.messageActions || native.replies ? content : [h("span", { key: "era-place", id: `era-${message.id}`, hidden: true }), content];
  };
  const quoted = (message) => {
    const h = ERA.createElement;
    const link = links.get(message.id);
    const reply = replies.get(message.id);
    if (link?.forum && message.channel_id !== link.id) return h("div", { key: "era-above" }, chip(link));
    if (!reply) return null;
    return h(
      "div",
      { key: "era-above", className: reply.author ? "era-reply" : "era-reply gone", onClick: () => reply.author && ERA.jump(reply.channelId, reply.id) },
      reply.author?.avatar ? h("img", { key: "avatar", src: reply.author.avatar }) : null,
      reply.author ? h("b", { key: "name" }, `@${reply.author.name}`) : null,
      h("span", { key: "text" }, reply.text),
    );
  };
  const chip = (link) => {
    const h = ERA.createElement;
    return h(
      "div",
      { className: "era-thread", onClick: () => openThread(link.id) },
      h("b", { key: "name" }, link.name),
      h("span", { key: "count" }, link.count === undefined ? "Open thread \u203a" : `${plural(link.count)} \u203a`),
    );
  };
  ERA.below = (message) => {
    const link = links.get(message.id);
    if (!link || link.forum || message.channel_id === link.id) return null;
    return ERA.createElement("div", { key: "era-below" }, chip(link));
  };
  ERA.composer = (channel, type = "normal") =>
    type === "normal" &&
    ERA.createElement("div", {
      key: "era-bar",
      className: "era-bar",
      ref: (target) => {
        const element = target?.getDOMNode?.() ?? target;
        if (!element || (bar.element === element && bar.channelId === channel.id)) return;
        Object.assign(bar, { element, channelId: channel.id });
        draw();
      },
    });
  const canAnswer = (message) => !["SENDING", "SEND_FAILED"].includes(message.state) && !isForum(message.channel_id) && !(message.type > 0 && message.type < REPLY);
  const canStartThread = (message) => canAnswer(message) && [0, 5].includes(typeOf(message.channel_id)) && !links.has(message.id);
  ERA.hasActions = canAnswer;
  ERA.canStartThread = canStartThread;
  ERA.startThread = startThread;
  ERA.actions = ({ message, onClose }, button) => {
    const item = (label, action) =>
      button(label, () => {
        onClose?.();
        action(message);
      });
    return canAnswer(message) ? [item("Reply", startReplying), ...(canStartThread(message) ? [item("Create Thread", startThread)] : [])] : null;
  };

  ERA.conversations = {
    THREADS,
    FORUMS,
    note,
    asChannel,
    start: (value) => (client = value),
    supports: (value) => Object.assign(native, value),
    reset: () => {
      loaded.clear();
      stopReplying();
    },
    active: (values) => (values ?? []).filter((x) => channels.has(x.parent_id) && !x.thread_metadata?.archived && joined.add(x.id)),
    name: (value) => (typeof value?.name === "string" && value.name.startsWith(MARK) ? { ...value, name: value.name.slice(MARK.length) } : value),
    withoutThreads: (values) => values.filter((x) => !isThread(x.id)),
    nonce: (forum, author) => (author?.id === client.userId() ? { nonce: nonces.get(forum) } : {}),
    forumOf: (channelId, messageId) => (channelId === messageId && links.get(channelId)?.forum ? links.get(channelId).parent : null),
    posted: (value) => {
      if (isForum(value.parent_id)) links.set(value.id, linkTo(value, true));
    },
    renamed: (value) => {
      const link = links.get(value.id);
      if (link) links.set(value.id, { ...link, name: value.name, count: value.message_count ?? link.count });
    },
    created: (value) => {
      if (isForum(value.parent_id)) links.set(value.id, linkTo(value, true));
      if (value.member || value.owner_id === client.userId()) {
        joined.add(value.id);
        show(value);
      } else if (channels.has(value.id)) show(value);
    },
    updated: (value) => {
      const before = channels.get(value.id);
      const link = links.get(value.id);
      if (link) links.set(value.id, { ...link, name: value.name, count: value.message_count ?? link.count });
      if (!before) return;
      if (value.thread_metadata?.archived && !before.thread_metadata?.archived) hide(value.id);
      else show(value);
    },
    removed: ({ id, parent_id }) => {
      joined.delete(id);
      hide(id);
      return isForum(parent_id) ? [["MESSAGE_DELETE", { id, channel_id: parent_id }]] : [];
    },
    members: ({ id, removed_member_ids }) => {
      if (!removed_member_ids?.includes(client.userId())) return;
      joined.delete(id);
      hide(id);
    },
    parentChanged: (value) => [...channels.values()].filter((x) => x.parent_id === value.id && THREADS.has(x.type)).forEach(show),
    parentRemoved: ({ id }) => [...channels.values()].filter((x) => x.parent_id === id && THREADS.has(x.type)).forEach((x) => hide(x.id)),
    routes: (message) => {
      const messages = (value) => (Array.isArray(value) ? value.map((x) => message(x)) : message(value));
      return [
        [
          /^\/channels\/(\d+)\/messages$/,
          {
            path: (m, verb) => (isForum(m[1]) ? `/channels/${m[1]}/threads${verb === "GET" ? "/search" : ""}` : m[0]),
            query: (params, m, verb) => {
              if (!isForum(m[1]) || verb !== "GET") return undefined;
              const before = params.get("before");
              const seen = loaded.get(m[1]) ?? [];
              const offset = before ? seen.filter((id) => BigInt(id) >= BigInt(before)).length : 0;
              if (params.get("after")) return "?limit=1&offset=1000000000";
              return `?sort_by=creation_time&sort_order=desc&limit=${params.get("limit") ?? PAGE}&offset=${offset}`;
            },
            send: (body, m) => {
              const value = JSON.parse(body);
              return isForum(m[1]) ? newPost(m[1], value, []) : outgoing(m[1], value);
            },
            form: (body, m) => {
              if (!isForum(m[1]) && answering.channelId !== m[1]) return;
              const value = body.has("payload_json")
                ? JSON.parse(body.get("payload_json"))
                : { content: body.get("content") ?? "", nonce: body.get("nonce") ?? undefined, tts: body.get("tts") === "true" };
              for (const key of ["content", "nonce", "tts", "payload_json"]) body.delete(key);
              const files = [...body.values()].filter((x) => x instanceof File);
              body.append("payload_json", JSON.stringify(isForum(m[1]) ? newPost(m[1], value, files) : outgoing(m[1], value)));
            },
            receive: (value, m) => {
              if (!isForum(m[1])) {
                if (!Array.isArray(value)) setTimeout(settle, 50);
                return messages(value);
              }
              if (value.threads) {
                const first = new Map((value.first_messages ?? []).map((x) => [x.id, x]));
                loaded.set(m[1], [...new Set([...(loaded.get(m[1]) ?? []), ...value.threads.map((x) => x.id)])]);
                return value.threads.map((x) => message(post(x, first.get(x.id))));
              }
              loaded.set(m[1], [...new Set([value.id, ...(loaded.get(m[1]) ?? [])])]);
              chosenTags.delete(m[1]);
              draw();
              setTimeout(settle, 50);
              return { ...message(post(value, value.message)), nonce: nonces.get(m[1]) };
            },
            failed: (value, m) => {
              if (isForum(m[1])) setTimeout(() => alert(problem(value)));
              return native.errors ? value : ERA.formErrors(value);
            },
          },
        ],
        [/^\/channels\/(\d+)\/pins$/, { path: (m) => m[0], receive: (value, m) => (isForum(m[1]) ? [] : messages(value)), failed: () => [] }],
        [/^\/channels\/(\d+)\/messages\/(\d+)$/, { path: (m) => (isForum(m[1]) ? `/channels/${m[2]}/messages/${m[2]}` : m[0]), receive: (value, m) => (isForum(m[1]) ? { ...message(value), channel_id: m[1] } : message(value)) }],
        [/^\/channels\/(\d+)\/messages\/(\d+)(\/reactions\/.+)$/, { path: (m) => (isForum(m[1]) ? `/channels/${m[2]}/messages/${m[2]}${m[3]}` : m[0]), receive: (value) => (Array.isArray(value) ? value.map((x) => ERA.user(x)) : value) }],
      ];
    },
  };
})();
