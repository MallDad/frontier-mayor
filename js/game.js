const game = {
  week: 1,
  citizens: 60,
  militia: 0,
  heroes: 0,
  wood: 10,
  stone: 5,
  food: 100,
  morale: 58,
  security: 18,
  goblins: 34,
  threatKnown: false,
  guardMode: "town",
  eventDone: false,
  actionDone: false,
  over: false,
  buildings: {},
  farmLaborNeed: 5,
  farms: [],
  event: null,
  eventHistory: [],
  log: [],
};

const farmPositions = [[18,5],[57,8],[30,18],[61,29],[19,38],[57,50],[32,60],[62,70],[20,79],[48,87]];
const nonGoblinEventCooldown = 3;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const roll = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const chance = percent => Math.random() * 100 < percent;
const activeFarms = () => game.farms.filter(f => f.state === "active").length;
const damagedFarms = () => game.farms.filter(f => f.state === "damaged").length;
const burnedFarms = () => game.farms.filter(f => f.state === "burned").length;
const workingFarms = () => activeFarms() + damagedFarms();
const surplusCitizens = () => Math.max(0, game.citizens - workingFarms() * game.farmLaborNeed);
const surplusWorkCrewBonus = () => Math.min(4, Math.floor(surplusCitizens() / 10));
const surplusFarmDefenseBonus = () => Math.min(2, Math.floor(surplusCitizens() / 10));

function addLog(text) {
  game.log.unshift(text);
  game.log = game.log.slice(0, 28);
}

function modify(delta) {
  Object.entries(delta).forEach(([key, value]) => {
    game[key] = Math.max(0, game[key] + value);
  });
  game.morale = clamp(game.morale, 0, 100);
  game.security = clamp(game.security, 0, 100);
}

function targetFarm() {
  const candidates = game.farms.filter(f => f.state === "active" || f.state === "damaged");
  return candidates[roll(0, candidates.length - 1)] || null;
}

function raidFarm(force = "normal") {
  const farm = targetFarm();
  if (!farm) return "The goblins found no working farm to burn.";
  const farmCount = Math.max(1, workingFarms());
  const patrolSize = Math.max(2, Math.ceil(farmCount / 3));
  const guards = game.guardMode === "farms" ? Math.floor(game.militia / patrolSize) : 0;
  const warning = game.buildings.watchtower ? 1 : 0;
  const armed = game.buildings.armoury && guards > 0 ? 1 : 0;
  const saved = Math.min(5, guards + warning + armed + surplusFarmDefenseBonus());
  const citizenLoss = Math.max(0, (force === "large" ? 7 : 5) - saved);
  const militiaLoss = Math.min(guards, Array.from({ length: guards }).filter(() => chance(50)).length);
  farm.state = force === "large" || saved < 2 ? "burned" : "damaged";
  modify({ citizens: -citizenLoss, militia: -militiaLoss, morale: -6 - citizenLoss, security: -5 });
  return `Goblins struck Farm ${farm.id}. ${citizenLoss} citizens and ${militiaLoss} militia were lost. The farm is now ${farm.state}.`;
}

function firstMorningEvent() {
  return {
    id: "firstMorning",
    title: "Ashes at Brindle Farm",
    text: "The largest farm is gone. Families crowd the green, asking whether you will search the ruins, train defenders, or learn where the raiders went.",
    choices: [
      { title: "Search the ruins", detail: "Gain food and materials. A survivor might be found.", apply: () => {
        const food = roll(3, 9), wood = roll(2, 6), stone = roll(1, 3), survivor = chance(55) ? 1 : 0;
        modify({ food, wood, stone, citizens: survivor, morale: survivor ? 3 : 0 });
        addLog(`The search recovered ${food} food, ${wood} wood, ${stone} stone, and ${survivor} survivor.`);
      }},
      { title: "Call for volunteers", detail: "Train 4 militia now, but those people leave the fields.", apply: () => {
        const trained = Math.min(4, game.citizens);
        modify({ citizens: -trained, militia: trained, security: 7, morale: 2 });
        addLog(`${trained} citizens took up spears before sunset.`);
      }},
      { title: "Send scouts", detail: "Reveal the goblin threat and improve security.", apply: () => {
        game.threatKnown = true;
        modify({ security: 5, morale: 1 });
        addLog("Scouts found many small tracks leading into the eastern wood.");
      }},
    ],
  };
}

