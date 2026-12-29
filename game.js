const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

// Estado del juego
const game = {
    resources: { wood: 200, food: 200, gold: 100, stone: 100 },
    buildings: [],
    units: [],
    selected: null,
    camera: { x: 0, y: 0 },
    tileSize: 32,
};

// Mapa simple (0 = pasto, 1 = bosque, 2 = piedra)
const mapSize = 20;
const map = Array.from({ length: mapSize }, () =>
    Array.from({ length: mapSize }, () => Math.random() < 0.2 ? 1 : 0)
);

// --- Utilidades isométricas ---
function isoToScreen(x, y) {
    return {
        x: (x - y) * game.tileSize,
        y: (x + y) * game.tileSize / 2
    };
}
function screenToIso(sx, sy) {
    const x = (sx / game.tileSize + sy / (game.tileSize / 2)) / 2;
    const y = (sy / (game.tileSize / 2) - sx / game.tileSize) / 2;
    return { x: Math.floor(x), y: Math.floor(y) };
}

// --- Dibujo del mapa ---
function drawMap() {
    for (let y = 0; y < mapSize; y++) {
        for (let x = 0; x < mapSize; x++) {
            const pos = isoToScreen(x, y);
            const sx = pos.x + canvas.width / 2 + game.camera.x;
            const sy = pos.y + 100 + game.camera.y;
            // Pasto
            ctx.fillStyle = '#4a7c3f';
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + game.tileSize, sy + game.tileSize / 2);
            ctx.lineTo(sx, sy + game.tileSize);
            ctx.lineTo(sx - game.tileSize, sy + game.tileSize / 2);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#3a5c2f';
            ctx.stroke();
            // Bosque
            if (map[y][x] === 1) {
                ctx.fillStyle = '#2d5a1e';
                ctx.fillRect(sx - 8, sy - 20, 16, 24);
                ctx.fillStyle = '#1e3d12';
                ctx.fillRect(sx - 4, sy - 28, 8, 8);
            }
        }
    }
}

// --- Dibujo de edificios y unidades ---
function drawEntities() {
    game.buildings.forEach(b => {
        const pos = isoToScreen(b.x, b.y);
        const sx = pos.x + canvas.width / 2 + game.camera.x;
        const sy = pos.y + 100 + game.camera.y;
        ctx.fillStyle = b.color;
        ctx.fillRect(sx - 16, sy - 32, 32, 32);
        ctx.fillStyle = '#fff';
        ctx.font = '12px monospace';
        ctx.fillText(b.type, sx - 20, sy - 38);
    });
    game.units.forEach(u => {
        const pos = isoToScreen(u.x, u.y);
        const sx = pos.x + canvas.width / 2 + game.camera.x;
        const sy = pos.y + 100 + game.camera.y;
        ctx.fillStyle = u.color;
        ctx.fillRect(sx - 6, sy - 12, 12, 12);
    });
}

// --- Bucle principal ---
function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    drawEntities();
    requestAnimationFrame(render);
}

// --- Interacciones ---
canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left - canvas.width / 2 - game.camera.x;
    const sy = e.clientY - rect.top - 100 - game.camera.y;
    const iso = screenToIso(sx, sy);
    if (iso.x >= 0 && iso.x < mapSize && iso.y >= 0 && iso.y < mapSize) {
        // Colocar edificio o seleccionar
        game.buildings.push({
            x: iso.x, y: iso.y, type: 'house', color: '#8b4513'
        });
    }
});

// --- Funciones de construcción y entrenamiento ---
window.build = function(type) {
    const costs = {
        house: { wood: 50 },
        farm: { wood: 60 },
        barracks: { wood: 150 }
    };
    const cost = costs[type];
    if (game.resources.wood >= cost.wood) {
        game.resources.wood -= cost.wood;
        document.getElementById('wood').innerText = game.resources.wood;
        const cx = Math.floor(mapSize / 2);
        const cy = Math.floor(mapSize / 2);
        game.buildings.push({
            x: cx + Math.floor(Math.random() * 4 - 2),
            y: cy + Math.floor(Math.random() * 4 - 2),
            type,
            color: type === 'house' ? '#8b4513' : type === 'farm' ? '#d4a017' : '#555'
        });
    }
};

window.train = function(type) {
    if (type === 'villager' && game.resources.food >= 50) {
        game.resources.food -= 50;
        document.getElementById('food').innerText = game.resources.food;
        game.units.push({
            x: Math.floor(mapSize / 2), y: Math.floor(mapSize / 2),
            type: 'villager', color: '#00ff00'
        });
    }
    if (type === 'soldier' && game.resources.food >= 60 && game.resources.gold >= 20) {
        game.resources.food -= 60;
        game.resources.gold -= 20;
        document.getElementById('food').innerText = game.resources.food;
        document.getElementById('gold').innerText = game.resources.gold;
        game.units.push({
            x: Math.floor(mapSize / 2), y: Math.floor(mapSize / 2),
            type: 'soldier', color: '#ff0000'
        });
    }
};

// --- Inicio ---
render();
