"use strict";

const get = (id) => document.getElementById(id);
const content = get("content");
const search = get("query");
const current = new URL(location.href);
const requestedView = current.searchParams.get("view");
const view = ["artifacts", "skills"].includes(requestedView) ? requestedView : "ascensions";
const dataset = window.EE_DATA;
const requestedMode = current.searchParams.get("mode") ?? (current.searchParams.get("dp") === "1" ? "dp" : "ee");
const availableModes = new Set(["ee"]);
if (dataset?.epip) availableModes.add("epip");
if (dataset?.epip && dataset.dp) availableModes.add("dp");
const mode = availableModes.has(requestedMode) ? requestedMode : "ee";
const comparing = mode === "dp" && current.searchParams.get("compare") === "1";
const data = mode === "ee" ? dataset : { ...dataset, ...dataset[mode] };
const ruleset = get("ruleset");
const compareToggle = get("compare");
const language = get("language");
const requestedLanguage = current.searchParams.get("lang");
const chinese = requestedLanguage === "zh" || (requestedLanguage === null && Boolean(data?.keywordsZh));
const t = (en, zh) => chinese ? zh : en;
const localize = (record) => chinese && record.zh ? { ...record, ...record.zh } : record;
const labelsZh = {
  Force: "力", Entropy: "熵", Form: "形", Inertia: "惯", Life: "命", Crossroads: "核心",
  Warfare: "战场学派", Hydrosophist: "水占学派", Geomancer: "地卜学派", Necromancer: "死灵学派",
  Scoundrel: "刺杀学派", Huntsman: "神射学派", Pyrokinetic: "烈火学派", Summoning: "召唤学派",
  Aerotheurge: "大气学派", Polymorph: "变形学派", Source: "秘源", Other: "其他",
  Cone: "锥形", Jump: "跳跃", MultiStrike: "连击", Projectile: "投射物", ProjectileStrike: "投射打击",
  Quake: "震荡", Rain: "降雨", Rush: "冲锋", Shout: "呼喊", Storm: "风暴", Summon: "召唤",
  Target: "目标", Teleportation: "传送", Tornado: "龙卷风", Wall: "墙", Zone: "区域",
  "EE Core": "EE 核心系统", "EE Origins": "EE 起源",
};
const label = (name) => chinese ? labelsZh[name] ?? name : name;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const keywordNames = new Map(Object.keys(data?.keywords ?? {}).map((name) => [name.toLowerCase(), name]));
for (const [alias, name] of [["violent strike", "Violent Strikes"], ["withered", "Wither"]]) {
  if (data?.keywords[name]) keywordNames.set(alias, name);
}
function keywordPattern(words) {
  return words.sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
}

const englishPattern = keywordPattern([...keywordNames.keys()]);
const chineseKeywords = chinese ? Object.entries(data?.keywordsZh ?? {}) : [];
for (const [id, keyword] of chineseKeywords) keywordNames.set(keyword.name, id);
const chinesePattern = keywordPattern(chineseKeywords.map(([, keyword]) => keyword.name));
const patterns = [englishPattern && `\\b(?:${englishPattern})\\b`, chinesePattern].filter(Boolean);
const keywords = new RegExp(`(${patterns.join("|")})`, "gi");
const richTags = new Set(["b", "br", "em", "i", "p", "span", "strong", "u"]);

function addRichText(target, html, linkKeywords = true) {
  const template = document.createElement("template");
  template.innerHTML = html;

  function append(source, parent) {
    if (source.nodeType === Node.TEXT_NODE) {
      const fragments = linkKeywords && keywordNames.size ? source.data.split(keywords) : [source.data];
      for (const [index, part] of fragments.entries()) {
        const name = index % 2 && keywordNames.get(part.toLowerCase());
        if (name) {
          const button = element("button", part, "keyword");
          button.type = "button";
          button.dataset.keyword = name;
          parent.append(button);
        } else {
          parent.append(part);
        }
      }
      return;
    }
    const tag = source.localName;
    if (tag === "font" || richTags.has(tag)) {
      const node = element(tag === "font" ? "span" : tag);
      const color = source.getAttribute("color");
      if (color && /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
        node.style.color = `#${color.replace(/^#/, "")}`;
      }
      parent.append(node);
      for (const child of source.childNodes) append(child, node);
    }
  }

  for (const child of template.content.childNodes) append(child, target);
  return target;
}

