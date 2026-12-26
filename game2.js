(function () {
  "use strict";

  var canvas = document.getElementById("game-canvas");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  var againBtn = document.getElementById("play-again");

  var COLORS = [
    {
      main: "#22d3ee",
      soft: "rgba(34, 211, 238, 0.20)",
      glow: "rgba(34, 211, 238, 0.65)",
      bg0: "#04131d",
      bg1: "#02060b",
      grid: "rgba(34, 211, 238, 0.10)",
      ground: "#07131d",
      label: "PLAYER 1",
      key: "W / TAP LEFT"
    },
    {
      main: "#f472b6",
      soft: "rgba(244, 114, 182, 0.20)",
      glow: "rgba(244, 114, 182, 0.65)",
      bg0: "#1a0714",
      bg1: "#07030a",
      grid: "rgba(244, 114, 182, 0.10)",
      ground: "#180a15",
      label: "PLAYER 2",
      key: "↑ / TAP RIGHT"
    }
  ];

  var SPEED = 340;          // horizontal auto-run speed (px/s)
  var GRAVITY = 2400;       // px/s²
  var JUMP_V = 790;         // jump impulse (px/s)
  var PLAYER_SIZE = 34;
  var GROUND_H = 64;
  var BASE_LEAD = 130;
  var FINISH_X = 7200;
  var STEP = 1 / 120;
  var ROT_SPEED = 9.6;

  var W = 0;
  var H = 0;
  var DPR = 1;
  var lead = BASE_LEAD;

  var state = {
    seed: 0,
    course: null,
    players: [],
    phase: "countdown",
    countdown: 0,
    goFlash: 0,
    winner: -1,
    particles: [],
    time: 0,
    firstPlayer: 0
  };

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function randomSeed() {
    return (Math.random() * 0xffffffff) >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRect(x, y, w, h, r) {
    var radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function buildCourse(seed) {
    var rng = mulberry32(seed);
    var patterns = [
      function (x) { return [{ type: "spike", x: x, w: 36, h: 38 }]; },
      function (x) { return [{ type: "spike", x: x, w: 36, h: 38 }, { type: "spike", x: x + 34, w: 36, h: 38 }]; },
      function (x) { return [{ type: "block", x: x, w: 48, h: 46 }]; },
      function (x) { return [{ type: "block", x: x, w: 48, h: 78 }]; },
      function (x) { return [{ type: "spike", x: x, w: 36, h: 38 }, { type: "block", x: x + 40, w: 48, h: 48 }]; },
      function (x) { return [{ type: "block", x: x, w: 48, h: 46 }, { type: "block", x: x + 52, w: 48, h: 46 }]; }
    ];
    var obstacles = [];
    var checkpoints = [0];
    var targets = [FINISH_X * 0.25, FINISH_X * 0.5, FINISH_X * 0.75];
    var nextTarget = 0;
    var x = 760;
    var last = -1;

    while (x < FINISH_X - 520) {
      var p = Math.floor(rng() * patterns.length);
      if (p === last) {
        p = (p + 1 + Math.floor(rng() * (patterns.length - 1))) % patterns.length;
      }

      var parts = patterns[p](x);
      var end = x;
      for (var i = 0; i < parts.length; i++) {
        obstacles.push(parts[i]);
        end = Math.max(end, parts[i].x + parts[i].w);
      }
      last = p;

      var gap = 245 + Math.floor(rng() * 110);
      if (nextTarget < targets.length && end + gap * 0.5 >= targets[nextTarget]) {
        checkpoints.push(Math.round(end + gap * 0.42));
        nextTarget++;
      }
      x = end + gap;
    }

    return { obstacles: obstacles, checkpoints: checkpoints, finishX: FINISH_X };
  }

  function makePlayer(index) {
    return {
      index: index,
      x: 0,
      y: 0,
      vy: 0,
      onGround: true,
      rot: 0,
      crashes: 0,
      finished: false,
      camX: -lead,
      flash: 0,
      shake: 0
    };
  }

  function startRace(seed) {
    state.seed = seed >>> 0;
    state.course = buildCourse(state.seed);
    state.players = [makePlayer(0), makePlayer(1)];

    var groundY = H - GROUND_H;
    for (var i = 0; i < 2; i++) {
      var p = state.players[i];
      p.y = groundY - PLAYER_SIZE;
      p.camX = p.x - lead;
    }

    state.phase = "countdown";
    state.countdown = 3;
    state.goFlash = 0;
    state.winner = -1;
    state.firstPlayer = state.seed % 2;
    state.particles = [];
    state.time = 0;
    if (againBtn) againBtn.hidden = true;
  }

  function spawnParticles(x, y, color, count, power, gravity) {
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = power * (0.35 + Math.random() * 0.8);
      var life = 0.45 + Math.random() * 0.45;
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - power * 0.25,
        gravity: gravity,
        life: life,
        maxLife: life,
        color: color,
        size: 2 + Math.random() * 3.5
      });
    }
  }

  function spawnConfetti() {
    var fx = state.course.finishX;
    for (var i = 0; i < 90; i++) {
      var side = i % 2;
      var life = 1.2 + Math.random() * 1.2;
      state.particles.push({
        x: fx - 120 + (Math.random() - 0.5) * 420,
        y: 30 + Math.random() * Math.max(80, (H - GROUND_H) * 0.6),
        vx: (Math.random() - 0.5) * 260,
        vy: -80 - Math.random() * 200,
        gravity: 420,
        life: life,
        maxLife: life,
        color: side === 0 ? COLORS[0].main : COLORS[1].main,
        size: 3 + Math.random() * 4
      });
    }
  }

  function crashPlayer(p, idx) {
    var c = COLORS[idx];
    p.crashes++;
    p.flash = 1;
    p.shake = 0.3;

    spawnParticles(p.x + PLAYER_SIZE / 2, p.y + PLAYER_SIZE / 2, c.main, 26, 300, 700);
    spawnParticles(p.x + PLAYER_SIZE / 2, p.y + PLAYER_SIZE / 2, "#ffffff", 10, 220, 500);

    var cp = 0;
    var list = state.course.checkpoints;
    for (var i = 0; i < list.length; i++) {
      if (list[i] <= p.x) cp = list[i];
    }

    var groundY = H - GROUND_H;
    p.x = cp;
    p.y = groundY - PLAYER_SIZE;
    p.vy = 0;
    p.onGround = true;
    p.rot = 0;
    p.camX = p.x - lead;
  }

  function simulatePlayer(p, idx, h) {
    var groundY = H - GROUND_H;
    var prevBottom = p.y + PLAYER_SIZE;

    p.x += SPEED * h;
    p.vy += GRAVITY * h;
    p.y += p.vy * h;

    var bottom = p.y + PLAYER_SIZE;
    var landed = false;

    // Ground collision
    if (bottom >= groundY) {
      p.y = groundY - PLAYER_SIZE;
      p.vy = 0;
      bottom = groundY;
      landed = true;
    }

    var obstacles = state.course.obstacles;
    var px1 = p.x + 5;
    var px2 = p.x + PLAYER_SIZE - 5;
    var py1 = p.y + 3;
    var py2 = p.y + PLAYER_SIZE - 2;

    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      if (o.x + o.w < p.x - 20) continue;
      if (o.x > p.x + PLAYER_SIZE + 20) break;

      if (o.type === "block") {
        var top = groundY - o.h;
        var overlapX = px2 > o.x && px1 < o.x + o.w;
        if (!overlapX) continue;

        // Landing on top of a block
        if (p.vy >= 0 && prevBottom <= top + 1.5 && bottom >= top) {
          p.y = top - PLAYER_SIZE;
          p.vy = 0;
          bottom = top;
          landed = true;
          py1 = p.y + 3;
          py2 = p.y + PLAYER_SIZE - 2;
          continue;
        }

        // Hitting the side or underside
        if (py2 > top + 2 && py1 < groundY) {
          crashPlayer(p, idx);
          return;
        }
      } else {
        // Spike: forgiving inner-triangle hitbox
        var hx = o.x + o.w * 0.24;
        var hw = o.w * 0.52;
        var hy = groundY - o.h * 0.84;
        if (px2 > hx && px1 < hx + hw && py2 > hy && py1 < groundY) {
          crashPlayer(p, idx);
          return;
        }
      }
    }

    p.onGround = landed;
    if (landed) {
      p.rot = 0;
    } else {
      p.rot += ROT_SPEED * h;
    }

    if (p.x >= state.course.finishX) {
      p.x = state.course.finishX;
      p.finished = true;
      state.phase = "over";
      state.winner = idx;
      state.goFlash = 0;
      if (againBtn) againBtn.hidden = false;
      spawnConfetti();
    }
  }

  function jump(idx) {
    if (state.phase !== "playing") return;
    var p = state.players[idx];
    if (!p || p.finished || !p.onGround) return;

    p.onGround = false;
    p.vy = -JUMP_V;
    p.rot = 0;

    var groundY = H - GROUND_H;
    spawnParticles(p.x + PLAYER_SIZE / 2, Math.min(p.y + PLAYER_SIZE, groundY), COLORS[idx].main, 5, 80, 500);
  }

  function update(dt) {
    state.time += dt;

    for (var i = state.particles.length - 1; i >= 0; i--) {
      var pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.max(0, 1 - 0.9 * dt);
    }

    for (var k = 0; k < 2; k++) {
      var pl = state.players[k];
      if (!pl) continue;
      pl.flash = Math.max(0, pl.flash - dt * 2.6);
      pl.shake = Math.max(0, pl.shake - dt);
    }

    if (state.phase === "countdown") {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.countdown = 0;
        state.phase = "playing";
        state.goFlash = 0.85;
      }
      return;
    }

    if (state.goFlash > 0) state.goFlash = Math.max(0, state.goFlash - dt);

    if (state.phase !== "playing") return;

    var steps = Math.max(1, Math.ceil(dt / STEP));
    var h = dt / steps;
    for (var s = 0; s < steps && state.phase === "playing"; s++) {
      for (var n = 0; n < 2 && state.phase === "playing"; n++) {
        var idx = n === 0 ? state.firstPlayer : 1 - state.firstPlayer;
        var p = state.players[idx];
        if (!p.finished) simulatePlayer(p, idx, h);
      }
    }

    for (var j = 0; j < 2; j++) {
      var q = state.players[j];
      var target = q.x - lead;
      q.camX += (target - q.camX) * Math.min(1, dt * 14);
    }
  }

  function drawBackdrop(i, ox, w, groundY, cam) {
    var c = COLORS[i];
    var span = w + 320;
    for (var k = 0; k < 5; k++) {
      var seed = (k + 1) * 97 + i * 53;
      var bx = (((k * 271 + seed - cam * (0.12 + k * 0.045)) % span) + span) % span - 160;
      var by = 96 + ((k * 113 + i * 67) % Math.max(120, groundY - 240));
      var size = 26 + (k % 3) * 18;

      ctx.save();
      ctx.translate(ox + bx, by);
      ctx.rotate(Math.PI / 4 + k * 0.35 + state.time * 0.04 * (k % 2 ? 1 : -1));
      ctx.globalAlpha = 0.10 + (k % 2) * 0.04;
      ctx.strokeStyle = c.main;
      ctx.lineWidth = 2;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  function drawFinish(i, ox, w, groundY, cam) {
    var c = COLORS[i];
    var fx = ox + state.course.finishX - cam;
    if (fx < ox - 90 || fx > ox + w + 90) return;

    var cell = 14;
    var rows = clamp(Math.floor((groundY - 130) / cell), 3, 12);
    var topY = groundY - rows * cell;

    for (var r = 0; r < rows; r++) {
      for (var col = 0; col < 2; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.14)";
        ctx.fillRect(fx + 5 + col * cell, topY + r * cell, cell, cell);
      }
    }

    ctx.save();
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 22;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(fx - 3, topY - 20, 5, groundY - topY + 20);
    ctx.restore();

    ctx.save();
    ctx.font = "800 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = c.main;
    ctx.fillText("FINISH", fx + 19, topY - 12);
    ctx.restore();
  }

  function drawObstacles(i, ox, w, groundY, cam) {
    var c = COLORS[i];
    var obs = state.course.obstacles;

    for (var k = 0; k < obs.length; k++) {
      var o = obs[k];
      var sx = ox + o.x - cam;
      if (sx + o.w < ox - 10) continue;
      if (sx > ox + w + 10) break;

      if (o.type === "block") {
        var top = groundY - o.h;
        ctx.save();
        ctx.shadowColor = c.glow;
        ctx.shadowBlur = 12;
        var g = ctx.createLinearGradient(0, top, 0, groundY);
        g.addColorStop(0, c.soft);
        g.addColorStop(1, "rgba(0, 0, 0, 0.7)");
        ctx.fillStyle = g;
        roundRect(sx, top, o.w, o.h, 7);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = c.main;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,0.38)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + 7, top + 8);
        ctx.lineTo(sx + o.w - 7, top + 8);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.shadowColor = c.glow;
        ctx.shadowBlur = 12;
        var sg = ctx.createLinearGradient(0, groundY - o.h, 0, groundY);
        sg.addColorStop(0, "#ffffff");
        sg.addColorStop(0.4, c.main);
        sg.addColorStop(1, "rgba(0, 0, 0, 0.55)");
        ctx.beginPath();
        ctx.moveTo(sx, groundY);
        ctx.lineTo(sx + o.w / 2, groundY - o.h);
        ctx.lineTo(sx + o.w, groundY);
        ctx.closePath();
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = c.main;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawPlayer(i, ox, groundY, cam) {
    var c = COLORS[i];
    var p = state.players[i];
    var size = PLAYER_SIZE;
    var sx = ox + p.x - cam;
    var sy = p.y;
    var cx = sx + size / 2;
    var cy = sy + size / 2;

    // Shadow on the ground
    var heightAbove = Math.max(0, groundY - (p.y + size));
    ctx.save();
    ctx.globalAlpha = clamp(0.34 - heightAbove / 520, 0.07, 0.34);
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 5, 20, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.rot);
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 20;

    var g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.28, c.main);
    g.addColorStop(1, "#0b0b12");
    ctx.fillStyle = g;
    roundRect(-size / 2, -size / 2, size, size, 7);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner face panel
    ctx.fillStyle = "rgba(5, 8, 14, 0.72)";
    roundRect(-size * 0.27, -size * 0.27, size * 0.54, size * 0.54, 4);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-size * 0.10, -size * 0.04, 2.5, 0, Math.PI * 2);
    ctx.arc(size * 0.10, -size * 0.04, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, size * 0.04, size * 0.11, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles(ox, w, cam) {
    for (var i = 0; i < state.particles.length; i++) {
      var pt = state.particles[i];
      var sx = ox + pt.x - cam;
      if (sx < ox - 20 || sx > ox + w + 20) continue;
      ctx.save();
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(sx - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }
  }

  function drawHud(i, ox, w) {
    var c = COLORS[i];
    var p = state.players[i];
    var pad = w < 300 ? 14 : 18;

    ctx.save();
    ctx.textBaseline = "alphabetic";

    ctx.textAlign = "left";
    ctx.font = "800 " + (w < 300 ? 13 : 15) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillStyle = c.main;
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 10;
    ctx.fillText(c.label, ox + pad, 28);
    ctx.shadowBlur = 0;

    ctx.font = "600 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillText(c.key, ox + pad, 45);

    var prog = p ? clamp(p.x / state.course.finishX, 0, 1) : 0;

    ctx.textAlign = "right";
    ctx.font = "800 " + (w < 300 ? 13 : 15) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText(Math.round(prog * 100) + "%", ox + w - pad, 28);

    ctx.font = "600 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillText("Crashes " + (p ? p.crashes : 0), ox + w - pad, 45);

    // Progress bar
    var barX = ox + pad;
    var barY = 56;
    var barW = w - pad * 2;
    var barH = 6;
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    roundRect(barX, barY, barW, barH, 3);
    ctx.fill();

    if (prog > 0) {
      var g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      g.addColorStop(0, c.main);
      g.addColorStop(1, "#ffffff");
      ctx.fillStyle = g;
      roundRect(barX, barY, Math.max(4, barW * prog), barH, 3);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawSide(i, ox, w, groundY) {
    var c = COLORS[i];
    var p = state.players[i];
    var cam = p ? p.camX : 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, 0, w, H);
    ctx.clip();

    if (p && p.shake > 0) {
      ctx.translate(Math.sin(state.time * 90) * p.shake * 12, Math.cos(state.time * 70) * p.shake * 8);
    }

    var bg = ctx.createLinearGradient(ox, 0, ox + w, H);
    bg.addColorStop(0, c.bg0);
    bg.addColorStop(1, c.bg1);
    ctx.fillStyle = bg;
    ctx.fillRect(ox - 20, 0, w + 40, H);

    var glow = ctx.createRadialGradient(ox + w * 0.38, groundY - 130, 10, ox + w * 0.38, groundY - 130, Math.max(w, H) * 0.72);
    glow.addColorStop(0, c.soft);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(ox - 20, 0, w + 40, H);

    drawBackdrop(i, ox, w, groundY, cam);

    // Grid
    ctx.save();
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    var grid = 56;
    var offX = -((cam * 0.55) % grid);
    for (var gx = offX - grid; gx < w + grid; gx += grid) {
      ctx.beginPath();
      ctx.moveTo(ox + gx + 0.5, 0);
      ctx.lineTo(ox + gx + 0.5, groundY);
      ctx.stroke();
    }
    for (var gy = groundY - grid; gy > 0; gy -= grid) {
      ctx.beginPath();
      ctx.moveTo(ox - 20, gy + 0.5);
      ctx.lineTo(ox + w + 20, gy + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    drawFinish(i, ox, w, groundY, cam);

    // Ground
    ctx.fillStyle = c.ground;
    ctx.fillRect(ox - 20, groundY, w + 40, H - groundY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox - 20, groundY, w + 40, H - groundY);
    ctx.clip();
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 12;
    var stripeOff = -(cam % 84);
    for (var sx = stripeOff - 84; sx < w + 84; sx += 84) {
      ctx.beginPath();
      ctx.moveTo(ox + sx, groundY + 8);
      ctx.lineTo(ox + sx + 42, H);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 16;
    ctx.fillStyle = c.main;
    ctx.fillRect(ox - 20, groundY - 2, w + 40, 3);
    ctx.restore();

    drawObstacles(i, ox, w, groundY, cam);

    if (p) drawPlayer(i, ox, groundY, cam);

    drawParticles(ox, w, cam);

    if (p && p.flash > 0) {
      ctx.fillStyle = "rgba(255, 70, 70, " + (p.flash * 0.20) + ")";
      ctx.fillRect(ox, 0, w, H);
    }

    // Top shade for HUD readability
    var shade = ctx.createLinearGradient(0, 0, 0, 84);
    shade.addColorStop(0, "rgba(0,0,0,0.45)");
    shade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(ox, 0, w, 84);

    drawHud(i, ox, w);
    ctx.restore();
  }

  function drawOverlays() {
    if (state.phase === "countdown") {
      var n = Math.max(1, Math.ceil(state.countdown));
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = "800 " + Math.min(22, Math.max(13, W * 0.022)) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText("GET READY", W / 2, H * 0.34);

      var size = Math.min(150, Math.max(70, Math.min(W * 0.16, H * 0.26)));
      ctx.font = "900 " + size + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.shadowColor = "rgba(255,255,255,0.45)";
      ctx.shadowBlur = 30;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(String(n), W / 2, H * 0.5);
      ctx.restore();
      return;
    }

    if (state.phase === "playing" && state.goFlash > 0) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = clamp(state.goFlash / 0.4, 0, 1);
      var gs = Math.min(150, Math.max(70, Math.min(W * 0.16, H * 0.26)));
      ctx.font = "900 " + gs + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.shadowColor = "rgba(74, 222, 128, 0.65)";
      ctx.shadowBlur = 34;
      ctx.fillStyle = "#4ade80";
      ctx.fillText("GO!", W / 2, H * 0.46);
      ctx.restore();
    }

    if (state.phase === "over" && state.winner >= 0) {
      var c = COLORS[state.winner];
      var p1 = state.players[0];
      var p2 = state.players[1];

      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = "800 " + Math.min(18, Math.max(13, W * 0.02)) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillText("FIRST TO THE FINISH", W / 2, H * 0.27);

      var ts = Math.min(84, Math.max(32, Math.min(W * 0.085, H * 0.13)));
      ctx.font = "900 " + ts + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.shadowColor = c.glow;
      ctx.shadowBlur = 30;
      ctx.fillStyle = c.main;
      ctx.fillText(c.label + " WINS!", W / 2, H * 0.4);
      ctx.shadowBlur = 0;

      ctx.font = "600 " + Math.min(16, Math.max(12, W * 0.018)) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.fillText("Crashes  —  P1: " + p1.crashes + "   ·   P2: " + p2.crashes, W / 2, H * 0.4 + ts * 0.72);

      ctx.font = "600 " + Math.min(14, Math.max(11, W * 0.015)) + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillText("Press Enter to race again", W / 2, H * 0.4 + ts * 0.72 + 32);
      ctx.restore();
    }
  }

  function render() {
    if (!state.course || W <= 0 || H <= 0) return;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var halfW = W / 2;
    var groundY = H - GROUND_H;

    drawSide(0, 0, halfW, groundY);
    drawSide(1, halfW, halfW, groundY);

    var divider = ctx.createLinearGradient(0, 0, 0, H);
    divider.addColorStop(0, COLORS[0].main);
    divider.addColorStop(0.5, "#ffffff");
    divider.addColorStop(1, COLORS[1].main);
    ctx.save();
    ctx.shadowColor = "rgba(255,255,255,0.35)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = divider;
    ctx.fillRect(halfW - 2, 0, 4, H);
    ctx.restore();

    drawOverlays();
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var nw = Math.max(320, Math.round(rect.width));
    var nh = Math.max(220, Math.round(rect.height));
    var changed = nw !== W || nh !== H;

    W = nw;
    H = nh;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    lead = Math.min(BASE_LEAD, Math.max(64, (W / 2) * 0.32));

    if (state.course) {
      var groundY = H - GROUND_H;
      for (var i = 0; i < state.players.length; i++) {
        var p = state.players[i];
        if (p.onGround) p.y = groundY - PLAYER_SIZE;
        p.camX = p.x - lead;
      }
    } else if (changed) {
      startRace(randomSeed());
    }
  }

  var lastTime = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
  }

  window.addEventListener("keydown", function (event) {
    var code = event.code || "";
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    if (code === "KeyW") {
      event.preventDefault();
      if (!event.repeat) jump(0);
    } else if (code === "ArrowUp") {
      event.preventDefault();
      if (!event.repeat) jump(1);
    } else if (code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) startRace(state.seed);
    } else if ((code === "Enter" || code === "NumpadEnter") && state.phase === "over") {
      if (event.target === againBtn) return;
      event.preventDefault();
      startRace(randomSeed());
    }
  });

  canvas.addEventListener("pointerdown", function (event) {
    if (state.phase !== "playing") return;
    event.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var x = event.clientX - rect.left;
    jump(x < rect.width / 2 ? 0 : 1);
  });

  if (againBtn) {
    againBtn.addEventListener("click", function () {
      startRace(randomSeed());
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) lastTime = 0;
  });

  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      resize();
    }).observe(canvas.parentElement);
  }
  window.addEventListener("resize", resize);

  // Small debug handle for testing from the console.
  window.__game2 = {
    state: state,
    restart: function () { startRace(randomSeed()); }
  };

  resize();
  if (!state.course) startRace(randomSeed());
  requestAnimationFrame(frame);
})();
