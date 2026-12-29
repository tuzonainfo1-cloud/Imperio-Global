// ============================================================
// IMPERIO GLOBAL - RTS 2D Pixel Art (Fase 3)
// Combate, IA enemiga, recolección real y victoria/derrota
// ============================================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let W, H;
function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
window.addEventListener('resize', resize);
resize();

const TILE_W = 64, TILE_H = 32, MAP_SIZE = 24;
const ISO_ORIGIN_X = () => W / 2;
const ISO_ORIGIN_Y = () => 80;

const game = {
    resources: { wood: 300, food: 300, gold: 150, stone: 150 },
    buildings: [],
    units: [],
    selected: [],
    camera: { x: 0, y: 0 },
    gameOver: false,
    playerPop: 0,
    maxPop: 10,
    enemyPop: 0,
    aiTimer: 0,
    msgTimer: 0,
};

const map = [];
for (let y = 0; y < MAP_SIZE; y++) {
    map[y] = [];
    for (let x = 0; x < MAP_SIZE; x++) map[y][x] = { terrain: 0, resource: null };
}

// Generar recursos (bosques, oro, piedra)
(function generateResources() {
    const place = (type, amount, count) => {
        let placed = 0;
        while (placed < count) {
            const x = Math.floor(Math.random() * MAP_SIZE);
            const y = Math.floor(Math.random() * MAP_SIZE);
            if (Math.abs(x - MAP_SIZE/2) < 3 && Math.abs(y - MAP_SIZE/2) < 3) continue;
            if (Math.abs(x - (MAP_SIZE - 4)) < 2 && Math.abs(y - (MAP_SIZE - 4)) < 2) continue;
            if (map[y][x].resource) continue;
            map[y][x].resource = { type, amount };
            placed++;
        }
    };
    place('wood', 100, 70);
    place('gold', 200, 15);
    place('stone', 150, 15);
})();

function isoToScreen(x, y) {
    return {
        x: (x - y) * (TILE_W / 2) + ISO_ORIGIN_X() + game.camera.x,
        y: (x + y) * (TILE_H / 2) + ISO_ORIGIN_Y() + game.camera.y
    };
}
function screenToIso(sx, sy) {
    const ox = ISO_ORIGIN_X() + game.camera.x;
    const oy = ISO_ORIGIN_Y() + game.camera.y;
    const x = ((sx - ox) / (TILE_W / 2) + (sy - oy) / (TILE_H / 2)) / 2;
    const y = ((sy - oy) / (TILE_H / 2) - (sx - ox) / (TILE_W / 2)) / 2;
    return { x: Math.floor(x), y: Math.floor(y) };
}

// ---------- DIBUJO PIXEL ART ----------
function drawTree(sx, sy) {
    ctx.fillStyle = '#5a3a1a'; ctx.fillRect(sx - 2, sy - 14, 4, 14);
    ctx.fillStyle = '#1e5a1e'; ctx.fillRect(sx - 10, sy - 34, 20, 20);
    ctx.fillStyle = '#2d7a2d'; ctx.fillRect(sx - 6, sy - 40, 12, 10);
    ctx.fillStyle = '#3d8a3d'; ctx.fillRect(sx - 2, sy - 44, 6, 6);
}
function drawGold(sx, sy) {
    ctx.fillStyle = '#8a6a2a'; ctx.fillRect(sx - 10, sy - 10, 20, 10);
    ctx.fillStyle = '#ffd700'; ctx.fillRect(sx - 6, sy - 16, 4, 4); ctx.fillRect(sx + 2, sy - 14, 4, 4); ctx.fillRect(sx - 2, sy - 20, 4, 4);
}
function drawStone(sx, sy) {
    ctx.fillStyle = '#666'; ctx.fillRect(sx - 10, sy - 10, 20, 10);
    ctx.fillStyle = '#999'; ctx.fillRect(sx - 6, sy - 16, 6, 6); ctx.fillRect(sx + 2, sy - 14, 6, 6);
}

