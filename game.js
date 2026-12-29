// ============================================================
// IMPERIO GLOBAL - Fase 5
// Cámara libre, velocidad realista, construcción por fases,
// sprites detallados, mapa 48x48, IA pacífica, interfaz mejorada
// ============================================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
let W, H;
function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
window.addEventListener('resize', resize);
resize();

const TILE_W = 64, TILE_H = 32, MAP_SIZE = 48;
const ISO_ORIGIN_X = () => W / 2;
const ISO_ORIGIN_Y = () => 40;

const game = {
    resources: { wood: 500, food: 500, gold: 250, stone: 250, iron: 150 },
    buildings: [],
    units: [],
    particles: [],
    selected: [],
    camera: { x: 0, y: 0 },
    gameOver: false,
    placing: null,
    mouseScreen: { x: 0, y: 0 },
    dragStart: null, dragEnd: null, isDragging: false,
    isPanning: false, panStart: null,
    keys: {},
    age: 0,
    attackBonus: 0, defenseBonus: 0,
    playerPop: 0, maxPop: 15,
    aiTimer: 0,
    smokeTimer: 0,
};

const AGE_NAMES = ['Edad Oscura', 'Edad Feudal', 'Edad Imperial'];
const AGE_COSTS = [
    { food: 200, gold: 100 },
    { food: 400, gold: 200, iron: 100 }
];

// ---------- MAPA 48x48 ----------
const map = [];
for (let y = 0; y < MAP_SIZE; y++) {
    map[y] = [];
    for (let x = 0; x < MAP_SIZE; x++) {
        map[y][x] = { terrain: 'grass', resource: null, variant: Math.floor(Math.random() * 4) };
    }
}

(function generateMap() {
    // Río principal más ancho y serpenteante
    for (let y = 0; y < MAP_SIZE; y++) {
        const rx = Math.floor(MAP_SIZE * 0.35 + Math.sin(y * 0.15) * 4 + y * 0.15);
        for (let w = -1; w <= 1; w++) {
            const x = rx + w;
            if (x >= 0 && x < MAP_SIZE) {
                map[y][x].terrain = 'water';
                map[y][x].resource = null;
            }
        }
    }
    // Puentes de piedra
    [8, 20, 32, 42].forEach(y => {
        for (let x = 0; x < MAP_SIZE; x++) {
            if (map[y][x].terrain === 'water') {
                map[y][x].terrain = 'bridge';
                map[y][x].resource = null;
            }
        }
    });
    // Caminos principales hacia las bases
    const c = Math.floor(MAP_SIZE / 2);
    for (let i = -6; i <= 6; i++) {
        if (map[c][c + i]?.terrain === 'grass') map[c][c + i].terrain = 'path';
        if (map[c + i]?.[c]?.terrain === 'grass') map[c + i][c].terrain = 'path';
    }
    // Colinas decorativas (tierra)
    for (let i = 0; i < 25; i++) {
        const x = Math.floor(Math.random() * MAP_SIZE);
        const y = Math.floor(Math.random() * MAP_SIZE);
        if (map[y][x].terrain === 'grass' && !map[y][x].resource) {
            map[y][x].terrain = 'dirt';
        }
    }
    // Recursos naturales
    const place = (type, amount, count) => {
        let placed = 0, tries = 0;
        while (placed < count && tries < 5000) {
            tries++;
            const x = Math.floor(Math.random() * MAP_SIZE);
            const y = Math.floor(Math.random() * MAP_SIZE);
            const t = map[y][x].terrain;
            if (t !== 'grass') continue;
            if (Math.abs(x - c) < 4 && Math.abs(y - c) < 4) continue;
            if (Math.abs(x - (MAP_SIZE - 5)) < 3 && Math.abs(y - (MAP_SIZE - 5)) < 3) continue;
            if (map[y][x].resource) continue;
            map[y][x].resource = { type, amount };
            placed++;
        }
    };
    place('wood', 150, 220);
    place('gold', 300, 25);
    place('stone', 250, 25);
    place('iron', 220, 20);
    place('berry', 100, 35);
})();

// ---------- ISOMÉTRICO ----------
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
function tileToScreenCenter(x, y) {
    const p = isoToScreen(x, y);
    return { x: p.x, y: p.y + TILE_H / 2 };
}

// ---------- PARTÍCULAS (humo, polvo, golpes) ----------
function spawnParticle(x, y, type) {
    game.particles.push({
        x, y, type, life: 1,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -0.4 - Math.random() * 0.3,
        size: type === 'smoke' ? 3 + Math.random() * 2 : 1.5
    });
}
function updateParticles(dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
        const p = game.particles[i];
        p.x += p.vx * (dt / 16);
        p.y += p.vy * (dt / 16);
        p.life -= 0.02 * (dt / 16);
        if (p.life <= 0) game.particles.splice(i, 1);
    }
}
function drawParticles() {
    game.particles.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.life * 0.6);
        ctx.fillStyle = p.type === 'smoke' ? '#bbb' : p.type === 'dust' ? '#c9b48a' : '#ffd700';
        ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;
}