function effectText(node) {
  return node.textContent.replace(/\s+/g, " ").trim();
}

function sameSourceEffect(value, original) {
  if (value === original) return true;
  const template = document.createElement("template");
  template.innerHTML = value ?? "";
  const text = effectText(template.content);
  template.innerHTML = original ?? "";
  return text === effectText(template.content);
}

function addEffect(target, value, original, source, linkKeywords = true) {
  const [english, originalEnglish] = source;
  const currentText = value || english || "";
  if (!comparing || sameSourceEffect(english, originalEnglish)) return addRichText(target, currentText, linkKeywords);

  const before = addRichText(element("div", "", "comparison-side"), original || originalEnglish || "", linkKeywords);
  const after = addRichText(element("div", "", "comparison-side"), currentText, linkKeywords);
  const empty = t("No effect", "无此效果");
  if (!effectText(before)) before.textContent = empty;
  if (!effectText(after)) after.textContent = empty;
  before.prepend(element("span", t("Base EE", "原 EE"), "comparison-label"));
  after.prepend(element("span", "DP", "comparison-label"));
  const arrow = element("span", "→", "comparison-arrow");
  arrow.setAttribute("aria-hidden", "true");
  target.classList.add("effect-comparison");
  target.append(before, arrow, after);
  return target;
}

function crossroadsReference(derpy = false) {
  const core = window.EE_PATH_DATA?.find(group => group.id === "Crossroads");
  if (!core) return null;
  const types = ["Force", "Entropy", "Form", "Inertia", "Life"];
  const reward = (amounts, zh) => amounts.flatMap((amount, index) => {
    const type = types[index];
    return amount ? [`${zh ? labelsZh[type] : type} +${amount}`] : [];
  }).join(zh ? "、" : ", ");
  const rewards = new Map(core.rewards);
  const copy = zh => {
    const effect = derpy
      ? zh ? "六项基础属性各 +1，秘源再生的最大持续时间 +1 回合。消耗秘源注能时返还 1 行动点。"
        : "+1 to all six base attributes, +1 turn to maximum Source Generation duration, and regain 1 AP when spending Source Infusion."
      : zh ? "解锁原养化。" : "Unlocks Prototrophize.";
    return {
      name: zh ? core.zh : core.name,
      description: zh ? "五个基础具象节点可独立分配。" : "The five base embodiment nodes can be allocated independently.",
      rewards: `${zh ? "完成奖励：" : "Completion: "}${reward(core.completion, zh)}${zh ? "。" : ". "}${effect}`,
      nodes: core.nodes.map((node, i) => ({ id: String(i + 1), implicit: reward(rewards.get(node.id), zh), choices: [] })),
    };
  };
  return { id: core.id, aspect: core.id, ...copy(false), zh: copy(true) };
}

