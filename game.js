// ============================================================
// IMPERIO GLOBAL - Fase 4: Colocación manual, control directo,
// mapa detallado, más recursos, edades, mejoras e interfaz
// ============================================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let W, H;
function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
window.addEventListener('resize', resize);
resize();

const TILE_W = 64, TILE_H = 32, MAP_SIZE = 32;
const ISO_ORIGIN_X = () => W / 2;
const ISO_ORIGIN_Y = () => 60;

const game = {
    resources: { wood: 400, food: 400, gold: 200, stone: 200, iron: 100 },
    buildings: [],
    units: [],
    selected: [],
    camera: { x: 0, y: 0 },
    gameOver: false,
    placing: null, // tipo de edificio a colocar
    mouseWorld: { x: 0, y: 0 },
    dragStart: null, dragEnd: null, isDragging: false,
    age: 0, // 0 Oscura, 1 Feudal, 2 Imperial
    attackBonus: 0, defenseBonus: 0,
    playerPop: 0, maxPop: 15,
    aiTimer: 0, msgTimer: 0,
    enemyCount: 0,
};

const AGE_NAMES = ['Edad Oscura', 'Edad Feudal', 'Edad Imperial'];
const AGE_COSTS = [
    { food: 200, gold: 100 },
    { food: 400, gold: 200, iron: 100 }
];

const map = [];
for (let y = 0; y < MAP_SIZE; y++) {
    map[y] = [];
    for (let x = 0; x < MAP_SIZE; x++) map[y][x] = { terrain: 'grass', resource: null, variant: Math.floor(Math.random() * 3) };
}