function farmRaidEvent() {
  return {
    id: "farmRaid",
    title: "Smoke Beyond the Fields",
    text: "A rider reports goblins moving at the edge of the farms. The alarm bell is already ringing.",
    condition: () => activeFarms() > 0,
    choices: [
      { title: "Defend what you can", detail: "Resolve the raid using your current guard orders.", apply: () => addLog(raidFarm(game.goblins > 40 ? "large" : "normal")) },
      { title: "Abandon the outer fields", detail: "Lose one farm, but prevent citizen casualties.", apply: () => {
        const farm = targetFarm();
        if (farm) farm.state = "burned";
        modify({ morale: -8, security: 2 });
        addLog("The outer families reached town alive, but another farm was left to burn.");
      }},
      { title: "Counterattack the raiders", detail: "Requires militia. Risk losses to reduce goblin numbers.", disabled: () => game.militia < 3, apply: () => {
        const sent = Math.min(game.militia, roll(3, 8));
        if (chance(game.buildings.armoury ? 65 : 50)) {
          modify({ goblins: -sent, food: roll(0, sent), security: 6, morale: 4 });
          addLog(`${sent} militia caught the raiders in a ditch and cut down ${sent} goblins.`);
        } else {
          modify({ militia: -sent, morale: -8, security: -5 });
          addLog(`${sent} militia followed the trail and did not return.`);
        }
      }},
    ],
  };
}

function travellingHeroEvent() {
  return {
    id: "travellingHero",
    repeatLimited: true,
    title: "A Sword at the Gate",
    text: "A weathered hero offers help for one week. The town wants a champion. The farms want a guard.",
    choices: [
      { title: "Ask for training", detail: "Gain 5 militia.", apply: () => {
        const trained = Math.min(5, game.citizens);
        modify({ citizens: -trained, militia: trained, security: 8 });
        addLog("The hero drilled volunteers until they could hold a line.");
      }},
      { title: "Send the hero after the goblins", detail: "Reduce goblins by 8 to 14.", apply: () => {
        const slain = roll(8, 14);
        modify({ goblins: -slain, morale: 5, security: 4 });
        addLog(`The hero returned at dawn with proof of ${slain} goblins slain.`);
      }},
      { title: "Keep the hero in town", detail: "Gain a temporary defender who consumes food.", apply: () => {
        modify({ heroes: 1, security: 10, morale: 3 });
        addLog("The hero agreed to stand watch from the meeting hall roof.");
      }},
    ],
  };
}

function refugeesEvent() {
  return {
    id: "refugees",
    repeatLimited: true,
    title: "Families on the Road",
    text: "Refugees from a smaller hamlet ask for shelter. They bring skilled hands and hungry mouths.",
    choices: [
      { title: "Open the gates", detail: "Gain 8 citizens, lose 12 food, gain morale.", apply: () => { modify({ citizens: 8, food: -12, morale: 6 }); addLog("Eight refugees joined the town rolls."); }},
      { title: "Feed them and send them on", detail: "Lose 8 food, gain morale.", apply: () => { modify({ food: -8, morale: 3 }); addLog("The refugees left with bread and directions to the west road."); }},
      { title: "Turn them away", detail: "Save food, lose morale.", apply: () => { modify({ morale: -7, security: 2 }); addLog("The gate closed. No one in the square spoke for a long while."); }},
    ],
  };
}

function merchantEvent() {
  return {
    id: "merchant",
    repeatLimited: true,
    title: "A Mule Cart of Tools",
    text: "A trader offers timber, stone, and a few hard bargains.",
    choices: [
      { title: "Buy timber", detail: "Spend 12 food for 10 wood.", disabled: () => game.food < 12, apply: () => { modify({ food: -12, wood: 10 }); addLog("The town bought a cart of timber."); }},
      { title: "Buy stone", detail: "Spend 10 food for 6 stone.", disabled: () => game.food < 10, apply: () => { modify({ food: -10, stone: 6 }); addLog("The masons received a useful load of cut stone."); }},
      { title: "Refuse the prices", detail: "No cost. Morale falls slightly.", apply: () => { modify({ morale: -1 }); addLog("The trader left grumbling about frontier hospitality."); }},
    ],
  };
}

