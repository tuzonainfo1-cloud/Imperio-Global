// ============================================================
// IMPERIO GLOBAL - RTS 2D Pixel Art (Fase 2)
// ============================================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let W, H;
function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ---------- CONFIGURACIÓN ----------
const TILE_W = 64;
const TILE_H = 32;
const MAP_SIZE = 24;
const ISO_ORIGIN_X = () => W / 2;
const ISO_ORIGIN_Y = () => 80;

// ---------- ESTADO GLOBAL ----------
const game = {
    resources: { wood: 300, food: 300, gold: 150, stone: 150 },
    buildings: [],
    units: [],
    resourcesNodes: [],
    selected: null,
    camera: { x: 0, y: 0 },
    lastTime: 0,
};

// ---------- MAPA Y RECURSOS ----------
const map = [];
for (let y = 0; y < MAP_SIZE; y++) {
    map[y] = [];
    for (let x = 0; x < MAP_SIZE; x++) {
        map[y][x] = { terrain: 0, resource: null };
    }
}

// Generar bosques, minas de oro y piedra
function generateResources() {
    for (let i = 0; i < 60; i++) {
        const x = Math.floor(Math.random() * MAP_SIZE);
        const y = Math.floor(Math.random() * MAP_SIZE);
        if (Math.abs(x - MAP_SIZE/2) < 3 && Math.abs(y - MAP_SIZE/2) < 3) continue;
        map[y][x].resource = { type: 'wood', amount: 100 };
    }
    for (let i = 0; i < 15; i++) {
        const x = Math.floor(Math.random() * MAP_SIZE);
        const y = Math.floor(Math.random() * MAP_SIZE);
        if (map[y][x].resource) continue;
        map[y][x].resource = { type: 'gold', amount: 200 };
    }
    for (let i = 0; i < 15; i++) {
        const x = Math.floor(Math.random() * MAP_SIZE);
        const y = Math.floor(Math.random() * MAP_SIZE);
        if (map[y][x].resource) continue;
        map[y][x].resource = { type: 'stone', amount: 150 };
    }
}
generateResources();

// ---------- UTILIDADES ISOMÉTRICAS ----------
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

// ---------- SPRITES PIXEL ART (dibujados con rects) ----------
function drawTree(sx, sy) {
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(sx - 2, sy - 14, 4, 14);
    ctx.fillStyle = '#1e5a1e';
    ctx.fillRect(sx - 10, sy - 34, 20, 20);
    ctx.fillStyle = '#2d7a2d';
    ctx.fillRect(sx - 6, sy - 40, 12, 10);
    ctx.fillStyle = '#3d8a3d';
    ctx.fillRect(sx - 2, sy - 44, 6, 6);
}
function drawGold(sx, sy) {
    ctx.fillStyle = '#8a6a2a';
    ctx.fillRect(sx - 10, sy - 10, 20, 10);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(sx - 6, sy - 16, 4, 4);
    ctx.fillRect(sx + 2, sy - 14, 4, 4);
    ctx.fillRect(sx - 2, sy - 20, 4, 4);
}
function drawStone(sx, sy) {
    ctx.fillStyle = '#666';
    ctx.fillRect(sx - 10, sy - 10, 20, 10);
    ctx.fillStyle = '#999';
    ctx.fillRect(sx - 6, sy - 16, 6, 6);
    ctx.fillRect(sx + 2, sy - 14, 6, 6);
}

function drawBuilding(b, sx, sy) {
    if (b.type === 'house') {
        ctx.fillStyle = '#6b4a2a'; ctx.fillRect(sx - 18, sy - 26, 36, 26);
        ctx.fillStyle = '#a03020'; ctx.fillRect(sx - 22, sy - 34, 44, 10);
        ctx.fillStyle = '#ffd700'; ctx.fillRect(sx - 4, sy - 14, 8, 8);
    } else if (b.type === 'farm') {
        ctx.fillStyle = '#8a7a3a'; ctx.fillRect(sx - 20, sy - 8, 40, 16);
        ctx.fillStyle = '#d4b020';
        for (let i = -16; i <= 16; i += 8) ctx.fillRect(sx + i, sy - 12, 4, 12);
    } else if (b.type === 'barracks') {
        ctx.fillStyle = '#555'; ctx.fillRect(sx - 24, sy - 34, 48, 34);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 26, sy - 40, 52, 8);
        ctx.fillStyle = '#a00'; ctx.fillRect(sx - 4, sy - 18, 8, 18);
    } else if (b.type === 'towncenter') {
        ctx.fillStyle = '#7a5a3a'; ctx.fillRect(sx - 34, sy - 46, 68, 46);
        ctx.fillStyle = '#8b2a1a'; ctx.fillRect(sx - 40, sy - 58, 80, 14);
        ctx.fillStyle = '#ffd700'; ctx.fillRect(sx - 6, sy - 26, 12, 12);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 2, sy - 60, 4, 16);
        ctx.fillStyle = '#a00'; ctx.fillRect(sx + 2, sy - 60, 10, 6);
    }
}