// ---------- DETALLES DE RECURSOS ----------
function drawTree(sx, sy, variant, ratio = 1) {
    const h = 44 * ratio;
    ctx.fillStyle = '#4a2f16'; ctx.fillRect(sx - 2, sy - 14, 4, 14);
    const c1 = ['#1e5a1e','#245f1a','#1a4a2a','#2a6a1e'][variant % 4];
    const c2 = ['#2f7d2f','#357a28','#2a6a3a','#3d8a2d'][variant % 4];
    const c3 = ['#3f9a3f','#459a38','#3a7a4a','#4da03d'][variant % 4];
    ctx.fillStyle = c1; ctx.fillRect(sx - 11, sy - h * 0.85, 22, h * 0.55);
    ctx.fillStyle = c2; ctx.fillRect(sx - 8, sy - h, 16, h * 0.4);
    ctx.fillStyle = c3; ctx.fillRect(sx - 4, sy - h - 4, 8, 8);
    // Toque de luz
    ctx.fillStyle = 'rgba(255,255,200,0.15)';
    ctx.fillRect(sx - 6, sy - h + 2, 4, h * 0.3);
}
function drawGold(sx, sy) {
    ctx.fillStyle = '#6a5a2a'; ctx.fillRect(sx - 13, sy - 10, 26, 12);
    ctx.fillStyle = '#4a3a1a'; ctx.fillRect(sx - 13, sy - 12, 26, 3);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(sx - 8, sy - 17, 4, 4); ctx.fillRect(sx + 2, sy - 15, 4, 4);
    ctx.fillRect(sx - 2, sy - 21, 4, 4);
    ctx.fillStyle = '#fff8a0'; ctx.fillRect(sx - 7, sy - 16, 2, 2);
}
function drawStone(sx, sy) {
    ctx.fillStyle = '#555'; ctx.fillRect(sx - 13, sy - 10, 26, 12);
    ctx.fillStyle = '#888'; ctx.fillRect(sx - 9, sy - 17, 7, 7);
    ctx.fillStyle = '#aaa'; ctx.fillRect(sx - 7, sy - 15, 3, 3);
    ctx.fillStyle = '#777'; ctx.fillRect(sx + 3, sy - 15, 6, 6);
}
function drawIron(sx, sy) {
    ctx.fillStyle = '#35354a'; ctx.fillRect(sx - 13, sy - 10, 26, 12);
    ctx.fillStyle = '#7a8a9a'; ctx.fillRect(sx - 9, sy - 17, 6, 6);
    ctx.fillStyle = '#a8b8c8'; ctx.fillRect(sx - 7, sy - 15, 2, 2);
    ctx.fillStyle = '#6a7a8a'; ctx.fillRect(sx + 2, sy - 15, 6, 6);
}
function drawBerry(sx, sy) {
    ctx.fillStyle = '#234a23'; ctx.fillRect(sx - 9, sy - 13, 18, 13);
    ctx.fillStyle = '#2e6a2e'; ctx.fillRect(sx - 6, sy - 17, 12, 6);
    ctx.fillStyle = '#d02040';
    ctx.fillRect(sx - 6, sy - 14, 3, 3); ctx.fillRect(sx + 2, sy - 12, 3, 3);
    ctx.fillRect(sx - 1, sy - 18, 3, 3); ctx.fillRect(sx + 4, sy - 16, 2, 2);
}