function createCluster(cluster, original) {
  const { name, description, rewards: rewardText, nodes } = localize(cluster);
  const base = original && localize(original);
  const panel = element("article", "", "cluster");
  panel.id = cluster.id;
  const title = element("h3", name);
  if (cluster.tier) title.append(element("span", t(`Tier ${cluster.tier}`, `第 ${cluster.tier} 阶`), "tier"));
  const flavor = addRichText(element("p", "", "flavor"), description);
  const rewards = addEffect(element("div", "", "rewards"), rewardText, base?.rewards,
    [cluster.rewards, original?.rewards]);
  panel.append(title, flavor, rewards);

  const table = element("table", "", "node-table");
  table.setAttribute("aria-label", t(`${name} nodes`, `${name}节点`));
  const header = table.createTHead().insertRow();
  for (const heading of [t("Node", "节点"), t("Epic Encounters", "效果")]) {
    const column = element("th", heading);
    column.scope = "col";
    header.append(column);
  }
  const entries = [];
  const body = table.createTBody();
  const originalNodes = new Map(base?.nodes.map((node) => [node.id, node]));
  const englishNodes = new Map(cluster.nodes.map((node) => [node.id, node]));
  const originalEnglishNodes = new Map(original?.nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    const originalNode = originalNodes.get(node.id);
    const english = englishNodes.get(node.id);
    const originalEnglish = originalEnglishNodes.get(node.id);
    const row = body.insertRow();
    const number = element("th", node.id);
    number.scope = "row";
    row.append(number);
    const effects = row.insertCell();
    if (node.implicit || originalNode?.implicit || english?.implicit || originalEnglish?.implicit) {
      const effect = addEffect(element("div", "", "effect implicit"), node.implicit, originalNode?.implicit,
        [english?.implicit, originalEnglish?.implicit]);
      effects.append(effect);
      entries.push(effect);
    }
    const originalChoices = new Map(originalNode?.choices.map((choice) => [choice.id, choice.description]));
    const englishChoices = new Map(english?.choices.map((choice) => [choice.id, choice.description]));
    const originalEnglishChoices = new Map(originalEnglish?.choices.map((choice) => [choice.id, choice.description]));
    for (const choice of node.choices) {
      const effect = addEffect(element("div", "", "effect"), choice.description, originalChoices.get(choice.id),
        [englishChoices.get(choice.id), originalEnglishChoices.get(choice.id)]);
      effects.append(effect);
      entries.push(effect);
    }
  }
  panel.append(table);
  return { panel, table, title: [cluster.name, cluster.zh?.name].join(" "), entries: [flavor, rewards, ...entries] };
}

function createArtifact(item, original) {
  const { name, description: effect } = localize(item);
  const panel = element("article", "", "artifact");
  panel.append(element("h2", name));
  if (item.icon) {
    const image = element("img");
    image.src = `icons/${item.icon}.png`;
    image.alt = "";
    image.width = image.height = 64;
    image.loading = "lazy";
    panel.append(image);
  }
  const description = addEffect(element("div", "", "artifact-description"), effect,
    original && localize(original).description, [item.description, original?.description]);
  panel.append(description);
  return { panel, title: [item.name, item.zh?.name].join(" "), entries: [description] };
}

function createSkill(skill, bindDetails, original) {
  const text = localize(skill);
  const base = original && localize(original);
  const panel = element("button", "", "skill-tile");
  panel.type = "button";
  const name = addRichText(element("span", "", "skill-name"), text.name, false);
  const symbol = element("span", "", skill.icon ? "skill-symbol" : "skill-symbol fallback-icon");
  symbol.setAttribute("aria-hidden", "true");
  const icon = skill.icon || data.schoolIcons?.[skill.school];
  if (icon) {
    const image = element("img");
    image.src = `icons/${icon}.png`;
    image.alt = "";
    image.width = image.height = 48;
    image.loading = "lazy";
    symbol.append(image);
  } else {
    symbol.textContent = label(skill.school).slice(0, 1);
  }
  panel.append(symbol, name);

  const details = element("div");
  const title = element("h3", name.textContent);
  title.id = "skill-detail-title";
  const subtitle = [skill.school, skill.kind, skill.source].filter(Boolean);
  const metadata = element("p", subtitle.map(label).join(" · "), "skill-meta");
  const description = addEffect(element("div", "", "skill-description"), text.description, base?.description,
    [skill.description, original?.description]);
  const statsText = addEffect(element("div", "", "skill-meta"), text.statsText, base?.statsText,
    [skill.statsText, original?.statsText]);
  const stats = element("dl", "", "skill-stats");
  for (const [heading, field] of [[t("AP", "行动点"), "ap"], [label("Source"), "sp"],
    [t("Cooldown", "冷却"), "cooldown"], [t("Memory", "记忆"), "memory"]]) {
    const value = skill[field];
    if (!/^\d+$/.test(value)) continue;
    const previous = original?.[field];
    const changed = /^\d+$/.test(previous) && previous !== value;
    const amount = element("dd", changed ? `${previous} → ${value}` : value);
    if (changed) amount.setAttribute("aria-label", t(`Base EE ${previous}, DP ${value}`, `原 EE ${previous}，DP ${value}`));
    const item = element("div");
    item.append(element("dt", heading), amount);
    stats.append(item);
  }
  const skillId = element("code", skill.id, "skill-id");
  details.append(title, metadata, stats, description, statsText, skillId);
  bindDetails(panel, details);
  const aliases = [title.textContent, skill.name, skill.zh?.name, skill.id, ...subtitle, ...subtitle.map(label)];
  return { panel, title: aliases.join(" "), entries: [description, statsText], school: skill.school };
}