function drawUnit(u, sx, sy) {
    const bob = Math.sin(performance.now() / 150 + u.id) * 1.5;
    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(sx, sy, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    if (u.type === 'villager') {
        ctx.fillStyle = '#e0c080'; ctx.fillRect(sx - 5, sy - 16 + bob, 10, 12);
        ctx.fillStyle = '#4a7a3a'; ctx.fillRect(sx - 5, sy - 8 + bob, 10, 6);
        ctx.fillStyle = '#f0d0a0'; ctx.fillRect(sx - 3, sy - 20 + bob, 6, 5);
    } else if (u.type === 'soldier') {
        ctx.fillStyle = '#888'; ctx.fillRect(sx - 6, sy - 18 + bob, 12, 14);
        ctx.fillStyle = '#a00'; ctx.fillRect(sx - 6, sy - 10 + bob, 12, 4);
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 4, sy - 22 + bob, 8, 5);
        // Espada
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 6, sy - 20 + bob, 2, 12);
    }
    // Barra de vida
    if (u.hp < u.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 8, sy - 28, 16, 3);
        ctx.fillStyle = '#0f0'; ctx.fillRect(sx - 8, sy - 28, 16 * (u.hp / u.maxHp), 3);
    }
}

// ---------- ENTIDADES ----------
let nextId = 1;

function createVillager(x, y) {
    const u = {
        id: nextId++, type: 'villager', x, y, tx: x, ty: y,
        speed: 2.5, state: 'idle', carry: 0, carryType: null,
        targetResource: null, maxHp: 30, hp: 30, selected: false
    };
    game.units.push(u);
    return u;
}
function createSoldier(x, y) {
    const u = {
        id: nextId++, type: 'soldier', x, y, tx: x, ty: y,
        speed: 2.0, state: 'idle', maxHp: 60, hp: 60, selected: false
    };
    game.units.push(u);
    return u;
}

// ---------- INICIALIZACIÓN ----------
const center = Math.floor(MAP_SIZE / 2);
game.buildings.push({
    id: nextId++, type: 'towncenter', x: center, y: center,
    maxHp: 500, hp: 500, selected: false
});
createVillager(center + 1, center);
createVillager(center + 1, center + 1);
createVillager(center, center + 1);
createSoldier(center - 1, center);

// ---------- LÓGICA DE ACTUALIZACIÓN ----------
let resourceAccum = 0;

function update(dt) {
    resourceAccum += dt;
    // Recolección pasiva (simula aldeanos trabajando)
    if (resourceAccum > 1000) {
        resourceAccum = 0;
        const workers = game.units.filter(u => u.type === 'villager').length;
        game.resources.wood += workers * 2;
        game.resources.food += workers * 1;
        updateUI();
    }

    // Movimiento de unidades
    game.units.forEach(u => {
        const dx = u.tx - u.x;
        const dy = u.ty - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.05) {
            u.x += (dx / dist) * u.speed * (dt / 1000) * 4;
            u.y += (dy / dist) * u.speed * (dt / 1000) * 4;
            if (dist < 0.1) { u.x = u.tx; u.y = u.ty; }
        }
    });
}

// ---------- RENDERIZADO ----------
function render() {
    ctx.clearRect(0, 0, W, H);
    // Fondo
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a2a1a');
    grad.addColorStop(1, '#0a150a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Mapa
    for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
            const p = isoToScreen(x, y);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
            ctx.lineTo(p.x, p.y + TILE_H);
            ctx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
            ctx.closePath();
            // Variación de color del pasto
            const shade = ((x + y) % 2 === 0) ? '#3d6b35' : '#365e2e';
            ctx.fillStyle = shade;
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.stroke();

            // Recursos
            const res = map[y][x].resource;
            if (res) {
                if (res.type === 'wood') drawTree(p.x, p.y + TILE_H / 2);
                else if (res.type === 'gold') drawGold(p.x, p.y + TILE_H / 2);
                else if (res.type === 'stone') drawStone(p.x, p.y + TILE_H / 2);
            }
        }
    }

    // Ordenar entidades por profundidad (x + y)
    const entities = [...game.buildings, ...game.units].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    entities.forEach(e => {
        const p = isoToScreen(e.x, e.y);
        const sy = p.y + TILE_H / 2;
        if (e.type === 'towncenter' || e.type === 'house' || e.type === 'farm' || e.type === 'barracks') {
            drawBuilding(e, p.x, sy);
        } else {
            drawUnit(e, p.x, sy);
        }
        // Indicador de selección
        if (e.selected) {
            ctx.strokeStyle = '#0f0';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(p.x, sy, 22, 11, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 1;
        }
    });

    // Minimapa
    drawMinimap();

    // Bucle
    requestAnimationFrame(render);
}