// ---------- DIBUJO DETALLADO DE EDIFICIOS ----------
function drawBuilding(b, sx, sy) {
    const isEnemy = b.owner === 'enemy';
    const team = isEnemy ? '#b02020' : '#d4af37';
    const base = isEnemy ? '#5a3a3a' : '#7a5a3a';
    const roof = isEnemy ? '#601010' : '#8b2a1a';
    const roofDark = isEnemy ? '#400808' : '#5a1a10';
    const building = b.building;
    const progress = b.progress !== undefined ? b.progress : 1;

    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 2, 30, 12, 0, 0, Math.PI * 2); ctx.fill();

    // Estado: andamio si está en construcción (<1)
    if (progress < 1) {
        // Andamio de madera
        ctx.strokeStyle = '#a8793e'; ctx.lineWidth = 2;
        const w = 28, h = 42;
        ctx.strokeRect(sx - w, sy - h, w * 2, h);
        for (let i = -w; i < w; i += 14) {
            ctx.beginPath(); ctx.moveTo(sx + i, sy - h); ctx.lineTo(sx + i + 14, sy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(sx + i + 14, sy - h); ctx.lineTo(sx + i, sy); ctx.stroke();
        }
        ctx.strokeStyle = '#7a5528'; ctx.strokeRect(sx - w - 2, sy - h - 4, w * 2 + 4, 4);
        // Progreso
        const bw = 44;
        ctx.fillStyle = '#222'; ctx.fillRect(sx - bw/2, sy - h - 12, bw, 5);
        ctx.fillStyle = '#f0c040'; ctx.fillRect(sx - bw/2, sy - h - 12, bw * progress, 5);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(sx - bw/2, sy - h - 12, bw, 5);
        ctx.lineWidth = 1;
        return;
    }

    if (b.type === 'house') {
        // Base de piedra
        ctx.fillStyle = '#6a6a6a'; ctx.fillRect(sx - 19, sy - 6, 38, 6);
        // Muros
        ctx.fillStyle = base; ctx.fillRect(sx - 18, sy - 26, 36, 20);
        // Tejado a dos aguas
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(sx - 24, sy - 26);
        ctx.lineTo(sx, sy - 42);
        ctx.lineTo(sx + 24, sy - 26);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = roofDark;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 42); ctx.lineTo(sx + 24, sy - 26); ctx.lineTo(sx + 18, sy - 22); ctx.lineTo(sx, sy - 36);
        ctx.closePath(); ctx.fill();
        // Chimenea + humo
        ctx.fillStyle = '#555'; ctx.fillRect(sx + 8, sy - 44, 6, 14);
        if (Math.random() < 0.15) spawnParticle(sx + 11, sy - 46, 'smoke');
        // Puerta y ventana iluminada
        ctx.fillStyle = '#3a2410'; ctx.fillRect(sx - 4, sy - 16, 8, 12);
        ctx.fillStyle = '#ffe066'; ctx.fillRect(sx - 14, sy - 20, 5, 5);
        ctx.fillRect(sx + 9, sy - 20, 5, 5);
        ctx.fillStyle = '#c9a86a'; ctx.fillRect(sx - 5, sy - 17, 10, 2);
        // Bandera
        ctx.fillStyle = '#333'; ctx.fillRect(sx + 20, sy - 50, 2, 14);
        ctx.fillStyle = team;
        const wave = Math.sin(performance.now() / 300) * 2;
        ctx.beginPath();
        ctx.moveTo(sx + 22, sy - 50); ctx.lineTo(sx + 32 + wave, sy - 48); ctx.lineTo(sx + 22, sy - 44);
        ctx.closePath(); ctx.fill();
    } else if (b.type === 'farm') {
        ctx.fillStyle = '#6a5a2a'; ctx.fillRect(sx - 22, sy - 9, 44, 18);
        ctx.fillStyle = isEnemy ? '#aa8020' : '#d4b020';
        for (let i = -18; i <= 18; i += 7) {
            ctx.fillRect(sx + i, sy - 13, 3, 13);
            ctx.fillStyle = '#e8c840'; ctx.fillRect(sx + i, sy - 15, 2, 3);
            ctx.fillStyle = isEnemy ? '#aa8020' : '#d4b020';
        }
        // Cerca
        ctx.strokeStyle = '#7a5528'; ctx.lineWidth = 1;
        ctx.strokeRect(sx - 23, sy - 10, 46, 19);
    } else if (b.type === 'barracks') {
        ctx.fillStyle = '#555'; ctx.fillRect(sx - 25, sy - 8, 50, 8);
        ctx.fillStyle = base; ctx.fillRect(sx - 24, sy - 34, 48, 26);
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 27, sy - 40, 54, 8);
        ctx.fillStyle = roof; ctx.fillRect(sx - 24, sy - 36, 48, 4);
        // Puerta grande y estandartes
        ctx.fillStyle = '#2a1a0a'; ctx.fillRect(sx - 7, sy - 22, 14, 20);
        ctx.fillStyle = team; ctx.fillRect(sx - 20, sy - 30, 5, 16); ctx.fillRect(sx + 15, sy - 30, 5, 16);
        // Lanzas decorativas
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 16, sy - 48, 2, 16); ctx.fillRect(sx + 14, sy - 48, 2, 16);
        ctx.fillStyle = '#aaa'; ctx.fillRect(sx - 18, sy - 50, 6, 4); ctx.fillRect(sx + 12, sy - 50, 6, 4);
    } else if (b.type === 'tower') {
        ctx.fillStyle = '#555'; ctx.fillRect(sx - 14, sy - 6, 28, 6);
        ctx.fillStyle = isEnemy ? '#6a4a4a' : '#777'; ctx.fillRect(sx - 12, sy - 44, 24, 38);
        // Almenas
        ctx.fillStyle = '#4a4a4a';
        for (let i = -12; i < 12; i += 8) ctx.fillRect(sx + i, sy - 50, 5, 6);
        // Ventana y bandera
        ctx.fillStyle = '#222'; ctx.fillRect(sx - 3, sy - 34, 6, 10);
        ctx.fillStyle = team; ctx.fillRect(sx - 3, sy - 36, 6, 3);
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx - 1, sy - 62, 2, 12);
        ctx.fillStyle = team; ctx.fillRect(sx + 1, sy - 62, 9, 5);
    } else if (b.type === 'wall') {
        ctx.fillStyle = '#666'; ctx.fillRect(sx - 16, sy - 18, 32, 18);
        ctx.fillStyle = '#4a4a4a'; ctx.fillRect(sx - 16, sy - 22, 8, 4); ctx.fillRect(sx, sy - 22, 8, 4);
        ctx.fillStyle = '#888'; ctx.fillRect(sx - 14, sy - 16, 28, 2);
    } else if (b.type === 'market') {
        ctx.fillStyle = '#6a5030'; ctx.fillRect(sx - 26, sy - 6, 52, 6);
        ctx.fillStyle = base; ctx.fillRect(sx - 24, sy - 28, 48, 22);
        // Toldo a rayas
        for (let i = -28; i < 28; i += 8) {
            ctx.fillStyle = (i / 8) % 2 === 0 ? '#c03030' : '#f0d080';
            ctx.fillRect(sx + i, sy - 38, 8, 12);
        }
        // Cajas y monedas
        ctx.fillStyle = '#8b6b3d'; ctx.fillRect(sx - 18, sy - 16, 8, 8); ctx.fillRect(sx - 8, sy - 14, 8, 6);
        ctx.fillStyle = '#ffd700'; ctx.fillRect(sx + 8, sy - 16, 4, 4); ctx.fillRect(sx + 14, sy - 14, 4, 4);
    } else if (b.type === 'smith') {
        ctx.fillStyle = '#4a4a4a'; ctx.fillRect(sx - 22, sy - 6, 44, 6);
        ctx.fillStyle = '#3a3a3a'; ctx.fillRect(sx - 20, sy - 30, 40, 24);
        ctx.fillStyle = '#888'; ctx.fillRect(sx - 24, sy - 36, 48, 7);
        // Horno encendido
        ctx.fillStyle = '#1a0a00'; ctx.fillRect(sx - 7, sy - 22, 14, 12);
        ctx.fillStyle = '#ff6600'; ctx.fillRect(sx - 5, sy - 19, 10, 6);
        ctx.fillStyle = '#ffcc00'; ctx.fillRect(sx - 3, sy - 17, 6, 3);
        if (Math.random() < 0.2) spawnParticle(sx, sy - 36, 'smoke');
        // Yunque
        ctx.fillStyle = '#222'; ctx.fillRect(sx + 16, sy - 12, 8, 4); ctx.fillRect(sx + 18, sy - 8, 4, 8);
    } else if (b.type === 'towncenter') {
        ctx.fillStyle = '#666'; ctx.fillRect(sx - 36, sy - 8, 72, 8);
        ctx.fillStyle = base; ctx.fillRect(sx - 34, sy - 46, 68, 38);
        // Tejado principal
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(sx - 42, sy - 46); ctx.lineTo(sx, sy - 68); ctx.lineTo(sx + 42, sy - 46);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = roofDark;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 68); ctx.lineTo(sx + 42, sy - 46); ctx.lineTo(sx + 34, sy - 40); ctx.lineTo(sx, sy - 60);
        ctx.closePath(); ctx.fill();
        // Puerta doble y ventanas
        ctx.fillStyle = '#2a1a0a'; ctx.fillRect(sx - 8, sy - 24, 16, 16);
        ctx.fillStyle = '#ffe066'; ctx.fillRect(sx - 22, sy - 32, 7, 8); ctx.fillRect(sx + 15, sy - 32, 7, 8);
        ctx.fillRect(sx - 4, sy - 42, 8, 8);
        // Bandera grande
        ctx.fillStyle = '#333'; ctx.fillRect(sx - 2, sy - 82, 4, 22);
        ctx.fillStyle = team;
        const wave = Math.sin(performance.now() / 250) * 3;
        ctx.beginPath();
        ctx.moveTo(sx + 2, sy - 82); ctx.lineTo(sx + 20 + wave, sy - 78); ctx.lineTo(sx + 2, sy - 72);
        ctx.closePath(); ctx.fill();
        // Antorcha
        ctx.fillStyle = '#ff9900'; ctx.fillRect(sx - 26, sy - 20, 4, 6);
    }

    // Barra de vida si está dañado
    if (b.hp < b.maxHp) {
        const bw = 52;
        ctx.fillStyle = '#000'; ctx.fillRect(sx - bw/2, sy - 70, bw, 5);
        ctx.fillStyle = isEnemy ? '#f00' : '#0f0';
        ctx.fillRect(sx - bw/2, sy - 70, bw * Math.max(0, b.hp / b.maxHp), 5);
    }
}

