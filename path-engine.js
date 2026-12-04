"use strict";

function createAscensionPathEngine() {
  const types = ['Force', 'Entropy', 'Form', 'Inertia', 'Life'];
  const zeros = () => types.map(() => 0);
  const meets = (have, need) => need.every((amount, i) => amount <= have[i]);
  const add = (left, right) => left.map((amount, i) => amount + right[i]);
  const sub = (left, right) => left.map((amount, i) => amount - right[i]);
  function compile(group) {
    const { id, nodes, rewards } = group;
    const independent = id === 'Crossroads';
    if (!nodes.length || nodes.length > 8 || independent && nodes.some(node => node.choices.length)) {
      throw new Error(`Unsupported parent count or layout in ${id}`);
    }
    // A link to an undefined node cannot create a playable dependency.
    const parents = new Set(nodes.map(node => node.id));
    const links = new Set(group.linked.filter(([, target]) => parents.has(target)).map(pair => pair.join('>')));
    const wanted = independent ? [] : nodes.slice(1).map((node, i) => `${nodes[i].id}>${node.id}`);
    if (links.size !== wanted.length || wanted.some(link => !links.has(link)) ||
        nodes.some((node, i) => (group.linksRequired.get(node.id) ?? 1) !== (independent || i === 0 ? 0 : 1))) {
      throw new Error(`Unsupported links in ${id}`);
    }
    const knownNodes = new Set(nodes.flatMap(node => [node.id, ...node.choices]));
    if ([...rewards.keys()].some(node => !knownNodes.has(node))) throw new Error(`Unknown reward node in ${id}`);

    // Choices with the same embodiment reward have identical effects on pathfinding.
    const options = nodes.map(node => {
      const variants = (node.choices.length ? node.choices : [node.id]).map(choice => ({
        choice, reward: add(rewards.get(node.id) ?? zeros(), choice === node.id ? zeros() : rewards.get(choice) ?? zeros()),
        choiceReward: choice === node.id ? zeros() : rewards.get(choice) ?? zeros(),
      }));
      return [...new Map(variants.reverse().map(variant => [variant.reward.join(), variant])).values()];
    });
    const states = [{ nodes: [], points: 0, reward: zeros(), complete: false }];
    if (independent) {
      for (let mask = 1; mask < 2 ** nodes.length; mask++) {
        const selected = options.flatMap(([choice], i) => mask & (1 << i) ? [choice] : []);
        states.push(configuration(group, selected));
      }
    } else {
      for (let depth = 0, level = [states[0]]; depth < nodes.length; depth++) {
        level = level.flatMap(state => options[depth].map(choice => configuration(group, [...state.nodes, choice])));
        states.push(...level);
      }
    }
    group.states = states;
    group.independent = independent;
  }

  function configuration(group, nodes) {
    const complete = nodes.length === group.nodes.length;
    return { nodes, points: nodes.length, complete,
      reward: nodes.reduce((total, node) => add(total, node.reward), complete ? group.completion : zeros()) };
  }

  function moves(group, from, to) {
    const oldNodes = from.nodes.map(node => node.choice);
    const newNodes = to.nodes.map(node => node.choice);
    if (group.independent) {
      const remove = oldNodes.filter(node => !newNodes.includes(node));
      const alloc = newNodes.filter(node => !oldNodes.includes(node));
      if (remove.length + alloc.length === 1) return { remove, alloc };
      return null;
    }
    const common = Math.min(oldNodes.length, newNodes.length);
    const differences = oldNodes.slice(0, common).flatMap((node, i) => node === newNodes[i] ? [] : [i]);
    if (!differences.length && from.points < to.points) return { alloc: newNodes.slice(common), remove: [] };
    if (!differences.length && from.points > to.points) {
      const remove = oldNodes.slice(common);
      return { alloc: [], remove: group.cascadeRefunds ? remove : remove.reverse(), cascade: group.cascadeRefunds,
        beforeEmpty: !group.cascadeRefunds && !to.points && from.points > 1 ? from.nodes[0].reward : null };
    }
    if (differences.length === 1 && from.points === to.points) {
      const [i] = differences;
      return { alloc: [newNodes[i]], remove: [oldNodes[i]], swap: from.nodes[i].choiceReward };
    }
    return null;
  }
  const max = (left, right) => left.map((amount, i) => Math.max(amount, right[i]));
  const key = state => String.fromCharCode(...state);
  const anyReward = state => state.reward.some(Boolean);

  function prepare(game, goals, fullCore) {
    const wanted = new Set(goals);
    const groups = game.flatMap(group => {
      const goal = wanted.has(group.id);
      if (!goal && !group.states.some(anyReward)) return [];
      const states = group.states.filter(state => {
        if (group.independent || !state.points || goal && state.complete) return true;
        const last = state.nodes.at(-1);
        return last.reward.some(Boolean) || state.complete && group.completion.some(Boolean);
      });
      const edges = states.map(from => states.flatMap((to, target) => {
        const move = moves(group, from, to);
        return move ? [{ ...move, target, cost: to.points - from.points, reward: sub(to.reward, from.reward) }] : [];
      }));
      return [{ ...group, goal, states, edges }];
    });
    if (!wanted.size || groups.filter(group => group.goal).length !== wanted.size) throw new Error('Unknown or empty goal list');
    const core = groups.findIndex(group => group.independent);
    const goalIds = groups.flatMap((group, i) => group.goal ? [i] : []);
    const passiveGoals = new Set(goalIds.filter(i => !groups[i].states.some(anyReward)));
    const fixed = fullCore ? core : -1;
    const start = groups.map((group, i) => i === fixed ? group.states.findIndex(state => state.complete) : 0);
    const supportBounds = buildSupportBounds(groups, fixed);
    return { groups, goalIds, passiveGoals, fixed, start, supportBounds };
  }

  function buildSupportBounds(groups, fixed) {
    const gates = groups.reduce((need, group) => max(need, group.requirements), zeros());
    const supports = groups.filter((group, i) => i !== fixed && !group.goal);
    // Relax the prerequisites and cover every subset of embodiment types independently.
    return Array.from({ length: (1 << types.length) - 1 }, (_, i) => {
      const subset = types.flatMap((_, index) => (i + 1) & (1 << index) ? [index] : []);
      const sum = reward => subset.reduce((total, index) => total + reward[index], 0);
      const cap = sum(gates);
      const cost = Array(cap + 1).fill(Infinity);
      cost[0] = 0;
      for (const group of supports) {
        const options = new Map();
        for (const state of group.states) {
          const reward = Math.min(cap, sum(state.reward));
          if (reward) options.set(reward, Math.min(state.points, options.get(reward) ?? Infinity));
        }
        for (let owned = cap - 1; owned >= 0; owned--) {
          for (const [reward, points] of options) {
            const total = Math.min(cap, owned + reward);
            cost[total] = Math.min(cost[total], cost[owned] + points);
          }
        }
      }
      for (let k = cap - 1; k > 0; k--) cost[k] = Math.min(cost[k], cost[k + 1]);
      return { subset, cost };
    }).reverse();
  }

  function canCover(bounds, have, need, room) {
    if (room < 0) return false;
    const deficits = need.map((amount, i) => Math.max(0, amount - have[i]));
    return bounds.every(({ subset, cost }) => {
      let total = 0;
      for (const type of subset) total += deficits[type];
      return cost[total] <= room;
    });
  }

  function measure(groups, state) {
    let used = 0;
    let reward = zeros();
    for (const [i, index] of state.entries()) {
      if (!index) continue;
      const option = groups[i].states[index];
      reward = add(reward, option.reward);
      used += option.points;
    }
    return { used, reward };
  }

  function step(model, state, reward, index, edge) {
    const group = model.groups[index];
    const after = add(reward, edge.reward);
    if (edge.cost > 0 && !meets(reward, group.requirements)) return null;
    if (edge.cost <= 0) {
      const during = edge.swap ? sub(reward, edge.swap) : after;
      // Refunding a whole chain still has to pass through the one-paid-node prefix.
      if (edge.beforeEmpty && !meets(add(after, edge.beforeEmpty), group.requirements)) return null;
      for (const [i, active] of state.entries()) {
        if ((i === index ? edge.target : active) && !meets(during, model.groups[i].requirements)) return null;
      }
    }
    return after;
  }

  function complete(model, state) {
    return model.goalIds.every(i => model.groups[i].states[state[i]].complete);
  }

  function plan(model, capacity, lastGoal, accept) {
    const { groups, start, goalIds, fixed, supportBounds } = model;
    const picked = start.slice();
    const options = groups.map((group, i) => group.states.flatMap((state, id) => {
      if (!id || fixed === i || group.goal && !state.complete) return [];
      const reward = i === lastGoal ? sub(sub(state.reward, group.completion), state.nodes.at(-1).reward) : state.reward;
      return [{ i, id, reward, points: state.points }];
    }));
    const supportOptions = options.flat().filter(option => !groups[option.i].goal);
    const supplies = zeros().map((_, type) => supportOptions.filter(option => option.reward[type] > 0)
      .sort((a, b) => a.points - b.points || b.reward[type] - a.reward[type]));
    const allGoalNeeds = goalIds.reduce((need, i) => max(need, groups[i].requirements), zeros());
    const remaining = [{ points: 0, reward: zeros() }];
    for (const i of goalIds.slice().reverse()) {
      const rest = remaining[0];
      remaining.unshift(picked[i] ? rest : { points: rest.points + groups[i].nodes.length,
        reward: add(rest.reward, options[i].reduce((best, option) => max(best, option.reward), zeros())) });
    }
    const seen = new Set();

    function cover(used, have, need) {
      if (!canCover(supportBounds, have, need, capacity - used)) return false;
      const signature = key(picked);
      if (seen.has(signature)) return false;
      seen.add(signature);
      let choices = null;
      for (const [type, threshold] of need.entries()) {
        const deficit = threshold - have[type];
        if (deficit <= 0) continue;
        const candidates = supplies[type].filter(({ i, points }) => !picked[i] && used + points <= capacity);
        if (!candidates.length) return false;
        if (choices === null || candidates.length < choices.length) choices = candidates;
      }
      if (!choices) return accept(picked.slice(), used);
      // Any valid superset must supply the selected deficit using at least one unpicked cluster.
      for (const option of choices) {
        picked[option.i] = option.id;
        const found = cover(used + option.points, add(have, option.reward), max(need, groups[option.i].requirements));
        picked[option.i] = 0;
        if (found) return true;
      }
      return false;
    }

    function chooseGoal(index, used, have) {
      if (index === goalIds.length) return cover(used, have, allGoalNeeds);
      const rest = remaining[index];
      if (!canCover(supportBounds, add(have, rest.reward), allGoalNeeds, capacity - used - rest.points)) return false;
      const i = goalIds[index];
      if (picked[i]) return chooseGoal(index + 1, used, have);
      for (const option of options[i]) {
        picked[i] = option.id;
        const found = chooseGoal(index + 1, used + option.points, add(have, option.reward));
        picked[i] = 0;
        if (found) return true;
      }
      return false;
    }

    const { used, reward } = measure(groups, start);
    return chooseGoal(0, used, reward);
  }

  function initial(model) {
    const state = model.start.slice();
    const { used, reward } = measure(model.groups, state);
    let path = [];
    if (model.fixed !== -1) {
      const core = model.groups[model.fixed].states[state[model.fixed]];
      path = core.nodes.map((node, i) => ({ cluster: 'Crossroads', action: 'allocate', nodes: [node.choice], used: i + 1 }));
    }
    return { state, used, reward, path };
  }

  function append(path, group, edge, used) {
    if (edge.swap) return [...path, { cluster: group.id, action: 'switch', nodes: edge.alloc, used }];
    if (edge.cascade && edge.cost < 0) return [...path, { cluster: group.id, action: 'refund', nodes: edge.remove, used }];
    const nodes = edge.cost < 0 ? edge.remove : edge.alloc;
    const delta = Math.sign(edge.cost);
    return [...path, ...nodes.map((node, i) => ({ cluster: group.id, action: delta < 0 ? 'refund' : 'allocate', nodes: [node],
      used: used - delta * (nodes.length - i - 1) }))];
  }

  function directRoute(model, target) {
    const entry = initial(model);
    let changed;
    do {
      changed = false;
      for (const [i, group] of model.groups.entries()) {
        if (entry.state[i] === target[i] || !meets(entry.reward, group.requirements)) continue;
        const desired = group.states[target[i]].nodes.map(node => node.choice);
        const edge = group.edges[entry.state[i]].findLast(edge => edge.cost > 0 && edge.alloc.every(node => desired.includes(node)));
        if (!edge) continue;
        entry.state[i] = edge.target;
        entry.used += edge.cost;
        entry.reward = add(entry.reward, edge.reward);
        entry.path = append(entry.path, group, edge, entry.used);
        changed = true;
      }
    } while (changed);
    return entry.state.every((state, i) => state === target[i]) ? entry : null;
  }

  function boundedSearch(model, capacity, onVisit) {
    const seed = initial(model);
    const goals = model.goalIds.map(i => model.groups[i]);
    const goalNeed = goals.reduce((need, group) => max(need, group.requirements), zeros());
    // Goals without rewards can always be bought after all their suppliers are in place.
    const activeGoals = model.goalIds.filter(i => !model.passiveGoals.has(i));
    const passive = [...model.passiveGoals].map(i => model.groups[i]);
    const finishCost = passive.reduce((total, group) => total + group.nodes.length, 0);
    const finishNeed = passive.reduce((need, group) => max(need, group.requirements), zeros());
    const scores = Array.from({ length: goals.reduce((p, group) => p + group.nodes.length, 0)
      + goalNeed.reduce((a, b) => a + b, 0) + 1 }, () => []);
    const heads = scores.map(() => 0);
    const seedKey = key(seed.state);
    const seen = new Set([seedKey]);

    function queue(record) {
      const deficit = goalNeed.reduce((total, amount, i) => total + Math.max(0, amount - record.reward[i]), 0);
      const missing = activeGoals.reduce((total, i) => {
        const group = model.groups[i];
        return total + group.nodes.length - group.states[record.state[i]].points;
      }, 0);
      scores[deficit + missing].push(record);
    }

    queue({ ...seed, signature: seedKey, previous: null });
    let index;
    while ((index = scores.findIndex((bucket, i) => heads[i] < bucket.length)) !== -1) {
      const current = scores[index][heads[index]];
      scores[index][heads[index]++] = null;
      onVisit();
      if (current.used + finishCost <= capacity && meets(current.reward, finishNeed) &&
          activeGoals.every(i => model.groups[i].states[current.state[i]].complete)) {
        const route = [];
        for (let record = current; record.previous; record = record.previous) route.push(record);
        let path = route.reverse().reduce((path, record) => append(path, record.group, record.edge, record.used), seed.path);
        let used = current.used;
        for (const group of passive) {
          const edge = group.edges[0].find(edge => group.states[edge.target].complete);
          used += edge.cost;
          path = append(path, group, edge, used);
        }
        return { used, path };
      }
      for (const [i, group] of model.groups.entries()) {
        if (i === model.fixed || model.passiveGoals.has(i)) continue;
        const canAllocate = meets(current.reward, group.requirements);
        for (const edge of group.edges[current.state[i]]) {
          const used = current.used + edge.cost;
          if (used > capacity || edge.cost > 0 && !canAllocate) continue;
          const signature = current.signature.slice(0, i) + String.fromCharCode(edge.target) + current.signature.slice(i + 1);
          if (seen.has(signature)) continue;
          const reward = step(model, current.state, current.reward, i, edge);
          if (!reward) continue;
          seen.add(signature);
          const state = current.state.slice();
          state[i] = edge.target;
          queue({ state, signature, reward, used, previous: current, group, edge });
        }
      }
    }
    return null;
  }

  function solve(game, goals, { budget = game.reduce((total, group) => total + group.nodes.length, 0), fullCore = false } = {}) {
    if (!Number.isInteger(budget) || budget < 0) throw new Error('Budget must be a nonnegative integer');
    const model = prepare(game, goals, fullCore);
    const { groups, goalIds, passiveGoals, fixed } = model;
    const result = (route, visited) => ({ peak: route.path.reduce((peak, step) => Math.max(peak, step.used), 0),
      sustain: route.used, path: route.path, visited });
    if (complete(model, model.start)) {
      const start = initial(model);
      if (start.used <= budget) return result(start, 0);
    }
    const base = goalIds.reduce((cost, i) => cost + groups[i].nodes.length, fixed !== -1 && !groups[fixed].goal ? groups[fixed].nodes.length : 0);
    const possibleLast = passiveGoals.size ? [passiveGoals.values().next().value] : goalIds.filter(i => i !== fixed);
    let visited = 0;
    for (let peak = base; peak <= budget; peak++) {
      let possible = false;
      let route = null;
      for (const last of possibleLast) {
        // Immediately before the final goal purchase, its last reward has not been granted.
        plan(model, peak, groups[last].independent || passiveGoals.has(last) ? -1 : last, target => {
          possible = true;
          route = directRoute(model, target);
          return Boolean(route);
        });
        if (route) return result(route, visited);
      }
      if (possible) {
        route = boundedSearch(model, peak, () => visited++);
        if (route) return result(route, visited);
      }
    }
    return { peak: null, sustain: null, path: [], visited };
  }

  function verifyRoute(game, goals, result) {
    const state = game.map(() => 0);
    let peak = 0;
    let used = 0;
    for (const action of result.path) {
      const i = game.findIndex(group => group.id === action.cluster);
      const group = game[i];
      if (!group) throw new Error(`Unknown cluster: ${action.cluster}`);
      const from = group.states[state[i]];
      const before = measure(game, state).reward;
      const target = group.states.findIndex(to => {
        const edge = moves(group, from, to);
        if (!edge) return false;
        if (action.action === 'allocate') return !edge.swap && edge.alloc.length === 1 && edge.alloc[0] === action.nodes[0];
        if (action.action === 'switch') return edge.swap && edge.alloc[0] === action.nodes[0] &&
          game.every((group, index) => !state[index] || meets(sub(before, edge.swap), group.requirements));
        return action.action === 'refund' && !edge.swap && (edge.cascade || edge.remove.length === 1) &&
          edge.remove.join() === action.nodes.join();
      });
      if (target === -1 || action.action === 'allocate' && !meets(before, group.requirements)) {
        throw new Error(`Invalid ${action.action} in ${group.id}: ${action.nodes.join(', ')}`);
      }
      state[i] = target;
      const after = measure(game, state);
      used = after.used;
      peak = Math.max(peak, used);
      if (used !== action.used || game.some((group, j) => state[j] && !meets(after.reward, group.requirements))) {
        throw new Error(`Invalid state after ${action.action} in ${group.id}`);
      }
    }
    const completed = new Set(game.flatMap((group, i) => group.states[state[i]].complete ? [group.id] : []));
    if (peak !== result.peak || used !== result.sustain || !goals.every(id => completed.has(id))) throw new Error('Route totals or goals do not match');
  }

  return { types, zeros, compile, moves, solve, verifyRoute };
}

if (typeof module === "object" && module.exports) module.exports = createAscensionPathEngine();