function weatherEvent() {
  const good = chance(50);
  return {
    id: "weather",
    repeatLimited: true,
    title: good ? "Soft Rain" : "Hard Rain",
    text: good ? "Steady rain darkens the soil and lifts the farmers' spirits." : "A cold rain turns roads to mud and slows every wagon.",
    choices: [
      { title: good ? "Push the farms" : "Protect the roads", detail: good ? "Gain 18 food, lose morale." : "Spend wood to prevent morale loss.", disabled: () => !good && game.wood < 3, apply: () => {
        if (good) { modify({ food: 18, morale: -3 }); addLog("The fields answered the rain with a strong week of growth, though the farmers came home worn thin."); }
        else { modify({ wood: -3, security: 2 }); addLog("Fresh planks kept the worst road passable."); }
      }},
      { title: "Let the week pass", detail: good ? "Gain 8 food, gain morale." : "Lose morale.", apply: () => {
        modify(good ? { food: 8, morale: 2 } : { morale: -4 });
        addLog(good ? "The farms gained a little from the weather, and the slower pace kept spirits easy." : "Mud and cold made everyone short-tempered.");
      }},
    ],
  };
}

function disputeEvent() {
  return {
    id: "dispute",
    repeatLimited: true,
    title: "A Fence Line Argument",
    text: "Two farming families accuse each other of moving markers while everyone was watching the woods.",
    choices: [
      { title: "Hear the dispute yourself", detail: "Gain morale. No resources.", apply: () => { modify({ morale: 5 }); addLog("The families accepted your ruling, if not gladly."); }},
      { title: "Order them back to work", detail: "Gain food, lose morale.", apply: () => { modify({ food: 8, morale: -4 }); addLog("The harvest continued, and the argument curdled."); }},
    ],
  };
}

function goblinTracksEvent() {
  return {
    id: "goblinTracks",
    title: "Tracks at the Eastern Wood",
    text: "Scouts find signs of goblins dragging sacks into the pines.",
    choices: [
      { title: "Study the trail", detail: "Reveal threat and gain security.", apply: () => { game.threatKnown = true; modify({ security: 5 }); addLog("The scouts marked three goblin paths and one likely camp."); }},
      { title: "Set an ambush", detail: "Requires 4 militia. Reduce goblins or lose militia.", disabled: () => game.militia < 4, apply: () => {
        if (chance(game.buildings.armoury ? 70 : 55)) {
          const slain = roll(5, 10);
          modify({ goblins: -slain, security: 5, morale: 3 });
          addLog(`The ambush scattered a foraging party and killed ${slain} goblins.`);
        } else {
          modify({ militia: -3, morale: -5 });
          addLog("The ambush failed in the dark. Three militia were lost.");
        }
      }},
    ],
  };
}

function warbandEvent() {
  return {
    id: "warband",
    title: "War Drums in the Trees",
    text: "The goblins are no longer raiding in pairs. Something in the wood is gathering them.",
    choices: [
      { title: "Hold the walls", detail: "Resolve a dangerous town attack. Palisade, town guard, and militia help.", apply: () => {
        const palisade = game.buildings.palisade ? 14 : 0;
        const townGuard = game.guardMode === "town" ? (game.buildings.palisade ? 5 : 11) : 0;
        const defense = game.militia + game.heroes * 5 + palisade + townGuard + Math.floor(game.security / 8) + (game.buildings.armoury ? 6 : 0);
        const attack = roll(30, 52);
        if (defense >= attack) {
          const slain = roll(8, 16);
          modify({ goblins: -slain, morale: 8, security: 7, militia: -roll(0, 3) });
          addLog(`The town held. The defenders drove off the warband and killed ${slain} goblins.`);
        } else {
          const dead = roll(6, 14);
          modify({ citizens: -dead, militia: -roll(2, 7), food: -roll(12, 24), morale: -14, security: -12 });
          addLog(`The warband broke through the outer lanes. ${dead} citizens were killed.`);
        }
      }},
      { title: "Scatter stores as bait", detail: "Lose food to reduce goblins and avoid a town fight.", disabled: () => game.food < 24, apply: () => {
        const lost = roll(24, 36);
        modify({ food: -lost, goblins: -roll(4, 9), morale: -4 });
        addLog("Spoiled bait and hidden pits broke the warband's march.");
      }},
    ],
  };
}

function rememberEvent(event) {
  if (!event.repeatLimited) return event;
  game.eventHistory.unshift(event.id);
  game.eventHistory = game.eventHistory.slice(0, nonGoblinEventCooldown);
  return event;
}