// ---------- DIBUJO DETALLADO DE UNIDADES ----------
function drawUnit(u, sx, sy) {
    const now = performance.now();
    const moving = Math.hypot(u.tx - u.x, u.ty - u.y) > 0.15;
    const bob = moving ? Math.sin(now / 110 + u.id) * 1.8 : Math.sin(now / 400 + u.id) * 0.6;
    const isEnemy = u.owner === 'enemy';

    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(sx, sy, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();

    // Polvo al caminar
    if (moving && Math.random() < 0.08) {
        spawnParticle(sx + (Math.random() - 0.5) * 6, sy, 'dust');
    }

    if (u.type === 'villager') {
        // Piernas
        ctx.fillStyle = '#3a2a1a';
        ctx.fillRect(sx - 4, sy - 7 + bob * 0.5, 3, 7);
        ctx.fillRect(sx + 1, sy - 7 + bob * 0.5, 3, 7);
        // Túnica
        ctx.fillStyle = isEnemy ? '#7a3a3a' : '#4a6a3a';
        ctx.fillRect(sx - 5, sy - 15 + bob, 10, 9);
        // Cinturón
        ctx.fillStyle = '#2a1a0a'; ctx.fillRect(sx - 5, sy - 9 + bob, 10, 2);
        // Cabeza con capucha
        ctx.fillStyle = isEnemy ? '#d0a0a0' : '#f0d0a0';
        ctx.fillRect(sx - 3, sy - 20 + bob, 6, 5);
        ctx.fillStyle = isEnemy ? '#5a2020' : '#3a5a2a';
        ctx.fillRect(sx - 4, sy - 22 + bob, 8, 3);
        // Herramienta / mochila
        if (u.carry > 0) {
            ctx.fillStyle = u.carryType === 'wood' ? '#8b5a2b' : u.carryType === 'gold' ? '#ffd700' : u.carryType === 'berry' ? '#d02040' : u.carryType === 'stone' ? '#999' : '#8a9aaa';
            ctx.fillRect(sx - 8, sy - 15 + bob, 4, 7);
        } else {
            // Hacha o pico
            ctx.fillStyle = '#8b5a2b'; ctx.fillRect(sx + 5, sy - 18 + bob, 2, 10);
            ctx.fillStyle = '#ccc'; ctx.fillRect(sx + 4, sy - 20 + bob, 5, 3);
        }
        // Animación de golpe si está recolectando
        if (u.state === 'toResource' && moving === false) {
            const swing = Math.sin(now / 120) * 3;
            ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 5 + swing, sy - 16 + bob, 2, 8);
        }
    } else if (u.type === 'soldier') {
        // Piernas
        ctx.fillStyle = '#333';
        ctx.fillRect(sx - 4, sy - 7 + bob * 0.5, 3, 7);
        ctx.fillRect(sx + 1, sy - 7 + bob * 0.5, 3, 7);
        // Armadura
        ctx.fillStyle = isEnemy ? '#774444' : '#808080';
        ctx.fillRect(sx - 6, sy - 18 + bob, 12, 11);
        // Faldón rojo
        ctx.fillStyle = isEnemy ? '#a00' : '#900';
        ctx.fillRect(sx - 6, sy - 10 + bob, 12, 3);
        // Casco con penacho
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 4, sy - 23 + bob, 8, 5);
        ctx.fillStyle = isEnemy ? '#f00' : '#e0b000';
        ctx.fillRect(sx - 2, sy - 26 + bob, 4, 3);
        // Escudo y espada
        ctx.fillStyle = isEnemy ? '#601010' : '#1a4a7a';
        ctx.fillRect(sx - 10, sy - 16 + bob, 5, 9);
        ctx.fillStyle = '#d4af37'; ctx.fillRect(sx - 10, sy - 12 + bob, 5, 1);
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 7, sy - 22 + bob, 2, 14);
    } else if (u.type === 'archer') {
        ctx.fillStyle = '#3a2a1a';
        ctx.fillRect(sx - 4, sy - 7 + bob * 0.5, 3, 7);
        ctx.fillRect(sx + 1, sy - 7 + bob * 0.5, 3, 7);
        ctx.fillStyle = isEnemy ? '#885555' : '#5a6a3a';
        ctx.fillRect(sx - 5, sy - 17 + bob, 10, 10);
        ctx.fillStyle = '#2a3a1a'; ctx.fillRect(sx - 5, sy - 8 + bob, 10, 2);
        ctx.fillStyle = isEnemy ? '#5a2020' : '#2a4a1a'; ctx.fillRect(sx - 4, sy - 21 + bob, 8, 4);
        ctx.fillStyle = '#f0d0a0'; ctx.fillRect(sx - 3, sy - 20 + bob, 6, 4);
        // Arco y carcaj
        ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx + 8, sy - 14 + bob, 6, -Math.PI/2, Math.PI/2); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.fillStyle = '#6a4a2a'; ctx.fillRect(sx - 8, sy - 18 + bob, 3, 8);
    } else if (u.type === 'knight') {
        // Caballo
        const legPhase = Math.sin(now / 90 + u.id) * 2;
        ctx.fillStyle = isEnemy ? '#4a2a2a' : '#3a2a1a';
        ctx.fillRect(sx - 10, sy - 12 + bob * 0.4, 20, 8); // cuerpo
        ctx.fillRect(sx - 11, sy - 8 + bob * 0.4, 3, 7 + legPhase * 0.5); // patas
        ctx.fillRect(sx - 4, sy - 8 + bob * 0.4, 3, 7 - legPhase * 0.5);
        ctx.fillRect(sx + 4, sy - 8 + bob * 0.4, 3, 7 + legPhase * 0.5);
        ctx.fillRect(sx + 9, sy - 8 + bob * 0.4, 3, 7 - legPhase * 0.5);
        // Cuello y cabeza
        ctx.fillRect(sx + 8, sy - 18 + bob * 0.4, 5, 8);
        ctx.fillRect(sx + 10, sy - 21 + bob * 0.4, 6, 4);
        // Cola
        ctx.fillStyle = '#1a1a1a'; ctx.fillRect(sx - 12, sy - 13 + bob * 0.4, 3, 6);
        // Jinete
        ctx.fillStyle = isEnemy ? '#775555' : '#777';
        ctx.fillRect(sx - 4, sy - 24 + bob * 0.6, 10, 10);
        ctx.fillStyle = isEnemy ? '#f00' : '#d4af37';
        ctx.fillRect(sx - 4, sy - 16 + bob * 0.6, 10, 3);
        ctx.fillStyle = '#ccc'; ctx.fillRect(sx - 2, sy - 28 + bob * 0.6, 7, 5);
        // Lanza
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx + 9, sy - 38 + bob * 0.6, 2, 26);
        ctx.fillStyle = '#aaa'; ctx.fillRect(sx + 7, sy - 40 + bob * 0.6, 6, 4);
    }

    // Barra de vida
    if (u.hp < u.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 9, sy - 34, 18, 4);
        ctx.fillStyle = isEnemy ? '#f00' : '#0f0';
        ctx.fillRect(sx - 9, sy - 34, 18 * Math.max(0, u.hp / u.maxHp), 4);
    }
}

