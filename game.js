/**
 * HELLGATE — Doom-style raycasting FPS
 * Classic grid-based raycasting with enemies and shooting.
 */

(function () {
  'use strict';

  // --- Constants ---
  const TILE = 64;
  const TEX_SIZE = 64;
  const FOV = Math.PI / 3;
  const NUM_RAYS = 320;
  const MAX_DEPTH = 24;
  const MOVE_SPEED = 0.12;
  const TURN_SPEED = 0.06;
  const MOUSE_SENSITIVITY = 0.002;
  const PLAYER_HEIGHT = 32;
  const WALL_HEIGHT = 128;
  const TARGET_FPS = 50;
  const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

  // Wall texture canvases (filled by initTextures)
  const wallTextures = [];
  // Enemy sprite (tactical soldier)
  let enemySprite = null;
  let enemySpriteLoaded = false;

  // --- Level map (1–4 = wall types, 0 = empty) ---
  const MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,2,2,0,3,3,0,4,4,0,3,3,0,2,2,0,0,1],
    [1,0,2,2,0,0,0,0,0,0,0,0,0,0,2,2,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,1],
    [1,0,0,3,0,0,0,0,0,0,0,0,0,3,0,0,0,0,1],
    [1,0,0,3,0,0,0,0,0,0,0,0,0,3,0,0,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,4,4,0,0,0,0,0,0,0,0,0,0,4,4,0,0,1],
    [1,0,4,4,0,2,2,0,0,0,2,2,0,0,4,4,0,0,1],
    [1,0,0,0,0,2,2,0,0,0,2,2,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,0,1,1,1,1,1,1,1,1,1,1],
  ];

  const MAP_W = MAP[0].length;
  const MAP_H = MAP.length;

  // --- DOM ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const startScreen = document.getElementById('start-screen');
  const gameContainer = document.getElementById('game-container');
  const hud = document.getElementById('hud');
  const healthEl = document.getElementById('health').querySelector('.value');
  const ammoEl = document.getElementById('ammo').querySelector('.value');
  const messageEl = document.getElementById('message');
  const muzzleFlash = document.getElementById('muzzle-flash');
  const gameOverScreen = document.getElementById('game-over');
  const victoryScreen = document.getElementById('victory');

  // --- State ---
  let player = {
    x: 1.5 * TILE,
    y: 1.5 * TILE,
    angle: -Math.PI / 2,
    health: 100,
    ammo: 30,
    maxAmmo: 30,
    reloading: false,
    reloadTime: 0,
  };

  let enemies = [];
  let keys = {};
  let mouseLocked = false;
  let lastMouseX = 0;
  let lastTime = 0;
  let nextTick = 0;
  let running = true;

  // --- Enemy spawns (grid coords, will be converted to pixel center) ---
  const ENEMY_SPAWNS = [
    [4, 4], [14, 4], [8, 7], [10, 7], [5, 11], [13, 11], [9, 13],
  ];

  function spawnEnemies() {
    enemies = ENEMY_SPAWNS.map(([gx, gy]) => ({
      x: (gx + 0.5) * TILE,
      y: (gy + 0.5) * TILE,
      health: 3,
      radius: 20,
      speed: 0.8,
      damage: 8,
      lastHit: 0,
    }));
  }

  function getMapTile(px, py) {
    const gx = Math.floor(px / TILE);
    const gy = Math.floor(py / TILE);
    if (gx < 0 || gx >= MAP_W || gy < 0 || gy >= MAP_H) return 1;
    return MAP[gy][gx];
  }

  function castRay(originX, originY, angle) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const step = 3;
    let dist = 0;
    const maxDist = MAX_DEPTH * TILE;

    while (dist < maxDist) {
      dist += step;
      const x = originX + cos * dist;
      const y = originY + sin * dist;
      const tile = getMapTile(x, y);
      if (tile > 0) {
        const hitX = originX + cos * dist;
        const hitY = originY + sin * dist;
        return { dist, wallType: tile, hitX, hitY };
      }
    }
    return { dist: maxDist, wallType: 0, hitX: 0, hitY: 0 };
  }

  function createWallTexture(type) {
    const c = document.createElement('canvas');
    c.width = TEX_SIZE;
    c.height = TEX_SIZE;
    const ctx = c.getContext('2d');
    const id = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
    const d = id.data;

    if (type === 1) {
      // Brick: brown with mortar
      const brickW = 12;
      const brickH = 6;
      for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
          const by = Math.floor(y / (brickH + 2));
          const bx = Math.floor(x / (brickW + 2));
          const inMortarH = (y % (brickH + 2)) < 2;
          const inMortarV = (x % (brickW + 2)) < 2;
          const shift = (by % 2) * ((brickW + 2) / 2);
          const inBrick = !inMortarH && !inMortarV && ((x + shift) % (brickW + 2)) >= 2;
          const r = inBrick ? 100 + (x + y) % 40 : 50;
          const g = inBrick ? 45 + (x ^ y) % 25 : 40;
          const b = inBrick ? 25 : 30;
          const i = (y * TEX_SIZE + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        }
      }
    } else if (type === 2) {
      // Dark red / hell panels with lines
      for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
          const panelX = Math.floor(x / 16);
          const panelY = Math.floor(y / 16);
          const edge = (x % 16 < 2) || (y % 16 < 2);
          const r = edge ? 40 : 70 + (panelX + panelY) % 25;
          const g = edge ? 20 : 25 + (panelX ^ panelY) % 15;
          const b = edge ? 25 : 35 + (x + y) % 10;
          const i = (y * TEX_SIZE + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        }
      }
    } else if (type === 3) {
      // Steel / metal plates
      for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
          const panelX = Math.floor(x / 21);
          const panelY = Math.floor(y / 21);
          const edge = (x % 21 < 1) || (y % 21 < 1);
          const base = 45 + (panelX * 7 + panelY * 11) % 35;
          const r = edge ? 25 : base;
          const g = edge ? 28 : base + 5;
          const b = edge ? 32 : base + 15;
          const i = (y * TEX_SIZE + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        }
      }
    } else if (type === 4) {
      // Rust / orange metal
      for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
          const noise = (Math.sin(x * 0.3) * 0.5 + 0.5) * 20 + (y * 0.2) % 15;
          const edge = (x % 32 < 2) || (y % 32 < 2);
          const r = edge ? 60 : Math.min(140, 80 + noise + (x + y) % 20);
          const g = edge ? 35 : Math.min(80, 45 + noise * 0.4);
          const b = edge ? 20 : 25 + (x * y) % 10;
          const i = (y * TEX_SIZE + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }

  function initTextures() {
    for (let t = 1; t <= 4; t++) wallTextures[t] = createWallTexture(t);
  }

  function getWallU(hitX, hitY, wallType) {
    const mapX = Math.floor(hitX / TILE);
    const mapY = Math.floor(hitY / TILE);
    const left = mapX * TILE;
    const right = left + TILE;
    const top = mapY * TILE;
    const bottom = top + TILE;
    const eps = 2;
    const nearLeft = hitX - left < eps;
    const nearRight = right - hitX < eps;
    const nearTop = hitY - top < eps;
    const nearBottom = bottom - hitY < eps;
    if (nearLeft || nearRight) return ((hitY - top) / TILE) * TEX_SIZE;
    if (nearTop || nearBottom) return ((hitX - left) / TILE) * TEX_SIZE;
    return ((hitX + hitY) / TILE) * TEX_SIZE % TEX_SIZE;
  }

  function renderWalls() {
    const w = canvas.width;
    const h = canvas.height;
    const halfH = h / 2;
    const halfFov = FOV / 2;
    const stripW = Math.ceil(w / NUM_RAYS) + 1;

    for (let i = 0; i < NUM_RAYS; i++) {
      const rayAngle = player.angle - halfFov + (i / NUM_RAYS) * FOV;
      const { dist, wallType, hitX, hitY } = castRay(player.x, player.y, rayAngle);

      if (wallType === 0) continue;

      const perpDist = dist * Math.cos(rayAngle - player.angle);
      if (perpDist <= 0) continue;

      const wallH = (WALL_HEIGHT / perpDist) * (TILE * 1.2);
      const top = Math.max(0, halfH - wallH / 2);
      const wallHeight = Math.min(h, wallH);
      const shade = Math.max(0.35, 1 - perpDist / (MAX_DEPTH * TILE));

      const tex = wallTextures[wallType];
      if (tex) {
        const texU = Math.floor(getWallU(hitX, hitY, wallType)) % TEX_SIZE;
        ctx.save();
        ctx.globalAlpha = shade;
        ctx.drawImage(tex, texU, 0, 1, TEX_SIZE, i * (w / NUM_RAYS), top, stripW, wallHeight);
        ctx.restore();
      } else {
        ctx.fillStyle = `rgba(80,40,30,${shade})`;
        ctx.fillRect(i * (w / NUM_RAYS), top, stripW, wallHeight);
      }

      const floorTop = top + wallHeight;
      if (floorTop < h) {
        const floorShade = 0.08 + 0.04 * (1 - perpDist / (MAX_DEPTH * TILE));
        ctx.fillStyle = `rgb(${Math.round(20 * floorShade)},${Math.round(15 * floorShade)},${Math.round(10 * floorShade)})`;
        ctx.fillRect(i * (w / NUM_RAYS), floorTop, stripW, h - floorTop);
      }
    }
  }

  function getSpriteScreenPos(ex, ey) {
    const dx = ex - player.x;
    const dy = ey - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) return null;

    const angleToSprite = Math.atan2(dy, dx);
    let relAngle = angleToSprite - player.angle;
    while (relAngle > Math.PI) relAngle -= 2 * Math.PI;
    while (relAngle < -Math.PI) relAngle += 2 * Math.PI;

    const halfFov = FOV / 2;
    if (Math.abs(relAngle) > halfFov) return null;

    const screenX = (relAngle / FOV + 0.5) * canvas.width;
    const perpDist = dist * Math.cos(relAngle);
    const scale = (WALL_HEIGHT / perpDist) * (TILE * 0.9);
    const screenH = Math.max(40, scale);
    const screenY = canvas.height / 2 - screenH / 2;

    return { screenX, screenY, screenH, dist: perpDist };
  }

  function loadEnemySprite() {
    enemySprite = new Image();
    enemySprite.onload = function () { enemySpriteLoaded = true; };
    enemySprite.onerror = function () { enemySpriteLoaded = false; };
    enemySprite.src = 'assets/Character.png';
  }

  function renderEnemies() {
    const withPos = enemies
      .filter(e => e.health > 0)
      .map(e => ({ ...e, pos: getSpriteScreenPos(e.x, e.y) }))
      .filter(e => e.pos != null);
    withPos.sort((a, b) => b.pos.dist - a.pos.dist);

    const hurt = (e) => (Date.now() - e.lastHit) < 150;

    withPos.forEach(e => {
      const { screenX, screenY, screenH } = e.pos;

      if (enemySpriteLoaded && enemySprite && enemySprite.complete) {
        const iw = enemySprite.naturalWidth || 1;
        const ih = enemySprite.naturalHeight || 1;
        const aspect = iw / ih;
        const drawW = screenH * aspect;
        const drawH = screenH;
        const x = screenX - drawW / 2;
        const y = screenY;

        if (hurt(e)) {
          ctx.save();
          ctx.globalAlpha = 0.7;
          ctx.globalCompositeOperation = 'lighter';
        }
        ctx.drawImage(enemySprite, 0, 0, iw, ih, x, y, drawW, drawH);
        if (hurt(e)) ctx.restore();
      } else {
        const w = screenH * 0.7;
        ctx.fillStyle = 'rgba(20, 10, 10, 0.9)';
        ctx.beginPath();
        ctx.ellipse(screenX, screenY + screenH / 2, w / 2, screenH / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hurt(e) ? 'rgba(255, 80, 80, 0.95)' : 'rgba(180, 40, 40, 0.9)';
        ctx.beginPath();
        ctx.ellipse(screenX, screenY + screenH / 2, w / 2.2, screenH / 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff0';
        const eyeY = screenY + screenH * 0.4;
        ctx.beginPath();
        ctx.arc(screenX - w / 6, eyeY, 3, 0, Math.PI * 2);
        ctx.arc(screenX + w / 6, eyeY, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function hitTestEnemy(fromX, fromY, angle) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    let closest = null;
    let closestT = Infinity;

    for (const e of enemies) {
      if (e.health <= 0) continue;
      const dx = e.x - fromX;
      const dy = e.y - fromY;
      const proj = dx * cos + dy * sin;
      if (proj < 0) continue;
      const perp = Math.abs(-dx * sin + dy * cos);
      if (perp > e.radius) continue;
      const t = proj;
      if (t < closestT) {
        // Check wall block
        const hitX = fromX + cos * t;
        const hitY = fromY + sin * t;
        if (getMapTile(hitX, hitY) === 0) {
          closestT = t;
          closest = e;
        }
      }
    }
    return closest;
  }

  function shoot() {
    if (player.reloading || player.ammo <= 0) return;
    player.ammo--;
    const hit = hitTestEnemy(player.x, player.y, player.angle);
    if (hit) {
      hit.health--;
      hit.lastHit = Date.now();
      if (hit.health <= 0) {
        showMessage('Demon destroyed!');
      }
    }
    muzzleFlash.classList.add('flash');
    setTimeout(() => muzzleFlash.classList.remove('flash'), 50);
  }

  function showMessage(text) {
    messageEl.textContent = text;
    setTimeout(() => { messageEl.textContent = ''; }, 1500);
  }

  function updatePlayer(dt) {
    const move = MOVE_SPEED * (dt / 16);
    const turn = TURN_SPEED * (dt / 16);

    const forward = keys['KeyW'] || keys['ArrowUp'];
    const back = keys['KeyS'] || keys['ArrowDown'];
    const left = keys['KeyA'] || keys['ArrowLeft'];
    const right = keys['KeyD'] || keys['ArrowRight'];

    if (forward) {
      const nx = player.x + Math.cos(player.angle) * move * TILE;
      const ny = player.y + Math.sin(player.angle) * move * TILE;
      if (getMapTile(nx, player.y) === 0) player.x = nx;
      if (getMapTile(player.x, ny) === 0) player.y = ny;
    }
    if (back) {
      const nx = player.x - Math.cos(player.angle) * move * TILE;
      const ny = player.y - Math.sin(player.angle) * move * TILE;
      if (getMapTile(nx, player.y) === 0) player.x = nx;
      if (getMapTile(player.x, ny) === 0) player.y = ny;
    }
    if (left) player.angle -= turn;
    if (right) player.angle += turn;

    if (player.reloading) {
      player.reloadTime -= dt;
      if (player.reloadTime <= 0) {
        player.reloading = false;
        player.ammo = player.maxAmmo;
      }
    }
  }

  function updateEnemies(dt) {
    const sec = dt / 1000;
    enemies.forEach(e => {
      if (e.health <= 0) return;
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 40) {
        player.health -= e.damage * sec;
        return;
      }
      const step = e.speed * TILE * sec * (1 / 4);
      const nx = e.x + (dx / dist) * step;
      const ny = e.y + (dy / dist) * step;
      if (getMapTile(nx, e.y) === 0) e.x = nx;
      if (getMapTile(e.x, ny) === 0) e.y = ny;
    });
  }

  function updateHUD() {
    healthEl.textContent = Math.max(0, Math.round(player.health));
    ammoEl.textContent = player.ammo + ' / ' + player.maxAmmo;
  }

  function checkWin() {
    const alive = enemies.filter(e => e.health > 0).length;
    if (alive === 0) {
      running = false;
      victoryScreen.classList.add('active');
      gameContainer.classList.remove('active');
      hud.classList.remove('active');
    }
  }

  function gameLoop(now) {
    if (!running) return;
    nextTick += now - lastTime;
    lastTime = now;
    if (nextTick > FRAME_INTERVAL_MS * 5) nextTick = FRAME_INTERVAL_MS;

    // Run at 50 FPS: only update and render when a full frame interval has passed
    if (nextTick >= FRAME_INTERVAL_MS) {
      nextTick -= FRAME_INTERVAL_MS;
      const dt = FRAME_INTERVAL_MS;

      updatePlayer(dt);
      updateEnemies(dt);
      updateHUD();

      if (player.health <= 0) {
        running = false;
        gameOverScreen.classList.add('active');
        gameContainer.classList.remove('active');
        hud.classList.remove('active');
        document.body.classList.add('menu-cursor');
        return;
      }

      checkWin();

      ctx.fillStyle = '#0a0806';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      renderWalls();
      renderEnemies();
    }

    requestAnimationFrame(gameLoop);
  }

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function initInput() {
    document.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;
      if (e.code === 'KeyR' && !player.reloading && player.ammo < player.maxAmmo) {
        player.reloading = true;
        player.reloadTime = 1500;
        showMessage('Reloading...');
      }
    });
    document.addEventListener('keyup', e => { keys[e.code] = false; });

    canvas.addEventListener('click', () => {
      if (mouseLocked) shoot();
    });

    document.addEventListener('mousemove', e => {
      if (!mouseLocked) return;
      player.angle += (e.clientX - lastMouseX) * MOUSE_SENSITIVITY;
      lastMouseX = e.clientX;
    });

    document.getElementById('start-btn').addEventListener('click', startGame);
    document.getElementById('restart-btn').addEventListener('click', startGame);
    document.getElementById('victory-restart').addEventListener('click', startGame);
  }

  function startGame() {
    document.getElementById('game-over').classList.remove('active');
    document.getElementById('victory').classList.remove('active');
    document.body.classList.remove('menu-cursor');

    player = {
      x: 1.5 * TILE,
      y: 1.5 * TILE,
      angle: -Math.PI / 2,
      health: 100,
      ammo: 30,
      maxAmmo: 30,
      reloading: false,
      reloadTime: 0,
    };
    spawnEnemies();
    running = true;
    lastTime = performance.now();
    nextTick = 0;

    startScreen.style.display = 'none';
    gameContainer.classList.add('active');
    hud.classList.add('active');

    canvas.requestPointerLock?.();
    mouseLocked = true;
    lastMouseX = window.innerWidth / 2;

    requestAnimationFrame(gameLoop);
  }

  canvas.addEventListener('click', () => {
    if (!mouseLocked && gameContainer.classList.contains('active')) {
      canvas.requestPointerLock?.();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    mouseLocked = document.pointerLockElement === canvas;
  });

  window.addEventListener('resize', resize);
  resize();
  initTextures();
  loadEnemySprite();
  initInput();
})();