function chooseEvent() {
  if (game.week === 1) return firstMorningEvent();
  const pool = [farmRaidEvent, travellingHeroEvent, refugeesEvent, merchantEvent, weatherEvent, disputeEvent, goblinTracksEvent]
    .map(factory => factory())
    .filter(event => !event.condition || event.condition());
  if (game.goblins > 42 && activeFarms() > 0) pool.push(warbandEvent());
  const freshPool = pool.filter(event => !event.repeatLimited || !game.eventHistory.includes(event.id));
  const candidates = freshPool.length > 0 ? freshPool : pool;
  return rememberEvent(candidates[roll(0, candidates.length - 1)]);
}

function actionChoices() {
  const guardingFarms = game.guardMode === "farms";
  const guardingTown = game.guardMode === "town";
  return [
    { title: guardingFarms ? "Run farm patrols" : "Guard the farms", detail: guardingFarms ? "Keep militia in the fields. Farm defense improves slightly." : "Move militia to the fields. Farm raids become less deadly.", apply: () => {
      game.guardMode = "farms";
      modify({ security: 2 });
      addLog(guardingFarms ? "Militia swept the barns, field roads, and hedges before dusk." : "Militia were posted among the barns and field roads.");
    }},
    { title: guardingTown ? "Run town patrols" : "Guard the town", detail: guardingTown ? "Keep militia near the square and palisade. Town defense improves." : "Move militia to the square and palisade line.", apply: () => {
      game.guardMode = "town";
      modify({ security: 3 });
      addLog(guardingTown ? "Militia checked the lanes, storehouses, and gate posts through the night." : "The town guard tightened around the meeting hall and storehouses.");
    }},
    { title: "Train militia", detail: () => game.buildings.barracks ? "Convert up to 8 citizens into militia." : "Convert up to 3 citizens into militia.", disabled: () => game.citizens < 3, apply: () => {
      const trained = Math.min(game.citizens, game.buildings.barracks ? 8 : 3);
      modify({ citizens: -trained, militia: trained, security: trained });
      addLog(`${trained} citizens joined the militia.`);
    }},
    { title: "Repair a farm", detail: "Spend 4 wood and 2 stone to restore one damaged or burned farm.", disabled: () => game.wood < 4 || game.stone < 2 || (burnedFarms() + damagedFarms()) === 0, apply: () => {
      const farm = game.farms.find(f => f.state === "burned") || game.farms.find(f => f.state === "damaged");
      if (farm) farm.state = "active";
      modify({ wood: -4, stone: -2, morale: 3 });
      addLog(`Farm ${farm.id} was repaired and returned to work.`);
    }},
    { title: "Upgrade farm tools", detail: () => game.farmLaborNeed <= 2 ? "Farm production is already as efficient as it can get." : `Cost 8 wood, 4 stone, and 14 food. Full farm production needs ${game.farmLaborNeed - 1} citizens per farm.`, disabled: () => game.farmLaborNeed <= 2 || game.wood < 8 || game.stone < 4 || game.food < 14, apply: () => {
      game.farmLaborNeed -= 1;
      modify({ wood: -8, stone: -4, food: -14, morale: 2 });
      addLog(`Better tools and ditches mean each farm now needs ${game.farmLaborNeed} citizens for full production.`);
    }},
    { title: "Gather building material", detail: "Gain wood and stone. Surplus citizens improve the work crews.", apply: () => {
      const bonus = surplusWorkCrewBonus();
      const wood = roll(5, 10) + bonus, stone = roll(2, 5) + bonus;
      modify({ wood, stone, food: -4 });
      addLog(`Work crews gathered ${wood} wood and ${stone} stone.`);
    }},
    { title: "Build watchtower", detail: "Cost 8 wood and 3 stone. Improves warning and farm defense.", complete: () => game.buildings.watchtower, completeLabel: "Built", disabled: () => game.buildings.watchtower || game.wood < 8 || game.stone < 3, apply: () => { game.buildings.watchtower = true; game.threatKnown = true; modify({ wood: -8, stone: -3, security: 10 }); addLog("A watchtower rose over the eastern road."); }},
    { title: "Build barracks", detail: "Cost 12 wood and 4 stone. Trains militia faster.", complete: () => game.buildings.barracks, completeLabel: "Built", disabled: () => game.buildings.barracks || game.wood < 12 || game.stone < 4, apply: () => { game.buildings.barracks = true; modify({ wood: -12, stone: -4, security: 6 }); addLog("The old hay barn became a barracks."); }},
    { title: "Build palisade", detail: "Cost 14 wood and 7 stone. Protects the town, not the farms.", complete: () => game.buildings.palisade, completeLabel: "Built", disabled: () => game.buildings.palisade || game.wood < 14 || game.stone < 7, apply: () => { game.buildings.palisade = true; modify({ wood: -14, stone: -7, security: 16 }); addLog("A palisade now rings the town center."); }},
    { title: "Build granary", detail: "Cost 10 wood and 6 stone. Improves food storage.", complete: () => game.buildings.granary, completeLabel: "Built", disabled: () => game.buildings.granary || game.wood < 10 || game.stone < 6, apply: () => { game.buildings.granary = true; modify({ wood: -10, stone: -6, morale: 6 }); addLog("A new granary gave the town somewhere dry to keep hope."); }},
    { title: "Dig irrigation ditches", detail: "Cost 10 wood, 8 stone, and 12 food. Active farms produce +1 food each.", complete: () => game.buildings.irrigation, completeLabel: "Dug", disabled: () => game.buildings.irrigation || game.wood < 10 || game.stone < 8 || game.food < 12, apply: () => { game.buildings.irrigation = true; modify({ wood: -10, stone: -8, food: -12, morale: 3 }); addLog("Fresh ditches carried water through the fields."); }},
    { title: "Forge militia arms", detail: "Cost 8 wood and 8 stone. Militia perform better in fights.", complete: () => game.buildings.armoury, completeLabel: "Forged", disabled: () => game.buildings.armoury || game.wood < 8 || game.stone < 8, apply: () => { game.buildings.armoury = true; modify({ wood: -8, stone: -8, security: 10 }); addLog("The militia received shields, spearheads, and mail scraps."); }},
  ];
}