function drawBuilding(b, sx, sy) {
    const teamColor = b.owner === 'enemy' ? '#a00' : '#d4af37';
    if (b.type === 'house') {
        ctx.fillStyle = b.owner === 'enemy' ? '#553333' : '#6b4a2a'; ctx.fillRect(sx - 18, sy - 26, 36, 26);
        ctx.fillStyle = b.owner === 'enemy' ? '#601010' : '#a03020'; ctx.fillRect(sx - 22, sy - 34, 44, 10);
        ctx.fillStyle = teamColor; ctx.fillRect(sx - 4, sy - 14, 8, 8);
    } else if (b.type === 'farm') {
        ctx.fillStyle = '#8a7a3a'; ctx.fillRect(sx - 20, sy - 8, 40, 16);
        ctx.fillStyle = b.owner === 'enemy' ? '#aa8020' : '#d4b020';
        for (let i = -16; i <= 16; i += 8) ctx.fillRect(sx + i, sy - 12, 4, 12);
    } else if (b.type === 'barracks') {
        ctx.fillStyle = b.owner === 'enemy' ? '#553333' : '#555'; ctx.fillRect(sx - 24, sy - 34, 48, 34);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 26, sy - 40, 52, 8);
        ctx.fillStyle = teamColor; ctx.fillRect(sx - 4, sy - 18, 8, 18);
    } else if (b.type === 'tower') {
        ctx.fillStyle = b.owner === 'enemy' ? '#553333' : '#666'; ctx.fillRect(sx - 12, sy - 44, 24, 44);
        ctx.fillStyle = '#444'; ctx.fillRect(sx - 16, sy - 50, 32, 8);
        ctx.fillStyle = teamColor; ctx.fillRect(sx - 3, sy - 30, 6, 6);
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx - 1, sy - 60, 2, 10);
        ctx.fillStyle = '#a00'; ctx.fillRect(sx + 1, sy - 60, 8, 5);
    } else if (b.type === 'towncenter') {
        ctx.fillStyle = b.owner === 'enemy' ? '#553333' : '#7a5a3a'; ctx.fillRect(sx - 34, sy - 46, 68, 46);
        ctx.fillStyle = b.owner === 'enemy' ? '#601010' : '#8b2a1a'; ctx.fillRect(sx - 40, sy - 58, 80, 14);
        ctx.fillStyle = teamColor; ctx.fillRect(sx - 6, sy - 26, 12, 12);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 2, sy - 60, 4, 16);
        ctx.fillStyle = b.owner === 'enemy' ? '#f00' : '#d4af37'; ctx.fillRect(sx + 2, sy - 60, 10, 6);
    }
    // Barra de vida de edificio
    if (b.hp < b.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 24, sy - 54, 48, 4);
        ctx.fillStyle = b.owner === 'enemy' ? '#f00' : '#0f0';
        ctx.fillRect(sx - 24, sy - 54, 48 * (b.hp / b.maxHp), 4);
    }
}