// ---------- ENTIDADES ----------
let nextId = 1;
function createVillager(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'villager', owner, x, y, tx: x, ty: y,
        speed: 1.15, state: 'idle', carry: 0, carryType: null,
        maxHp: 30, hp: 30, selected: false, attack: 2, range: 0.7, cooldown: 0
    });
}
function createSoldier(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'soldier', owner, x, y, tx: x, ty: y,
        speed: 0.95, state: 'idle', maxHp: 60, hp: 60, selected: false,
        attack: 10 + (owner === 'player' ? game.attackBonus : 0), range: 0.9, cooldown: 0
    });
}
function createArcher(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'archer', owner, x, y, tx: x, ty: y,
        speed: 1.05, state: 'idle', maxHp: 40, hp: 40, selected: false,
        attack: 8 + (owner === 'player' ? game.attackBonus : 0), range: 4.5, cooldown: 0
    });
}
function createKnight(x, y, owner = 'player') {
    game.units.push({
        id: nextId++, type: 'knight', owner, x, y, tx: x, ty: y,
        speed: 1.5, state: 'idle', maxHp: 90, hp: 90, selected: false,
        attack: 15 + (owner === 'player' ? game.attackBonus : 0), range: 0.9, cooldown: 0
    });
}
function createBuilding(type, x, y, owner = 'player', instant = false) {
    const hpMap = { house: 80, farm: 60, barracks: 220, tower: 280, wall: 150, market: 180, smith: 200, towncenter: 600 };
    game.buildings.push({
        id: nextId++, type, owner, x, y,
        maxHp: hpMap[type], hp: hpMap[type],
        progress: instant ? 1 : 0,
        buildTime: { house: 6, farm: 5, barracks: 12, tower: 10, wall: 2, market: 10, smith: 10, towncenter: 15 }[type],
        selected: false
    });
}

// ---------- INICIALIZACIÓN ----------
const center = Math.floor(MAP_SIZE / 2);
createBuilding('towncenter', center, center, 'player', true);
createVillager(center + 1, center);
createVillager(center + 1, center + 1);
createVillager(center, center + 1);
createVillager(center - 1, center + 1);
createSoldier(center - 1, center);

// Base enemiga más lejana y pacífica
const ex = MAP_SIZE - 5, ey = MAP_SIZE - 5;
createBuilding('towncenter', ex, ey, 'enemy', true);
createBuilding('barracks', ex - 2, ey, 'enemy', true);
createVillager(ex - 1, ey - 1, 'enemy');
createVillager(ex - 1, ey - 2, 'enemy');
createSoldier(ex - 2, ey - 1, 'enemy');

