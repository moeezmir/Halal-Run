/* Updated game.js — adds coins and level system + HUD updates */

// --- Canvas & resize ---
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
window.addEventListener('resize', resizeCanvas);
resizeCanvas();
let W = canvas.width, H = canvas.height;
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = "high";

// --- Config ---
const BASE_WIDTH = 480;
const GRAVITY = 0.36;
const JUMP = -7.6;
const BASE_PIPE_SPEED = 2.0; // base px/frame at BASE_WIDTH
const PIPE_GAP = 0.25; // fraction of H
const PIPE_WIDTH = 0.07; // fraction of W
const GROUND_H = 0.1;

// --- Game states ---
const STATES = { MENU: "menu", PLAYING: "playing", PAUSED: "paused", COLLISION: "collision", GAME_OVER: "gameOver" };

// --- Assets ---
const assets = {
  bird: new Image(), bg: new Image(), pipe: new Image(),
  ground: new Image(), gameoverBg: new Image(),
  birdLoaded: false, bgLoaded: false, pipeLoaded: false, groundLoaded: false, gameoverBgLoaded: false
};
assets.bird.src = "assets/bird1.png"; assets.bird.onload = () => assets.birdLoaded = true;
assets.bg.src = "assets/bg.png"; assets.bg.onload = () => assets.bgLoaded = true;
assets.pipe.src = "assets/pipe.png"; assets.pipe.onload = () => assets.pipeLoaded = true;
assets.ground.src = "assets/ground.png"; assets.ground.onload = () => assets.groundLoaded = true;
assets.gameoverBg.src = "assets/gameover.png"; assets.gameoverBg.onload = () => assets.gameoverBgLoaded = true;

// --- Sounds ---
const sounds = { wing: new Audio("assets/wing.wav"), point: new Audio("assets/point.wav"), hit: new Audio("assets/hit.wav") };
sounds.wing.volume = 0.3; sounds.point.volume = 0.35; sounds.hit.volume = 0.5;

// --- Particles ---
let particles = [];
class Particle {
  constructor(x, y, vx, vy, color, life) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.color = color;
    this.life = life; this.maxLife = life; this.size = Math.random() * 4 + 2;
  }
  update() { this.x += this.vx; this.y += this.vy; this.vy += 0.2; this.life--; }
  draw(ctx) {
    const alpha = Math.max(0, this.life / this.maxLife);
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}
function createExplosion(x, y, color = "#27ae60") {
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 4 + 1.5;
    particles.push(new Particle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, color, Math.random() * 30 + 18));
  }
}

// --- Game vars ---
let gameState = STATES.MENU;
let bird = { x: 0.25 * W, y: 0.5 * H, vy: 0, r: 0.03 * H, rot: 0 };
let pipes = [], coins = [], frame = 0, score = 0;
let best = localStorage.getItem("bestScore") ? parseInt(localStorage.getItem("bestScore")) : 0;
let coinCount = 0, level = 1;
let hitSoundPlayed = false, collisionFrame = 0, collisionDuration = 120, birdHit = false;
let spawnCounter = 0;

// HUD DOM (defensive)
const headerCoinEl = document.getElementById('coins');
const headerLevelEl = document.getElementById('level');
const headerBirdEl = document.getElementById('header-bird');
const headerTrackEl = document.querySelector('.indicator-track');

// --- Helpers ---
function playSound(name) { try { if (sounds[name]) { sounds[name].currentTime = 0; sounds[name].play(); } } catch (e) {} }
function stopSound(name) { try { if (sounds[name]){ sounds[name].pause(); sounds[name].currentTime = 0;} } catch (e) {} }

// --- Input & game control ---
function jump() {
  if (gameState === STATES.MENU || gameState === STATES.GAME_OVER) { startGame(); }
  bird.vy = JUMP * H / BASE_WIDTH;
  playSound("wing");
}
function togglePause() { gameState = gameState === STATES.PLAYING ? STATES.PAUSED : STATES.PLAYING; }
function startGame() {
  gameState = STATES.PLAYING;
  bird.y = 0.5 * H; bird.vy = 0;
  pipes = []; coins = []; score = 0; frame = 0;
  hitSoundPlayed = false; collisionFrame = 0; birdHit = false;
  spawnCounter = 0; coinCount = 0; level = 1;
  stopSound("hit");
  updateHUD();
  addPipe(W * 0.78);
}
function resetGame() {
  gameState = STATES.MENU;
  bird.y = 0.5 * H; bird.vy = 0;
  pipes = []; coins = []; score = 0; frame = 0;
  hitSoundPlayed = false; collisionFrame = 0; birdHit = false;
  spawnCounter = 0;
  stopSound("hit");
  updateHUD();
}

// --- Event listeners ---
canvas.addEventListener("click", jump);
canvas.addEventListener("touchstart", e => { e.preventDefault(); jump(); }, { passive: false });
document.addEventListener("keydown", e => { if (e.code === "Space") jump(); if (e.code === "ShiftLeft" || e.code === "ShiftRight") togglePause(); });