// Generar río, caminos y recursos
(function generateMap() {
    // Río diagonal
    for (let i = 0; i < MAP_SIZE; i++) {
        const rx = Math.floor(MAP_SIZE * 0.35 + i * 0.3);
        const ry = i;
        if (rx >= 0 && rx < MAP_SIZE && ry >= 0 && ry < MAP_SIZE) {
            map[ry][rx].terrain = 'water';
            if (rx + 1 < MAP_SIZE) map[ry][rx + 1].terrain = 'water';
        }
    }
    // Puentes (tierra sobre agua)
    [6, 16, 25].forEach(y => {
        for (let x = 0; x < MAP_SIZE; x++) {
            if (map[y][x].terrain === 'water') {
                map[y][x].terrain = 'bridge';
                map[y][x].resource = null;
            }
        }
    });
    // Caminos desde centro a bases
    const c = Math.floor(MAP_SIZE / 2);
    for (let i = -4; i <= 4; i++) {
        if (map[c][c + i]?.terrain === 'grass') map[c][c + i].terrain = 'path';
        if (map[c + i]?.[c]?.terrain === 'grass') map[c + i][c].terrain = 'path';
    }
    // Recursos
    const place = (type, amount, count) => {
        let placed = 0;
        while (placed < count) {
            const x = Math.floor(Math.random() * MAP_SIZE);
            const y = Math.floor(Math.random() * MAP_SIZE);
            const t = map[y][x].terrain;
            if (t === 'water' || t === 'bridge' || t === 'path') continue;
            if (Math.abs(x - c) < 3 && Math.abs(y - c) < 3) continue;
            if (Math.abs(x - (MAP_SIZE - 4)) < 2 && Math.abs(y - (MAP_SIZE - 4)) < 2) continue;
            if (map[y][x].resource) continue;
            map[y][x].resource = { type, amount };
            placed++;
        }
    };
    place('wood', 120, 110);
    place('gold', 250, 20);
    place('stone', 200, 20);
    place('iron', 180, 15);
    place('berry', 80, 25);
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
function drawTree(sx, sy, variant) {
    ctx.fillStyle = '#5a3a1a'; ctx.fillRect(sx - 2, sy - 14, 4, 14);
    const c1 = variant === 0 ? '#1e5a1e' : variant === 1 ? '#2a6a1e' : '#1a4a2a';
    const c2 = variant === 0 ? '#2d7a2d' : variant === 1 ? '#3d8a2d' : '#2a6a3a';
    ctx.fillStyle = c1; ctx.fillRect(sx - 10, sy - 34, 20, 20);
    ctx.fillStyle = c2; ctx.fillRect(sx - 6, sy - 40, 12, 10);
    ctx.fillRect(sx - 2, sy - 44, 6, 6);
}
function drawGold(sx, sy) {
    ctx.fillStyle = '#6a5a2a'; ctx.fillRect(sx - 12, sy - 10, 24, 12);
    ctx.fillStyle = '#ffd700'; ctx.fillRect(sx - 8, sy - 16, 4, 4); ctx.fillRect(sx + 2, sy - 14, 4, 4); ctx.fillRect(sx - 2, sy - 20, 4, 4);
}
function drawStone(sx, sy) {
    ctx.fillStyle = '#5a5a5a'; ctx.fillRect(sx - 12, sy - 10, 24, 12);
    ctx.fillStyle = '#999'; ctx.fillRect(sx - 8, sy - 16, 6, 6); ctx.fillRect(sx + 2, sy - 14, 6, 6);
}
function drawIron(sx, sy) {
    ctx.fillStyle = '#3a3a4a'; ctx.fillRect(sx - 12, sy - 10, 24, 12);
    ctx.fillStyle = '#8a9aaa'; ctx.fillRect(sx - 8, sy - 16, 5, 5); ctx.fillRect(sx + 2, sy - 14, 5, 5);
}
function drawBerry(sx, sy) {
    ctx.fillStyle = '#2a5a2a'; ctx.fillRect(sx - 8, sy - 12, 16, 12);
    ctx.fillStyle = '#d02040';
    ctx.fillRect(sx - 5, sy - 14, 3, 3); ctx.fillRect(sx + 2, sy - 12, 3, 3); ctx.fillRect(sx - 1, sy - 18, 3, 3);
}
function drawWater(sx, sy) {
    ctx.fillStyle = '#1a4a7a'; ctx.fillRect(sx - TILE_W / 2, sy - TILE_H / 2, TILE_W, TILE_H / 2);
    ctx.fillStyle = '#2a6aaa'; ctx.fillRect(sx - TILE_W / 2 + 10, sy - 6, 12, 2);
    ctx.fillRect(sx - 4, sy - 2, 16, 2);
}

function drawBuilding(b, sx, sy) {
    const team = b.owner === 'enemy' ? '#a02020' : '#d4af37';
    const base = b.owner === 'enemy' ? '#5a3a3a' : '#7a5a3a';
    const roof = b.owner === 'enemy' ? '#601010' : '#8b2a1a';
    if (b.type === 'house') {
        ctx.fillStyle = base; ctx.fillRect(sx - 18, sy - 26, 36, 26);
        ctx.fillStyle = roof; ctx.fillRect(sx - 22, sy - 34, 44, 10);
        ctx.fillStyle = team; ctx.fillRect(sx - 4, sy - 14, 8, 8);
    } else if (b.type === 'farm') {
        ctx.fillStyle = '#8a7a3a'; ctx.fillRect(sx - 20, sy - 8, 40, 16);
        ctx.fillStyle = b.owner === 'enemy' ? '#aa8020' : '#d4b020';
        for (let i = -16; i <= 16; i += 8) ctx.fillRect(sx + i, sy - 12, 4, 12);
    } else if (b.type === 'barracks') {
        ctx.fillStyle = base; ctx.fillRect(sx - 24, sy - 34, 48, 34);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 26, sy - 40, 52, 8);
        ctx.fillStyle = team; ctx.fillRect(sx - 4, sy - 18, 8, 18);
    } else if (b.type === 'tower') {
        ctx.fillStyle = b.owner === 'enemy' ? '#5a4a4a' : '#666'; ctx.fillRect(sx - 12, sy - 44, 24, 44);
        ctx.fillStyle = '#444'; ctx.fillRect(sx - 16, sy - 50, 32, 8);
        ctx.fillStyle = team; ctx.fillRect(sx - 3, sy - 30, 6, 6);
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx - 1, sy - 60, 2, 10);
        ctx.fillStyle = '#a00'; ctx.fillRect(sx + 1, sy - 60, 8, 5);
    } else if (b.type === 'wall') {
        ctx.fillStyle = b.owner === 'enemy' ? '#5a4a4a' : '#777'; ctx.fillRect(sx - 16, sy - 18, 32, 18);
        ctx.fillStyle = '#555'; ctx.fillRect(sx - 16, sy - 22, 8, 4); ctx.fillRect(sx, sy - 22, 8, 4);
    } else if (b.type === 'market') {
        ctx.fillStyle = base; ctx.fillRect(sx - 26, sy - 30, 52, 30);
        ctx.fillStyle = '#c03030'; ctx.fillRect(sx - 30, sy - 40, 60, 12);
        ctx.fillStyle = '#ffd700'; ctx.fillRect(sx - 6, sy - 18, 12, 8);
    } else if (b.type === 'smith') {
        ctx.fillStyle = '#444'; ctx.fillRect(sx - 22, sy - 30, 44, 30);
        ctx.fillStyle = '#ff6600'; ctx.fillRect(sx - 6, sy - 20, 12, 10);
        ctx.fillStyle = '#888'; ctx.fillRect(sx - 26, sy - 36, 52, 8);
    } else if (b.type === 'towncenter') {
        ctx.fillStyle = base; ctx.fillRect(sx - 34, sy - 46, 68, 46);
        ctx.fillStyle = roof; ctx.fillRect(sx - 40, sy - 58, 80, 14);
        ctx.fillStyle = team; ctx.fillRect(sx - 6, sy - 26, 12, 12);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 2, sy - 60, 4, 16);
        ctx.fillStyle = b.owner === 'enemy' ? '#f00' : '#d4af37'; ctx.fillRect(sx + 2, sy - 60, 10, 6);
    }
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
    } else if (u.type === 'knight') {
        ctx.fillStyle = isEnemy ? '#664444' : '#555'; ctx.fillRect(sx - 8, sy - 20 + bob, 16, 14);
        ctx.fillStyle = isEnemy ? '#f00' : '#d4af37'; ctx.fillRect(sx - 8, sy - 12 + bob, 16, 4);
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 5, sy - 26 + bob, 10, 6);
        // Lanza
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 9, sy - 30 + bob, 2, 22);
    }
    if (u.hp < u.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 8, sy - 30, 16, 3);
        ctx.fillStyle = isEnemy ? '#f00' : '#0f0';
        ctx.fillRect(sx - 8, sy - 30, 16 * (u.hp / u.maxHp), 3);
    }
}