function skillDetailsController() {
  const details = get("skill-details");
  let active = null;
  let pinned = false;
  let hideTimer;

  function hide() {
    clearTimeout(hideTimer);
    active?.setAttribute("aria-expanded", "false");
    active = null;
    pinned = false;
    details.hidden = true;
  }

  function place() {
    if (!active) return;
    const tile = active.getBoundingClientRect();
    const { width, height } = details.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    if (tile.bottom <= 0 || tile.top >= innerHeight) {
      hide();
      return;
    }
    const top = tile.bottom + 6 + height <= innerHeight - 8 ? tile.bottom + 6 : tile.top - height - 6;
    details.style.left = `${Math.max(8, Math.min(tile.left, viewportWidth - width - 8))}px`;
    details.style.top = `${Math.max(8, top)}px`;
  }

  function show(button, body) {
    clearTimeout(hideTimer);
    if (active !== button) {
      hide();
      active = button;
      active.setAttribute("aria-expanded", "true");
      details.replaceChildren(body);
      details.hidden = false;
    }
    place();
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!pinned && !active?.matches(":hover, :focus-visible") && !details.matches(":hover, :focus-within")) hide();
    }, 180);
  }

  details.addEventListener("pointerenter", () => clearTimeout(hideTimer));
  details.addEventListener("pointerleave", scheduleHide);
  details.addEventListener("focusout", scheduleHide);
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, { passive: true });
  document.addEventListener("pointerdown", (event) => {
    if (active && !active.contains(event.target) && !details.contains(event.target)) hide();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !active || get("keyword-dialog").open) return;
    if (details.contains(document.activeElement)) active.focus({ preventScroll: true });
    hide();
  });

  function bind(button, body) {
    button.setAttribute("aria-controls", details.id);
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") show(button, body);
    });
    button.addEventListener("pointerleave", scheduleHide);
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) show(button, body);
    });
    button.addEventListener("blur", scheduleHide);
    button.addEventListener("click", (event) => {
      if (active === button && pinned) {
        hide();
        return;
      }
      show(button, body);
      pinned = active === button;
      if (pinned && event.detail === 0) details.focus({ preventScroll: true });
    });
  }

  return { bind, hide };
}