// --- Resize handling ---
window.addEventListener('resize', () => {
  W = canvas.width; H = canvas.height;
  bird.r = 0.03 * H;
  bird.x = 0.25 * W;
  bird.y = Math.min(bird.y, H - GROUND_H * H - bird.r);
});

// --- Pipes & coin spawning ---
function addPipe(x) {
  const minGapY = 0.2 * H;
  const maxGapY = H - GROUND_H * H - 0.2 * H;
  const gapY = Math.random() * (maxGapY - minGapY) + minGapY;
  const spawnX = (typeof x === "number") ? x : (W + 20);
  pipes.push({ x: spawnX, gapY, passed: false });
  // spawn a coin in the gap with some chance
  if (Math.random() < 0.85) {
    const coinR = Math.max(8, 0.025 * H);
    const coinX = spawnX + PIPE_WIDTH * W * 0.5;
    const coinY = gapY;
    coins.push({ x: coinX, y: coinY, r: coinR, collected: false });
  }
}

// Check collisions with pipes (as before)
function checkCollisions() {
  if (bird.y - bird.r < 0 || bird.y + bird.r > H - GROUND_H * H) {
    if (!birdHit) { createExplosion(bird.x, bird.y, "#ded895"); birdHit = true; }
    return true;
  }
  for (const p of pipes) {
    const inX = bird.x + bird.r > p.x && bird.x - bird.r < p.x + PIPE_WIDTH * W;
    const inTop = bird.y - bird.r < p.gapY - PIPE_GAP * H / 2 - 5;
    const inBottom = bird.y + bird.r > p.gapY + PIPE_GAP * H / 2 + 5;
    if (inX && (inTop || inBottom)) {
      if (!birdHit) { createExplosion(bird.x, bird.y, "#27ae60"); birdHit = true; }
      return true;
    }
  }
  return false;
}

// --- HUD update ---
function updateHUD() {
  if (headerCoinEl) headerCoinEl.textContent = coinCount;
  if (headerLevelEl) headerLevelEl.textContent = level;
}

// --- Update loop ---
function update() {
  W = canvas.width; H = canvas.height; frame++;

  const scale = W / BASE_WIDTH;
  const levelMultiplier = 1 + (level - 1) * 0.12;
  const pipeSpeed = BASE_PIPE_SPEED * scale * levelMultiplier; // px/frame
  const spawnSpacing = Math.max(110, Math.floor(200 * scale / levelMultiplier));

  if (gameState === STATES.PLAYING) {
    bird.vy += GRAVITY;
    bird.y += bird.vy;
    bird.rot = Math.min(Math.max(bird.vy * 0.08, -0.45), 0.6);

    // spawn logic based on pixel spacing
    spawnCounter -= pipeSpeed;
    if (spawnCounter <= 0) {
      addPipe();
      spawnCounter = spawnSpacing;
    }

    // move pipes
    for (let i = pipes.length - 1; i >= 0; i--) {
      const p = pipes[i];
      p.x -= pipeSpeed;
      if (!p.passed && p.x + PIPE_WIDTH * W < bird.x) {
        p.passed = true;
        score++;
        best = Math.max(best, score);
        try { localStorage.setItem("bestScore", best); } catch (e) {}
        playSound("point");
        // level up when score reaches threshold (5 per level)
        const threshold = 5;
        if (score >= level * threshold) {
          level++;
          createExplosion(bird.x, bird.y, "#ffd166");
          playSound("point");
          updateHUD();
        }
      }
      if (p.x + PIPE_WIDTH * W < -50) pipes.splice(i, 1);
    }

    // move coins and check coin collisions
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.x -= pipeSpeed;
      // remove if off-screen or collected already
      if (c.collected || c.x + c.r < -50) { coins.splice(i, 1); continue; }
      // collision with bird (circle overlap)
      const dx = c.x - bird.x, dy = c.y - bird.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= (c.r + bird.r) * (c.r + bird.r)) {
        // collect coin
        c.collected = true;
        coinCount++;
        playSound("point");
        createExplosion(c.x, c.y, "#ffd54f");
        updateHUD();
        coins.splice(i, 1);
      }
    }

    if (checkCollisions()) {
      gameState = STATES.COLLISION;
      collisionFrame = 0;
      if (!hitSoundPlayed) { playSound("hit"); hitSoundPlayed = true; }
      // header pulse
      if (headerBirdEl) { headerBirdEl.classList.add('hit'); setTimeout(()=> headerBirdEl && headerBirdEl.classList.remove('hit'), 600); }
    }
  }

  if (gameState === STATES.COLLISION) {
    collisionFrame++;
    if (collisionFrame >= collisionDuration) gameState = STATES.GAME_OVER;
  }

  // Update particles and prune
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].update();
    if (particles[i].life <= 0) particles.splice(i, 1);
  }

  // Update header indicator mapping (if present)
  if (headerBirdEl && headerTrackEl) {
    const trackRect = headerTrackEl.getBoundingClientRect();
    const trackH = Math.max(8, trackRect.height - headerBirdEl.offsetHeight);
    const playableTop = 0 + bird.r;
    const playableBottom = H - GROUND_H * H - bird.r;
    const t = Math.max(0, Math.min(1, (bird.y - playableTop) / Math.max(1, playableBottom - playableTop)));
    const topPx = Math.round(t * trackH);
    headerBirdEl.style.top = `${topPx}px`;
  }
}