// ---------- ENTIDADES ----------
let nextId = 1;
function createVillager(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'villager', owner, x, y, tx: x, ty: y,
        speed: 2.5, state: 'idle', carry: 0, carryType: null,
        maxHp: 30, hp: 30, selected: false, attack: 3, range: 0.8, cooldown: 0
    });
}
function createSoldier(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'soldier', owner, x, y, tx: x, ty: y,
        speed: 2.0, state: 'idle', maxHp: 60, hp: 60, selected: false,
        attack: 10 + (owner === 'player' ? game.attackBonus : 0), range: 1.0, cooldown: 0
    });
}
function createArcher(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'archer', owner, x, y, tx: x, ty: y,
        speed: 2.2, state: 'idle', maxHp: 40, hp: 40, selected: false,
        attack: 8 + (owner === 'player' ? game.attackBonus : 0), range: 4.5, cooldown: 0
    });
}
function createKnight(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'knight', owner, x, y, tx: x, ty: y,
        speed: 3.0, state: 'idle', maxHp: 90, hp: 90, selected: false,
        attack: 15 + (owner === 'player' ? game.attackBonus : 0), range: 1.0, cooldown: 0
    });
}
function createBuilding(type, x, y, owner = 'player') {
    const hpMap = { house: 80, farm: 60, barracks: 220, tower: 280, wall: 150, market: 180, smith: 200, towncenter: 600 };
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
createVillager(center - 1, center + 1);
createSoldier(center - 1, center);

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

    // Recolección de aldeanos
    game.units.forEach(u => {
        if (u.type !== 'villager') return;
        if (u.owner === 'player') {
            if (u.state === 'idle') {
                let best = null, bestDist = 999;
                for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
                    const r = map[y][x].resource;
                    if (r && r.amount > 0 && (r.type === 'wood' || r.type === 'gold' || r.type === 'stone' || r.type === 'iron' || r.type === 'berry')) {
                        const d = Math.hypot(x - u.x, y - u.y);
                        if (d < bestDist) { bestDist = d; best = { x, y, type: r.type }; }
                    }
                }
                if (best) { u.tx = best.x; u.ty = best.y; u.state = 'toResource'; }
            } else if (u.state === 'toResource') {
                const d = Math.hypot(u.tx - u.x, u.ty - u.y);
                if (d < 0.6) {
                    const r = map[Math.floor(u.ty)]?.[Math.floor(u.tx)]?.resource;
                    if (r && r.amount > 0) {
                        const take = Math.min(12, r.amount);
                        r.amount -= take; u.carry = take; u.carryType = r.type;
                        if (r.amount <= 0) map[Math.floor(u.ty)][Math.floor(u.tx)].resource = null;
                        u.state = 'returning';
                        const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
                        if (tc) { u.tx = tc.x; u.ty = tc.y; }
                    } else u.state = 'idle';
                }
            } else if (u.state === 'returning') {
                const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
                if (!tc) return;
                if (Math.hypot(tc.x - u.x, tc.y - u.y) < 1.2) {
                    if (u.carryType === 'berry') game.resources.food += u.carry;
                    else if (u.carryType === 'wood') game.resources.wood += u.carry;
                    else if (u.carryType === 'gold') game.resources.gold += u.carry;
                    else if (u.carryType === 'stone') game.resources.stone += u.carry;
                    else if (u.carryType === 'iron') game.resources.iron += u.carry;
                    u.carry = 0; u.carryType = null; u.state = 'idle';
                    updateUI();
                }
            }
        }
    });

    // Movimiento
    game.units.forEach(u => {
        const dx = u.tx - u.x, dy = u.ty - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.05 && u.state !== 'idle') {
            u.x += (dx / dist) * u.speed * (dt / 1000) * 4;
            u.y += (dy / dist) * u.speed * (dt / 1000) * 4;
            if (dist < 0.1) { u.x = u.tx; u.y = u.ty; }
        }
    });

    // Combate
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
            u.cooldown = now + 900;
            if (enemy.hp <= 0) {
                if (game.units.includes(enemy)) game.units.splice(game.units.indexOf(enemy), 1);
                else if (game.buildings.includes(enemy)) game.buildings.splice(game.buildings.indexOf(enemy), 1);
            }
        } else if (u.owner === 'enemy') {
            const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
            if (tc && Math.hypot(tc.x - u.x, tc.y - u.y) > 2) { u.tx = tc.x; u.ty = tc.y; u.state = 'moving'; }
        }
    });

    // IA enemiga
    game.aiTimer += dt;
    if (game.aiTimer > 8000) {
        game.aiTimer = 0;
        const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
        if (enemyTC) {
            const r = Math.random();
            if (r < 0.4) createSoldier(enemyTC.x - 1, enemyTC.y, 'enemy');
            else if (r < 0.7) createArcher(enemyTC.x - 1, enemyTC.y, 'enemy');
            else createKnight(enemyTC.x - 1, enemyTC.y, 'enemy');
        }
    }

    // Victoria/derrota
    const playerTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
    if (!playerTC) { game.gameOver = true; showEndMessage('💀 DERROTA - Tu centro urbano ha caído'); }
    if (!enemyTC) { game.gameOver = true; showEndMessage('🏆 VICTORIA - Has destruido al enemigo'); }

    // Población
    game.playerPop = game.units.filter(u => u.owner === 'player').length;
    game.maxPop = 15 + game.buildings.filter(b => b.type === 'house' && b.owner === 'player').length * 5;
    document.getElementById('pop').innerText = `${game.playerPop}/${game.maxPop}`;
    game.enemyCount = game.units.filter(u => u.owner === 'enemy').length;
}