// ---------- LÓGICA ----------
function update(dt) {
    if (game.gameOver) return;
    const now = performance.now();

    // Cámara con teclado
    const camSpeed = 0.65 * dt;
    if (game.keys['ArrowLeft'] || game.keys['a']) game.camera.x += camSpeed;
    if (game.keys['ArrowRight'] || game.keys['d']) game.camera.x -= camSpeed;
    if (game.keys['ArrowUp'] || game.keys['w']) game.camera.y += camSpeed;
    if (game.keys['ArrowDown'] || game.keys['s']) game.camera.y -= camSpeed;

    // Cámara con bordes del ratón
    const edge = 18;
    if (game.mouseScreen.x < edge) game.camera.x += camSpeed * 0.8;
    if (game.mouseScreen.x > W - edge) game.camera.x -= camSpeed * 0.8;
    if (game.mouseScreen.y < edge && game.mouseScreen.y > 0) game.camera.y += camSpeed * 0.8;
    if (game.mouseScreen.y > H - edge) game.camera.y -= camSpeed * 0.8;

    // Límites de cámara
    game.camera.x = Math.max(-W * 1.4, Math.min(W * 1.4, game.camera.x));
    game.camera.y = Math.max(-H * 1.6, Math.min(H * 1.6, game.camera.y));

    // Partículas
    updateParticles(dt);

    // Construcción por fases
    game.buildings.forEach(b => {
        if (b.progress < 1) {
            // Cuantos más aldeanos cerca, más rápido
            let builders = 0;
            game.units.forEach(u => {
                if (u.type === 'villager' && u.owner === b.owner && u.state === 'building' && u.buildTarget === b) builders++;
            });
            const rate = (builders > 0 ? builders * 1.5 : 0.3) / b.buildTime;
            b.progress = Math.min(1, b.progress + rate * (dt / 1000));
            if (b.progress >= 1 && builders > 0) {
                game.units.forEach(u => { if (u.buildTarget === b) { u.buildTarget = null; u.state = 'idle'; } });
            }
            // Humo/partículas de obra
            if (Math.random() < 0.05) {
                const p = tileToScreenCenter(b.x, b.y);
                spawnParticle(p.x + (Math.random() - 0.5) * 20, p.y - 20, 'dust');
            }
        }
    });

    // Recolección y estados de aldeanos
    game.units.forEach(u => {
        if (u.type !== 'villager' || u.owner !== 'player') return;
        if (u.state === 'idle') {
            // Buscar recurso o edificio en construcción
            let best = null, bestDist = 999, bestType = null;
            // Primero obras sin terminar
            game.buildings.forEach(b => {
                if (b.owner === 'player' && b.progress < 1) {
                    const d = Math.hypot(b.x - u.x, b.y - u.y);
                    if (d < bestDist) { bestDist = d; best = { x: b.x, y: b.y }; bestType = 'building'; }
                }
            });
            if (!best) {
                for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
                    const r = map[y][x].resource;
                    if (r && r.amount > 0) {
                        const d = Math.hypot(x - u.x, y - u.y);
                        if (d < bestDist) { bestDist = d; best = { x, y }; bestType = 'resource'; }
                    }
                }
            }
            if (best) {
                u.tx = best.x; u.ty = best.y;
                u.state = bestType === 'building' ? 'toBuild' : 'toResource';
            }
        } else if (u.state === 'toBuild') {
            const b = game.buildings.find(bd => bd.owner === 'player' && bd.progress < 1 && Math.hypot(bd.x - u.tx, bd.y - u.ty) < 1);
            if (b) {
                if (Math.hypot(b.x - u.x, b.y - u.y) < 1.2) { u.state = 'building'; u.buildTarget = b; }
                else { u.tx = b.x; u.ty = b.y; }
            } else u.state = 'idle';
        } else if (u.state === 'toResource') {
            const d = Math.hypot(u.tx - u.x, u.ty - u.y);
            if (d < 0.7) {
                const r = map[Math.floor(u.ty)]?.[Math.floor(u.tx)]?.resource;
                if (r && r.amount > 0) {
                    const take = Math.min(12, r.amount);
                    r.amount -= take; u.carry = take; u.carryType = r.type;
                    if (r.amount <= 0) map[Math.floor(u.ty)][Math.floor(u.tx)].resource = null;
                    u.state = 'returning';
                    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
                    if (tc) { u.tx = tc.x; u.ty = tc.y; }
                } else u.state = 'idle';
            }
        } else if (u.state === 'returning') {
            const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
            if (!tc) return;
            if (Math.hypot(tc.x - u.x, tc.y - u.y) < 1.3) {
                const mapRes = { berry: 'food', wood: 'wood', gold: 'gold', stone: 'stone', iron: 'iron' };
                if (mapRes[u.carryType]) game.resources[mapRes[u.carryType]] += u.carry;
                u.carry = 0; u.carryType = null; u.state = 'idle';
                updateUI();
            }
        }
    });

    // Movimiento
    game.units.forEach(u => {
        const dx = u.tx - u.x, dy = u.ty - u.y;
        const dist = Math.hypot(dx, dy);
        const movingStates = ['toResource','returning','moving','toBuild','retreat'];
        if (dist > 0.08 && movingStates.includes(u.state)) {
            const spd = u.speed * (dt / 1000) * 2.2;
            u.x += (dx / dist) * Math.min(spd, dist);
            u.y += (dy / dist) * Math.min(spd, dist);
            if (dist < 0.12) { u.x = u.tx; u.y = u.ty; }
        }
    });

    // Combate
    const targets = [...game.units, ...game.buildings];
    game.units.forEach(u => {
        if (u.type === 'villager') return;
        if (now < u.cooldown) return;
        let enemy = null, bestDist = u.range + 0.5;
        targets.forEach(t => {
            if (t.owner === u.owner || t.hp <= 0 || (t.progress !== undefined && t.progress < 1)) return;
            const d = Math.hypot(t.x - u.x, t.y - u.y);
            if (d < bestDist) { bestDist = d; enemy = t; }
        });
        if (enemy) {
            enemy.hp -= u.attack;
            u.cooldown = now + 1100;
            const p = tileToScreenCenter(enemy.x, enemy.y);
            spawnParticle(p.x + (Math.random()-0.5)*10, p.y - 16, 'hit');
            if (enemy.hp <= 0) {
                if (game.units.includes(enemy)) game.units.splice(game.units.indexOf(enemy), 1);
                else if (game.buildings.includes(enemy)) game.buildings.splice(game.buildings.indexOf(enemy), 1);
            }
        } else if (u.owner === 'enemy') {
            // IA pacífica: solo patrullan cerca de su base y se defienden
            const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
            if (enemyTC && Math.hypot(enemyTC.x - u.x, enemyTC.y - u.y) > 4) {
                u.tx = enemyTC.x + (Math.random() - 0.5) * 4;
                u.ty = enemyTC.y + (Math.random() - 0.5) * 4;
                u.state = 'moving';
            }
        }
    });

    // IA enemiga pacífica: entrena muy despacio (cada 25s) y solo 1 unidad
    game.aiTimer += dt;
    if (game.aiTimer > 25000) {
        game.aiTimer = 0;
        const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
        const enemyUnits = game.units.filter(u => u.owner === 'enemy').length;
        if (enemyTC && enemyUnits < 6) {
            if (Math.random() < 0.5) createSoldier(enemyTC.x - 1, enemyTC.y, 'enemy');
            else createArcher(enemyTC.x - 1, enemyTC.y, 'enemy');
        }
    }

    // Victoria / derrota
    const playerTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
    if (!playerTC) { game.gameOver = true; showEndMessage('💀 DERROTA - Tu centro urbano ha caído'); }
    if (!enemyTC) { game.gameOver = true; showEndMessage('🏆 VICTORIA - Has destruido al enemigo'); }

    // Población
    game.playerPop = game.units.filter(u => u.owner === 'player').length;
    game.maxPop = 15 + game.buildings.filter(b => b.type === 'house' && b.owner === 'player' && b.progress >= 1).length * 5;
    document.getElementById('pop').innerText = `${game.playerPop}/${game.maxPop}`;
    document.getElementById('enemy-count').innerText = game.units.filter(u => u.owner === 'enemy').length;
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
    // Cielo/fondo
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#122212'); grad.addColorStop(1, '#091409');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    // Culling básico de tiles
    for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
            const p = isoToScreen(x, y);
            if (p.x < -TILE_W || p.x > W + TILE_W || p.y < -TILE_H * 2 || p.y > H + TILE_H * 2) continue;
            const tile = map[y][x];
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
            ctx.lineTo(p.x, p.y + TILE_H);
            ctx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
            ctx.closePath();

            if (tile.terrain === 'water') ctx.fillStyle = ((x + y) % 2 === 0) ? '#1a4a7a' : '#1d5185';
            else if (tile.terrain === 'bridge') ctx.fillStyle = ((x + y) % 2 === 0) ? '#8b6b3d' : '#7a5a30';
            else if (tile.terrain === 'path') ctx.fillStyle = ((x + y) % 2 === 0) ? '#6a5a3a' : '#5f5032';
            else if (tile.terrain === 'dirt') ctx.fillStyle = ((x + y) % 2 === 0) ? '#5a4a2e' : '#524228';
            else {
                const shades = ['#3d6b35','#365e2e','#2f5228','#42733a'];
                ctx.fillStyle = shades[tile.variant % 4];
            }
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.1)';
            ctx.stroke();

            // Detalles de agua (ondas)
            if (tile.terrain === 'water') {
                const t = performance.now() / 600;
                ctx.fillStyle = 'rgba(180,220,255,0.25)';
                const wx = p.x - 10 + Math.sin(t + x) * 6;
                ctx.fillRect(wx, p.y + TILE_H / 2 - 2, 10, 2);
            }
            // Detalles de pasto (flores)
            if (tile.terrain === 'grass' && tile.variant === 3 && !tile.resource) {
                ctx.fillStyle = '#e8d060'; ctx.fillRect(p.x - 2, p.y + TILE_H / 2 - 4, 2, 2);
                ctx.fillStyle = '#e07090'; ctx.fillRect(p.x + 4, p.y + TILE_H / 2, 2, 2);
            }

            const res = tile.resource;
            if (res && res.amount > 0) {
                const sy = p.y + TILE_H / 2;
                const ratio = Math.max(0.35, res.amount / (res.type === 'wood' ? 150 : 300));
                if (res.type === 'wood') drawTree(p.x, sy, tile.variant, ratio);
                else if (res.type === 'gold') drawGold(p.x, sy);
                else if (res.type === 'stone') drawStone(p.x, sy);
                else if (res.type === 'iron') drawIron(p.x, sy);
                else if (res.type === 'berry') drawBerry(p.x, sy);
            }
        }
    }

    // Fantasma de colocación
    if (game.placing) {
        const iso = screenToIso(game.mouseScreen.x, game.mouseScreen.y);
        if (iso.x >= 0 && iso.x < MAP_SIZE && iso.y >= 0 && iso.y < MAP_SIZE) {
            const p = isoToScreen(iso.x, iso.y);
            const sy = p.y + TILE_H / 2;
            const valid = canPlace(iso.x, iso.y, game.placing);
            // Rango de construcción alrededor de un centro urbano
            ctx.globalAlpha = 0.65;
            drawBuilding({ type: game.placing, owner: 'player', hp: 100, maxHp: 100, progress: 1 }, p.x, sy);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = valid ? '#4f4' : '#f44';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + TILE_W/2, p.y + TILE_H/2);
            ctx.lineTo(p.x, p.y + TILE_H); ctx.lineTo(p.x - TILE_W/2, p.y + TILE_H/2);
            ctx.closePath(); ctx.stroke(); ctx.lineWidth = 1;
        }
    }

    // Entidades ordenadas por profundidad
    const entities = [...game.buildings, ...game.units].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    entities.forEach(e => {
        const p = isoToScreen(e.x, e.y);
        if (p.x < -100 || p.x > W + 100 || p.y < -100 || p.y > H + 100) return;
        const sy = p.y + TILE_H / 2;
        if (['towncenter','house','farm','barracks','tower','wall','market','smith'].includes(e.type)) {
            drawBuilding(e, p.x, sy);
        } else drawUnit(e, p.x, sy);
        if (e.selected) {
            ctx.strokeStyle = '#4f4'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(p.x, sy, 24, 12, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.lineWidth = 1;
        }
    });

    drawParticles();

    // Caja de selección
    if (game.isDragging && game.dragStart && game.dragEnd) {
        ctx.strokeStyle = '#4f4'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.strokeRect(game.dragStart.x, game.dragStart.y, game.dragEnd.x - game.dragStart.x, game.dragEnd.y - game.dragStart.y);
        ctx.setLineDash([]);
    }

    drawMinimap();
    requestAnimationFrame(render);
}