function initialize() {
  ruleset.hidden = availableModes.size === 1;
  for (const option of ruleset.options) option.hidden = option.disabled = !availableModes.has(option.value);
  ruleset.value = mode;
  get("compare-control").hidden = mode !== "dp";
  compareToggle.checked = comparing;
  language.value = t("en", "zh");
  if (chinese) {
    document.documentElement.lang = "zh-CN";
    document.title = "Epic Encounters 飞升、神器与技能查询";
    for (const node of document.querySelectorAll("[data-zh]")) node.textContent = node.dataset.zh;
    for (const node of document.querySelectorAll("[data-zh-label]")) node.setAttribute("aria-label", node.dataset.zhLabel);
    for (const node of document.querySelectorAll("[data-zh-placeholder]")) node.placeholder = node.dataset.zhPlaceholder;
  }
  const school = get("school");
  const clusterSearch = get("cluster-query");
  search.value = current.searchParams.get("query") ?? "";
  clusterSearch.value = current.searchParams.get("cluster") ?? "";

  function pageUrl() {
    const url = new URL(location.href);
    url.searchParams.delete("dp");
    const params = { lang: language.value, mode: ruleset.value === "ee" ? "" : ruleset.value,
      compare: ruleset.value === "dp" && compareToggle.checked ? "1" : "",
      query: search.value.trim(),
      school: view === "skills" ? school.value : "",
      cluster: view === "ascensions" ? clusterSearch.value.trim() : "" };
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    return url;
  }

  const planner = new URL("ascension-path.html", location.href);
  planner.searchParams.set("lang", language.value);
  if (mode !== "ee") planner.searchParams.set("mode", mode);
  if (comparing) planner.searchParams.set("compare", "1");
  get("planner-link").href = planner.href;

  language.addEventListener("change", () => { location.href = pageUrl().href; });
  ruleset.addEventListener("change", () => { location.href = pageUrl().href; });
  compareToggle.addEventListener("change", () => { location.href = pageUrl().href; });
  if (!data) {
    content.append(element("p", t("Double-click scripts/build-site.cmd to generate the local data.",
      "双击 scripts/build-site.cmd 生成本地数据。")));
    return;
  }
  const coreVersion = t(`Core Systems ${data.version}`, `核心系统 ${data.version}`);
  const versions = [coreVersion];
  if (mode !== "ee") versions.push(`Epip ${dataset.epip.epipVersion}`);
  if (mode === "dp") versions.push(`DP ${data.dpVersion}`);
  get("version").textContent = versions.join(" · ");
  const pages = { ascensions: get("ascensions-link"), artifacts: get("artifacts-link"), skills: get("skills-link") };
  pages[view].setAttribute("aria-current", "page");
  const skillDetails = view === "skills" ? skillDetailsController() : null;
  get("search-form").addEventListener("submit", (event) => event.preventDefault());

  const records = [];
  const sections = new Map();
  const skillSections = new Map();
  const shortcuts = [];
  const originals = new Map(comparing ? (dataset[view] ?? []).map((record) => [record.id, record]) : []);
  if (view !== "ascensions") {
    const isSkills = view === "skills";
    get("layout").classList.add(isSkills ? "skills-layout" : "list-layout");
    const items = isSkills ? data.skills ?? [] : data.artifacts;
    if (isSkills) {
      get("skill-filters").hidden = false;
      get("skill-credit").hidden = false;
      const schoolOrder = ["Warfare", "Hydrosophist", "Geomancer", "Necromancer", "Scoundrel", "Huntsman",
        "Pyrokinetic", "Summoning", "Aerotheurge", "Polymorph", "Source", "Other"];
      const available = new Set(items.map((skill) => skill.school));
      for (const name of new Set([...schoolOrder, ...available])) {
        if (!available.has(name)) continue;
        school.append(new Option(label(name), name));
        const section = element("section", "", "skill-school");
        const grid = element("div", "", "skill-grid");
        section.append(element("h2", label(name)), grid);
        content.append(section);
        skillSections.set(name, { section, grid });
      }
      const selectedSchool = current.searchParams.get("school");
      if (available.has(selectedSchool)) school.value = selectedSchool;
    }
    for (const item of items) {
      const original = originals.get(item.id);
      const record = isSkills ? createSkill(item, skillDetails.bind, original) : createArtifact(item, original);
      records.push(record);
      const container = isSkills ? skillSections.get(item.school).grid : content;
      container.append(record.panel);
    }
  } else {
    get("sidebar").hidden = false;
    const core = crossroadsReference(mode === "dp");
    if (core && comparing) originals.set(core.id, crossroadsReference());
    for (const cluster of core ? [core, ...data.ascensions] : data.ascensions) {
      if (!sections.has(cluster.aspect)) {
        const section = element("section", "", `aspect ${cluster.aspect.toLowerCase()}`);
        section.append(element("h2", label(cluster.aspect)));
        content.append(section);
        const index = element("div", "", `cluster-index ${cluster.aspect.toLowerCase()}`);
        index.append(element("h3", label(cluster.aspect)));
        get("clusters").append(index);
        sections.set(cluster.aspect, { section, index });
      }
      const { section, index } = sections.get(cluster.aspect);
      const record = createCluster(cluster, originals.get(cluster.id));
      records.push(record);
      section.append(record.panel);
      const link = element("a", localize(cluster).name);
      link.href = `#${cluster.id}`;
      index.append(link);
      shortcuts.push({ link, text: record.title.toLowerCase() });
    }
  }

  for (const record of records) {
    record.title = record.title.toLowerCase();
    record.entries = record.entries.map((entry) => ({
      entry, text: entry.textContent.toLowerCase(), row: record.table && entry.closest("tr"),
    }));
  }

  function filter() {
    skillDetails?.hide();
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const { panel, table, title, entries, school: skillSchool } of records) {
      const titleMatch = title.includes(query);
      const matches = (!school.value || school.value === skillSchool) &&
        (titleMatch || entries.some(({ text }) => text.includes(query)));
      panel.hidden = !matches;
      if (matches) count++;
      const matchedRows = table && new Set();
      for (const { entry, text, row } of entries) {
        const entryMatch = text.includes(query);
        if (row && entryMatch) matchedRows.add(row);
        entry.classList.toggle("unmatched", matches && !titleMatch && !entryMatch);
      }
      if (table) {
        for (const row of table.tBodies[0].rows) row.hidden = Boolean(query) && !matchedRows.has(row);
        table.hidden = Boolean(query) && matchedRows.size === 0;
      }
    }
    for (const { section } of sections.values()) section.hidden = !section.querySelector(".cluster:not([hidden])");
    for (const { section, grid } of skillSections.values()) section.hidden = !grid.querySelector(".skill-tile:not([hidden])");
    get("empty").hidden = count > 0;
    const noun = { ascensions: t("cluster", "个星座"), artifacts: t("artifact", "件神器"), skills: t("skill", "个技能") }[view];
    get("results").textContent = `${count} ${noun}${chinese || count === 1 ? "" : "s"}`;
    updateLinks();
  }

  function updateLinks() {
    const url = pageUrl();
    // Browsers restrict rewriting the query string of file:// pages.
    if (location.protocol !== "file:" && url.href !== location.href) history.replaceState(null, "", url.href);
    url.hash = "";
    for (const [name, link] of Object.entries(pages)) {
      const destination = new URL(url);
      if (name === "ascensions") destination.searchParams.delete("view");
      else destination.searchParams.set("view", name);
      if (name !== "skills") destination.searchParams.delete("school");
      if (name !== "ascensions") destination.searchParams.delete("cluster");
      link.href = destination.href;
    }
  }

  function filterClusters() {
    const query = clusterSearch.value.trim().toLowerCase();
    for (const { link, text } of shortcuts) link.hidden = !text.includes(query);
    for (const { index } of sections.values()) index.hidden = !index.querySelector("a:not([hidden])");
    updateLinks();
  }

  search.addEventListener("input", filter);
  school.addEventListener("change", filter);
  clusterSearch.addEventListener("input", filterClusters);
  get("clusters").addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (link && get(link.hash.slice(1)).hidden) {
      search.value = "";
      filter();
    }
  });
  content.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-keyword]");
    if (!button) return;
    const name = button.dataset.keyword;
    const keyword = chinese ? data.keywordsZh?.[name] : null;
    const original = comparing ? (chinese ? dataset.keywordsZh?.[name]?.description : null) ?? dataset.keywords[name] : null;
    get("keyword-name").textContent = keyword?.name ?? name;
    const description = get("keyword-description");
    description.replaceChildren();
    addEffect(description, keyword?.description ?? data.keywords[name], original,
      [data.keywords[name], dataset.keywords[name]], false);
    get("keyword-dialog").showModal();
  });
  filter();
  if (clusterSearch.value) filterClusters();
  if (current.hash) get(current.hash.slice(1))?.scrollIntoView();
}

initialize();
