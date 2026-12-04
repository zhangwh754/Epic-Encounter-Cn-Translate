"use strict";

(() => {
  const get = id => document.getElementById(id);
  const url = new URL(location.href);
  const catalog = globalThis.EE_PATH_DATA ?? [];
  const groupsById = new Map(catalog.map(group => [group.id, group]));
  const families = ["Force", "Entropy", "Form", "Inertia", "Life", "Crossroads"];
  const familiesZh = ["力", "熵", "形", "惯", "命", "核心"];
  const chosen = new Set();
  const picker = get("target-groups");
  const coreTarget = get("core-target");
  const form = get("planner-form");
  const fullCore = get("full-core");
  const query = get("target-query");
  const calculate = get("calculate");
  const cancel = get("cancel");
  const status = get("planner-status");
  const language = get("language");
  let english = url.searchParams.get("lang") === "en";
  let active = null;
  let outcome = null;
  let feedback = null;

  const text = (zh, en) => english ? en : zh;
  const localized = group => text(group.zh, group.name);
  const familyName = name => text(familiesZh[families.indexOf(name)], name);
  const node = (tag, label, className) => {
    const element = document.createElement(tag);
    if (label) element.textContent = label;
    if (className) element.className = className;
    return element;
  };
  const translations = Array.from(document.querySelectorAll("[data-en], [data-en-label], [data-en-title], [data-en-placeholder]"), element => ({
    element, label: element.textContent, attributes: ["aria-label", "title", "placeholder"].map(key => [key, element.getAttribute(key)]),
  }));

  function localizePage() {
    document.documentElement.lang = text("zh-CN", "en");
    document.title = text("飞升寻路 · Epic Encounters", "Ascension paths · Epic Encounters");
    for (const { element, label, attributes } of translations) {
      if (element.dataset.en) element.textContent = text(label, element.dataset.en);
      for (const [key, original] of attributes) {
        const translated = element.getAttribute(`data-en-${key === "aria-label" ? "label" : key}`);
        if (translated) element.setAttribute(key, text(original, translated));
      }
    }
    document.querySelector("[data-reference]").href = referenceUrl().href;
    url.searchParams.set("lang", language.value);
    document.querySelector("nav [aria-current]").href = url.href;
  }

  function referenceUrl() {
    const destination = new URL("index.html", location.href);
    destination.searchParams.set("lang", language.value);
    const mode = url.searchParams.get("mode");
    if (["epip", "dp"].includes(mode)) destination.searchParams.set("mode", mode);
    if (mode === "dp" && url.searchParams.get("compare") === "1") destination.searchParams.set("compare", "1");
    return destination;
  }

  function detailLink(group) {
    const link = node("a", "", "detail-link");
    const destination = referenceUrl();
    destination.hash = group.id.slice(group.id.indexOf("_") + 1);
    link.href = destination.href;
    link.target = "_blank";
    link.rel = "noopener";
    link.title = text(`查看${localized(group)}图鉴（新标签页）`, `Open ${localized(group)} in the reference (new tab)`);
    link.setAttribute("aria-label", link.title);
    return link;
  }

  function targetOption(group, family) {
    const row = node("div", "", "target-option");
    row.dataset.search = [group.zh, group.name, group.id, family, familiesZh[families.indexOf(family)]].join(" ").toLowerCase();
    const label = node("label", "", "target-select");
    const checkbox = node("input");
    checkbox.type = "checkbox";
    checkbox.value = group.id;
    checkbox.checked = chosen.has(group.id);
    label.append(checkbox, node("span", localized(group), "target-name"));
    if (group.requirements.some(Boolean)) {
      const requirements = node("span", "", "target-requirements");
      for (const [index, amount] of group.requirements.entries()) {
        if (!amount) continue;
        const emblem = node("span", String(amount), `requirement ${families[index].toLowerCase()}`);
        emblem.title = text(`需要 ${amount} ${familyName(families[index])}`, `Requires ${amount} ${familyName(families[index])}`);
        emblem.setAttribute("aria-label", emblem.title);
        requirements.append(emblem);
      }
      label.append(requirements);
    }
    row.append(label, detailLink(group));
    return row;
  }

  function renderTargets() {
    const expanded = new Map(Array.from(picker.children, group => [group.dataset.family, group.open]));
    const fragment = document.createDocumentFragment();
    for (const family of families.slice(0, -1)) {
      const list = catalog.filter(group => group.id.startsWith(`${family}_`));
      if (!list.length) continue;
      const section = node("details", "", `target-family ${family.toLowerCase()}`);
      section.dataset.family = family;
      section.open = expanded.get(family) ?? true;
      section.append(node("summary", familyName(family)));
      for (const tier of [1, 2, 3]) {
        const choices = node("div", "", "target-options");
        choices.append(node("h3", text(`第 ${tier} 阶`, `Tier ${tier}`), "target-tier"));
        for (const group of list.filter(group => group.tier === tier)) choices.append(targetOption(group, family));
        section.append(choices);
      }
      fragment.append(section);
    }
    picker.replaceChildren(fragment);
    const core = groupsById.get("Crossroads");
    coreTarget.replaceChildren(...(core ? [targetOption(core, "Crossroads")] : []));
    filterTargets();
  }

  function filterTargets() {
    const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    function count(container) {
      let visible = 0;
      for (const row of container.querySelectorAll(".target-option")) {
        row.hidden = !terms.every(term => row.dataset.search.includes(term));
        if (!row.hidden) visible++;
      }
      container.hidden = !visible;
      return visible;
    }
    let matches = count(coreTarget);
    for (const section of picker.children) {
      let visible = 0;
      for (const tier of section.querySelectorAll(".target-options")) visible += count(tier);
      section.hidden = !visible;
      if (visible && terms.length) section.open = true;
      matches += visible;
    }
    get("no-target-matches").hidden = !catalog.length || matches > 0;
  }

  function renderSelection() {
    get("selection-count").textContent = text(`已选 ${chosen.size} 个`, `${chosen.size} selected`);
    const selection = get("selection");
    selection.hidden = !chosen.size;
    selection.textContent = [...chosen].map(id => localized(groupsById.get(id))).join(text("、", ", "));
    calculate.disabled = !chosen.size || Boolean(active);
  }

  function report(zh, en) {
    feedback = [zh, en];
    status.textContent = text(...feedback);
  }

  function stop() {
    if (active) {
      active.worker.terminate();
      URL.revokeObjectURL(active.url);
      active = null;
    }
    cancel.hidden = true;
    get("planner-result").removeAttribute("aria-busy");
    renderSelection();
  }

  function reset() {
    stop();
    outcome = null;
    get("planner-result").hidden = true;
    if (!catalog.length) report("无法加载寻路数据。", "The path data could not be loaded.");
    else if (!chosen.size) report("请选择至少一个目标星座。", "Select at least one target constellation.");
    else report("可以开始寻路。", "Ready to calculate.");
  }

  function displayNode(id, action) {
    const [, parent, child] = /^Node_(\d+)(?:\.(\d+))?$/.exec(id);
    return String(Number(parent) + 1) + (child === undefined || action === "refund" ? "" : `.${Number(child) + 1}`);
  }

  function routeSegments(path) {
    const segments = [];
    let corePoints = 0;
    for (const step of path) {
      const group = groupsById.get(step.cluster);
      const rewards = step.nodes.map(id => group.rewards.find(([key]) => key === id)?.[1]).filter(Boolean);
      const core = group.id === "Crossroads";
      let completion = 0;
      if (core) {
        const full = corePoints === group.nodes.length;
        corePoints += (step.action === "refund" ? -1 : 1) * step.nodes.length;
        completion = Number(corePoints === group.nodes.length) - Number(full);
      }
      const middle = group.tier === 2 && rewards.length > 0;
      const last = segments.at(-1);
      // Keep each mid-node reward at the exact point where it becomes available.
      if (step.action === "allocate" && last?.action === "allocate" && last.group === group && !last.middle) {
        last.nodes.push(...step.nodes);
        last.rewards.push(...rewards);
        last.used = step.used;
        last.middle = middle;
        last.completion += completion;
      } else {
        segments.push({ ...step, group, core, middle, completion, rewards, nodes: step.nodes.slice() });
      }
    }
    return segments;
  }

  function rewardLabels(vectors, direction) {
    return vectors.flatMap(vector => vector.flatMap((amount, index) =>
      amount ? [`${familyName(families[index])} ${direction}${amount}`] : [])).join(text("、", ", "));
  }

  function showResult({ result, ms }) {
    const wrapper = get("planner-result");
    wrapper.hidden = result.peak === null;
    if (result.peak === null) {
      report("找不到满足所选目标的路线。", "No legal path satisfies the selected targets.");
      return;
    }
    get("peak").textContent = result.peak;
    const sections = routeSegments(result.path);
    const track = get("route");
    const stops = document.createDocumentFragment();
    for (const { group, action, used, nodes, core, middle, completion, rewards } of sections) {
      const item = node("li", "", "route-stop");
      item.dataset.action = action;
      item.dataset.kind = core ? "core" : middle ? "mid" : chosen.has(group.id) ? "target" : "support";
      const heading = node("div", "", "route-heading");
      const prefix = action === "refund" ? text("退点 · ", "Refund · ") : action === "switch" ? text("换选项 · ", "Switch · ") : "";
      heading.append(node("strong", prefix + localized(group)), detailLink(group));
      const numbers = nodes.map(id => displayNode(id, action));
      let label = text(`节点 ${numbers[0]}`, `Node ${numbers[0]}`);
      if (nodes.length > 1) {
        if (action === "refund") label = text(`从节点 ${numbers[0]} 起退 ${nodes.length} 点`, `Refund ${nodes.length} from node ${numbers[0]}`);
        else if (middle) label = text(`投入 ${nodes.length} 点，到节点 ${numbers.at(-1)}`, `Spend ${nodes.length} points through node ${numbers.at(-1)}`);
        else label = text(`投入 ${nodes.length} 点`, `Spend ${nodes.length} points`);
      }
      const note = node("span", label, "route-node");
      note.title = nodes.join(", ");
      item.append(heading, note);
      if (core || middle) {
        const details = rewardLabels(rewards, action === "refund" ? "−" : "+");
        if (details) item.append(node("span", middle ? text(`中段奖励 · ${details}`, `Mid-node bonus · ${details}`) : details, "route-bonus"));
        if (completion) {
          const bonus = node("span", completion > 0 ? text("满核心奖励", "Full Crossroads bonus")
            : text("失去满核心奖励", "Lost full Crossroads bonus"), "route-bonus");
          bonus.title = rewardLabels([group.completion], completion > 0 ? "+" : "−");
          item.append(bonus);
        }
      }
      item.append(node("span", text(`已用 ${used} 点`, `${used} points used`), "route-used"));
      stops.append(item);
    }
    track.replaceChildren(stops);
    report(`${sections.length} 段，计算耗时 ${ms} 毫秒。`, `${sections.length} stages · ${ms} ms`);
  }

  const workerCode = `
    const { compile, solve, verifyRoute } = (${createAscensionPathEngine.toString()})();
    self.onmessage = ({ data: { catalog, goals, fullCore } }) => {
      try {
        const game = catalog.map(group => {
          const loaded = { ...group, linksRequired: new Map(group.linksRequired), rewards: new Map(group.rewards) };
          compile(loaded);
          return loaded;
        });
        const start = performance.now();
        const result = solve(game, goals, { fullCore });
        const ms = Math.round(performance.now() - start);
        if (result.peak !== null) verifyRoute(game, goals, result);
        self.postMessage({ result, ms });
      } catch (error) {
        self.postMessage({ error: error.message });
      }
    };`;

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!chosen.size || active) return;
    get("planner-result").hidden = true;
    outcome = null;
    const workerUrl = URL.createObjectURL(new Blob([workerCode], { type: "text/javascript" }));
    let worker;
    try {
      worker = new Worker(workerUrl);
    } catch {
      URL.revokeObjectURL(workerUrl);
      report("浏览器无法启动寻路计算。", "Your browser could not start the path solver.");
      return;
    }
    active = { worker, url: workerUrl };
    cancel.hidden = false;
    report("正在搜索合法路线…", "Searching for a legal path…");
    get("planner-result").setAttribute("aria-busy", "true");
    renderSelection();
    worker.onmessage = ({ data }) => {
      if (active?.worker !== worker) return;
      stop();
      if (data.error) report(`计算失败：${data.error}`, `Calculation failed: ${data.error}`);
      else showResult(outcome = data);
    };
    worker.onerror = () => {
      if (active?.worker !== worker) return;
      stop();
      report("寻路计算中断。", "The path calculation was interrupted.");
    };
    worker.postMessage({ catalog, goals: [...chosen], fullCore: fullCore.checked });
  });

  document.querySelector(".picker").addEventListener("change", ({ target }) => {
    if (!target.matches(".target-select input")) return;
    if (target.checked) chosen.add(target.value);
    else chosen.delete(target.value);
    reset();
  });
  query.addEventListener("input", filterTargets);
  fullCore.addEventListener("change", reset);
  cancel.addEventListener("click", () => {
    stop();
    report("已取消计算。", "Calculation cancelled.");
  });
  language.value = text("zh", "en");
  language.addEventListener("change", () => {
    english = language.value === "en";
    localizePage();
    if (location.protocol !== "file:") history.replaceState(null, "", url.href);
    renderTargets();
    renderSelection();
    if (outcome) showResult(outcome);
    else if (feedback) report(...feedback);
  });
  localizePage();
  renderTargets();
  reset();
})();