function drawMinimap() {
    const mw = 210, mh = 210, mx = W - mw - 14, my = 62;
    // Marco de piedra
    ctx.fillStyle = 'rgba(20,12,4,0.9)'; ctx.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.strokeStyle = '#9c7a44'; ctx.lineWidth = 3; ctx.strokeRect(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillRect(mx, my, mw, mh);
    const scale = mw / MAP_SIZE;

    for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
        const t = map[y][x];
        if (t.terrain === 'water') ctx.fillStyle = '#1a4a7a';
        else if (t.terrain === 'bridge') ctx.fillStyle = '#8b6b3d';
        else if (t.terrain === 'path' || t.terrain === 'dirt') ctx.fillStyle = '#5a4a2e';
        else ctx.fillStyle = '#2f5228';
        ctx.fillRect(mx + x * scale, my + y * scale, scale + 0.5, scale + 0.5);
        const r = t.resource;
        if (r && r.amount > 0) {
            ctx.fillStyle = r.type === 'wood' ? '#1e5a1e' : r.type === 'gold' ? '#ffd700' : r.type === 'iron' ? '#8a9aaa' : r.type === 'berry' ? '#d02040' : '#aaa';
            ctx.fillRect(mx + x * scale, my + y * scale, scale, scale);
        }
    }
    game.buildings.forEach(b => {
        ctx.fillStyle = b.owner === 'enemy' ? '#f00' : '#ffd700';
        ctx.fillRect(mx + b.x * scale - 1, my + b.y * scale - 1, scale + 2, scale + 2);
    });
    game.units.forEach(u => {
        ctx.fillStyle = u.owner === 'enemy' ? '#ff5555' : '#00ff44';
        ctx.fillRect(mx + u.x * scale, my + u.y * scale, 2.5, 2.5);
    });
    // Recuadro de cámara aproximado
    const cCenter = screenToIso(W / 2, H / 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.strokeRect(mx + (cCenter.x - 8) * scale, my + (cCenter.y - 8) * scale, 16 * scale, 16 * scale);
}

// ---------- VALIDACIÓN Y COLOCACIÓN ----------
function canPlace(x, y, type) {
    if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) return false;
    const t = map[y][x];
    if (t.terrain === 'water') return false;
    if (t.resource) return false;
    if (game.buildings.some(b => b.x === x && b.y === y)) return false;
    // Debe estar cerca del centro urbano del jugador (radio 10)
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    if (tc && Math.hypot(tc.x - x, tc.y - y) > 10) return false;
    return true;
}