function drawUnit(u, sx, sy) {
    const bob = Math.sin(performance.now() / 150 + u.id) * 1.5;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(sx, sy, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    const isEnemy = u.owner === 'enemy';
    if (u.type === 'villager') {
        ctx.fillStyle = isEnemy ? '#c08080' : '#e0c080'; ctx.fillRect(sx - 5, sy - 16 + bob, 10, 12);
        ctx.fillStyle = isEnemy ? '#7a3a3a' : '#4a7a3a'; ctx.fillRect(sx - 5, sy - 8 + bob, 10, 6);
        ctx.fillStyle = isEnemy ? '#d0a0a0' : '#f0d0a0'; ctx.fillRect(sx - 3, sy - 20 + bob, 6, 5);
    } else if (u.type === 'soldier') {
        ctx.fillStyle = isEnemy ? '#885555' : '#888'; ctx.fillRect(sx - 6, sy - 18 + bob, 12, 14);
        ctx.fillStyle = isEnemy ? '#f00' : '#a00'; ctx.fillRect(sx - 6, sy - 10 + bob, 12, 4);
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 4, sy - 22 + bob, 8, 5);
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 6, sy - 20 + bob, 2, 12);
    } else if (u.type === 'archer') {
        ctx.fillStyle = isEnemy ? '#885555' : '#6a5a3a'; ctx.fillRect(sx - 5, sy - 17 + bob, 10, 12);
        ctx.fillStyle = isEnemy ? '#f00' : '#3a6a3a'; ctx.fillRect(sx - 5, sy - 9 + bob, 10, 5);
        ctx.fillStyle = '#f0d0a0'; ctx.fillRect(sx - 3, sy - 21 + bob, 6, 5);
        ctx.fillStyle = '#8b5a2b'; ctx.fillRect(sx + 6, sy - 18 + bob, 2, 10);
    }
    if (u.hp < u.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 8, sy - 28, 16, 3);
        ctx.fillStyle = isEnemy ? '#f00' : '#0f0';
        ctx.fillRect(sx - 8, sy - 28, 16 * (u.hp / u.maxHp), 3);
    }
}

// ---------- ENTIDADES ----------
let nextId = 1;
function createVillager(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'villager', owner, x, y, tx: x, ty: y,
        speed: 2.5, state: 'idle', carry: 0, carryType: null,
        targetResource: null, maxHp: 30, hp: 30, selected: false,
        attack: 3, range: 0.8, cooldown: 0
    });
}
function createSoldier(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'soldier', owner, x, y, tx: x, ty: y,
        speed: 2.0, state: 'idle', maxHp: 60, hp: 60, selected: false,
        attack: 10, range: 1.0, cooldown: 0
    });
}
function createArcher(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'archer', owner, x, y, tx: x, ty: y,
        speed: 2.2, state: 'idle', maxHp: 40, hp: 40, selected: false,
        attack: 8, range: 4.0, cooldown: 0
    });
}
function createBuilding(type, x, y, owner = 'player') {
    const hpMap = { house: 80, farm: 60, barracks: 200, tower: 250, towncenter: 500 };
    game.buildings.push({
        id: nextId++, type, owner, x, y, maxHp: hpMap[type], hp: hpMap[type], selected: false
    });
}

// ---------- INICIALIZACIÓN ----------
const center = Math.floor(MAP_SIZE / 2);
createBuilding('towncenter', center, center, 'player');
createVillager(center + 1, center);
createVillager(center + 1, center + 1);
createVillager(center, center + 1);
createSoldier(center - 1, center);

// Base enemiga
const ex = MAP_SIZE - 4, ey = MAP_SIZE - 4;
createBuilding('towncenter', ex, ey, 'enemy');
createBuilding('barracks', ex - 2, ey, 'enemy');
createVillager(ex - 1, ey - 1, 'enemy');
createVillager(ex - 1, ey - 2, 'enemy');
createSoldier(ex - 2, ey - 1, 'enemy');
createSoldier(ex - 2, ey - 2, 'enemy');

// ---------- LÓGICA ----------
let resourceAccum = 0;