function foodIncome() {
  const farmCount = workingFarms();
  if (farmCount === 0) return 0;
  const activeYield = game.buildings.irrigation ? 7 : 6;
  const baseYield = activeFarms() * activeYield + damagedFarms() * 3;
  const staffRatio = clamp(game.citizens / (farmCount * game.farmLaborNeed), 0.35, 1);
  return Math.floor(baseYield * staffRatio) + (game.buildings.granary ? 4 : 0);
}

function renderMap() {
  const map = document.getElementById("map");
  map.innerHTML = "";
  game.farms.forEach((farm, i) => {
    const node = document.createElement("div");
    node.className = `farm ${farm.state}`;
    if (game.guardMode === "farms" && farm.state !== "burned") node.classList.add("guarded");
    node.dataset.label = `Farm ${farm.id}`;
    node.style.left = `${farmPositions[i][0]}%`;
    node.style.top = `${farmPositions[i][1]}%`;
    if (farm.state === "burned") {
      const smoke = document.createElement("div");
      smoke.className = "smoke";
      node.appendChild(smoke);
    }
    map.appendChild(node);
  });
  const town = document.createElement("div");
  town.className = "town";
  town.style.setProperty("--wall-opacity", game.buildings.palisade ? "1" : "0");
  town.style.setProperty("--tower-opacity", game.buildings.watchtower ? "1" : "0");
  town.style.setProperty("--granary-opacity", game.buildings.granary ? "1" : "0");
  town.innerHTML = '<div class="granary"></div><div class="tower"></div><div class="hall"></div><div class="house one"></div><div class="house two"></div><div class="house three"></div>';
  map.appendChild(town);
}

function renderResources() {
  const income = foodIncome();
  const upkeep = game.citizens + game.militia + game.heroes;
  const resources = [
    ["Citizens", game.citizens, "working people"],
    ["Militia", game.militia, game.guardMode === "farms" ? "guarding farms" : "guarding town"],
    ["Wood", game.wood, "building stock"],
    ["Stone", game.stone, "building stock"],
    ["Food", game.food, `+${income} / -${upkeep} weekly`],
    ["Farms", activeFarms(), `${burnedFarms()} burned, ${damagedFarms()} damaged, ${game.farmLaborNeed} workers/farm`],
    ["Security", game.security, "defensive readiness"],
    ["Morale", game.morale, "public trust"],
    ["Goblins", game.threatKnown ? game.goblins : "?", game.threatKnown ? "estimated threat" : "send scouts"],
    ["Buildings", Object.values(game.buildings).filter(Boolean).length, "town upgrades"],
  ];
  document.getElementById("resourceGrid").innerHTML = resources.map(([label, value, detail]) => `<div class="resource"><strong>${value} ${label}</strong><span>${detail}</span></div>`).join("");
}

