(() => {
  const FILES = "/hypesquad/files";
  const HOUSES = [1, 2, 3];
  const RANDOM = 0;
  const ANSWERS = { A: 1, B: 2, C: 3, D: RANDOM };
  const QUESTIONS = 15;
  const ASKED = 5;
  const FLAG = { 1: 64, 2: 128, 3: 256 };
  const COLOURS = { 1: "#9c84ef", 2: "#f47b67", 3: "#45ddc0" };
  const NAME = String(window.GLOBAL_ENV?.INSTANCE_NAME || "this instance");
  const STYLE = `
.hs-page{--hs-strong:#2e3136;--hs-soft:#6a7480;--hs-line:rgba(120,130,145,.3);--hs-box:rgba(120,130,145,.1);--hs-back:#fff;color:var(--hs-soft);font-size:14px;line-height:1.45}
.theme-dark .hs-page,.theme-darker .hs-page,.theme-midnight .hs-page{--hs-strong:#f6f6f7;--hs-soft:#b5bac1;--hs-back:#313338}
.theme-dark .hs-page.hs-light{--hs-strong:#2e3136;--hs-soft:#6a7480;--hs-back:#fff}
.hs-page *{box-sizing:border-box}
.hs-page h2{margin:0 0 8px;font-size:20px;font-weight:600;color:var(--hs-strong);text-transform:none}
.hs-page h3{margin:28px 0 12px;font-size:12px;font-weight:700;text-transform:uppercase;color:var(--hs-soft)}
.hs-page p{margin:0 0 16px}
.hs-box{display:flex;align-items:center;justify-content:center;gap:20px;flex-wrap:wrap;padding:24px;border:1px solid var(--hs-line);border-radius:5px;background:var(--hs-box);color:var(--hs-strong)}
.hs-house{padding:24px;border-radius:5px;color:#fff}
.hs-house>div{display:flex;align-items:center;gap:20px}
.hs-house>div>div{flex:1}
.hs-house img{width:96px;height:96px;padding:18px;border-radius:50%;background:#fff}
.hs-house small{font-size:13px;opacity:.9}
.hs-house strong{display:block;margin:2px 0 8px;font-size:24px;font-weight:600;color:#fff}
.hs-house footer{margin-top:16px;padding-top:16px;border-top:1px solid rgba(255,255,255,.3)}
.hs-link{padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer}
.hs-perk{margin-bottom:12px}
.hs-perk b{display:block;color:var(--hs-strong)}
.hs-button{height:38px;padding:0 18px;border:0;border-radius:3px;background:#5865f2;color:#fff;font:500 14px inherit;font-family:inherit;cursor:pointer}
.hs-button:disabled{opacity:.5;cursor:not-allowed}
.hs-button.quiet{background:none;color:var(--hs-soft)}
.hs-error{color:#f04747}
.hs-quiz{width:min(490px,calc(100vw - 32px));margin:auto;padding:0;border:0;border-radius:6px;background:var(--hs-back);color:var(--hs-soft);overflow:hidden}
.hs-quiz::backdrop{background:rgba(0,0,0,.7)}
.hs-quiz header{padding:20px 20px 0;font-size:16px;font-weight:600;text-transform:uppercase;color:var(--hs-strong)}
.hs-quiz main{padding:20px;text-align:left}
.hs-quiz main>p{font-size:16px;color:var(--hs-strong)}
.hs-option{display:flex;gap:10px;align-items:center;width:100%;margin-top:8px;padding:12px;border:1px solid var(--hs-line);border-radius:4px;background:var(--hs-box);color:var(--hs-strong);font:inherit;text-align:left;cursor:pointer}
.hs-option::before{content:"";flex:none;width:16px;height:16px;border:2px solid var(--hs-soft);border-radius:50%}
.hs-option[aria-checked=true]{border-color:#5865f2}
.hs-option[aria-checked=true]::before{border:5px solid #5865f2}
.hs-result{text-align:center}
.hs-result img{display:block;width:120px;height:120px;margin:0 auto 20px;padding:20px;border-radius:50%}
.hs-quiz footer{display:flex;flex-direction:row-reverse;gap:8px;padding:16px 20px;background:var(--hs-box)}
`;

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.flat().filter(Boolean));
    return node;
  };

  let messages;
  const loadMessages = () => {
    messages ??= fetch(`${FILES}/text.json`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("The quiz isn't installed on this server yet."))))
      .catch((error) => {
        messages = undefined;
        throw error;
      });
    return messages;
  };

  const pickQuestions = () => {
    const picked = new Set();
    while (picked.size < ASKED) picked.add(Math.floor(Math.random() * QUESTIONS));
    return [...picked];
  };

  const chooseHouse = (responses) => {
    const totals = {};
    for (const house of responses) totals[house] = (totals[house] ?? 0) + 1;
    let chosen = RANDOM;
    let most = 0;
    for (const house of new Set(responses))
      if (totals[house] > most) {
        chosen = house;
        most = totals[house];
      }
    return chosen === RANDOM ? HOUSES[Math.floor(Math.random() * HOUSES.length)] : chosen;
  };

  const houseOf = (flags) => HOUSES.find((house) => (Number(flags) & FLAG[house]) !== 0) ?? null;

  const mount = async (root, { request, light = false }) => {
    if (!document.getElementById("hs-style")) document.head.append(el("style", { id: "hs-style", textContent: STYLE }));
    const page = el("div", { className: `hs-page${light ? " hs-light" : ""}` }, "Loading...");
    root.replaceChildren(page);
    let words;
    try {
      words = await loadMessages();
    } catch (error) {
      page.replaceChildren(el("p", {}, error.message));
      return;
    }
    const t = (key, values = {}) =>
      (words[`HYPESQUAD_${key}`] ?? "")
        .replaceAll("Discord", () => NAME)
        .replace(/\{(\w+)(?:, number)?\}/g, (_, name) => values[name] ?? "")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");

    const showQuiz = () => {
      const questions = pickQuestions();
      const responses = [];
      let step = 0;
      let joined = null;
      let failed = false;
      let busy = false;
      const dialog = el("dialog", { className: "hs-quiz" });
      const close = () => {
        dialog.close();
        dialog.remove();
        if (joined) draw(joined);
      };
      const submit = async () => {
        if (busy) return;
        busy = true;
        failed = false;
        render();
        const house = chooseHouse(responses);
        try {
          await request("POST", "/hypesquad/online", { house_id: house });
          joined = house;
        } catch {
          failed = true;
        }
        busy = false;
        render();
      };
      const button = (label, onclick, disabled = false, kind = "") => el("button", { type: "button", className: `hs-button ${kind}`, onclick, disabled }, label);
      const render = () => {
        let title = t("QUIZ_ONGOING_MODAL_TITLE", { currentQuestion: step + 1, questionCount: questions.length });
        let body;
        let action;
        if (failed) {
          title = t("QUIZ_ERROR_MODAL_TITLE");
          body = [el("p", {}, t("ERROR_HEADING")), "We couldn't add you to a house. Please try again."];
          action = button(t("QUIZ_RETRY"), submit, busy);
        } else if (joined) {
          title = t("QUIZ_COMPLETED_MODAL_TITLE");
          const house = t("QUIZ_TITLE", { house: t(`HOUSE_${joined}`) });
          body = el("div", { className: "hs-result" }, el("img", { src: `${FILES}/result-${joined}.svg`, alt: house, style: `background:${COLOURS[joined]}` }), el("h2", {}, house), t(`QUIZ_BODY_HOUSE_${joined}`));
          action = button(t("QUIZ_CLOSE"), close);
        } else {
          const last = step === questions.length - 1;
          const next = button(t(last ? "QUIZ_SHOW_MY_HOUSE" : "QUIZ_NEXT_QUESTION"), last ? submit : () => (step++, render()), busy || responses[step] === undefined);
          const options = Object.entries(ANSWERS).map(([letter, house]) => {
            const option = el("button", { type: "button", className: "hs-option", role: "radio", "aria-checked": "false" }, t(`QUESTION_${questions[step]}_RESPONSE_${letter}`));
            option.onclick = () => {
              responses[step] = house;
              for (const other of options) other.setAttribute("aria-checked", String(other === option));
              next.disabled = busy;
            };
            return option;
          });
          body = [el("p", {}, t(`QUESTION_${questions[step]}_PROMPT`)), t("QUIZ_SELECT_ANSWER"), el("div", { role: "radiogroup" }, options)];
          action = next;
        }
        dialog.replaceChildren(el("header", {}, title), el("main", {}, body), el("footer", {}, action, !joined && button(t("QUIZ_CANCEL"), close, busy, "quiet")));
      };
      dialog.addEventListener("keydown", (event) => event.stopPropagation());
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        if (!busy) close();
      });
      render();
      page.append(dialog);
      dialog.showModal();
    };

    const draw = (house) => {
      const status = el("p", { className: "hs-error" });
      const leave = async () => {
        status.textContent = "";
        try {
          await request("DELETE", "/hypesquad/online");
          draw(null);
        } catch {
          status.textContent = t("LEAVE_ERROR");
        }
      };
      const name = house && t("MEMBERSHIP_HEADING", { houseName: t(`HOUSE_${house}`) });
      page.replaceChildren(
        el("h2", {}, t(house ? "HEADING_EXISTING_MEMBER" : "HEADING")),
        el("p", {}, t("SUBHEADING")),
        house
          ? el(
              "div",
              { className: "hs-house", style: `background:${COLOURS[house]}` },
              el(
                "div",
                {},
                el("div", {}, el("small", {}, t("YOUR_HOUSE")), el("strong", {}, name), t(`DESCRIPTION_HOUSE_${house}`)),
                el("img", { src: `${FILES}/crest-${house}.svg`, alt: name }),
              ),
              el("footer", {}, `${t("SWITCH_HOUSES_PROMPT")} `, el("button", { type: "button", className: "hs-link", onclick: showQuiz }, t("SWITCH_HOUSES_ACTION"))),
            )
          : el("div", { className: "hs-box" }, t("READY_TO_REP"), el("button", { type: "button", className: "hs-button", onclick: showQuiz }, t("JOIN"))),
        el("h3", {}, t("PERKS_HEADING")),
        ...["PROFILE_BADGE", "SQUAD_CHALLENGES"].map((perk) => el("div", { className: "hs-perk" }, el("b", {}, t(`PERK_TITLE_${perk}`)), t(`PERK_DESCRIPTION_${perk}`))),
        house ? el("p", { style: "margin-top:24px" }, `${t("LEAVE_PROMPT")} `, el("button", { type: "button", className: "hs-link", onclick: leave }, t("LEAVE_ACTION"))) : "",
        status,
      );
    };

    try {
      draw(houseOf((await request("GET", "/users/@me")).public_flags));
    } catch {
      page.replaceChildren(el("p", { className: "hs-error" }, "Something went wrong. Close settings and try again."));
    }
  };

  window.HYPESQUAD_PAGE = { mount, chooseHouse, houseOf };
})();