function showEndMessage(msg) {
    const div = document.getElementById('status-msg');
    div.innerHTML = msg;
    div.style.fontSize = '16px';
    div.style.color = '#ffd700';
    div.style.fontWeight = 'bold';
}

// ---------- RENDERIZADO ----------
function render() {
    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#142414'); grad.addColorStop(1, '#0a150a');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    // Mapa
    for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
            const p = isoToScreen(x, y);
            const tile = map[y][x];
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
            ctx.lineTo(p.x, p.y + TILE_H);
            ctx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
            ctx.closePath();
            if (tile.terrain === 'water') ctx.fillStyle = '#1a4a7a';
            else if (tile.terrain === 'bridge') ctx.fillStyle = '#8b6b3d';
            else if (tile.terrain === 'path') ctx.fillStyle = '#6a5a3a';
            else ctx.fillStyle = ((x + y + tile.variant) % 3 === 0) ? '#3d6b35' : ((x + y) % 2 === 0 ? '#365e2e' : '#2f5228');
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.stroke();

            const res = tile.resource;
            if (res && res.amount > 0) {
                const sy = p.y + TILE_H / 2;
                if (res.type === 'wood') drawTree(p.x, sy, tile.variant);
                else if (res.type === 'gold') drawGold(p.x, sy);
                else if (res.type === 'stone') drawStone(p.x, sy);
                else if (res.type === 'iron') drawIron(p.x, sy);
                else if (res.type === 'berry') drawBerry(p.x, sy);
            }
        }
    }

    // Fantasma de colocación
    if (game.placing) {
        const iso = screenToIso(game.mouseWorld.x, game.mouseWorld.y);
        if (iso.x >= 0 && iso.x < MAP_SIZE && iso.y >= 0 && iso.y < MAP_SIZE) {
            const p = isoToScreen(iso.x, iso.y);
            const sy = p.y + TILE_H / 2;
            ctx.globalAlpha = 0.6;
            drawBuilding({ type: game.placing, owner: 'player', hp: 100, maxHp: 100 }, p.x, sy);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = canPlace(iso.x, iso.y, game.placing) ? '#0f0' : '#f00';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + TILE_W/2, p.y + TILE_H/2);
            ctx.lineTo(p.x, p.y + TILE_H); ctx.lineTo(p.x - TILE_W/2, p.y + TILE_H/2);
            ctx.closePath(); ctx.stroke(); ctx.lineWidth = 1;
        }
    }

    // Entidades
    const entities = [...game.buildings, ...game.units].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    entities.forEach(e => {
        const p = isoToScreen(e.x, e.y);
        const sy = p.y + TILE_H / 2;
        if (['towncenter','house','farm','barracks','tower','wall','market','smith'].includes(e.type)) {
            drawBuilding(e, p.x, sy);
        } else drawUnit(e, p.x, sy);
        if (e.selected) {
            ctx.strokeStyle = '#0f0'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(p.x, sy, 22, 11, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.lineWidth = 1;
        }
    });

    // Caja de selección
    if (game.isDragging && game.dragStart && game.dragEnd) {
        ctx.strokeStyle = '#0f0'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.strokeRect(game.dragStart.x, game.dragStart.y, game.dragEnd.x - game.dragStart.x, game.dragEnd.y - game.dragStart.y);
        ctx.setLineDash([]);
    }

    drawMinimap();
    requestAnimationFrame(render);
}