function update(dt) {
    if (game.gameOver) return;
    const now = performance.now();

    // Recolección real de aldeanos
    game.units.forEach(u => {
        if (u.type !== 'villager') return;
        if (u.owner === 'player') {
            // Buscar recurso más cercano si está idle
            if (u.state === 'idle') {
                let best = null, bestDist = 999;
                for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
                    const r = map[y][x].resource;
                    if (r && r.amount > 0) {
                        const d = Math.hypot(x - u.x, y - u.y);
                        if (d < bestDist) { bestDist = d; best = { x, y, type: r.type }; }
                    }
                }
                if (best) {
                    u.targetResource = best;
                    u.tx = best.x; u.ty = best.y;
                    u.state = 'toResource';
                }
            } else if (u.state === 'toResource') {
                const d = Math.hypot(u.tx - u.x, u.ty - u.y);
                if (d < 0.5) {
                    // Extraer
                    const r = map[Math.floor(u.ty)]?.[Math.floor(u.tx)]?.resource;
                    if (r && r.amount > 0) {
                        const take = Math.min(10, r.amount);
                        r.amount -= take;
                        u.carry = take; u.carryType = r.type;
                        if (r.amount <= 0) map[Math.floor(u.ty)][Math.floor(u.tx)].resource = null;
                        u.state = 'returning';
                        const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
                        if (tc) { u.tx = tc.x; u.ty = tc.y; }
                    } else {
                        u.state = 'idle';
                    }
                }
            } else if (u.state === 'returning') {
                const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
                if (!tc) return;
                const d = Math.hypot(tc.x - u.x, tc.y - u.y);
                if (d < 1.0) {
                    game.resources[u.carryType] += u.carry;
                    u.carry = 0; u.carryType = null;
                    u.state = 'idle';
                    updateUI();
                }
            }
        } else {
            // Aldeanos enemigos generan recursos pasivamente
            if (now - resourceAccum > 2000) {
                u.carry = (u.carry || 0) + 5;
            }
        }
    });
    if (now - resourceAccum > 2000) resourceAccum = now;

    // Movimiento de unidades
    game.units.forEach(u => {
        const dx = u.tx - u.x, dy = u.ty - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.05 && u.state !== 'idle') {
            u.x += (dx / dist) * u.speed * (dt / 1000) * 4;
            u.y += (dy / dist) * u.speed * (dt / 1000) * 4;
            if (dist < 0.1) { u.x = u.tx; u.y = u.ty; }
        }
    });

    // Combate: soldados y arqueros atacan enemigos cercanos
    const targets = [...game.units, ...game.buildings];
    game.units.forEach(u => {
        if (u.type === 'villager') return;
        if (now < u.cooldown) return;
        let enemy = null, bestDist = u.range + 0.5;
        targets.forEach(t => {
            if (t.owner === u.owner || t.hp <= 0) return;
            const d = Math.hypot(t.x - u.x, t.y - u.y);
            if (d < bestDist) { bestDist = d; enemy = t; }
        });
        if (enemy) {
            enemy.hp -= u.attack;
            u.cooldown = now + 1000;
            if (enemy.hp <= 0) {
                // Eliminar
                if (game.units.includes(enemy)) game.units.splice(game.units.indexOf(enemy), 1);
                else if (game.buildings.includes(enemy)) game.buildings.splice(game.buildings.indexOf(enemy), 1);
            }
        } else {
            // Perseguir al enemigo más cercano si no está en rango
            if (u.owner === 'enemy') {
                const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
                if (tc) {
                    const d = Math.hypot(tc.x - u.x, tc.y - u.y);
                    if (d > 2) { u.tx = tc.x; u.ty = tc.y; u.state = 'moving'; }
                }
            }
        }
    });

    // IA enemiga: cada 8 segundos entrena unidades y ataca
    game.aiTimer += dt;
    if (game.aiTimer > 8000) {
        game.aiTimer = 0;
        const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
        if (enemyTC) {
            if (Math.random() < 0.5) createSoldier(enemyTC.x - 1, enemyTC.y, 'enemy');
            else createArcher(enemyTC.x - 1, enemyTC.y, 'enemy');
            const enemyBarracks = game.buildings.find(b => b.type === 'barracks' && b.owner === 'enemy');
            if (enemyBarracks && Math.random() < 0.3) {
                createSoldier(enemyBarracks.x, enemyBarracks.y - 1, 'enemy');
            }
        }
    }

    // Condición de victoria/derrota
    const playerTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
    if (!playerTC) { game.gameOver = true; showEndMessage('💀 DERROTA - Tu centro urbano ha caído'); }
    if (!enemyTC) { game.gameOver = true; showEndMessage('🏆 VICTORIA - Has destruido al enemigo'); }

    // Población
    game.playerPop = game.units.filter(u => u.owner === 'player').length;
    game.maxPop = 10 + game.buildings.filter(b => b.type === 'house' && b.owner === 'player').length * 5;
    document.getElementById('pop').innerText = `${game.playerPop}/${game.maxPop}`;
    document.getElementById('enemy-count').innerText = game.units.filter(u => u.owner === 'enemy').length;
}