function drawMinimap() {
    const mw = 180, mh = 180;
    const mx = W - mw - 14, my = 50;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#8b6b3d';
    ctx.strokeRect(mx, my, mw, mh);
    const scale = mw / MAP_SIZE;
    // Recursos
    for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
            const r = map[y][x].resource;
            if (r) {
                ctx.fillStyle = r.type === 'wood' ? '#2d7a2d' : r.type === 'gold' ? '#ffd700' : '#999';
                ctx.fillRect(mx + x * scale, my + y * scale, scale, scale);
            }
        }
    }
    // Edificios
    game.buildings.forEach(b => {
        ctx.fillStyle = b.type === 'towncenter' ? '#ff4444' : '#8b6b3d';
        ctx.fillRect(mx + b.x * scale, my + b.y * scale, scale + 1, scale + 1);
    });
    // Unidades
    game.units.forEach(u => {
        ctx.fillStyle = u.type === 'soldier' ? '#ff0000' : '#00ff00';
        ctx.fillRect(mx + u.x * scale, my + u.y * scale, 2, 2);
    });
    // Cámara
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(mx + mw/2 - scale * 4, my + mh/2 - scale * 4, scale * 8, scale * 8);
}

// ---------- INTERACCIÓN ----------
canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) { // Clic izquierdo: seleccionar
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        let closest = null;
        let minDist = 40;
        [...game.units, ...game.buildings].forEach(ent => {
            const p = isoToScreen(ent.x, ent.y);
            const ey = p.y + TILE_H / 2;
            const d = Math.hypot(sx - p.x, sy - (ey - 15));
            if (d < minDist) { minDist = d; closest = ent; }
        });
        game.units.forEach(u => u.selected = false);
        game.buildings.forEach(b => b.selected = false);
        game.selected = closest;
        if (closest) {
            closest.selected = true;
            showInfo(closest);
        } else {
            document.getElementById('selection-info').innerText = 'Nada seleccionado';
        }
    }
});

canvas.addEventListener('contextmenu', (e) => { // Clic derecho: mover
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const iso = screenToIso(sx, sy);
    if (iso.x >= 0 && iso.x < MAP_SIZE && iso.y >= 0 && iso.y < MAP_SIZE) {
        // Mover unidades seleccionadas
        let moved = false;
        game.units.forEach(u => {
            if (u.selected) {
                u.tx = iso.x + (Math.random() - 0.5) * 0.5;
                u.ty = iso.y + (Math.random() - 0.5) * 0.5;
                moved = true;
            }
        });
        if (!moved && game.selected) {
            // Si hay un edificio seleccionado, mover unidades cercanas
            game.units.forEach(u => {
                u.tx = iso.x; u.ty = iso.y;
            });
        }
    }
});

// ---------- FUNCIONES UI ----------
function showInfo(ent) {
    const info = document.getElementById('selection-info');
    if (ent.type === 'villager') info.innerHTML = `👷 <b>Aldeano</b><br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'soldier') info.innerHTML = `🗡️ <b>Soldado</b><br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'towncenter') info.innerHTML = `🏛️ <b>Centro Urbano</b><br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'house') info.innerHTML = `🏠 <b>Casa</b><br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'farm') info.innerHTML = `🌾 <b>Granja</b><br>HP: ${ent.hp}/${ent.maxHp}`;
    else if (ent.type === 'barracks') info.innerHTML = `⚔️ <b>Cuartel</b><br>HP: ${ent.hp}/${ent.maxHp}`;
}

function updateUI() {
    document.getElementById('wood').innerText = Math.floor(game.resources.wood);
    document.getElementById('food').innerText = Math.floor(game.resources.food);
    document.getElementById('gold').innerText = Math.floor(game.resources.gold);
    document.getElementById('stone').innerText = Math.floor(game.resources.stone);
}

window.build = function(type) {
    const costs = {
        house: { wood: 50 },
        farm: { wood: 60 },
        barracks: { wood: 150 }
    };
    const cost = costs[type];
    if (game.resources.wood < cost.wood) return;
    game.resources.wood -= cost.wood;
    updateUI();
    // Colocar cerca del centro urbano
    const tc = game.buildings.find(b => b.type === 'towncenter');
    const bx = tc.x + Math.floor(Math.random() * 5 - 2);
    const by = tc.y + Math.floor(Math.random() * 5 - 2);
    game.buildings.push({
        id: nextId++, type, x: bx, y: by,
        maxHp: type === 'barracks' ? 200 : 80,
        hp: type === 'barracks' ? 200 : 80,
        selected: false
    });
};

window.train = function(type) {
    const tc = game.buildings.find(b => b.type === 'towncenter');
    if (!tc) return;
    if (type === 'villager') {
        if (game.resources.food < 50) return;
        game.resources.food -= 50;
        createVillager(tc.x + (Math.random() - 0.5), tc.y + 1);
    } else if (type === 'soldier') {
        if (game.resources.food < 60 || game.resources.gold < 20) return;
        game.resources.food -= 60;
        game.resources.gold -= 20;
        createSoldier(tc.x + (Math.random() - 0.5), tc.y + 1);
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