function drawMinimap() {
    const mw = 200, mh = 200, mx = W - mw - 14, my = 60;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#8b6b3d'; ctx.lineWidth = 2; ctx.strokeRect(mx, my, mw, mh); ctx.lineWidth = 1;
    const scale = mw / MAP_SIZE;
    for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
        const t = map[y][x];
        if (t.terrain === 'water') { ctx.fillStyle = '#1a4a7a'; ctx.fillRect(mx + x * scale, my + y * scale, scale, scale); }
        else if (t.terrain === 'bridge') { ctx.fillStyle = '#8b6b3d'; ctx.fillRect(mx + x * scale, my + y * scale, scale, scale); }
        const r = t.resource;
        if (r && r.amount > 0) {
            ctx.fillStyle = r.type === 'wood' ? '#2d7a2d' : r.type === 'gold' ? '#ffd700' : r.type === 'iron' ? '#8a9aaa' : r.type === 'berry' ? '#d02040' : '#999';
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

// ---------- VALIDACIÓN Y COLOCACIÓN ----------
function canPlace(x, y, type) {
    if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) return false;
    const t = map[y][x];
    if (t.terrain === 'water') return false;
    if (t.resource) return false;
    // No superponer con edificios
    if (game.buildings.some(b => b.x === x && b.y === y)) return false;
    return true;
}

window.startPlacement = function(type) {
    const costs = {
        house: { wood: 50 }, farm: { wood: 60 }, barracks: { wood: 150 },
        tower: { stone: 100 }, wall: { stone: 20 }, market: { wood: 120, gold: 50 }, smith: { wood: 100, iron: 80 }
    };
    const cost = costs[type];
    for (const k in cost) if (game.resources[k] < cost[k]) {
        document.getElementById('status-msg').innerText = '❌ Recursos insuficientes';
        return;
    }
    game.placing = type;
    document.getElementById('status-msg').innerText = `🖱️ Clic en el mapa para colocar ${type}. Clic derecho para cancelar.`;
};

function confirmPlacement() {
    if (!game.placing) return;
    const iso = screenToIso(game.mouseWorld.x, game.mouseWorld.y);
    if (!canPlace(iso.x, iso.y, game.placing)) return;
    const costs = {
        house: { wood: 50 }, farm: { wood: 60 }, barracks: { wood: 150 },
        tower: { stone: 100 }, wall: { stone: 20 }, market: { wood: 120, gold: 50 }, smith: { wood: 100, iron: 80 }
    };
    const cost = costs[game.placing];
    for (const k in cost) game.resources[k] -= cost[k];
    createBuilding(game.placing, iso.x, iso.y, 'player');
    game.placing = null;
    updateUI();
    document.getElementById('status-msg').innerText = '';
}

// ---------- INTERACCIÓN ----------
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    game.mouseWorld.x = e.clientX - rect.left;
    game.mouseWorld.y = e.clientY - rect.top;
    if (game.isDragging) game.dragEnd = { x: game.mouseWorld.x, y: game.mouseWorld.y };
});

canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (e.button === 0) {
        if (game.placing) { confirmPlacement(); return; }
        game.dragStart = { x: sx, y: sy };
        game.dragEnd = { x: sx, y: sy };
        game.isDragging = true;
    }
});

canvas.addEventListener('mouseup', (e) => {
    if (e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (game.isDragging && game.dragStart) {
        const dx = Math.abs(sx - game.dragStart.x), dy = Math.abs(sy - game.dragStart.y);
        if (dx < 6 && dy < 6) {
            // Clic simple: seleccionar entidad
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
            if (closest) { closest.selected = true; showInfo(closest); }
            else document.getElementById('selection-info').innerText = 'Nada seleccionado';
        } else {
            // Caja de selección
            const x1 = Math.min(game.dragStart.x, sx), x2 = Math.max(game.dragStart.x, sx);
            const y1 = Math.min(game.dragStart.y, sy), y2 = Math.max(game.dragStart.y, sy);
            game.units.forEach(u => u.selected = false);
            game.buildings.forEach(b => b.selected = false);
            game.selected = [];
            game.units.forEach(u => {
                if (u.owner !== 'player') return;
                const p = isoToScreen(u.x, u.y);
                const ey = p.y + TILE_H / 2;
                if (p.x >= x1 && p.x <= x2 && ey >= y1 && ey <= y2) {
                    u.selected = true; game.selected.push(u);
                }
            });
            if (game.selected.length > 0) {
                document.getElementById('selection-info').innerHTML = `✅ <b>${game.selected.length}</b> unidades seleccionadas`;
            } else document.getElementById('selection-info').innerText = 'Nada seleccionado';
        }
        game.isDragging = false;
        game.dragStart = null; game.dragEnd = null;
    }
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (game.placing) { game.placing = null; document.getElementById('status-msg').innerText = ''; return; }
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const iso = screenToIso(sx, sy);
    if (iso.x < 0 || iso.x >= MAP_SIZE || iso.y < 0 || iso.y >= MAP_SIZE) return;

    let targetEnemy = null, minDist = 1.5;
    [...game.units, ...game.buildings].forEach(t => {
        if (t.owner === 'enemy') {
            const d = Math.hypot(t.x - iso.x, t.y - iso.y);
            if (d < minDist) { minDist = d; targetEnemy = t; }
        }
    });

    const res = map[iso.y][iso.x].resource;
    game.units.forEach(u => {
        if (u.selected && u.owner === 'player') {
            if (targetEnemy) {
                u.tx = targetEnemy.x; u.ty = targetEnemy.y; u.state = 'moving';
            } else if (res && u.type === 'villager') {
                // Asignar recolección manual
                u.tx = iso.x; u.ty = iso.y; u.state = 'toResource';
            } else {
                u.tx = iso.x + (Math.random() - 0.5) * 0.5;
                u.ty = iso.y + (Math.random() - 0.5) * 0.5;
                u.state = 'moving';
            }
        }
    });
});

// ---------- TABS Y MEJORAS ----------
window.switchTab = function(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.menu-content').forEach(m => m.classList.remove('active'));
    event.target.classList.add('active');
    document.getElementById(tab + '-menu').classList.add('active');
};

window.upgradeAge = function() {
    if (game.age >= 2) { document.getElementById('status-msg').innerText = '🏰 Ya estás en la Edad Imperial'; return; }
    const cost = AGE_COSTS[game.age];
    for (const k in cost) if (game.resources[k] < cost[k]) {
        document.getElementById('status-msg').innerText = '❌ Recursos insuficientes para avanzar de edad';
        return;
    }
    for (const k in cost) game.resources[k] -= cost[k];
    game.age++;
    document.getElementById('age-name').innerText = AGE_NAMES[game.age];
    if (game.age === 1) document.getElementById('age-cost').innerText = '400🍖 200🪙 100⛓️';
    else document.getElementById('age-cost').innerText = 'MÁXIMO';
    updateUI();
    document.getElementById('status-msg').innerText = `🏰 ¡Has avanzado a ${AGE_NAMES[game.age]}!`;
};

window.upgradeTech = function(type) {
    if (type === 'attack') {
        if (game.resources.gold < 100 || game.resources.iron < 50) { document.getElementById('status-msg').innerText = '❌ Recursos insuficientes'; return; }
        game.resources.gold -= 100; game.resources.iron -= 50;
        game.attackBonus += 2;
        game.units.forEach(u => { if (u.owner === 'player' && u.attack) u.attack += 2; });
        document.getElementById('status-msg').innerText = '⚔️ Ataque mejorado +2';
    } else if (type === 'defense') {
        if (game.resources.stone < 100 || game.resources.iron < 50) { document.getElementById('status-msg').innerText = '❌ Recursos insuficientes'; return; }
        game.resources.stone -= 100; game.resources.iron -= 50;
        game.defenseBonus += 2;
        game.units.forEach(u => { if (u.owner === 'player') u.maxHp += 2; u.hp += 2; });
        document.getElementById('status-msg').innerText = '🛡️ Defensa mejorada +2';
    }
    updateUI();
};

// ---------- UI ----------
function showInfo(ent) {
    const info = document.getElementById('selection-info');
    const ownerLabel = ent.owner === 'enemy' ? '👹 Enemigo' : '🟢 Tuyo';
    if (ent.type === 'villager') info.innerHTML = `👷 <b>Aldeano</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'soldier') info.innerHTML = `🗡️ <b>Espadachín</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp} · ATK ${ent.attack}`;
    else if (ent.type === 'archer') info.innerHTML = `🏹 <b>Arquero</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp} · ATK ${ent.attack}`;
    else if (ent.type === 'knight') info.innerHTML = `🐎 <b>Caballero</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp} · ATK ${ent.attack}`;
    else if (ent.type === 'towncenter') info.innerHTML = `🏛️ <b>Centro Urbano</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
    else info.innerHTML = `🏗️ <b>${ent.type}</b> (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}`;
}