// --- Draw helpers ---
function drawSmoothText(text, x, y, size, style = "white", align = "center", weight = "normal") {
  ctx.save();
  ctx.fillStyle = style; ctx.textAlign = align; ctx.font = `${weight} ${size}px Arial`;
  ctx.strokeStyle = "rgba(0,0,0,0.2)"; ctx.lineWidth = Math.max(1, Math.round(size * 0.06));
  ctx.strokeText(text, x, y); ctx.fillText(text, x, y); ctx.restore();
}

// --- Draw loop ---
function draw() {
  ctx.clearRect(0, 0, W, H);

  // background
  if (gameState === STATES.COLLISION || gameState === STATES.GAME_OVER) {
    if (assets.gameoverBgLoaded) ctx.drawImage(assets.gameoverBg, 0, 0, W, H);
    else { ctx.fillStyle = "#8b4545"; ctx.fillRect(0,0,W,H); }
  } else if (assets.bgLoaded) {
    ctx.drawImage(assets.bg, 0, 0, W, H);
  } else { ctx.fillStyle = "#70c5ce"; ctx.fillRect(0,0,W,H); }

  // pipes
  pipes.forEach(p => {
    const topH = p.gapY - PIPE_GAP * H / 2;
    const bottomY = p.gapY + PIPE_GAP * H / 2;
    const bottomH = H - GROUND_H * H - bottomY;
    if (assets.pipeLoaded) {
      if (topH > 0) { ctx.save(); ctx.translate(p.x + PIPE_WIDTH * W / 2, topH / 2); ctx.scale(1, -1); ctx.drawImage(assets.pipe, -PIPE_WIDTH * W / 2, -topH / 2, PIPE_WIDTH * W, topH); ctx.restore(); }
      if (bottomH > 0) ctx.drawImage(assets.pipe, p.x, bottomY, PIPE_WIDTH * W, bottomH);
    } else {
      if (topH > 0) { ctx.fillStyle = "#27ae60"; ctx.fillRect(p.x, 0, PIPE_WIDTH * W, topH); }
      if (bottomH > 0) { ctx.fillStyle = "#27ae60"; ctx.fillRect(p.x, bottomY, PIPE_WIDTH * W, bottomH); }
    }
  });

  // bird
  ctx.save(); ctx.translate(bird.x, bird.y); ctx.rotate(bird.rot);
  if (assets.birdLoaded) { const size = bird.r * 2.5; ctx.drawImage(assets.bird, -size/2, -size/2, size, size); }
  else { ctx.fillStyle = "#f1c40f"; ctx.beginPath(); ctx.arc(0,0,bird.r,0,Math.PI*2); ctx.fill(); }
  ctx.restore();

  // ground
  if (assets.groundLoaded) ctx.drawImage(assets.ground, 0, H - GROUND_H * H, W, GROUND_H * H);
  else { ctx.fillStyle = "#ded895"; ctx.fillRect(0, H - GROUND_H * H, W, GROUND_H * H); }

  // coins (draw before particles so they appear below explosions)
  coins.forEach(c => {
    ctx.save();
    // gold coin look
    const grad = ctx.createRadialGradient(c.x - c.r*0.25, c.y - c.r*0.3, c.r*0.1, c.x, c.y, c.r);
    grad.addColorStop(0, '#fff9c4'); grad.addColorStop(0.2, '#ffd54f'); grad.addColorStop(1, '#f2b600');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = Math.max(1, Math.round(c.r*0.12));
    ctx.stroke();
    ctx.restore();
  });

  // particles
  particles.forEach(p => p.draw(ctx));

  // HUD in-canvas
  drawSmoothText("Score: " + score, W / 2, 0.05 * H, 0.05 * H * 1.2, "#fff", "center", "bold");
  drawSmoothText("Best: " + best, W / 2, 0.1 * H, 0.03 * H, "#fff", "center", "normal");

  // Menu / Game Over text
  if (gameState === STATES.MENU) drawSmoothText("Click/Tap/Space to Play", W/2, H*0.8, 0.03*H, "#fff");
  if (gameState === STATES.GAME_OVER) {
    drawSmoothText("Game Over", W/2, H*0.4, 0.06*H, "#ff6b6b","center","bold");
    drawSmoothText("Click/Tap to Restart", W/2, H*0.55, 0.03*H,"#fff");
  }
}

// --- HUD sync every second (keeps DOM responsive without heavy DOM work each frame) ---
setInterval(updateHUD, 400);

// --- Game loop ---
function loop() { update(); draw(); requestAnimationFrame(loop); }
loop();