function choiceButton(choice, locked, onClick) {
  const button = document.createElement("button");
  const detail = typeof choice.detail === "function" ? choice.detail() : choice.detail;
  const complete = choice.complete && choice.complete();
  button.type = "button";
  button.className = complete ? "choice completed" : "choice";
  button.innerHTML = `<strong>${choice.title}${complete ? `<span class="choice-status">${choice.completeLabel || "Complete"}</span>` : ""}</strong><span>${detail}</span>`;
  button.disabled = locked || (choice.disabled && choice.disabled());
  button.addEventListener("click", onClick);
  return button;
}

function renderChoices() {
  document.getElementById("eventTitle").textContent = game.event.title;
  document.getElementById("eventText").textContent = game.event.text;
  const eventChoices = document.getElementById("eventChoices");
  eventChoices.innerHTML = "";
  game.event.choices.forEach(choice => eventChoices.appendChild(choiceButton(choice, game.eventDone || game.over, () => {
    choice.apply();
    game.eventDone = true;
    render();
  })));
  const actions = document.getElementById("actionChoices");
  actions.innerHTML = "";
  actionChoices().forEach(choice => actions.appendChild(choiceButton(choice, !game.eventDone || game.actionDone || game.over, () => {
    choice.apply();
    game.actionDone = true;
    render();
  })));
  document.getElementById("endWeekBtn").disabled = !(game.eventDone && game.actionDone) || game.over;
}

function resolveWeek() {
  const income = foodIncome();
  const upkeep = game.citizens + game.militia + game.heroes;
  modify({ food: income - upkeep });
  addLog(`<strong>Week ${game.week}:</strong> Farms produced ${income} food. The town consumed ${upkeep}.`);
  if (game.food <= 0) {
    const lost = roll(2, 6);
    modify({ citizens: -lost, morale: -12, security: -4 });
    addLog(`<span class="danger">Hunger took ${lost} citizens before the stores were balanced.</span>`);
  }
  if (game.heroes > 0) {
    modify({ heroes: -1 });
    addLog("The visiting hero moved on to the next troubled road.");
  }
  game.goblins += activeFarms() > 4 ? roll(1, 4) : roll(3, 7);
  if (game.week % 4 === 0 && game.security < 45 && activeFarms() > 0) addLog(raidFarm("normal"));
  if (game.morale <= 0 || game.citizens <= 0) {
    game.over = true;
    addLog("<strong>The town has collapsed. Your mayoralty ends in an empty square.</strong>");
  } else if (game.goblins <= 0) {
    game.over = true;
    addLog("<strong>The goblin camp is broken. The frontier town survives.</strong>");
  } else if (game.week >= 16 && game.security >= 60 && game.food > 40) {
    game.over = true;
    addLog("<strong>Royal riders arrive to find a scarred but standing town. You held the frontier.</strong>");
  }
}

function statusLine() {
  if (game.over) return "The record is closed.";
  if (game.food < 25) return "The stores are thin and every meal is counted.";
  if (game.goblins > 45) return "The woods sound crowded after sunset.";
  if (burnedFarms() > 2) return "Too many fields are blackened at the edges.";
  if (game.security > 60) return "The town walks with straighter backs this week.";
  return "";
}

function renderLog() {
  document.getElementById("log").innerHTML = game.log.map(item => `<p>${item}</p>`).join("");
}

function render() {
  document.getElementById("weekText").textContent = game.week;
  document.getElementById("statusLine").textContent = statusLine();
  renderMap();
  renderResources();
  renderChoices();
  renderLog();
}

function nextWeek() {
  if (game.over) return;
  resolveWeek();
  if (!game.over) {
    game.week += 1;
    game.eventDone = false;
    game.actionDone = false;
    game.event = chooseEvent();
  }
  render();
}

function newGame() {
  Object.assign(game, {
    week: 1,
    citizens: 60,
    militia: 0,
    heroes: 0,
    wood: 10,
    stone: 5,
    food: 100,
    morale: 58,
    security: 18,
    goblins: 34,
    threatKnown: false,
    guardMode: "town",
    eventDone: false,
    actionDone: false,
    over: false,
    buildings: { palisade: false, watchtower: false, barracks: false, granary: false, irrigation: false, armoury: false },
    farmLaborNeed: 5,
    farms: Array.from({ length: 10 }, (_, index) => ({ id: index + 1, state: index === 0 ? "burned" : "active" })),
    event: null,
    eventHistory: [],
    log: [],
  });
  game.event = chooseEvent();
  addLog("You were elected mayor yesterday. This morning, Brindle Farm is ash.");
  render();
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("endWeekBtn").addEventListener("click", nextWeek);
  document.getElementById("newGameBtn").addEventListener("click", newGame);
  newGame();
});