function updateUI() {
    document.getElementById('wood').innerText = Math.floor(game.resources.wood);
    document.getElementById('food').innerText = Math.floor(game.resources.food);
    document.getElementById('gold').innerText = Math.floor(game.resources.gold);
    document.getElementById('stone').innerText = Math.floor(game.resources.stone);
    document.getElementById('iron').innerText = Math.floor(game.resources.iron);
}

window.train = function(type) {
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    if (!tc) return;
    if (game.playerPop >= game.maxPop) {
        document.getElementById('status-msg').innerText = '⚠️ Población máxima. Construye casas.';
        return;
    }
    if (type === 'villager') {
        if (game.resources.food < 50) return;
        game.resources.food -= 50; createVillager(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    } else if (type === 'soldier') {
        if (game.resources.food < 60 || game.resources.gold < 20) return;
        game.resources.food -= 60; game.resources.gold -= 20;
        createSoldier(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    } else if (type === 'archer') {
        if (game.resources.wood < 40 || game.resources.gold < 30) return;
        game.resources.wood -= 40; game.resources.gold -= 30;
        createArcher(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
    } else if (type === 'knight') {
        if (game.age < 1) { document.getElementById('status-msg').innerText = '🐎 Necesitas Edad Feudal para Caballeros'; return; }
        if (game.resources.food < 80 || game.resources.gold < 40 || game.resources.iron < 20) return;
        game.resources.food -= 80; game.resources.gold -= 40; game.resources.iron -= 20;
        createKnight(tc.x + (Math.random() - 0.5), tc.y + 1, 'player');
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
