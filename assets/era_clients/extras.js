(() => {
  const ERA = window.ERA;
  const API = `${location.origin}/api/v9`;
  const NAME = String(window.GLOBAL_ENV?.INSTANCE_NAME || "This instance");
  const MAX_ICON_BYTES = 1024 * 1024;
  const COINS = [
    { id: "btc", name: "Bitcoin", symbol: "BTC" },
    { id: "eth", name: "Ethereum", symbol: "ETH", dark: true },
    { id: "sol", name: "Solana", symbol: "SOL" },
    { id: "ltc", name: "Litecoin", symbol: "LTC" },
    { id: "doge", name: "Dogecoin", symbol: "DOGE" },
    { id: "xrp", name: "XRP", symbol: "XRP", dark: true },
    { id: "trx", name: "TRON", symbol: "TRX" },
    { id: "bnb", name: "BNB", symbol: "BNB" },
  ];
  const ORDER_STATUS = { pending: "Waiting for review", approved: "Approved", rejected: "Not approved" };
  const TRADE_STATUS = { pending: "Waiting for an answer", completed: "Done", declined: "Declined", cancelled: "Cancelled", expired: "No longer possible" };
  const HANDLE_SOURCE = { claim: "Claimed", purchase: "Bought", swap: "Swapped" };
  const LOOKUP_TEXT = {
    available: "Nobody owns this handle. It's free to claim.",
    yours: "You already own this handle.",
    taken: "Someone is using this as their username, so it can't be claimed.",
    reserved: "This handle is reserved.",
    too_short: "Handles this short can't be claimed, only bought from their owner.",
  };
  const STYLE = `
.era-page{--era-text:#4f545c;--era-strong:#2e3136;--era-soft:#87909c;--era-line:rgba(120,130,145,.3);--era-box:rgba(120,130,145,.1);box-sizing:border-box;width:100%;color:var(--era-text);font-size:14px;line-height:1.4;user-select:text}
.era-page.windowed{height:100%;overflow-y:auto;padding:28px 40px}
.theme-dark .era-page:not(.windowed){--era-text:#b9bbbe;--era-strong:#f6f6f7;--era-soft:#8e9297}
.era-page *{box-sizing:border-box}
.era-page h2{margin:0 0 20px;font-size:16px;font-weight:600;text-transform:uppercase;color:var(--era-strong)}
.era-page h3{margin:28px 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;color:var(--era-soft)}
.era-page p{margin:0 0 12px}
.era-page strong{font-weight:700;color:var(--era-strong)}
.era-page a{color:#0096cf}
.era-page .era-card{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:8px;padding:12px;border:1px solid var(--era-line);border-radius:5px;background:var(--era-box)}
.era-page .era-main{flex:1;min-width:150px;overflow-wrap:anywhere}
.era-page .era-title{font-weight:600;color:var(--era-strong)}
.era-page .era-sub{font-size:13px;color:var(--era-soft)}
.era-page .era-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.era-page .era-initial,.era-page .era-coin{flex:none;width:32px;height:32px;border-radius:50%}
.era-page .era-initial{display:flex;align-items:center;justify-content:center;background:#7289da;color:#fff;font-weight:700}
.era-page .era-coin.dark{padding:4px;background:#fff}
.era-page .era-button{height:32px;padding:0 14px;border:0;border-radius:3px;background:#7289da;color:#fff;font:500 13px/32px inherit;font-family:inherit;cursor:pointer}
.era-page .era-button:hover{filter:brightness(.93)}
.era-page .era-button.quiet{background:var(--era-line);color:var(--era-strong)}
.era-page .era-button.danger{background:#f04747}
.era-page .era-button:disabled{opacity:.5;cursor:not-allowed}
.era-page .era-pick{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border:1px solid var(--era-line);border-radius:5px;background:var(--era-box);cursor:pointer}
.era-page .era-pick:hover,.era-page .era-pick[aria-pressed=true]{border-color:#7289da}
.era-page .era-pick.text{width:auto;height:32px;padding:0 12px;color:var(--era-strong);font:inherit}
.era-page .era-input{display:block;width:100%;height:40px;margin:0 0 12px;padding:0 10px;border:1px solid var(--era-line);border-radius:3px;background:var(--era-box);color:var(--era-strong);font:inherit;outline:0}
.era-page .era-input:focus{border-color:#7289da}
.era-page .era-code{flex:1;min-width:180px;padding:9px 10px;border:1px solid var(--era-line);border-radius:3px;background:var(--era-box);color:var(--era-strong);font-family:Menlo,Consolas,monospace;font-size:13px;overflow-wrap:anywhere;user-select:all}
.era-page .era-error{color:#f04747}
.era-page .era-done{color:#43b581}
.era-page .era-preview{display:flex;align-items:center;justify-content:center;width:48px;height:48px;border:1px solid var(--era-line);border-radius:5px;background:var(--era-box)}
.era-page .era-preview img{max-width:32px;max-height:32px}
.era-page .era-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}
`;

  const account = { token: null, admin: false };

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
  };

  const request = async (method, path, body) => {
    const response = await fetch(API + path, {
      method,
      headers: { authorization: account.token ?? "", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(value?.message || "Something went wrong, try again."), { status: response.status });
    return value;
  };

  const coin = (id) => COINS.find((x) => x.id === id) ?? { id, name: id, symbol: String(id).toUpperCase() };
  const person = (user) => user?.global_name || (user?.username ? `@${user.username}` : "Someone");
  const price = (amount, currency, usd) => `${amount} ${coin(currency).symbol}${usd ? ` (about $${usd})` : ""}`;
  const handlePath = (name) => encodeURIComponent(name);

  const button = (label, onclick, kind = "") => el("button", { type: "button", className: `era-button ${kind}`, onclick }, label);
  const input = (props) => el("input", { type: "text", className: "era-input", autocomplete: "off", ...props });
  const coinImage = (id) => el("img", { className: `era-coin${coin(id).dark ? " dark" : ""}`, src: `/assets/crypto/${encodeURIComponent(id)}.svg`, alt: coin(id).name });
  const initial = (name) => el("div", { className: "era-initial" }, name[0]?.toUpperCase() ?? "@");
  const link = (href, label) => (/^https:\/\//.test(href ?? "") ? el("a", { href, target: "_blank", rel: "noreferrer noopener" }, label) : null);
  const card = (icon, title, sub, ...actions) =>
    el("div", { className: "era-card" }, icon, el("div", { className: "era-main" }, el("div", { className: "era-title" }, title), sub && el("div", { className: "era-sub" }, sub)), ...actions);
  const paymentNotice = (recipient) => el("p", { className: "era-sub" }, `${NAME} isn't affiliated with Discord. This payment goes to ${recipient}, not to Discord.`);

  const copyRow = (label, value) => {
    const copy = button(
      "Copy",
      async () => {
        await navigator.clipboard?.writeText(value);
        copy.textContent = navigator.clipboard ? "Copied" : "Select and copy";
        setTimeout(() => (copy.textContent = "Copy"), 1500);
      },
      "quiet",
    );
    return [el("h3", {}, label), el("div", { className: "era-row" }, el("div", { className: "era-code" }, value), copy)];
  };

  const page = (root) => {
    const show = (...content) => {
      root.replaceChildren(...content.flat().filter(Boolean));
      root.scrollTop = 0;
    };
    const status = el("p", { className: "era-error" });
    const act = async (action, done) => {
      if (root.dataset.busy) return;
      root.dataset.busy = "1";
      status.textContent = "";
      try {
        const value = await action();
        delete root.dataset.busy;
        await done?.(value);
      } catch (error) {
        delete root.dataset.busy;
        status.textContent = error.message;
        if (!status.isConnected) root.prepend(status);
        status.scrollIntoView({ block: "nearest" });
        return error;
      }
    };
    return { show, status, act };
  };

  const handlesPage = (root) => {
    const { show, status, act } = page(root);
    let overview;

    const home = async () => {
      overview = await request("GET", "/users/@me/handles");
      if (!overview.enabled) return show(el("h2", {}, "Handles"), el("p", {}, "Handles are turned off on this instance."));
      const market = await request("GET", "/handles?limit=50").catch(() => ({ listings: [] }));
      status.textContent = "";
      show(el("h2", {}, "Handles"), status, wallets(), offers(), mine(), finder(), forSale(market.listings));
    };
    const change = (method, path, body) => act(() => request(method, path, body), home);
    const step = (title, content, label, submit, kind) => {
      status.textContent = "";
      show(el("h2", {}, title), content, status, el("div", { className: "era-actions" }, label && button(label, submit, kind), button("Back", () => act(home), "quiet")));
    };
    const confirm = (title, text, label, method, path, body, kind) => step(title, el("p", {}, text), label, () => change(method, path, body), kind);

    const wallets = () => [
      el("h3", {}, "Your wallets"),
      el("p", {}, "Pick a coin and add your address to get paid when you sell a handle."),
      el(
        "div",
        { className: "era-row", style: "margin-bottom:12px" },
        COINS.map((x) => el("button", { type: "button", className: "era-pick", title: `${x.name} wallet`, "aria-label": `${x.name} wallet`, onclick: () => walletForm(x.id) }, coinImage(x.id))),
      ),
      overview.wallets.map((wallet) =>
        card(
          coinImage(wallet.currency),
          coin(wallet.currency).name,
          wallet.address,
          button("Change", () => walletForm(wallet.currency), "quiet"),
          button(
            "Remove",
            () =>
              confirm(
                `Remove your ${coin(wallet.currency).name} wallet?`,
                `Handles you're selling for ${coin(wallet.currency).symbol} come off the market.`,
                "Remove",
                "DELETE",
                `/users/@me/wallets/${wallet.currency}`,
                undefined,
                "danger",
              ),
            "quiet",
          ),
        ),
      ),
    ].flat();

    const walletForm = (id) => {
      const address = input({ value: overview.wallets.find((x) => x.currency === id)?.address ?? "", placeholder: `Your ${coin(id).symbol} address`, "aria-label": `${coin(id).name} address` });
      step(
        `${coin(id).name} wallet`,
        [el("p", {}, `Buyers send ${coin(id).symbol} to this address when they buy a handle from you. Double-check it: payments sent to a wrong address can't be recovered.`), address],
        "Save",
        () => change("PUT", `/users/@me/wallets/${id}`, { address: address.value.trim() }),
      );
    };

    const tradeText = (trade, incoming) => {
      const who = person(incoming ? trade.buyer : trade.seller);
      if (trade.kind === "swap") return incoming ? `${who} offers @${trade.offered_handle} for your @${trade.handle}` : `You offered @${trade.offered_handle} to ${who} for @${trade.handle}`;
      const cost = price(trade.amount, trade.currency, trade.usd);
      return incoming ? `${who} wants to buy @${trade.handle} for ${cost}` : `You're buying @${trade.handle} from ${who} for ${cost}`;
    };

    const offers = () => {
      const trades = [...overview.incoming.map((trade) => ({ trade, incoming: true })), ...overview.outgoing.map((trade) => ({ trade, incoming: false }))]
        .sort((a, b) => (b.trade.status === "pending") - (a.trade.status === "pending") || b.trade.created_at.localeCompare(a.trade.created_at))
        .slice(0, 20);
      if (!trades.length) return null;
      const answer = (trade, action) => change("POST", `/users/@me/handle-trades/${trade.id}`, { action });
      const accept = (trade) =>
        trade.kind === "swap"
          ? confirm(`Swap @${trade.handle} for @${trade.offered_handle}?`, "You'll get their handle and they'll get yours. This can't be undone.", "Swap", "POST", `/users/@me/handle-trades/${trade.id}`, {
              action: "accept",
            })
          : confirm(
              `Hand over @${trade.handle}?`,
              `Only accept once ${price(trade.amount, trade.currency)} is in your wallet. The handle moves to them straight away and this can't be undone.`,
              "Payment Received",
              "POST",
              `/users/@me/handle-trades/${trade.id}`,
              { action: "accept" },
            );
      return el(
        "div",
        {},
        el("h3", {}, "Offers"),
        trades.map(({ trade, incoming }) =>
          card(
            trade.kind === "swap" ? initial(trade.handle) : coinImage(trade.currency),
            tradeText(trade, incoming),
            el(
              "span",
              {},
              `${TRADE_STATUS[trade.status]} · ${new Date(trade.created_at).toLocaleString()} `,
              link(trade.tx_url, "View transaction") ?? (incoming && trade.status === "pending" ? link(trade.address_url, "Check your wallet") : null),
            ),
            ...(trade.status !== "pending"
              ? []
              : incoming
                ? [button(trade.kind === "swap" ? "Accept Swap" : "Payment Received", () => accept(trade)), button("Decline", () => answer(trade, "decline"), "quiet")]
                : [button("Cancel Offer", () => answer(trade, "cancel"), "quiet")]),
          ),
        ),
      );
    };

    const mine = () =>
      el(
        "div",
        {},
        el("h3", {}, "Your handles"),
        overview.handles.some((x) => x.active) &&
          el(
            "p",
            {},
            button(`Use ${overview.base_username ? `@${overview.base_username}` : "my original username"}`, () => change("PUT", "/users/@me/handles/active", { name: null }), "quiet"),
          ),
        overview.display_name &&
          el(
            "p",
            {},
            `People see your display name, "${overview.display_name}", instead of @${overview.username}. `,
            button(`Show @${overview.username} Instead`, () => change("PUT", "/users/@me/handles/active", { name: overview.username, clear_display_name: true }), "quiet"),
          ),
        !overview.handles.length && el("p", {}, "You don't own any handles yet. Claim a free one or buy one below."),
        overview.handles.map((handle) => {
          const path = `/users/@me/handles/${handlePath(handle.name)}`;
          return card(
            initial(handle.name),
            `@${handle.name}${handle.active ? " (in use)" : ""}`,
            handle.listing
              ? `For sale: ${price(handle.listing.price, handle.listing.currency, handle.listing.usd)}`
              : `${HANDLE_SOURCE[handle.source] ?? "Given"} ${new Date(handle.acquired_at).toLocaleDateString()}`,
            !handle.active && button("Use as Username", () => change("PUT", "/users/@me/handles/active", { name: handle.name })),
            button(handle.listing ? "Change Price" : "Sell", () => sellForm(handle), "quiet"),
            handle.listing && button("Stop Selling", () => change("DELETE", `${path}/listing`), "quiet"),
            button(
              "Release",
              () =>
                confirm(
                  `Release @${handle.name}?`,
                  handle.active ? "You'll go back to your original username, and anyone can claim this handle." : "Anyone can claim this handle afterwards.",
                  "Release",
                  "DELETE",
                  path,
                  undefined,
                  "danger",
                ),
              "quiet",
            ),
          );
        }),
      );

    const choices = (values, selected, draw, className, onpick) => {
      const row = el("div", { className: "era-row", style: "margin-bottom:16px" });
      for (const value of values) {
        const choice = el("button", { type: "button", className: `era-pick ${className}`, title: String(value), "aria-pressed": String(value === selected) }, draw(value));
        choice.onclick = () => {
          for (const other of row.children) other.setAttribute("aria-pressed", String(other === choice));
          onpick(value);
        };
        row.append(choice);
      }
      return row;
    };

    const sellForm = (handle) => {
      const ids = overview.wallets.map((x) => x.currency);
      if (!ids.length) return step(`Sell @${handle.name}`, el("p", {}, "Add a wallet first, from the coins at the top of the Handles page. Buyers pay straight into it."));
      let currency = handle.listing?.currency ?? ids[0];
      const amount = input({ value: handle.listing?.price ?? "", placeholder: "0.5", "aria-label": "Price" });
      const estimate = el("p", { className: "era-sub" });
      const label = el("h3", {});
      const update = () => {
        const usd = Number(amount.value) * (overview.rates?.[currency] ?? 0);
        label.textContent = `Price in ${coin(currency).symbol}`;
        estimate.textContent = usd > 0 ? `About $${usd.toFixed(2)} at today's price.` : "";
      };
      amount.oninput = update;
      update();
      step(
        `Sell @${handle.name}`,
        [
          el("h3", {}, "Get paid in"),
          choices(ids, currency, coinImage, "", (id) => {
            currency = id;
            update();
          }),
          label,
          amount,
          estimate,
          el("p", {}, "Buyers send the payment to your wallet and tell you. The handle only moves once you check the payment arrived and accept."),
        ],
        handle.listing ? "Update Listing" : "List for Sale",
        () => change("PUT", `/users/@me/handles/${handlePath(handle.name)}/listing`, { price: amount.value.trim(), currency }),
      );
    };

    const buyForm = async (name, listing, owner) => {
      const seller = await request("GET", `/handles/${handlePath(name)}/seller`);
      const tx = input({ placeholder: "Helps the seller find your payment faster", "aria-label": "Transaction ID" });
      const cost = seller.listing ?? listing;
      step(
        `Buy @${name}`,
        [
          el(
            "p",
            {},
            "Send exactly ",
            el("strong", {}, price(cost.price, cost.currency, cost.usd)),
            ` to ${owner}'s ${coin(cost.currency).name} wallet, then press I've Sent It. Payments go straight to the seller, so only buy from people you trust.`,
          ),
          paymentNotice(owner),
          ...copyRow(`Amount (${coin(cost.currency).symbol})`, String(cost.price)),
          ...copyRow(`${coin(cost.currency).name} address`, seller.address),
          el("h3", {}, "Transaction ID (optional)"),
          tx,
        ],
        "I've Sent It",
        () =>
          act(
            () => request("POST", `/handles/${handlePath(name)}/purchase`, { tx_hash: tx.value.trim() || null }),
            () => step(`Buy @${name}`, el("p", { className: "era-done" }, `Your offer is in. ${owner} checks the payment and hands @${name} over. You'll get a DM from the official account either way.`)),
          ),
      );
    };

    const swapForm = (name, owner) => {
      const own = overview.handles.map((x) => x.name);
      if (!own.length) return step(`Swap for @${name}`, el("p", {}, "You need a handle of your own to offer. Claim one first."));
      let offer = own[0];
      step(
        `Swap for @${name}`,
        [
          el("p", {}, `Pick which of your handles to give ${owner}. If they accept, you swap straight away.`),
          choices(
            own,
            offer,
            (value) => `@${value}`,
            "text",
            (value) => (offer = value),
          ),
        ],
        "Offer Swap",
        () => change("POST", `/handles/${handlePath(name)}/swap`, { offer }),
      );
    };

    const trade = (name, listing, owner) => [listing && button("Buy", () => act(() => buyForm(name, listing, owner))), button("Offer a Swap", () => swapForm(name, owner), "quiet")];

    const finder = () => {
      const left = Math.max(overview.limits.max_claimed - overview.limits.claimed, 0);
      const result = el("div");
      let timer;
      let latest = 0;
      const look = async (name, turn) => {
        const found = name && (await request("GET", `/handles/${handlePath(name)}`).catch((error) => ({ name, status: "invalid", reason: error.message })));
        if (turn !== latest) return;
        if (!found) return result.replaceChildren();
        const owner = found.owner ? person(found.owner) : "the owner";
        const cost = found.listing && price(found.listing.price, found.listing.currency, found.listing.usd);
        const text = cost
          ? `${found.status === "yours" ? "You're selling it" : `${owner} is selling it`} for ${cost}`
          : found.status === "owned"
            ? `${owner} owns this handle. It isn't for sale, but you can offer a swap.`
            : (LOOKUP_TEXT[found.status] ?? found.reason);
        const claim = button(left ? "Claim" : "No Free Claims Left", () => change("POST", "/users/@me/handles", { name }));
        claim.disabled = !left;
        result.replaceChildren(card(initial(found.name), `@${found.name}`, text, ...(found.status === "available" ? [claim] : found.status === "owned" ? trade(found.name, found.listing, owner) : [])));
      };
      return el(
        "div",
        {},
        el("h3", {}, "Claim or buy a handle"),
        el(
          "p",
          {},
          `You can claim ${left} more free handle${left === 1 ? "" : "s"} (${overview.limits.claimed} of ${overview.limits.max_claimed} used). Buying or swapping doesn't count.`,
        ),
        input({
          placeholder: "Search for a handle",
          "aria-label": "Search for a handle",
          oninput: (event) => {
            clearTimeout(timer);
            const name = event.target.value.trim().replace(/^@/, "").toLowerCase();
            const turn = ++latest;
            timer = setTimeout(() => look(name, turn), 300);
          },
        }),
        result,
      );
    };

    const forSale = (listings) => {
      const others = listings.filter((entry) => !overview.handles.some((x) => x.name === entry.name));
      return el(
        "div",
        {},
        el("h3", {}, "For sale"),
        !others.length && el("p", {}, "Nobody is selling a handle right now."),
        others.map(({ name, owner, listing }) =>
          card(coinImage(listing.currency), `@${name}`, `${price(listing.price, listing.currency, listing.usd)} · sold by ${person(owner)}`, ...trade(name, listing, person(owner))),
        ),
      );
    };

    act(home);
  };

  const readImage = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Couldn't read the image."));
      reader.readAsDataURL(file);
    });

  const badgePage = (root) => {
    const { show, status, act } = page(root);
    const draft = { mode: "custom", badge: null, description: "", signature: "", icon: null };

    const orderList = (orders) =>
      orders.length > 0 &&
      el(
        "div",
        {},
        el("h3", {}, "Your orders"),
        orders.map((order) => card(el("img", { src: `/badge-icons/${encodeURIComponent(order.icon)}.png`, alt: "", width: 22, height: 22 }), order.description, ORDER_STATUS[order.status])),
      );

    const home = async (message) => {
      const { store, orders } = await request("GET", "/users/@me/badge-orders");
      const title = el("h2", {}, "Buy a Badge");
      if (message)
        return show(title, el("p", { className: "era-done" }, message), el("div", { className: "era-actions" }, button("Buy Another", () => act(() => home()), "quiet")), orderList(orders));
      if (!store.enabled)
        return show(
          title,
          el("p", {}, store.amount_usd && !store.amount_sol ? "The SOL price couldn't be fetched right now. Try again in a minute." : "Custom badges aren't for sale right now."),
          orderList(orders),
        );
      const send = button("I've Paid", () =>
        act(
          () =>
            request("POST", "/users/@me/badge-orders", {
              ...(draft.mode === "existing" ? { badge_id: draft.badge } : { description: draft.description, icon_data: draft.icon }),
              tx_signature: draft.signature.trim(),
            }),
          () => {
            const existing = draft.mode === "existing";
            Object.assign(draft, { description: "", signature: "", icon: null, badge: null });
            return home(
              existing
                ? "Your payment was found and the badge is on your profile."
                : "Your payment was found and your order is in. Staff check the text and image, and you'll get a message from the official account when it's on your profile.",
            );
          },
        ),
      );
      const preview = el("div", { className: "era-preview" });
      const custom = el("div");
      const existing = el("div", { className: "era-row", role: "group", "aria-label": "Badges for sale" });
      const modes = [
        ["custom", "Make My Own"],
        ["existing", "Existing Badge"],
      ].map(([mode, label]) => el("button", { type: "button", className: "era-pick text", onclick: () => choose({ mode }), "data-mode": mode }, label));
      const picks = store.badges.map((badge) =>
        el(
          "button",
          { type: "button", className: "era-pick text", onclick: () => choose({ badge: badge.id }), "data-badge": badge.id },
          el("img", { src: `/badge-icons/${encodeURIComponent(badge.icon)}.png`, alt: "", width: 18, height: 18, style: "margin-right:8px" }),
          badge.description,
        ),
      );
      existing.append(...(picks.length ? picks : [el("p", {}, "No existing badges are for sale right now.")]));
      const choose = (change) => {
        Object.assign(draft, change);
        update();
      };
      const update = () => {
        send.disabled = !draft.signature.trim() || (draft.mode === "existing" ? !draft.badge : !draft.description.trim() || !draft.icon);
        custom.style.display = draft.mode === "existing" ? "none" : "";
        existing.style.display = draft.mode === "existing" ? "" : "none";
        for (const mode of modes) mode.setAttribute("aria-pressed", String(mode.dataset.mode === draft.mode));
        for (const pick of picks) pick.setAttribute("aria-pressed", String(pick.dataset.badge === draft.badge));
        preview.replaceChildren(...(draft.icon ? [el("img", { src: draft.icon, alt: "" })] : []));
      };
      const file = el("input", {
        type: "file",
        accept: "image/png,image/jpeg,image/gif,image/webp",
        style: "display:none",
        onchange: () =>
          act(async () => {
            const [chosen] = file.files;
            if (!chosen) return;
            if (!chosen.type.startsWith("image/")) throw new Error("Pick a PNG, JPG, GIF or WebP image.");
            if (chosen.size > MAX_ICON_BYTES) throw new Error("The image has to be under 1 MB.");
            draft.icon = await readImage(chosen);
            update();
          }),
      });
      const field = (key, props) =>
        input({
          value: draft[key],
          ...props,
          oninput: (event) => {
            draft[key] = event.target.value;
            update();
          },
        });
      update();
      status.textContent = "";
      show(
        title,
        el(
          "p",
          {},
          store.amount_usd && ["A badge costs ", el("strong", {}, `$${store.amount_usd}`), ". "],
          "Send exactly ",
          el("strong", {}, `${store.amount_sol} SOL`),
          `${store.sol_usd ? ` (1 SOL is about $${store.sol_usd})` : ""} to the address below. The last digits are only for you, so don't round it, and check that your wallet or exchange doesn't take its fee out of the amount. Then paste the transaction signature and press I've Paid.${store.pay_before ? ` Pay before ${new Date(store.pay_before).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : ""}`,
        ),
        paymentNotice("the people who run this instance"),
        ...copyRow("Amount (SOL)", String(store.amount_sol)),
        ...copyRow("Solana address", store.address),
        el("h3", {}, "Badge"),
        el("div", { className: "era-row", style: "margin-bottom:12px", role: "group", "aria-label": "Badge type" }, modes),
        existing,
        custom,
        el("h3", {}, "Transaction signature"),
        field("signature", { placeholder: "Your wallet shows this after you pay", "aria-label": "Transaction signature" }),
        status,
        el("div", { className: "era-actions" }, send),
        orderList(orders),
      );
      custom.append(
        el("h3", {}, "Badge text"),
        field("description", { placeholder: "Shown when someone hovers your badge", maxLength: 64, "aria-label": "Badge text" }),
        el("h3", {}, "Badge image"),
        el("div", { className: "era-row", style: "margin-bottom:8px" }, preview, button("Choose an Image", () => file.click(), "quiet"), file),
        el("p", { className: "era-sub" }, "A square image works best. It shows at 22px on profiles. Max 1 MB."),
      );
    };

    act(() => home());
  };

  const mount = (draw) => (mounted) => {
    const root = mounted?.getDOMNode?.() ?? mounted;
    if (!root || root.dataset.ready) return;
    root.dataset.ready = "1";
    root.addEventListener("keydown", (event) => event.key === "Enter" && event.target.tagName === "INPUT" && event.preventDefault());
    root.append("Loading...");
    draw(root);
  };
  const component = (draw) => {
    const ref = mount(draw);
    const render = () => ERA.createElement("div", { className: `era-page${Number(ERA.year) < 2017 ? " windowed" : ""}`, ref });
    if (Number(ERA.year) > 2015) return render;
    return class {
      render() {
        return render();
      }
    };
  };

  const openAdmin = () => window.open(`${location.protocol}//admin.${location.host.replace(/^(?:admin|www)\./, "")}/`, "_blank", "noopener");
  const yearPage = (root) => {
    const { show } = page(root);
    show(
      el("h2", {}, "Client Year"),
      el("p", {}, `Pick a year to use ${NAME} with that year's client. The page reloads when you switch.`),
      el(
        "div",
        { className: "era-row" },
        ERA.years.map((year) => {
          const option = button(year === ERA.current ? `${year} (current)` : year, () => year !== ERA.year && ERA.switchTo(year), year === ERA.year ? "" : "quiet");
          option.setAttribute("aria-pressed", String(year === ERA.year));
          return option;
        }),
      ),
    );
  };

  const GAME_STATUS = {
    off: "",
    searching: "Not connected. Start arRPC on this computer and this page connects by itself.",
    connected: "Connected. Games and apps you open on this computer show on your profile.",
  };
  const gamesPage = (root) => {
    const { show } = page(root);
    const draw = () => {
      const enabled = ERA.games.isEnabled();
      show(
        el("h2", {}, "Rich Presence"),
        el("p", {}, "Show the games and apps running on this computer on your profile."),
        ERA.games.builtIn
          ? el("p", {}, "The app finds them by itself. Nothing else has to run.")
          : el(
          "p",
          {},
          "A browser can't see your games, so a small free program called ",
          link("https://github.com/OpenAsar/arrpc#readme", "arRPC"),
          " has to run next to it. Install Node.js, run ",
          el("code", {}, "npx arrpc"),
          " and leave it open. If your browser asks to access apps on this device, allow it.",
        ),
        el("p", {}, button(enabled ? "Turn Off" : "Turn On", () => (ERA.games.setEnabled(!enabled), draw()), enabled ? "quiet" : "")),
        el("p", { className: "era-sub", role: "status" }, GAME_STATUS[ERA.games.status()]),
      );
    };
    ERA.games.onstatus = () => root.isConnected && draw();
    draw();
  };

  const NATIVE_QUIZ = ["2018", "2019", "2020", "2021", "2022", "2023", "2024"];
  let quizScript;
  const hypeSquadPage = async (root) => {
    quizScript ??= new Promise((resolve, reject) => document.head.append(el("script", { src: "/hypesquad/page.js", onload: resolve, onerror: reject })));
    try {
      await quizScript;
      await window.HYPESQUAD_PAGE.mount(root, { request, light: Number(ERA.year) < 2017 });
    } catch {
      quizScript = undefined;
      root.replaceChildren("The HypeSquad page couldn't be loaded. Reload and try again.");
    }
  };

  const PAGES = [
    { section: "HANDLES", label: "Handles", element: component(handlesPage) },
    { section: "CUSTOM_BADGE", label: "Custom Badge", element: component(badgePage) },
    { section: "RICH_PRESENCE", label: "Rich Presence", element: component(gamesPage) },
    ...(NATIVE_QUIZ.includes(ERA.year) ? [] : [{ section: "HYPESQUAD", label: "HypeSquad", element: component(hypeSquadPage) }]),
    ...(Number(ERA.year) > 2018 ? [{ section: "CLIENT_YEAR", label: "Client Year", element: component(yearPage) }] : []),
  ];
  const ADMIN = { section: "ADMIN_PANEL", label: "Admin Panel", onClick: openAdmin };

  ERA.tabs = () => (account.admin ? [...PAGES, ADMIN] : PAGES);
  ERA.page = (section) => PAGES.find((x) => x.section === section)?.element;
  ERA.selectTab = (select) => (section) => (section === ADMIN.section ? openAdmin() : select(section));

  ERA.signedIn = async (token) => {
    if (!token || token === account.token) return;
    Object.assign(account, { token, admin: false });
    const access = await request("GET", "/users/@me/admin-access").catch(() => null);
    if (account.token === token) account.admin = access?.admin === true;
  };

  document.head?.append(el("style", { textContent: STYLE }));
})();