window.startPlacement = function(type) {
    const costs = {
        house: { wood: 50 }, farm: { wood: 60 }, barracks: { wood: 150 },
        tower: { stone: 100 }, wall: { stone: 20 }, market: { wood: 120, gold: 50 }, smith: { wood: 100, iron: 80 }
    };
    const cost = costs[type];
    for (const k in cost) if (game.resources[k] < cost[k]) {
        document.getElementById('status-msg').innerText = `❌ Faltan recursos: ${k}`;
        return;
    }
    game.placing = type;
    document.getElementById('status-msg').innerText = `🖱️ Clic izquierdo para colocar. Clic derecho cancela.`;
};

function confirmPlacement() {
    if (!game.placing) return;
    const iso = screenToIso(game.mouseScreen.x, game.mouseScreen.y);
    if (!canPlace(iso.x, iso.y, game.placing)) {
        document.getElementById('status-msg').innerText = `❌ No se puede construir aquí`;
        return;
    }
    const costs = {
        house: { wood: 50 }, farm: { wood: 60 }, barracks: { wood: 150 },
        tower: { stone: 100 }, wall: { stone: 20 }, market: { wood: 120, gold: 50 }, smith: { wood: 100, iron: 80 }
    };
    const cost = costs[game.placing];
    for (const k in cost) game.resources[k] -= cost[k];
    createBuilding(game.placing, iso.x, iso.y, 'player', false);
    game.placing = null;
    updateUI();
    document.getElementById('status-msg').innerText = '🔨 Edificio en construcción. ¡Tus aldeanos irán a trabajar!';
}

// ---------- EVENTOS DE RATÓN Y TECLADO ----------
window.addEventListener('keydown', e => {
    game.keys[e.key] = true;
    if (e.key === 'Escape') { game.placing = null; document.getElementById('status-msg').innerText = ''; }
});
window.addEventListener('keyup', e => { game.keys[e.key] = false; });

canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    game.mouseScreen.x = e.clientX - rect.left;
    game.mouseScreen.y = e.clientY - rect.top;
    if (game.isDragging) game.dragEnd = { x: game.mouseScreen.x, y: game.mouseScreen.y };
    if (game.isPanning && game.panStart) {
        game.camera.x = game.panStart.camX + (game.mouseScreen.x - game.panStart.x);
        game.camera.y = game.panStart.camY + (game.mouseScreen.y - game.panStart.y);
    }
});

canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (e.button === 1) { // Botón central: arrastrar cámara
        e.preventDefault();
        game.isPanning = true;
        game.panStart = { x: sx, y: sy, camX: game.camera.x, camY: game.camera.y };
        canvas.style.cursor = 'grabbing';
        return;
    }
    if (e.button === 0) {
        if (game.placing) { confirmPlacement(); return; }
        game.dragStart = { x: sx, y: sy };
        game.dragEnd = { x: sx, y: sy };
        game.isDragging = true;
    }
});

canvas.addEventListener('mouseup', (e) => {
    if (e.button === 1) {
        game.isPanning = false; game.panStart = null;
        canvas.style.cursor = 'crosshair';
        return;
    }
    if (e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    if (game.isDragging && game.dragStart) {
        const dx = Math.abs(sx - game.dragStart.x), dy = Math.abs(sy - game.dragStart.y);
        if (dx < 6 && dy < 6) {
            let closest = null, minDist = 42;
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

    let targetEnemy = null, minDist = 1.8;
    [...game.units, ...game.buildings].forEach(t => {
        if (t.owner === 'enemy') {
            const d = Math.hypot(t.x - iso.x, t.y - iso.y);
            if (d < minDist) { minDist = d; targetEnemy = t; }
        }
    });

    const res = map[iso.y][iso.x].resource;
    const buildingHere = game.buildings.find(b => b.owner === 'player' && b.progress < 1 && b.x === iso.x && b.y === iso.y);
    game.units.forEach(u => {
        if (u.selected && u.owner === 'player') {
            if (targetEnemy) {
                u.tx = targetEnemy.x; u.ty = targetEnemy.y;
                if (u.type !== 'villager') u.state = 'moving';
            } else if (buildingHere && u.type === 'villager') {
                u.tx = buildingHere.x; u.ty = buildingHere.y; u.state = 'toBuild';
            } else if (res && u.type === 'villager') {
                u.tx = iso.x; u.ty = iso.y; u.state = 'toResource';
            } else {
                u.tx = iso.x + (Math.random() - 0.5) * 0.6;
                u.ty = iso.y + (Math.random() - 0.5) * 0.6;
                u.state = 'moving';
            }
        }
    });
});

// ---------- TABS Y MEJORAS ----------
window.switchTab = function(tab, ev) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.menu-content').forEach(m => m.classList.remove('active'));
    if (ev && ev.target) ev.target.classList.add('active');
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
    document.getElementById('age-cost').innerText = game.age === 1 ? '400🍖 200🪙 100⛓️' : 'MÁXIMO';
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
        game.units.forEach(u => { if (u.owner === 'player') { u.maxHp += 2; u.hp += 2; } });
        document.getElementById('status-msg').innerText = '🛡️ Defensa mejorada +2';
    }
    updateUI();
};

// ---------- UI ----------
function showInfo(ent) {
    const info = document.getElementById('selection-info');
    const ownerLabel = ent.owner === 'enemy' ? '👹 Enemigo' : '🟢 Tuyo';
    if (ent.progress !== undefined && ent.progress < 1) {
        info.innerHTML = `🚧 <b>En construcción</b> (${Math.floor(ent.progress * 100)}%)<br>HP: ${ent.hp}/${ent.maxHp}`;
        return;
    }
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
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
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
