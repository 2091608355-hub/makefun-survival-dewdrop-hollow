// Dewdrop Hollow — a tiny survival tale.
// Original game written for this bounty. One player, one valley, three nights.
// Canvas 2D only, no libraries, no network, all art and sound drawn / made here.
(function () {
  'use strict';
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var VW = 1280, VH = 720, WORLD_W = 2400, WORLD_H = 1600;
  var params = new URLSearchParams(location.search);
  var demo = params.get('demo') || '';

  function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var rng = mulberry(20261130);
  function rand(a, b) { return a + rng() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
  function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }

  // ---------- audio: tiny synth, no files ----------
  var audio = null, muted = false;
  function ac() { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; } } return audio; }
  function tone(freq, dur, type, vol, slide) {
    if (muted) return; var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), c.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur);
  }
  function sfx(name) {
    if (name === 'chop') tone(180, 0.09, 'square', 0.08, 90);
    else if (name === 'pickup') { tone(660, 0.09, 'sine', 0.1); setTimeout(function () { tone(880, 0.1, 'sine', 0.1); }, 70); }
    else if (name === 'eat') { tone(520, 0.08, 'triangle', 0.12, 700); }
    else if (name === 'hit') tone(140, 0.12, 'sawtooth', 0.1, 70);
    else if (name === 'hurt') tone(220, 0.18, 'sawtooth', 0.12, 90);
    else if (name === 'build') { tone(330, 0.1, 'triangle', 0.12); setTimeout(function () { tone(495, 0.14, 'triangle', 0.12); }, 90); }
    else if (name === 'night') { tone(392, 0.3, 'sine', 0.09); setTimeout(function () { tone(311, 0.4, 'sine', 0.09); }, 200); }
    else if (name === 'dawn') { tone(523, 0.25, 'sine', 0.1); setTimeout(function () { tone(784, 0.35, 'sine', 0.1); }, 180); }
    else if (name === 'win') { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, 'triangle', 0.12); }, i * 130); }); }
  }

  // ---------- world ----------
  var pond = { x: 1850, y: 1150, rx: 260, ry: 150 };
  function inPond(x, y) { var dx = (x - pond.x) / pond.rx, dy = (y - pond.y) / pond.ry; return dx * dx + dy * dy < 1; }
  function freeSpot(margin) {
    for (var i = 0; i < 200; i++) { var x = rand(margin, WORLD_W - margin), y = rand(margin, WORLD_H - margin); if (!inPond(x, y) && dist(x, y, WORLD_W / 2, WORLD_H / 2) > 180) return { x: x, y: y }; }
    return { x: rand(200, WORLD_W - 200), y: rand(200, WORLD_H - 200) };
  }
  var nodes = [];
  function makeNode(kind) {
    var s = freeSpot(90);
    var base = { kind: kind, x: s.x, y: s.y, max: 3, hp: 3, sway: rand(0, 6.28), respawn: 0 };
    if (kind === 'rock') { base.max = 4; base.hp = 4; }
    if (kind === 'bush') { base.max = 2; base.hp = 2; }
    if (kind === 'tuft') { base.max = 1; base.hp = 1; }
    return base;
  }
  function seedWorld() {
    nodes = [];
    var kinds = [];
    for (var i = 0; i < 26; i++) kinds.push('tree');
    for (var j = 0; j < 16; j++) kinds.push('rock');
    for (var k = 0; k < 18; k++) kinds.push('bush');
    for (var m = 0; m < 22; m++) kinds.push('tuft');
    kinds.forEach(function (k) { nodes.push(makeNode(k)); });
  }
  var flowers = [], pebbles = [];
  for (var fi = 0; fi < 90; fi++) { var f = freeSpot(40); flowers.push({ x: f.x, y: f.y, c: pick(['#ff8fb3', '#ffd76a', '#c9a7ff', '#ffffff']), r: rand(2.5, 4.5) }); }
  for (var pi = 0; pi < 70; pi++) { var p = freeSpot(40); pebbles.push({ x: p.x, y: p.y, r: rand(2, 5) }); }

  // ---------- state ----------
  var state = 'menu';
  var player = { x: WORLD_W / 2, y: WORLD_H / 2, r: 20, hp: 100, hunger: 100, speed: 205, face: 1, swing: 0, hurtAt: -9, walk: 0 };
  var inv = { wood: 0, stone: 0, berry: 2, fiber: 0 };
  var buildings = [], enemies = [], parts = [], floats = [];
  var day = 1, clock = 0.08, dayLen = 100; // clock 0..1 = one full day
  var score = 0, kills = 0, gathered = 0, spawnTimer = 0, elapsed = 0;
  var keys = {}, mouse = { x: VW / 2, y: VH / 2, wx: 0, wy: 0, down: false };
  var cam = { x: 0, y: 0 };
  var buildSel = null, toastTimer = 0, lastPhase = 'day';
  var BUILD = {
    fire: { name: '🔥 Campfire', cost: { wood: 3, stone: 2 }, desc: 'Light + warmth, wisps keep away', key: '1' },
    fence: { name: '🪵 Fence', cost: { wood: 2 }, desc: 'Blocks thorn pups', key: '2' },
    patch: { name: '🫐 Berry Patch', cost: { fiber: 2, berry: 1 }, desc: 'Grows berries to pick', key: '3' },
    shelter: { name: '🏕️ Shelter', cost: { wood: 5, stone: 3 }, desc: 'Rest here to heal', key: '4' }
  };
  var INVDEF = [
    { k: 'wood', icon: '🪵', label: 'Wood' },
    { k: 'stone', icon: '🪏', label: 'Stone' },
    { k: 'berry', icon: '🫐', label: 'Berry' },
    { k: 'fiber', icon: '🌿', label: 'Fiber' }
  ];

  function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.style.opacity = 1; toastTimer = 2.6; }
  function phase() { if (clock < 0.42) return 'day'; if (clock < 0.55) return 'dusk'; if (clock < 0.92) return 'night'; return 'dawn'; }
  function phaseName() { var p = phase(); return p === 'day' ? 'Daytime' : p === 'dusk' ? 'Dusk — night is coming' : p === 'night' ? 'Night — stay by the fire' : 'Dawn'; }
  function isNight() { return phase() === 'night' || phase() === 'dusk'; }

  function addFloat(x, y, text, color) { floats.push({ x: x, y: y, text: text, color: color || '#fff', life: 1.1 }); }
  function burst(x, y, color, n) { for (var i = 0; i < (n || 10); i++) parts.push({ x: x, y: y, vx: rand(-90, 90), vy: rand(-120, 20), life: rand(0.4, 0.9), color: color, r: rand(2, 4.5) }); }
  function give(kind, n, x, y) { inv[kind] += n; gathered += n; score += n * 2; addFloat(x, y, '+' + n + ' ' + kind, '#ffe9a8'); sfx('pickup'); }

  function nearestNode() { var best = null, bd = 95; nodes.forEach(function (n) { if (n.hp <= 0) return; var d = dist(player.x, player.y, n.x, n.y); if (d < bd) { bd = d; best = n; } }); return best; }
  function nearestEnemy() { var best = null, bd = 105; enemies.forEach(function (e) { var d = dist(player.x, player.y, e.x, e.y); if (d < bd) { bd = d; best = e; } }); return best; }

  function doAction() {
    if (state !== 'playing') return;
    var en = nearestEnemy();
    if (en) {
      en.hp -= 2; en.flash = 0.15; player.swing = 0.22;
      en.x += (en.x - player.x) / dist(player.x, player.y, en.x, en.y) * 26 || 0;
      en.y += (en.y - player.y) / dist(player.x, player.y, en.x, en.y) * 26 || 0;
      burst(en.x, en.y, '#ffd76a', 8); sfx('hit');
      if (en.hp <= 0) { kills++; score += 25; addFloat(en.x, en.y, 'Defeated! +25', '#ffd76a'); burst(en.x, en.y, '#b48cff', 18); enemies.splice(enemies.indexOf(en), 1); }
      return;
    }
    var n = nearestNode(); if (!n) return;
    n.hp--; player.swing = 0.22; sfx('chop'); burst(n.x, n.y - 20, n.kind === 'tree' ? '#8a5a2b' : '#cfd8dc', 6);
    if (n.hp <= 0) {
      n.respawn = 22;
      if (n.kind === 'tree') give('wood', 2, n.x, n.y);
      else if (n.kind === 'rock') give('stone', 2, n.x, n.y);
      else if (n.kind === 'bush') give('berry', 3, n.x, n.y);
      else give('fiber', 2, n.x, n.y);
    }
  }
  function eatBerry() {
    if (inv.berry <= 0) { toast('No berries — pick a berry bush first'); return; }
    inv.berry--; player.hunger = clamp(player.hunger + 28, 0, 100); player.hp = clamp(player.hp + 6, 0, 100);
    addFloat(player.x, player.y - 34, 'Yum! +28 food', '#ffb3c1'); sfx('eat'); burst(player.x, player.y - 10, '#ff8fb3', 8);
  }
  function canAfford(cost) { return Object.keys(cost).every(function (k) { return inv[k] >= cost[k]; }); }
  function pay(cost) { Object.keys(cost).forEach(function (k) { inv[k] -= cost[k]; }); }
  function tryPlace(wx, wy) {
    if (!buildSel) return;
    var def = BUILD[buildSel];
    if (dist(wx, wy, player.x, player.y) > 210) { toast('Too far — build closer to Pip'); return; }
    if (inPond(wx, wy)) { toast('Too wet to build in the pond'); return; }
    if (!canAfford(def.cost)) { toast('Not enough materials for ' + def.name); return; }
    pay(def.cost); buildings.push({ kind: buildSel, x: wx, y: wy, hp: 60, grow: 0, lit: true });
    score += 15; sfx('build'); burst(wx, wy, '#ffd76a', 16);
    toast(def.name.replace(/^[^\s]+\s/, '') + ' built! +15');
  }

  function spawnEnemy() {
    var kinds = day === 1 ? ['wisp', 'wisp', 'pup'] : day === 2 ? ['wisp', 'pup', 'pup'] : ['wisp', 'pup', 'brute'];
    var kind = pick(kinds);
    var a = rand(0, Math.PI * 2), d = rand(420, 560);
    var x = clamp(player.x + Math.cos(a) * d, 60, WORLD_W - 60), y = clamp(player.y + Math.sin(a) * d, 60, WORLD_H - 60);
    var base = { kind: kind, x: x, y: y, hp: kind === 'brute' ? 12 : kind === 'pup' ? 6 : 3, max: kind === 'brute' ? 12 : kind === 'pup' ? 6 : 3, speed: kind === 'wisp' ? 125 : kind === 'pup' ? 95 : 70, dmg: kind === 'brute' ? 14 : kind === 'pup' ? 9 : 6, r: kind === 'brute' ? 26 : kind === 'pup' ? 21 : 16, atk: 0, flash: 0, wob: rand(0, 6) };
    enemies.push(base);
  }

  // ---------- update ----------
  var last = performance.now();
  function update(dt) {
    if (state !== 'playing') return;
    elapsed += dt;
    var oldClock = clock;
    clock += dt / dayLen;
    if (clock >= 1) { clock -= 1; day++; sfx('dawn'); toast('Day ' + day + ' — you survived the night! +100'); score += 100; if (day >= 4) { winGame(); return; } }
    var ph = phase();
    if (ph !== lastPhase) { lastPhase = ph; if (ph === 'dusk') { toast('Dusk — night creatures are waking'); sfx('night'); } if (ph === 'night') toast('Night! Stay near a campfire'); }
    // movement
    var mx = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    var my = (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) - (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0);
    if (mx || my) { var len = Math.hypot(mx, my); player.x = clamp(player.x + mx / len * player.speed * dt, 30, WORLD_W - 30); player.y = clamp(player.y + my / len * player.speed * dt, 30, WORLD_H - 30); player.face = mx !== 0 ? mx : player.face; player.walk += dt * 9; if (inPond(player.x, player.y)) { player.x = clamp(player.x - mx / len * player.speed * dt * 1.4, 30, WORLD_W - 30); player.y = clamp(player.y - my / len * player.speed * dt * 1.4, 30, WORLD_H - 30); } }
    player.swing = Math.max(0, player.swing - dt);
    // hunger / health
    player.hunger = clamp(player.hunger - dt * (isNight() ? 0.62 : 0.45), 0, 100);
    if (player.hunger <= 0) player.hp = clamp(player.hp - dt * 3, 0, 100);
    else if (player.hunger > 50) player.hp = clamp(player.hp + dt * 0.7, 0, 100);
    var nearFire = buildings.some(function (b) { return b.kind === 'fire' && dist(player.x, player.y, b.x, b.y) < 150; });
    var nearShelter = buildings.some(function (b) { return b.kind === 'shelter' && dist(player.x, player.y, b.x, b.y) < 130; });
    if (nearFire) player.hp = clamp(player.hp + dt * 1.6, 0, 100);
    if (nearShelter) { player.hp = clamp(player.hp + dt * 2.2, 0, 100); player.hunger = clamp(player.hunger - dt * 0.1, 0, 100); }
    if (player.hp <= 0) { gameOver(); return; }
    // nodes respawn + berry patches grow
    nodes.forEach(function (n) { if (n.hp <= 0) { n.respawn -= dt; if (n.respawn <= 0) { var s = freeSpot(90); n.x = s.x; n.y = s.y; n.hp = n.max; } } });
    buildings.forEach(function (b) { if (b.kind === 'patch') b.grow = Math.min(1, b.grow + dt / 45); });
    // enemies
    if (isNight()) { spawnTimer -= dt; var cap = 2 + day * 2; if (spawnTimer <= 0 && enemies.length < cap) { spawnEnemy(); spawnTimer = rand(4, 7); } }
    else if (enemies.length && phase() === 'day') { enemies.forEach(function (e) { e.hp -= dt * 0.5; }); enemies = enemies.filter(function (e) { return e.hp > 0; }); }
    enemies.forEach(function (e) {
      e.flash = Math.max(0, e.flash - dt); e.atk = Math.max(0, e.atk - dt); e.wob += dt * 4;
      var fire = null; buildings.forEach(function (b) { if (b.kind === 'fire' && dist(e.x, e.y, b.x, b.y) < 170) fire = b; });
      var d = dist(e.x, e.y, player.x, player.y);
      var tx = player.x, ty = player.y;
      if (fire && e.kind === 'wisp') { tx = e.x + (e.x - fire.x); ty = e.y + (e.y - fire.y); }
      var dx = tx - e.x, dy = ty - e.y, l = Math.hypot(dx, dy) || 1;
      e.x += dx / l * e.speed * dt; e.y += dy / l * e.speed * dt;
      // fences block
      buildings.forEach(function (b) { if (b.kind === 'fence') { var fd = dist(e.x, e.y, b.x, b.y); if (fd < 34) { e.x = b.x + (e.x - b.x) / fd * 34; e.y = b.y + (e.y - b.y) / fd * 34; } } });
      if (d < e.r + player.r + 4 && e.atk <= 0) { player.hp = clamp(player.hp - e.dmg, 0, 100); e.atk = 0.9; player.hurtAt = elapsed; sfx('hurt'); burst(player.x, player.y, '#ff5d6c', 10); addFloat(player.x, player.y - 34, '-' + e.dmg + ' HP', '#ff8a7a'); }
    });
    // patches: walk over a grown patch to harvest
    buildings.forEach(function (b) { if (b.kind === 'patch' && b.grow >= 1 && dist(player.x, player.y, b.x, b.y) < 44) { b.grow = 0; give('berry', 3, b.x, b.y - 20); } });
    // particles / floats
    parts.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; });
    parts = parts.filter(function (p) { return p.life > 0; });
    floats.forEach(function (f) { f.y -= 26 * dt; f.life -= dt; });
    floats = floats.filter(function (f) { return f.life > 0; });
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) document.getElementById('toast').style.opacity = 0; }
    cam.x = clamp(player.x - VW / 2, 0, WORLD_W - VW); cam.y = clamp(player.y - VH / 2, 0, WORLD_H - VH);
  }

  function winGame() { state = 'win'; sfx('win'); showPanel('win'); }
  function gameOver() { state = 'over'; sfx('hurt'); showPanel('over'); }

  // ---------- drawing ----------
  function skyColors() {
    var p = phase();
    if (p === 'day') return { tint: 'rgba(255,214,110,0.05)', amb: 0 };
    if (p === 'dusk') return { tint: 'rgba(255,120,60,0.16)', amb: 0.12 };
    if (p === 'night') return { tint: 'rgba(8,12,48,0.42)', amb: 0.38 };
    return { tint: 'rgba(255,170,120,0.10)', amb: 0.08 };
  }
  function drawTree(x, y, s) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#6b4423'; ctx.fillRect(-5, -6, 10, 26);
    ctx.fillStyle = '#2f7a3d'; ctx.beginPath(); ctx.arc(0, -22, 26 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#3f9a4d'; ctx.beginPath(); ctx.arc(-11, -30, 17 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#57b25e'; ctx.beginPath(); ctx.arc(10, -32, 14 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(12, -24, 3, 0, 7); ctx.arc(-6, -38, 3, 0, 7); ctx.fill();
    ctx.restore();
  }
  function drawPlayer() {
    var bob = Math.sin(player.walk) * 2.5;
    var hurt = elapsed - player.hurtAt < 0.25;
    ctx.save(); ctx.translate(player.x, player.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 18, 20, 7, 0, 0, 7); ctx.fill();
    // tail
    ctx.fillStyle = '#e8862e'; ctx.beginPath(); ctx.ellipse(-player.face * 20, 6, 14, 8, player.face * 0.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-player.face * 28, 8, 7, 5, 0, 0, 7); ctx.fill();
    // body
    ctx.fillStyle = hurt ? '#ff9a9a' : '#f08a2e'; ctx.beginPath(); ctx.ellipse(0, 2, 17, 19, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3dd'; ctx.beginPath(); ctx.ellipse(player.face * 5, 8, 10, 11, 0, 0, 7); ctx.fill();
    // head + ears + scarf
    ctx.fillStyle = hurt ? '#ff9a9a' : '#f08a2e'; ctx.beginPath(); ctx.arc(0, -20, 15, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-13, -28); ctx.lineTo(-9, -42); ctx.lineTo(-3, -30); ctx.fill();
    ctx.beginPath(); ctx.moveTo(13, -28); ctx.lineTo(9, -42); ctx.lineTo(3, -30); ctx.fill();
    ctx.fillStyle = '#3f9a4d'; ctx.fillRect(-15, -9, 30, 6);
    ctx.fillStyle = '#2f7a3d'; ctx.fillRect(player.face * 10, -9, 8, 12);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(player.face * 6, -22, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#241505'; ctx.beginPath(); ctx.arc(player.face * 7, -22, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#241505'; ctx.beginPath(); ctx.arc(player.face * 14, -16, 2, 0, 7); ctx.fill();
    // stick / tool when swinging
    if (player.swing > 0) { ctx.save(); ctx.translate(player.face * 16, -4); ctx.rotate(player.face * (1 - player.swing * 4)); ctx.fillStyle = '#8a5a2b'; ctx.fillRect(0, -4, 26, 5); ctx.fillStyle = '#cfd8dc'; ctx.fillRect(22, -7, 10, 11); ctx.restore(); }
    ctx.restore();
  }
  function drawEnemy(e) {
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(e.wob) * 3);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, e.r - 2, e.r, 6, 0, 0, 7); ctx.fill();
    if (e.kind === 'wisp') {
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#5b4a8a'; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7); ctx.fill();
      ctx.fillStyle = '#b48cff'; ctx.beginPath(); ctx.arc(-5, -4, 5, 0, 7); ctx.arc(6, -4, 5, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff5d6c'; ctx.beginPath(); ctx.arc(-5, -4, 2, 0, 7); ctx.arc(6, -4, 2, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(180,140,255,0.5)'; ctx.beginPath(); ctx.arc(0, 6, 7, 0, 7); ctx.fill();
    } else if (e.kind === 'pup') {
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#4a3b5e'; ctx.beginPath(); ctx.ellipse(0, 0, e.r, e.r * 0.75, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(-8, -24); ctx.lineTo(-2, -13); ctx.fill();
      ctx.beginPath(); ctx.moveTo(12, -12); ctx.lineTo(8, -24); ctx.lineTo(2, -13); ctx.fill();
      ctx.fillStyle = '#ff5d6c'; ctx.beginPath(); ctx.arc(-6, -3, 2.6, 0, 7); ctx.arc(7, -3, 2.6, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(0, 12); ctx.lineTo(4, 8); ctx.fill();
    } else {
      ctx.fillStyle = e.flash > 0 ? '#fff' : '#33264d'; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7); ctx.fill();
      ctx.fillStyle = '#b48cff'; for (var i = 0; i < 6; i++) { var a = i * 1.05; ctx.beginPath(); ctx.moveTo(Math.cos(a) * e.r * 0.8, Math.sin(a) * e.r * 0.8); ctx.lineTo(Math.cos(a) * (e.r + 10), Math.sin(a) * (e.r + 10)); ctx.lineTo(Math.cos(a + 0.3) * e.r * 0.8, Math.sin(a + 0.3) * e.r * 0.8); ctx.fill(); }
      ctx.fillStyle = '#ff5d6c'; ctx.beginPath(); ctx.arc(-8, -4, 3.4, 0, 7); ctx.arc(8, -4, 3.4, 0, 7); ctx.fill();
    }
    // hp bar
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-18, -e.r - 14, 36, 5);
    ctx.fillStyle = '#ff5d6c'; ctx.fillRect(-18, -e.r - 14, 36 * (e.hp / e.max), 5);
    ctx.restore();
  }
  function drawNode(n) {
    var sway = Math.sin(elapsed * 1.2 + n.sway) * 2;
    if (n.kind === 'tree') drawTree(n.x + sway, n.y, 1);
    else if (n.kind === 'rock') { ctx.fillStyle = '#9aa5ad'; ctx.beginPath(); ctx.ellipse(n.x, n.y, 24, 18, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#c3ced4'; ctx.beginPath(); ctx.ellipse(n.x - 6, n.y - 6, 12, 8, -0.4, 0, 7); ctx.fill(); }
    else if (n.kind === 'bush') { ctx.fillStyle = '#2f7a3d'; ctx.beginPath(); ctx.arc(n.x, n.y, 20, 0, 7); ctx.arc(n.x + 14, n.y + 4, 14, 0, 7); ctx.fill(); ctx.fillStyle = '#7a5cff'; for (var i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(n.x - 12 + i * 7, n.y - 6 + (i % 2) * 9, 4, 0, 7); ctx.fill(); } }
    else { ctx.strokeStyle = '#3f9a4d'; ctx.lineWidth = 3; for (var j = 0; j < 5; j++) { ctx.beginPath(); ctx.moveTo(n.x - 10 + j * 5, n.y + 8); ctx.quadraticCurveTo(n.x - 12 + j * 5 + sway, n.y - 12, n.x - 6 + j * 5 + sway, n.y - 14); ctx.stroke(); } }
    if (n.hp < n.max) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(n.x - 16, n.y - 52, 32, 5); ctx.fillStyle = '#ffd76a'; ctx.fillRect(n.x - 16, n.y - 52, 32 * (n.hp / n.max), 5); }
  }
  function drawBuilding(b) {
    if (b.kind === 'fire') {
      ctx.fillStyle = '#7a7a7a'; for (var i = 0; i < 6; i++) { var a = i * 1.05; ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 16, b.y + Math.sin(a) * 10, 6, 0, 7); ctx.fill(); }
      var fl = 16 + Math.sin(elapsed * 9) * 4;
      ctx.fillStyle = '#ff9d4d'; ctx.beginPath(); ctx.moveTo(b.x, b.y - 34 - fl); ctx.quadraticCurveTo(b.x + 14, b.y - 10, b.x, b.y + 4); ctx.quadraticCurveTo(b.x - 14, b.y - 10, b.x, b.y - 34 - fl); ctx.fill();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.moveTo(b.x, b.y - 22 - fl * 0.5); ctx.quadraticCurveTo(b.x + 8, b.y - 6, b.x, b.y + 4); ctx.quadraticCurveTo(b.x - 8, b.y - 6, b.x, b.y - 22 - fl * 0.5); ctx.fill();
      var g = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, 170); g.addColorStop(0, 'rgba(255,180,80,0.28)'); g.addColorStop(1, 'rgba(255,180,80,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, 170, 0, 7); ctx.fill();
    } else if (b.kind === 'fence') {
      ctx.fillStyle = '#8a5a2b'; ctx.fillRect(b.x - 26, b.y - 8, 52, 8); ctx.fillRect(b.x - 26, b.y + 6, 52, 8);
      ctx.fillStyle = '#a06a35'; ctx.fillRect(b.x - 24, b.y - 18, 7, 34); ctx.fillRect(b.x - 3, b.y - 18, 7, 34); ctx.fillRect(b.x + 17, b.y - 18, 7, 34);
    } else if (b.kind === 'patch') {
      ctx.fillStyle = '#5a3d22'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 8, 28, 10, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#2f7a3d'; ctx.beginPath(); ctx.arc(b.x, b.y, 16, 0, 7); ctx.arc(b.x + 12, b.y + 4, 11, 0, 7); ctx.fill();
      if (b.grow >= 1) { ctx.fillStyle = '#7a5cff'; for (var k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(b.x - 10 + k * 7, b.y - 4 + (k % 2) * 7, 3.6, 0, 7); ctx.fill(); } }
      else { ctx.fillStyle = '#ffd76a'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('growing ' + Math.round(b.grow * 100) + '%', b.x, b.y - 24); }
    } else {
      ctx.fillStyle = '#c98f4e'; ctx.beginPath(); ctx.moveTo(b.x - 34, b.y + 14); ctx.lineTo(b.x, b.y - 30); ctx.lineTo(b.x + 34, b.y + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a5a2b'; ctx.fillRect(b.x - 34, b.y + 12, 68, 8);
      ctx.fillStyle = '#fff3dd'; ctx.beginPath(); ctx.arc(b.x, b.y + 2, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#241505'; ctx.beginPath(); ctx.arc(b.x - 3, b.y, 1.6, 0, 7); ctx.arc(b.x + 3, b.y, 1.6, 0, 7); ctx.fill();
    }
  }
  function render() {
    ctx.clearRect(0, 0, VW, VH);
    // sky-time sun / moon in the corner of the world view
    var sky = ctx.createLinearGradient(0, 0, 0, VH);
    var p = phase();
    if (p === 'day') { sky.addColorStop(0, '#8ec9ee'); sky.addColorStop(1, '#cfeec2'); }
    else if (p === 'dusk') { sky.addColorStop(0, '#ff9d6c'); sky.addColorStop(1, '#7a5a8a'); }
    else if (p === 'night') { sky.addColorStop(0, '#0b1030'); sky.addColorStop(1, '#1d2b52'); }
    else { sky.addColorStop(0, '#ffd9a0'); sky.addColorStop(1, '#9ec9ee'); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, VH);
    ctx.save(); ctx.translate(-cam.x, -cam.y);
    // ground
    ctx.fillStyle = '#79b264'; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.fillStyle = '#6aa857'; for (var gx = 0; gx < WORLD_W; gx += 120) for (var gy = 0; gy < WORLD_H; gy += 120) { if ((gx / 120 + gy / 120) % 2 === 0) ctx.fillRect(gx, gy, 120, 120); }
    // pond
    ctx.fillStyle = '#4fa8d8'; ctx.beginPath(); ctx.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7cc8e8'; ctx.beginPath(); ctx.ellipse(pond.x - 40, pond.y - 20, pond.rx * 0.7, pond.ry * 0.55, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✦ Dewdrop Pond — drink, rest, watch the fireflies ✦', pond.x, pond.y + 4);
    flowers.forEach(function (f) { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); });
    pebbles.forEach(function (q) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill(); });
    // world border of soft trees
    ctx.fillStyle = '#2f5a35'; for (var bx = 0; bx <= WORLD_W; bx += 90) { drawTree(bx, 18, 1.1); drawTree(bx, WORLD_H - 18, 1.1); }
    for (var by = 90; by < WORLD_H; by += 90) { drawTree(18, by, 1.1); drawTree(WORLD_W - 18, by, 1.1); }
    var drawables = [];
    nodes.forEach(function (n) { if (n.hp > 0) drawables.push({ y: n.y, fn: function () { drawNode(n); } }); });
    buildings.forEach(function (b) { drawables.push({ y: b.y, fn: function () { drawBuilding(b); } }); });
    enemies.forEach(function (e) { drawables.push({ y: e.y, fn: function () { drawEnemy(e); } }); });
    drawables.push({ y: player.y, fn: drawPlayer });
    drawables.sort(function (a, b) { return a.y - b.y; });
    drawables.forEach(function (d) { d.fn(); });
    // fireflies at night
    if (isNight()) { ctx.fillStyle = '#d8ff9a'; for (var fi2 = 0; fi2 < 26; fi2++) { var fx = (fi2 * 173 + elapsed * 22) % WORLD_W, fy = 200 + (fi2 * 97) % 1100 + Math.sin(elapsed + fi2) * 18; ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(elapsed * 2 + fi2)); ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
    // particles / floats
    parts.forEach(function (pt) { ctx.globalAlpha = clamp(pt.life, 0, 1); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, 7); ctx.fill(); });
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    floats.forEach(function (f) { ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); });
    ctx.globalAlpha = 1;
    // build ghost
    if (buildSel && state === 'playing') {
      ctx.globalAlpha = 0.55; drawBuilding({ kind: buildSel, x: mouse.wx, y: mouse.wy, grow: 1 }); ctx.globalAlpha = 1;
      ctx.strokeStyle = dist(mouse.wx, mouse.wy, player.x, player.y) > 210 ? '#ff5d6c' : '#ffd76a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(mouse.wx, mouse.wy, 34, 0, 7); ctx.stroke();
    }
    // nearest interactable highlight
    if (state === 'playing') { var nn = nearestNode() || nearestEnemy(); if (nn) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(nn.x, nn.y, 34, 0, 7); ctx.stroke(); } }
    ctx.restore();
    // night tint + stars
    var sc = skyColors();
    if (sc.amb > 0) { ctx.fillStyle = 'rgba(8,12,48,' + sc.amb + ')'; ctx.fillRect(0, 0, VW, VH); if (p === 'night') { ctx.fillStyle = '#fff'; for (var si = 0; si < 60; si++) { ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(si * 1.7 + elapsed * 0.4)); ctx.fillRect((si * 211) % VW, (si * 137) % 260, 2, 2); } ctx.globalAlpha = 1; } }
    else { ctx.fillStyle = sc.tint; ctx.fillRect(0, 0, VW, VH); }
    // sun / moon dial
    var ang = clock * Math.PI * 2 - Math.PI / 2;
    var cx = VW - 90, cy = 86, r = 52;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    var sx = cx + Math.cos(ang) * r, sy = cy + Math.sin(ang) * r;
    ctx.fillStyle = p === 'night' ? '#f4f1de' : '#ffd76a'; ctx.beginPath(); ctx.arc(sx, sy, 13, 0, 7); ctx.fill();
    if (p === 'night') { ctx.fillStyle = '#c9c4a8'; ctx.beginPath(); ctx.arc(sx - 4, sy - 3, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p === 'night' ? '🌙 night' : '☀️ day', cx, cy + r + 18);
    // vignette
    var vg = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.42, VW / 2, VH / 2, VH * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.28)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  }

  // ---------- HUD ----------
  function renderHud() {
    document.getElementById('hpFill').style.width = player.hp + '%';
    document.getElementById('hpText').textContent = Math.round(player.hp) + ' / 100';
    document.getElementById('hungerFill').style.width = player.hunger + '%';
    document.getElementById('hungerText').textContent = Math.round(player.hunger) + ' / 100';
    document.getElementById('spiritFill').style.width = Math.min(100, (day - 1) * 33 + clock * 33) + '%';
    document.getElementById('spiritText').textContent = day >= 4 ? 'Dawn is here!' : 'Night ' + day + ' of 3';
    document.getElementById('dayLabel').textContent = 'Day ' + day;
    document.getElementById('clockIcon').textContent = isNight() ? '🌙' : '☀️';
    document.getElementById('clockText').textContent = phaseName();
    document.getElementById('clockFill').style.width = Math.round(clock * 100) + '%';
    document.getElementById('score').textContent = score;
    var invEl = document.getElementById('inventory');
    invEl.innerHTML = INVDEF.map(function (d) { return '<div class="slot"><span class="key">' + (d.k === 'berry' ? 'E eat' : '') + '</span><b>' + inv[d.k] + '</b><span>' + d.icon + '</span><small>' + d.label + '</small></div>'; }).join('') +
      '<div class="slot"><span>⚔️</span><small>' + kills + ' beaten</small></div>';
    var bb = document.getElementById('buildbar');
    bb.innerHTML = Object.keys(BUILD).map(function (k) {
      var d = BUILD[k], ok = canAfford(d.cost);
      var cost = Object.keys(d.cost).map(function (c) { return d.cost[c] + ' ' + c; }).join(' + ');
      return '<button class="build-btn' + (buildSel === k ? ' active' : '') + '" data-build="' + k + '" ' + (ok ? '' : 'disabled') + '>' + d.name + '<small>' + cost + ' · key ' + d.key + '</small>' + d.desc + '</button>';
    }).join('');
    bb.querySelectorAll('button').forEach(function (btn) { btn.addEventListener('click', function (ev) { ev.stopPropagation(); var k = btn.getAttribute('data-build'); buildSel = buildSel === k ? null : k; if (buildSel) toast('Click the ground near Pip to place it'); renderHud(); }); });
  }

  // ---------- panels ----------
  function showPanel(kind) {
    var ov = document.getElementById('overlay');
    if (kind === 'menu') {
      ov.innerHTML = '<div class="panel"><div class="big">🦊🌿</div><h1>Dewdrop <span>Hollow</span></h1><p>You are <b>Pip</b>, a small amber fox keeping the last warm valley alive. Gather wood, stone, berries and fibre by day. Build a campfire, fences and a shelter. When night falls, shade wisps and thorn pups come hunting — survive <b>3 nights</b> to see the dawn.</p><div class="keys"><span>WASD / arrows — move</span><span>Click / Space — gather &amp; fight</span><span>E — eat a berry</span><span>1–4 — choose a build</span><span>P — pause</span></div><button id="startBtn">▶ Start surviving</button><p style="font-size:12px;color:#b9d4bd">A wholly original game — art, sound and story made here, no copied assets.</p></div>';
      document.getElementById('startBtn').addEventListener('click', startGame);
    } else if (kind === 'over') {
      ov.innerHTML = '<div class="panel"><div class="big">🌙</div><h1>Night took Pip…</h1><p>You survived <b>' + (day - 1) + ' night(s)</b>, gathered <b>' + gathered + '</b> things and beat <b>' + kills + '</b> creatures. Score <b>' + score + '</b>. The valley is still waiting — try again at dawn.</p><button id="againBtn">↻ Try again</button></div>';
      document.getElementById('againBtn').addEventListener('click', function () { resetGame(); startGame(); });
    } else if (kind === 'win') {
      ov.innerHTML = '<div class="panel"><div class="big">🌅🦊</div><h1>Dawn breaks!</h1><p>Pip survived all <b>3 nights</b> in Dewdrop Hollow. Score <b>' + score + '</b> · ' + gathered + ' gathered · ' + kills + ' creatures beaten. The campfire is still warm, and the valley is yours.</p><button id="againBtn">↻ Play again</button></div>';
      document.getElementById('againBtn').addEventListener('click', function () { resetGame(); startGame(); });
    } else if (kind === 'pause') {
      ov.innerHTML = '<div class="panel"><h1>Paused</h1><p>Take a breath, Pip. The valley waits.</p><button id="resumeBtn">▶ Keep playing</button></div>';
      document.getElementById('resumeBtn').addEventListener('click', function () { state = 'playing'; ov.innerHTML = ''; });
    }
  }
  function resetGame() {
    seedWorld(); buildings = []; enemies = []; parts = []; floats = [];
    player.x = WORLD_W / 2; player.y = WORLD_H / 2; player.hp = 100; player.hunger = 100;
    inv = { wood: 0, stone: 0, berry: 2, fiber: 0 };
    day = 1; clock = 0.08; score = 0; kills = 0; gathered = 0; spawnTimer = 3; buildSel = null; lastPhase = 'day';
  }
  function startGame() { document.getElementById('overlay').innerHTML = ''; state = 'playing'; ac(); toast('Day 1 — gather by daylight, build before dark'); renderHud(); }
  function applyDemo() {
    if (!demo) return;
    resetGame(); state = 'playing'; document.getElementById('overlay').innerHTML = '';
    inv = { wood: 9, stone: 7, berry: 6, fiber: 5 };
    if (demo === 'night') { clock = 0.68; for (var i = 0; i < 3; i++) spawnEnemy(); buildings.push({ kind: 'fire', x: player.x + 110, y: player.y + 60, hp: 60, grow: 0, lit: true }); buildings.push({ kind: 'fence', x: player.x - 120, y: player.y + 40, hp: 60, grow: 0, lit: true }); enemies.forEach(function (e, idx) { e.x = player.x + 170 + idx * 60; e.y = player.y - 40 + idx * 50; }); }
    else if (demo === 'dusk') { clock = 0.48; spawnEnemy(); enemies[0].x = player.x + 150; enemies[0].y = player.y - 30; buildings.push({ kind: 'fire', x: player.x - 130, y: player.y + 70, hp: 60, grow: 0, lit: true }); }
    else if (demo === 'build') { clock = 0.2; buildings.push({ kind: 'fire', x: player.x + 130, y: player.y + 50, hp: 60, grow: 0, lit: true }); buildings.push({ kind: 'shelter', x: player.x - 150, y: player.y - 60, hp: 60, grow: 0, lit: true }); buildings.push({ kind: 'patch', x: player.x + 60, y: player.y - 120, hp: 60, grow: 1, lit: true }); buildings.push({ kind: 'fence', x: player.x - 60, y: player.y + 110, hp: 60, grow: 0, lit: true }); buildSel = 'fire'; }
    else { clock = 0.18; }
    renderHud();
  }

  // ---------- input ----------
  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (e.code === 'Space') { e.preventDefault(); doAction(); }
    if (e.code === 'KeyE') eatBerry();
    if (e.code === 'KeyM') { muted = !muted; toast(muted ? 'Sound off' : 'Sound on'); }
    if (e.code === 'KeyP') { if (state === 'playing') { state = 'paused'; showPanel('pause'); } else if (state === 'paused') { state = 'playing'; document.getElementById('overlay').innerHTML = ''; } }
    if (e.code === 'KeyR' && (state === 'over' || state === 'win')) { resetGame(); startGame(); }
    if (e.code === 'Digit1') buildSel = buildSel === 'fire' ? null : 'fire';
    if (e.code === 'Digit2') buildSel = buildSel === 'fence' ? null : 'fence';
    if (e.code === 'Digit3') buildSel = buildSel === 'patch' ? null : 'patch';
    if (e.code === 'Digit4') buildSel = buildSel === 'shelter' ? null : 'shelter';
    if (e.code === 'Escape') buildSel = null;
    renderHud();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  function toWorld(ev) { var r = canvas.getBoundingClientRect(); mouse.x = (ev.clientX - r.left) * VW / r.width; mouse.y = (ev.clientY - r.top) * VH / r.height; mouse.wx = mouse.x + cam.x; mouse.wy = mouse.y + cam.y; }
  canvas.addEventListener('mousemove', toWorld);
  canvas.addEventListener('mousedown', function (ev) { toWorld(ev); if (state !== 'playing') return; if (buildSel) tryPlace(mouse.wx, mouse.wy); else doAction(); renderHud(); });

  // ---------- loop ----------
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state === 'playing') update(dt);
    render(); renderHud();
    requestAnimationFrame(frame);
  }
  // Small read-only handle for automated play-testing (does not change gameplay).
  window.__dewdrop = { player: player, get inv() { return inv; }, get buildings() { return buildings; }, get enemies() { return enemies; }, get nodes() { return nodes; }, get state() { return state; }, get day() { return day; }, get score() { return score; }, start: startGame, action: doAction, eat: eatBerry, place: tryPlace, selectBuild: function (k) { buildSel = k; }, spawn: spawnEnemy };
  seedWorld(); showPanel('menu'); renderHud(); applyDemo();
  requestAnimationFrame(function (t) { last = t; requestAnimationFrame(frame); });
})();