function showEndMessage(msg) {
    const div = document.getElementById('status-msg');
    div.innerHTML = msg;
    div.style.fontSize = '18px';
    div.style.color = '#ffd700';
    div.style.fontWeight = 'bold';
    document.getElementById('selection-info').innerHTML = msg;
}

// ---------- RENDERIZADO ----------
function render() {
    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a2a1a'); grad.addColorStop(1, '#0a150a');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
            const p = isoToScreen(x, y);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
            ctx.lineTo(p.x, p.y + TILE_H);
            ctx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
            ctx.closePath();
            ctx.fillStyle = ((x + y) % 2 === 0) ? '#3d6b35' : '#365e2e';
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.stroke();
            const res = map[y][x].resource;
            if (res && res.amount > 0) {
                if (res.type === 'wood') drawTree(p.x, p.y + TILE_H / 2);
                else if (res.type === 'gold') drawGold(p.x, p.y + TILE_H / 2);
                else if (res.type === 'stone') drawStone(p.x, p.y + TILE_H / 2);
            }
        }
    }

    const entities = [...game.buildings, ...game.units].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    entities.forEach(e => {
        const p = isoToScreen(e.x, e.y);
        const sy = p.y + TILE_H / 2;
        if (e.type === 'towncenter' || e.type === 'house' || e.type === 'farm' || e.type === 'barracks' || e.type === 'tower') {
            drawBuilding(e, p.x, sy);
        } else {
            drawUnit(e, p.x, sy);
        }
        if (e.selected) {
            ctx.strokeStyle = '#0f0'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(p.x, sy, 22, 11, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.lineWidth = 1;
        }
    });

    drawMinimap();
    requestAnimationFrame(render);
}

function drawMinimap() {
    const mw = 180, mh = 180, mx = W - mw - 14, my = 50;
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#8b6b3d'; ctx.strokeRect(mx, my, mw, mh);
    const scale = mw / MAP_SIZE;
    for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
        const r = map[y][x].resource;
        if (r && r.amount > 0) {
            ctx.fillStyle = r.type === 'wood' ? '#2d7a2d' : r.type === 'gold' ? '#ffd700' : '#999';
            ctx.fillRect(mx + x * scale, my + y * scale, scale, scale);
        }
    }
    game.buildings.forEach(b => {
        ctx.fillStyle = b.owner === 'enemy' ? '#f00' : '#ffd700';
        ctx.fillRect(mx + b.x * scale, my + b.y * scale, scale + 1, scale + 1);
    });
    game.units.forEach(u => {
        ctx.fillStyle = u.owner === 'enemy' ? '#ff4444' : '#00ff00';
        ctx.fillRect(mx + u.x * scale, my + u.y * scale, 2, 2);
    });
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(mx + mw/2 - scale * 4, my + mh/2 - scale * 4, scale * 8, scale * 8);
}

// ---------- INTERACCIÓN ----------
canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
        let closest = null, minDist = 40;
        [...game.units, ...game.buildings].forEach(ent => {
            const p = isoToScreen(ent.x, ent.y);
            const ey = p.y + TILE_H / 2;
            const d = Math.hypot(sx - p.x, sy - (ey - 15));
            if (d < minDist) { minDist = d; closest = ent; }
        });
        game.units.forEach(u => u.selected = false);
        game.buildings.forEach(b => b.selected = false);
        game.selected = closest ? [closest] : [];
        if (closest) {
            closest.selected = true;
            showInfo(closest);
        } else {
            document.getElementById('selection-info').innerText = 'Nada seleccionado';
        }
    }
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const iso = screenToIso(sx, sy);
    if (iso.x < 0 || iso.x >= MAP_SIZE || iso.y < 0 || iso.y >= MAP_SIZE) return;

    // Buscar enemigo en destino
    let targetEnemy = null;
    let minDist = 1.5;
    [...game.units, ...game.buildings].forEach(t => {
        if (t.owner === 'enemy') {
            const d = Math.hypot(t.x - iso.x, t.y - iso.y);
            if (d < minDist) { minDist = d; targetEnemy = t; }
        }
    });

    game.units.forEach(u => {
        if (u.selected) {
            if (targetEnemy) {
                u.tx = targetEnemy.x; u.ty = targetEnemy.y;
            } else {
                u.tx = iso.x + (Math.random() - 0.5) * 0.5;
                u.ty = iso.y + (Math.random() - 0.5) * 0.5;
            }
            if (u.state === 'idle' || u.state === 'returning') u.state = 'moving';
        }
    });
});

// ---------- FUNCIONES UI ----------
function showInfo(ent) {
    const info = document.getElementById('selection-info');
    const ownerLabel = ent.owner === 'enemy' ? '👹 Enemigo' : '🟢 Tuyo';
    if (ent.type === 'villager') info.innerHTML = `👷 <b>Aldeano</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'soldier') info.innerHTML = `🗡️ <b>Soldado</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp} · ATK ${ent.attack}`;
    else if (ent.type === 'archer') info.innerHTML = `🏹 <b>Arquero</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp} · ATK ${ent.attack}`;
    else if (ent.type === 'towncenter') info.innerHTML = `🏛️ <b>Centro Urbano</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'house') info.innerHTML = `🏠 <b>Casa</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'farm') info.innerHTML = `🌾 <b>Granja</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'barracks') info.innerHTML = `⚔️ <b>Cuartel</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'tower') info.innerHTML = `🗼 <b>Torre</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
}

function updateUI() {
    document.getElementById('wood').innerText = Math.floor(game.resources.wood);
    document.getElementById('food').innerText = Math.floor(game.resources.food);
    document.getElementById('gold').innerText = Math.floor(game.resources.gold);
    document.getElementById('stone').innerText = Math.floor(game.resources.stone);
}

window.build = function(type) {
    const costs = {
        house: { wood: 50 }, farm: { wood: 60 }, barracks: { wood: 150 }, tower: { stone: 100 }
    };
    const cost = costs[type];
    for (const k in cost) if (game.resources[k] < cost[k]) return;
    for (const k in cost) game.resources[k] -= cost[k];
    updateUI();
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    if (!tc) return;
    const bx = Math.max(0, Math.min(MAP_SIZE - 1, tc.x + Math.floor(Math.random() * 5 - 2)));
    const by = Math.max(0, Math.min(MAP_SIZE - 1, tc.y + Math.floor(Math.random() * 5 - 2)));
    createBuilding(type, bx, by, 'player');
};

window.train = function(type) {
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    if (!tc) return;
    if (game.playerPop >= game.maxPop) {
        document.getElementById('status-msg').innerText = '⚠️ Población máxima alcanzada. Construye casas.';
        return;
    }
    if (type === 'villager') {
        if (game.resources.food < 50) return;
        game.resources.food -= 50;
        createVillager(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    } else if (type === 'soldier') {
        if (game.resources.food < 60 || game.resources.gold < 20) return;
        game.resources.food -= 60; game.resources.gold -= 20;
        createSoldier(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    } else if (type === 'archer') {
        if (game.resources.wood < 40 || game.resources.gold < 30) return;
        game.resources.wood -= 40; game.resources.gold -= 30;
        createArcher(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    }
    updateUI();
};

// ---------- BUCLE PRINCIPAL ----------
let lastT = performance.now();
function loop(t) {
    const dt = Math.min(t - lastT, 50);
    lastT = t;
    update(dt);
    render();
    requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
