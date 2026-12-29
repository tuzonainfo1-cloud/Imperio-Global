// ============================================================
// IMPERIO GLOBAL 3D - Fase 7 (Three.js)
// Mapa con relieve, agua animada, edificios detallados,
// aldeanos/soldados 3D, recolección, combate, IA pacífica
// ============================================================

import * as THREE from 'three';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fc7e8');
scene.fog = new THREE.Fog('#8fc7e8', 55, 120);

// ---------- CÁMARA ----------
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 200);
const camState = {
    target: new THREE.Vector3(0, 0, 0),
    distance: 28,
    angle: Math.PI / 4, // 45º isométrico
    pitch: 0.92,
    zoom: 1,
};
function updateCamera() {
    const d = camState.distance / camState.zoom;
    const x = camState.target.x + Math.cos(camState.angle) * Math.cos(camState.pitch) * d;
    const y = camState.target.y + Math.sin(camState.pitch) * d;
    const z = camState.target.z + Math.sin(camState.angle) * Math.cos(camState.pitch) * d;
    camera.position.set(x, y, z);
    camera.lookAt(camState.target);
    document.getElementById('zoom-indicator').innerText = `Zoom: ${camState.zoom.toFixed(1)}x`;
}
updateCamera();

// ---------- LUCES ----------
const hemi = new THREE.HemisphereLight('#cfe8ff', '#3a4a2a', 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#fff2d0', 1.6);
sun.position.set(22, 34, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -38;
sun.shadow.camera.right = 38;
sun.shadow.camera.top = 38;
sun.shadow.camera.bottom = -38;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0005;
scene.add(sun);

// ---------- CONFIGURACIÓN DEL JUEGO ----------
const MAP_SIZE = 48;
const HALF = MAP_SIZE / 2;
const game = {
    resources: { wood: 600, food: 600, gold: 300, stone: 300, iron: 200 },
    buildings: [],
    units: [],
    selected: [],
    placing: null,
    age: 0,
    attackBonus: 0, defenseBonus: 0,
    playerPop: 0, maxPop: 15,
    aiTimer: 0,
    gameOver: false,
    hoverMarker: null,
    moveMarker: null,
    keys: {},
    mouse: new THREE.Vector2(),
    raycaster: new THREE.Raycaster(),
    groundPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    pointerDown: null,
    isSelecting: false,
};

const AGE_NAMES = ['Edad Oscura', 'Edad Feudal', 'Edad Imperial'];
const AGE_COSTS = [{ food: 200, gold: 100 }, { food: 400, gold: 200, iron: 100 }];
const COSTS = {
    house: { wood: 50 }, farm: { wood: 60 }, lumber: { wood: 80 }, mine: { wood: 90, stone: 20 },
    barracks: { wood: 150 }, tower: { stone: 100 }, wall: { stone: 20 },
    market: { wood: 120, gold: 50 }, smith: { wood: 100, iron: 80 }
};

// ---------- RELIEVE Y MAPA ----------
const map = [];
const heightMap = [];
function getHeightAt(x, z) {
    // Ruido suave para colinas + valle del río
    const nx = (x - HALF) / HALF, nz = (z - HALF) / HALF;
    let h = Math.sin(nx * 4.2) * Math.cos(nz * 3.6) * 0.55 + Math.sin((nx + nz) * 2.1) * 0.3;
    // Río serpenteante a lo largo de z
    const riverX = HALF + Math.sin(z * 0.16) * 4 + (z - HALF) * 0.15;
    const distRiver = Math.abs(x - riverX);
    if (distRiver < 2.2) h = -0.65;
    else if (distRiver < 3.2) h *= 0.35;
    // Suavizar alrededor de las bases
    const baseDist = Math.hypot(x - HALF, z - HALF);
    const enemyDist = Math.hypot(x - (MAP_SIZE - 5), z - (MAP_SIZE - 5));
    if (baseDist < 6 || enemyDist < 6) h *= 0.15;
    return h;
}

for (let z = 0; z < MAP_SIZE; z++) {
    map[z] = [];
    heightMap[z] = [];
    const riverX = HALF + Math.sin(z * 0.16) * 4 + (z - HALF) * 0.15;
    for (let x = 0; x < MAP_SIZE; x++) {
        heightMap[z][x] = getHeightAt(x, z);
        let terrain = 'grass';
        if (Math.abs(x - riverX) < 2.2) terrain = 'water';
        if ([8, 20, 32, 42].includes(z) && Math.abs(x - riverX) < 2.6) terrain = 'bridge';
        // Caminos desde el centro
        if ((Math.abs(x - HALF) <= 0.5 && Math.abs(z - HALF) < 6) || (Math.abs(z - HALF) <= 0.5 && Math.abs(x - HALF) < 6)) terrain = 'path';
        if (terrain === 'grass' && Math.random() < 0.07) terrain = 'dirt';
        map[z][x] = { terrain, resource: null, height: heightMap[z][x] };
    }
}

// Recursos
(function placeResources() {
    const place = (type, amount, count, minH = 0.1) => {
        let placed = 0, tries = 0;
        while (placed < count && tries < 6000) {
            tries++;
            const x = Math.floor(Math.random() * MAP_SIZE), z = Math.floor(Math.random() * MAP_SIZE);
            const t = map[z][x];
            if (t.terrain !== 'grass' && t.terrain !== 'dirt') continue;
            if (Math.abs(x - HALF) < 4 && Math.abs(z - HALF) < 4) continue;
            if (Math.abs(x - (MAP_SIZE - 5)) < 3 && Math.abs(z - (MAP_SIZE - 5)) < 3) continue;
            if (t.resource) continue;
            t.resource = { type, amount };
            placed++;
        }
    };
    place('wood', 150, 190);
    place('gold', 300, 22);
    place('stone', 250, 22);
    place('iron', 220, 18);
    place('berry', 100, 30);
})();

// ---------- TERRENO 3D ----------
const terrainGroup = new THREE.Group();
scene.add(terrainGroup);

const grassMat = new THREE.MeshStandardMaterial({ color: '#4e8a3e', roughness: 0.95 });
const dirtMat = new THREE.MeshStandardMaterial({ color: '#7a6440', roughness: 1 });
const pathMat = new THREE.MeshStandardMaterial({ color: '#8a744e', roughness: 1 });
const waterMat = new THREE.MeshStandardMaterial({ color: '#2a76b8', roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.88 });
const bridgeMat = new THREE.MeshStandardMaterial({ color: '#7a5530', roughness: 0.85 });
const riverbankMat = new THREE.MeshStandardMaterial({ color: '#6a8a4a', roughness: 1 });

const tileGeo = new THREE.BoxGeometry(1, 0.22, 1);
const waterGeo = new THREE.PlaneGeometry(1, 1);
const waterMeshes = [];

for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
        const tile = map[z][x];
        if (tile.terrain === 'water') {
            const wm = new THREE.Mesh(waterGeo, waterMat.clone());
            wm.rotation.x = -Math.PI / 2;
            wm.position.set(x, -0.58, z);
            wm.receiveShadow = false;
            wm.userData.baseY = -0.58;
            wm.userData.phase = Math.random() * Math.PI * 2;
            terrainGroup.add(wm);
            waterMeshes.push(wm);
            // Lecho del río
            const bed = new THREE.Mesh(tileGeo, riverbankMat);
            bed.position.set(x, -0.85, z);
            bed.scale.set(1, 0.6, 1);
            terrainGroup.add(bed);
        } else if (tile.terrain === 'bridge') {
            const b = new THREE.Mesh(tileGeo, bridgeMat);
            b.position.set(x, tile.height + 0.02, z);
            b.scale.set(1.05, 0.7, 1.05);
            b.castShadow = true; b.receiveShadow = true;
            terrainGroup.add(b);
        } else {
            let mat = grassMat;
            if (tile.terrain === 'dirt') mat = dirtMat;
            else if (tile.terrain === 'path') mat = pathMat;
            const mesh = new THREE.Mesh(tileGeo, mat);
            mesh.position.set(x, tile.height - 0.08, z);
            mesh.receiveShadow = true;
            mesh.castShadow = false;
            terrainGroup.add(mesh);
        }
    }
}

// ---------- VEGETACIÓN Y DECORACIÓN (InstancedMesh) ----------
const trunkGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.55, 6);
const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a3a1c', roughness: 0.95 });
const foliageGeo = new THREE.ConeGeometry(0.48, 1.15, 7);
const foliageMat = new THREE.MeshStandardMaterial({ color: '#2c6b28', roughness: 0.9 });
const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
const rockMat = new THREE.MeshStandardMaterial({ color: '#7a7a7a', roughness: 0.95 });
const goldMat = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.35, metalness: 0.65, emissive: '#3a2a00' });
const ironMat = new THREE.MeshStandardMaterial({ color: '#8a9aaa', roughness: 0.4, metalness: 0.7 });
const berryGeo = new THREE.SphereGeometry(0.16, 8, 8);
const berryMat = new THREE.MeshStandardMaterial({ color: '#c02040', roughness: 0.7 });

const treePositions = [];
const rockPositions = [];
const goldPositions = [];
const ironPositions = [];
const stonePositions = [];
const berryPositions = [];

for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
        const r = map[z][x].resource;
        if (!r) continue;
        const h = map[z][x].height;
        if (r.type === 'wood') treePositions.push({ x, z, h, s: 0.8 + Math.random() * 0.7 });
        else if (r.type === 'stone') stonePositions.push({ x, z, h });
        else if (r.type === 'gold') goldPositions.push({ x, z, h });
        else if (r.type === 'iron') ironPositions.push({ x, z, h });
        else if (r.type === 'berry') berryPositions.push({ x, z, h });
    }
}

function makeInstanced(geo, mat, list, yOffset, scaleFn) {
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    const dummy = new THREE.Object3D();
    list.forEach((p, i) => {
        dummy.position.set(p.x, p.h + yOffset, p.z);
        const s = scaleFn ? scaleFn(i) : 1;
        dummy.scale.set(s, s, s);
        dummy.rotation.y = (i * 1.7) % (Math.PI * 2);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = true; inst.receiveShadow = true;
    scene.add(inst);
    return inst;
}
// Troncos y copas
const trunks = makeInstanced(trunkGeo, trunkMat, treePositions, 0.28, i => treePositions[i].s);
const foliages = new THREE.InstancedMesh(foliageGeo, foliageMat, Math.max(1, treePositions.length));
{
    const dummy = new THREE.Object3D();
    treePositions.forEach((p, i) => {
        dummy.position.set(p.x, p.h + 0.75 * p.s, p.z);
        dummy.scale.set(p.s, p.s, p.s);
        dummy.rotation.y = i;
        dummy.updateMatrix();
        foliages.setMatrixAt(i, dummy.matrix);
    });
    foliages.castShadow = true; foliages.receiveShadow = true;
    scene.add(foliages);
}
makeInstanced(rockGeo, rockMat, stonePositions, 0.12, () => 1.5);
makeInstanced(new THREE.OctahedronGeometry(0.2, 0), goldMat, goldPositions, 0.14, () => 1.3);
makeInstanced(new THREE.OctahedronGeometry(0.19, 0), ironMat, ironPositions, 0.14, () => 1.3);
makeInstanced(berryGeo, berryMat, berryPositions, 0.35, () => 1.2);

// Rocas decorativas y flores
const decorRocks = [];
const decorFlowers = [];
for (let z = 0; z < MAP_SIZE; z++) for (let x = 0; x < MAP_SIZE; x++) {
    if (map[z][x].terrain === 'grass' && !map[z][x].resource && Math.random() < 0.045) decorRocks.push({ x, z, h: map[z][x].height });
}
makeInstanced(rockGeo, rockMat, decorRocks, 0.08, () => 0.6);
const flowerGeo = new THREE.SphereGeometry(0.07, 5, 5);
const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffe066', roughness: 0.6 });
const flowerMat2 = new THREE.MeshStandardMaterial({ color: '#e07090', roughness: 0.6 });
const flowerListA = [], flowerListB = [];
for (let z = 0; z < MAP_SIZE; z++) for (let x = 0; x < MAP_SIZE; x++) {
    if (map[z][x].terrain === 'grass' && !map[z][x].resource && Math.random() < 0.09) {
        const item = { x: x + (Math.random() - 0.5) * 0.6, z: z + (Math.random() - 0.5) * 0.6, h: map[z][x].height };
        (Math.random() < 0.5 ? flowerListA : flowerListB).push(item);
    }
}
makeInstanced(flowerGeo, flowerMat, flowerListA, 0.12, () => 1);
makeInstanced(flowerGeo, flowerMat2, flowerListB, 0.12, () => 1);

// ---------- CONSTRUCTOR DE EDIFICIOS 3D ----------
const matCache = {};
function getMat(color, opts = {}) {
    const key = color + JSON.stringify(opts);
    if (!matCache[key]) matCache[key] = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.05, emissive: opts.emissive || '#000', emissiveIntensity: opts.emissiveIntensity ?? 0 });
    return matCache[key];
}

function buildBuildingMesh(type, owner) {
    const g = new THREE.Group();
    const isEnemy = owner === 'enemy';
    const teamColor = isEnemy ? '#b02020' : '#d4af37';
    const stone = getMat('#888680');
    const stoneDark = getMat('#66645e');
    const wood = getMat('#7a5530');
    const woodDark = getMat('#4e341c');
    const wall = getMat(isEnemy ? '#8a6a6a' : '#c9b28a');
    const roof = getMat(isEnemy ? '#7a2020' : '#a33a24');
    const roofDark = getMat(isEnemy ? '#501010' : '#6a2014');
    const windowMat = getMat('#ffe27a', { emissive: '#ffcc33', emissiveIntensity: 0.6 });
    const teamMat = getMat(teamColor, { rough: 0.6 });

    const add = (geo, mat, x, y, z, cast = true) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = cast; m.receiveShadow = true;
        g.add(m);
        return m;
    };

    if (type === 'house') {
        add(new THREE.BoxGeometry(1.3, 0.22, 1.2), stone, 0, 0.11, 0);
        add(new THREE.BoxGeometry(1.1, 0.75, 1.0), wall, 0, 0.6, 0);
        // Vigas de madera
        add(new THREE.BoxGeometry(1.14, 0.08, 1.04), woodDark, 0, 0.95, 0);
        add(new THREE.BoxGeometry(0.08, 0.75, 1.02), woodDark, -0.3, 0.6, 0);
        add(new THREE.BoxGeometry(0.08, 0.75, 1.02), woodDark, 0.3, 0.6, 0);
        // Tejado a dos aguas
        const roofGeo = new THREE.ConeGeometry(1.02, 0.72, 4);
        const rm = add(roofGeo, roof, 0, 1.42, 0);
        rm.rotation.y = Math.PI / 4;
        // Chimenea
        add(new THREE.BoxGeometry(0.18, 0.4, 0.18), stoneDark, 0.32, 1.55, -0.15);
        // Puerta y ventanas
        add(new THREE.BoxGeometry(0.26, 0.44, 0.06), woodDark, 0, 0.42, 0.51);
        add(new THREE.BoxGeometry(0.16, 0.18, 0.05), windowMat, -0.32, 0.72, 0.51, false);
        add(new THREE.BoxGeometry(0.16, 0.18, 0.05), windowMat, 0.32, 0.72, 0.51, false);
        // Bandera
        add(new THREE.BoxGeometry(0.04, 0.6, 0.04), woodDark, 0.55, 1.3, 0.35);
        const flag = add(new THREE.BoxGeometry(0.32, 0.2, 0.03), teamMat, 0.72, 1.5, 0.35);
        flag.userData.flag = true;
    } else if (type === 'farm') {
        add(new THREE.BoxGeometry(1.5, 0.08, 1.4), getMat('#8a7440'), 0, 0.04, 0);
        const cropMat = getMat(isEnemy ? '#aa8020' : '#e0bc30');
        for (let i = -0.55; i <= 0.55; i += 0.22) {
            add(new THREE.BoxGeometry(0.09, 0.3, 1.25), cropMat, i, 0.22, 0);
        }
        // Cerca
        for (let i = -0.7; i <= 0.7; i += 0.35) {
            add(new THREE.BoxGeometry(0.05, 0.22, 0.05), wood, i, 0.14, 0.7);
            add(new THREE.BoxGeometry(0.05, 0.22, 0.05), wood, i, 0.14, -0.7);
        }
    } else if (type === 'lumber') {
        add(new THREE.BoxGeometry(1.2, 0.16, 1.1), stone, 0, 0.08, 0);
        add(new THREE.BoxGeometry(1.0, 0.55, 0.9), wood, 0, 0.42, 0);
        const r = add(new THREE.ConeGeometry(0.9, 0.5, 4), roofDark, 0, 0.96, 0); r.rotation.y = Math.PI / 4;
        // Troncos apilados
        for (let i = 0; i < 3; i++) {
            const log = add(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6), getMat('#6a4422'), 0.65, 0.12 + i * 0.18, -0.25 + i * 0.12);
            log.rotation.x = Math.PI / 2;
        }
        // Sierra
        add(new THREE.BoxGeometry(0.06, 0.3, 0.45), getMat('#ccc', { metal: 0.8, rough: 0.3 }), -0.45, 0.55, 0.3);
    } else if (type === 'mine') {
        add(new THREE.BoxGeometry(1.2, 0.16, 1.1), stone, 0, 0.08, 0);
        add(new THREE.BoxGeometry(1.0, 0.55, 0.9), stoneDark, 0, 0.42, 0);
        const r = add(new THREE.ConeGeometry(0.85, 0.45, 4), getMat('#555'), 0, 0.92, 0); r.rotation.y = Math.PI / 4;
        // Entrada de mina
        add(new THREE.BoxGeometry(0.4, 0.42, 0.1), getMat('#1a1510'), 0, 0.34, 0.47);
        // Vagoneta
        add(new THREE.BoxGeometry(0.35, 0.22, 0.28), getMat('#555', { metal: 0.6 }), 0.6, 0.2, 0.2);
        add(new THREE.BoxGeometry(0.25, 0.1, 0.18), getMat('#e0b830', { metal: 0.7, rough: 0.3 }), 0.6, 0.34, 0.2);
    } else if (type === 'barracks') {
        add(new THREE.BoxGeometry(1.7, 0.22, 1.5), stone, 0, 0.11, 0);
        add(new THREE.BoxGeometry(1.5, 0.85, 1.3), wall, 0, 0.65, 0);
        add(new THREE.BoxGeometry(1.56, 0.1, 1.36), woodDark, 0, 1.1, 0);
        const rm = add(new THREE.ConeGeometry(1.32, 0.78, 4), roof, 0, 1.56, 0); rm.rotation.y = Math.PI / 4;
        // Puerta grande
        add(new THREE.BoxGeometry(0.42, 0.62, 0.08), woodDark, 0, 0.52, 0.66);
        // Estandartes
        add(new THREE.BoxGeometry(0.14, 0.5, 0.04), teamMat, -0.62, 1.1, 0.67);
        add(new THREE.BoxGeometry(0.14, 0.5, 0.04), teamMat, 0.62, 1.1, 0.67);
        // Lanzas
        add(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), woodDark, -0.82, 0.8, 0.5);
        add(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), woodDark, 0.82, 0.8, 0.5);
    } else if (type === 'tower') {
        add(new THREE.CylinderGeometry(0.48, 0.58, 1.5, 8), stone, 0, 0.75, 0);
        add(new THREE.CylinderGeometry(0.6, 0.6, 0.16, 8), stoneDark, 0, 1.55, 0);
        // Almenas
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            add(new THREE.BoxGeometry(0.16, 0.22, 0.16), stoneDark, Math.cos(a) * 0.52, 1.72, Math.sin(a) * 0.52);
        }
        const cone = add(new THREE.ConeGeometry(0.52, 0.65, 8), roof, 0, 2.15, 0);
        add(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), woodDark, 0, 2.7, 0);
        const flag = add(new THREE.BoxGeometry(0.3, 0.18, 0.03), teamMat, 0.16, 2.88, 0);
        flag.userData.flag = true;
    } else if (type === 'wall') {
        add(new THREE.BoxGeometry(0.95, 0.7, 0.45), stone, 0, 0.35, 0);
        for (let i = -0.35; i <= 0.35; i += 0.35) add(new THREE.BoxGeometry(0.18, 0.18, 0.45), stoneDark, i, 0.78, 0);
    } else if (type === 'market') {
        add(new THREE.BoxGeometry(1.6, 0.14, 1.4), wood, 0, 0.07, 0);
        add(new THREE.BoxGeometry(1.3, 0.5, 1.1), wall, 0, 0.4, 0);
        // Toldo a rayas
        for (let i = -0.6; i <= 0.6; i += 0.3) {
            add(new THREE.BoxGeometry(0.28, 0.08, 1.3), getMat(i < 0 ? '#c03030' : '#f0d080'), i, 0.86, 0.1);
        }
        // Cajas
        add(new THREE.BoxGeometry(0.28, 0.22, 0.28), wood, -0.45, 0.26, 0.5);
        add(new THREE.BoxGeometry(0.24, 0.18, 0.24), woodDark, 0.45, 0.24, 0.45);
    } else if (type === 'smith') {
        add(new THREE.BoxGeometry(1.4, 0.18, 1.3), stoneDark, 0, 0.09, 0);
        add(new THREE.BoxGeometry(1.15, 0.75, 1.05), stone, 0, 0.55, 0);
        const rm = add(new THREE.ConeGeometry(1.0, 0.55, 4), getMat('#444'), 0, 1.15, 0); rm.rotation.y = Math.PI / 4;
        // Horno
        add(new THREE.BoxGeometry(0.42, 0.42, 0.2), getMat('#222'), 0, 0.45, 0.5);
        add(new THREE.BoxGeometry(0.28, 0.26, 0.08), getMat('#ff7a1a', { emissive: '#ff5500', emissiveIntensity: 1.2 }), 0, 0.42, 0.58, false);
        // Chimenea
        add(new THREE.BoxGeometry(0.22, 0.55, 0.22), stoneDark, 0.35, 1.35, -0.25);
        // Yunque
        add(new THREE.BoxGeometry(0.26, 0.12, 0.16), getMat('#2a2a2a', { metal: 0.7 }), 0.6, 0.22, 0.35);
    } else if (type === 'towncenter') {
        add(new THREE.BoxGeometry(2.1, 0.28, 1.9), stone, 0, 0.14, 0);
        add(new THREE.BoxGeometry(1.85, 1.0, 1.65), wall, 0, 0.78, 0);
        add(new THREE.BoxGeometry(1.92, 0.12, 1.72), woodDark, 0, 1.32, 0);
        const rm = add(new THREE.ConeGeometry(1.65, 1.0, 4), roof, 0, 1.92, 0); rm.rotation.y = Math.PI / 4;
        // Entrada
        add(new THREE.BoxGeometry(0.45, 0.7, 0.08), woodDark, 0, 0.6, 0.84);
        // Ventanas
        add(new THREE.BoxGeometry(0.22, 0.26, 0.06), windowMat, -0.55, 0.95, 0.84, false);
        add(new THREE.BoxGeometry(0.22, 0.26, 0.06), windowMat, 0.55, 0.95, 0.84, false);
        add(new THREE.BoxGeometry(0.26, 0.26, 0.06), windowMat, 0, 1.05, 0.84, false);
        // Torre central
        add(new THREE.BoxGeometry(0.5, 0.7, 0.5), wall, 0, 2.45, 0);
        const spire = add(new THREE.ConeGeometry(0.45, 0.65, 4), roofDark, 0, 3.1, 0); spire.rotation.y = Math.PI / 4;
        add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5), woodDark, 0, 3.6, 0);
        const flag = add(new THREE.BoxGeometry(0.48, 0.28, 0.04), teamMat, 0.26, 3.8, 0);
        flag.userData.flag = true;
        // Antorchas
        add(new THREE.BoxGeometry(0.06, 0.06, 0.06), getMat('#ffaa22', { emissive: '#ff8800', emissiveIntensity: 1.5 }), -0.8, 0.9, 0.86, false);
        add(new THREE.BoxGeometry(0.06, 0.06, 0.06), getMat('#ffaa22', { emissive: '#ff8800', emissiveIntensity: 1.5 }), 0.8, 0.9, 0.86, false);
    }

    // Andamio de construcción (se oculta al terminar)
    const scaffold = new THREE.Group();
    const scafMat = getMat('#b88a4a', { rough: 0.9 });
    const w = type === 'towncenter' ? 1.1 : 0.78;
    const h = type === 'towncenter' ? 1.6 : 1.05;
    for (const sx of [-w, w]) for (const sz of [-w, w]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 5), scafMat);
        pole.position.set(sx, h / 2, sz);
        pole.castShadow = true;
        scaffold.add(pole);
    }
    const beamGeo = new THREE.BoxGeometry(w * 2 + 0.1, 0.05, 0.05);
    for (const y of [h * 0.45, h * 0.9]) {
        for (const sz of [-w, w]) {
            const b = new THREE.Mesh(beamGeo, scafMat);
            b.position.set(0, y, sz);
            scaffold.add(b);
        }
    }
    scaffold.visible = false;
    g.add(scaffold);
    g.userData.scaffold = scaffold;
    g.userData.flag = g.children.find(c => c.userData.flag);
    return g;
}

// ---------- CONSTRUCTOR DE UNIDADES 3D ----------
function buildUnitMesh(type, owner) {
    const g = new THREE.Group();
    const isEnemy = owner === 'enemy';
    const skin = getMat('#e8c090');
    const tunic = getMat(isEnemy ? '#8a3030' : '#3f6a34');
    const armor = getMat(isEnemy ? '#7a5a5a' : '#8a8a8a', { metal: 0.5, rough: 0.45 });
    const dark = getMat('#2e2014');
    const teamMat = getMat(isEnemy ? '#c02020' : '#e0b830');

    const add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = true; m.receiveShadow = true;
        g.add(m);
        return m;
    };

    if (type === 'villager') {
        add(new THREE.CylinderGeometry(0.13, 0.17, 0.42, 6), tunic, 0, 0.32, 0); // cuerpo
        add(new THREE.SphereGeometry(0.12, 8, 8), skin, 0, 0.62, 0); // cabeza
        add(new THREE.ConeGeometry(0.15, 0.16, 6), tunic, 0, 0.72, 0); // capucha
        // Piernas
        const legL = add(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark, -0.07, 0.1, 0);
        const legR = add(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark, 0.07, 0.1, 0);
        // Herramienta
        const tool = new THREE.Group();
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 5), getMat('#7a5028'));
        handle.position.y = 0.2;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), getMat('#bbb', { metal: 0.7, rough: 0.3 }));
        head.position.set(0.05, 0.4, 0);
        tool.add(handle, head);
        tool.position.set(0.18, 0.3, 0.05);
        g.add(tool);
        // Mochila de recursos
        const pack = add(new THREE.BoxGeometry(0.18, 0.2, 0.14), getMat('#8a6a3a'), -0.18, 0.36, -0.02);
        pack.visible = false;
        g.userData.pack = pack;
        g.userData.tool = tool;
        g.userData.legL = legL; g.userData.legR = legR;
    } else if (type === 'soldier') {
        add(new THREE.CylinderGeometry(0.15, 0.18, 0.44, 6), armor, 0, 0.34, 0);
        add(new THREE.SphereGeometry(0.12, 8, 8), getMat('#ccc', { metal: 0.5, rough: 0.4 }), 0, 0.66, 0); // casco
        add(new THREE.BoxGeometry(0.08, 0.1, 0.26), teamMat, 0, 0.78, 0); // penacho
        const legL = add(new THREE.BoxGeometry(0.09, 0.2, 0.09), dark, -0.08, 0.1, 0);
        const legR = add(new THREE.BoxGeometry(0.09, 0.2, 0.09), dark, 0.08, 0.1, 0);
        // Escudo
        add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 8), getMat(isEnemy ? '#601010' : '#1a4a7a'), -0.22, 0.38, 0.12).rotation.x = Math.PI / 2;
        // Espada
        const sword = add(new THREE.BoxGeometry(0.05, 0.52, 0.03), getMat('#ddd', { metal: 0.8, rough: 0.25 }), 0.22, 0.55, 0.1);
        g.userData.sword = sword;
        g.userData.legL = legL; g.userData.legR = legR;
    } else if (type === 'archer') {
        add(new THREE.CylinderGeometry(0.13, 0.16, 0.4, 6), getMat(isEnemy ? '#7a4545' : '#5a6a3a'), 0, 0.32, 0);
        add(new THREE.SphereGeometry(0.11, 8, 8), skin, 0, 0.6, 0);
        add(new THREE.ConeGeometry(0.14, 0.14, 6), getMat(isEnemy ? '#5a2020' : '#2a4a1a'), 0, 0.7, 0);
        const legL = add(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark, -0.07, 0.1, 0);
        const legR = add(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark, 0.07, 0.1, 0);
        // Arco
        const bow = add(new THREE.TorusGeometry(0.24, 0.025, 6, 12, Math.PI), getMat('#8b5a2b'), 0.2, 0.42, 0.1);
        bow.rotation.z = -Math.PI / 2;
        g.userData.legL = legL; g.userData.legR = legR;
    } else if (type === 'knight') {
        const horseMat = getMat(isEnemy ? '#4a2a2a' : '#5a3a1c');
        const body = add(new THREE.BoxGeometry(0.34, 0.34, 0.75), horseMat, 0, 0.48, 0);
        const neck = add(new THREE.BoxGeometry(0.18, 0.42, 0.2), horseMat, 0, 0.78, 0.32);
        const head = add(new THREE.BoxGeometry(0.16, 0.18, 0.3), horseMat, 0, 0.96, 0.44);
        const legFL = add(new THREE.BoxGeometry(0.08, 0.34, 0.08), horseMat, -0.12, 0.17, 0.28);
        const legFR = add(new THREE.BoxGeometry(0.08, 0.34, 0.08), horseMat, 0.12, 0.17, 0.28);
        const legBL = add(new THREE.BoxGeometry(0.08, 0.34, 0.08), horseMat, -0.12, 0.17, -0.28);
        const legBR = add(new THREE.BoxGeometry(0.08, 0.34, 0.08), horseMat, 0.12, 0.17, -0.28);
        const tail = add(new THREE.BoxGeometry(0.07, 0.28, 0.07), dark, 0, 0.5, -0.42);
        // Jinete
        add(new THREE.CylinderGeometry(0.14, 0.16, 0.42, 6), armor, 0, 0.88, -0.05);
        add(new THREE.SphereGeometry(0.11, 8, 8), getMat('#ccc', { metal: 0.5 }), 0, 1.16, -0.05);
        add(new THREE.BoxGeometry(0.06, 0.1, 0.2), teamMat, 0, 1.27, -0.05);
        // Lanza
        add(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5), getMat('#ddd'), 0.22, 1.0, 0.2).rotation.x = 0.25;
        g.userData.legs = [legFL, legFR, legBL, legBR];
    }
    return g;
}

// ---------- ENTIDADES ----------
let nextId = 1;
function worldPos(x, z) {
    return new THREE.Vector3(x - HALF, getHeightAt(x, z), z - HALF);
}

function addBuildingEntity(type, x, z, owner = 'player', instant = false) {
    const hpMap = { house: 80, farm: 60, lumber: 120, mine: 140, barracks: 220, tower: 280, wall: 150, market: 180, smith: 200, towncenter: 600 };
    const buildTimeMap = { house: 6, farm: 5, lumber: 8, mine: 9, barracks: 12, tower: 10, wall: 2, market: 10, smith: 10, towncenter: 15 };
    const mesh = buildBuildingMesh(type, owner);
    const pos = worldPos(x, z);
    mesh.position.copy(pos);
    mesh.rotation.y = owner === 'enemy' ? Math.PI : 0;
    scene.add(mesh);
    const b = {
        id: nextId++, type, owner, x, z,
        maxHp: hpMap[type], hp: hpMap[type],
        progress: instant ? 1 : 0,
        buildTime: buildTimeMap[type],
        mesh, selected: false,
        smokeTimer: 0,
    };
    if (b.progress < 1) mesh.userData.scaffold.visible = true;
    game.buildings.push(b);
    return b;
}

function addUnitEntity(type, x, z, owner = 'player') {
    const mesh = buildUnitMesh(type, owner);
    const pos = worldPos(x, z);
    mesh.position.copy(pos);
    scene.add(mesh);
    const stats = {
        villager: { hp: 30, speed: 1.45, attack: 2, range: 0.7 },
        soldier: { hp: 60, speed: 1.25, attack: 10, range: 0.95 },
        archer: { hp: 40, speed: 1.35, attack: 8, range: 4.8 },
        knight: { hp: 95, speed: 1.9, attack: 16, range: 1.0 },
    }[type];
    const u = {
        id: nextId++, type, owner, x, z, tx: x, tz: z,
        speed: stats.speed, state: 'idle', carry: 0, carryType: null,
        maxHp: stats.hp, hp: stats.hp, selected: false,
        attack: stats.attack + (owner === 'player' ? game.attackBonus : 0),
        range: stats.range, cooldown: 0, mesh, facing: 0, walkPhase: Math.random() * 6
    };
    game.units.push(u);
    return u;
}

// Posición inicial
const C = Math.floor(MAP_SIZE / 2);
addBuildingEntity('towncenter', C, C, 'player', true);
addUnitEntity('villager', C + 1.2, C, 'player');
addUnitEntity('villager', C + 1.5, C + 1.2, 'player');
addUnitEntity('villager', C + 0.2, C + 1.5, 'player');
addUnitEntity('villager', C - 1.2, C + 1.2, 'player');
addUnitEntity('soldier', C - 1.2, C, 'player');

const EX = MAP_SIZE - 5, EZ = MAP_SIZE - 5;
addBuildingEntity('towncenter', EX, EZ, 'enemy', true);
addBuildingEntity('barracks', EX - 2, EZ, 'enemy', true);
addUnitEntity('villager', EX - 1, EZ - 1, 'enemy');
addUnitEntity('soldier', EX - 2, EZ - 1, 'enemy');

// ---------- MARCADORES 3D ----------
const markerMat = new THREE.MeshBasicMaterial({ color: '#40ff60', transparent: true, opacity: 0.75, side: THREE.DoubleSide });
const moveMarker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.32, 24), markerMat);
moveMarker.rotation.x = -Math.PI / 2;
moveMarker.visible = false;
scene.add(moveMarker);
let markerLife = 0;

// Fantasma de colocación
let ghostMesh = null;
let ghostTile = null;
const tileHighlightGeo = new THREE.PlaneGeometry(1, 1);
const tileHighlightMat = new THREE.MeshBasicMaterial({ color: '#40ff60', transparent: true, opacity: 0.45, side: THREE.DoubleSide });
const tileHighlight = new THREE.Mesh(tileHighlightGeo, tileHighlightMat);
tileHighlight.rotation.x = -Math.PI / 2;
tileHighlight.visible = false;
scene.add(tileHighlight);

// ---------- PARTÍCULAS 3D ----------
const particles = [];
const particleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const smokeMat = new THREE.MeshBasicMaterial({ color: '#d0d0d0', transparent: true, opacity: 0.55 });
const dustMat = new THREE.MeshBasicMaterial({ color: '#c9b48a', transparent: true, opacity: 0.5 });
const hitMat = new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.8 });
function spawnParticle3D(x, y, z, type) {
    if (particles.length > 140) return;
    const mat = type === 'smoke' ? smokeMat : type === 'dust' ? dustMat : hitMat;
    const m = new THREE.Mesh(particleGeo, mat.clone());
    m.position.set(x - HALF, y, z - HALF);
    scene.add(m);
    particles.push({
        mesh: m, life: 1,
        vx: (Math.random() - 0.5) * 0.25,
        vy: type === 'smoke' ? 0.45 + Math.random() * 0.25 : 0.2,
        vz: (Math.random() - 0.5) * 0.25
    });
}
function updateParticles3D(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.mesh.position.x += p.vx * dt * 0.02;
        p.mesh.position.y += p.vy * dt * 0.02;
        p.mesh.position.z += p.vz * dt * 0.02;
        p.life -= dt * 0.0016;
        p.mesh.material.opacity = Math.max(0, p.life * 0.55);
        p.mesh.scale.setScalar(0.7 + (1 - p.life) * 1.4);
        if (p.life <= 0) {
            scene.remove(p.mesh);
            p.mesh.material.dispose();
            particles.splice(i, 1);
        }
    }
}

// ---------- LÓGICA ----------
function update(dt) {
    if (game.gameOver) return;
    const now = performance.now();

    // Cámara teclado / bordes
    const camSpeed = 10 * dt;
    let mvX = 0, mvZ = 0;
    if (game.keys['ArrowLeft'] || game.keys['a']) mvX -= 1;
    if (game.keys['ArrowRight'] || game.keys['d']) mvX += 1;
    if (game.keys['ArrowUp'] || game.keys['w']) mvZ -= 1;
    if (game.keys['ArrowDown'] || game.keys['s']) mvZ += 1;
    // Transformar según ángulo de cámara
    const ca = camState.angle;
    camState.target.x += (mvX * Math.cos(ca) + mvZ * Math.sin(ca)) * camSpeed;
    camState.target.z += (-mvX * Math.sin(ca) + mvZ * Math.cos(ca)) * camSpeed;
    // Limitar cámara al mapa
    camState.target.x = Math.max(-HALF + 4, Math.min(HALF - 4, camState.target.x));
    camState.target.z = Math.max(-HALF + 4, Math.min(HALF - 4, camState.target.z));
    camState.target.y = getHeightAt(camState.target.x + HALF, camState.target.z + HALF) * 0.6 + 0.4;
    updateCamera();

    // Agua animada
    const t = now * 0.001;
    for (const wm of waterMeshes) {
        wm.position.y = wm.userData.baseY + Math.sin(t * 1.8 + wm.userData.phase) * 0.035;
    }

    // Banderas ondeando
    for (const b of game.buildings) {
        const flag = b.mesh.userData.flag;
        if (flag) flag.rotation.y = Math.sin(t * 3 + b.id) * 0.35;
    }

    // Marcador de movimiento
    if (markerLife > 0) {
        markerLife -= dt * 0.0015;
        moveMarker.scale.setScalar(1 + (1 - markerLife) * 1.3);
        moveMarker.material.opacity = markerLife * 0.8;
        if (markerLife <= 0) moveMarker.visible = false;
    }

    // Construcción progresiva
    for (const b of game.buildings) {
        if (b.progress < 1) {
            let builders = 0;
            for (const u of game.units) if (u.type === 'villager' && u.owner === b.owner && u.state === 'building' && u.buildTarget === b) builders++;
            const rate = (builders > 0 ? builders * 1.6 : 0.35) / b.buildTime;
            b.progress = Math.min(1, b.progress + rate * (dt / 1000));
            if (b.progress >= 1) {
                b.mesh.userData.scaffold.visible = false;
                for (const u of game.units) if (u.buildTarget === b) { u.buildTarget = null; u.state = 'idle'; }
            }
        }
        // Humo de chimeneas
        b.smokeTimer += dt;
        if (b.smokeTimer > 900 && b.progress >= 1 && (b.type === 'house' || b.type === 'smith' || b.type === 'towncenter')) {
            b.smokeTimer = 0;
            spawnParticle3D(b.x + 0.3, getHeightAt(b.x, b.z) + 1.8, b.z - 0.15, 'smoke');
        }
    }

    // Aldeanos IA del jugador
    for (const u of game.units) {
        if (u.type !== 'villager' || u.owner !== 'player') continue;
        if (u.state === 'idle') {
            // 1º obras sin terminar
            let best = null, bestDist = 999, bestType = null;
            for (const b of game.buildings) {
                if (b.owner === 'player' && b.progress < 1) {
                    const d = Math.hypot(b.x - u.x, b.z - u.z);
                    if (d < bestDist) { bestDist = d; best = { x: b.x, z: b.z }; bestType = 'building'; }
                }
            }
            // 2º recursos
            if (!best) {
                for (let z = 0; z < MAP_SIZE; z++) for (let x = 0; x < MAP_SIZE; x++) {
                    const r = map[z][x].resource;
                    if (r && r.amount > 0) {
                        const d = Math.hypot(x - u.x, z - u.z);
                        if (d < bestDist) { bestDist = d; best = { x, z }; bestType = 'resource'; }
                    }
                }
            }
            if (best) { u.tx = best.x; u.tz = best.z; u.state = bestType === 'building' ? 'toBuild' : 'toResource'; }
        } else if (u.state === 'toBuild') {
            const b = game.buildings.find(bd => bd.owner === 'player' && bd.progress < 1 && Math.hypot(bd.x - u.tx, bd.z - u.tz) < 1);
            if (b) {
                if (Math.hypot(b.x - u.x, b.z - u.z) < 1.3) { u.state = 'building'; u.buildTarget = b; }
                else { u.tx = b.x; u.tz = b.z; }
            } else u.state = 'idle';
        } else if (u.state === 'toResource') {
            if (Math.hypot(u.tx - u.x, u.tz - u.z) < 0.8) {
                const r = map[Math.floor(u.tz)]?.[Math.floor(u.tx)]?.resource;
                if (r && r.amount > 0) {
                    const take = Math.min(12, r.amount);
                    r.amount -= take; u.carry = take; u.carryType = r.type;
                    if (r.amount <= 0) {
                        map[Math.floor(u.tz)][Math.floor(u.tx)].resource = null;
                    }
                    u.state = 'returning';
                    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
                    if (tc) { u.tx = tc.x; u.tz = tc.z; }
                } else u.state = 'idle';
            }
        } else if (u.state === 'returning') {
            const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
            if (!tc) continue;
            if (Math.hypot(tc.x - u.x, tc.z - u.z) < 1.5) {
                const mapRes = { berry: 'food', wood: 'wood', gold: 'gold', stone: 'stone', iron: 'iron' };
                if (mapRes[u.carryType]) game.resources[mapRes[u.carryType]] += u.carry;
                u.carry = 0; u.carryType = null; u.state = 'idle';
                updateUI();
            }
        }
    }

    // Movimiento + animación
    for (const u of game.units) {
        const dx = u.tx - u.x, dz = u.tz - u.z;
        const dist = Math.hypot(dx, dz);
        const moving = dist > 0.1 && ['toResource','returning','moving','toBuild'].includes(u.state);
        if (moving) {
            const spd = u.speed * (dt / 1000);
            u.x += (dx / dist) * Math.min(spd, dist);
            u.z += (dz / dist) * Math.min(spd, dist);
            u.facing = Math.atan2(dx, dz);
            u.walkPhase += dt * 0.012;
            if (dist < 0.14) { u.x = u.tx; u.z = u.tz; }
            if (Math.random() < 0.04) spawnParticle3D(u.x, getHeightAt(u.x, u.z) + 0.08, u.z, 'dust');
        }
        const h = getHeightAt(u.x, u.z);
        u.mesh.position.set(u.x - HALF, h, u.z - HALF);
        // Rotación suave
        let diff = u.facing - u.mesh.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        u.mesh.rotation.y += diff * Math.min(1, dt * 0.012);

        // Animación de piernas / balanceo
        const swing = moving ? Math.sin(u.walkPhase * 2) * 0.5 : 0;
        if (u.mesh.userData.legL) {
            u.mesh.userData.legL.rotation.x = swing;
            u.mesh.userData.legR.rotation.x = -swing;
        }
        if (u.mesh.userData.legs) {
            u.mesh.userData.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(u.walkPhase * 2 + (i % 2 ? Math.PI : 0)) * 0.45; });
        }
        // Herramienta de aldeano
        if (u.type === 'villager' && u.mesh.userData.tool) {
            const working = !moving && (u.state === 'toResource' || u.state === 'building');
            if (working) u.mesh.userData.tool.rotation.x = Math.sin(now * 0.008) * 0.8 - 0.4;
            else u.mesh.userData.tool.rotation.x = 0.2;
        }
        // Mochila visible
        if (u.type === 'villager' && u.mesh.userData.pack) {
            u.mesh.userData.pack.visible = u.carry > 0;
            if (u.carry > 0) {
                const col = u.carryType === 'wood' ? '#8b5a2b' : u.carryType === 'gold' ? '#ffd700' : u.carryType === 'berry' ? '#d02040' : u.carryType === 'stone' ? '#999' : '#8a9aaa';
                u.mesh.userData.pack.material.color.set(col);
            }
        }
    }

    // Combate
    for (const u of game.units) {
        if (u.type === 'villager' || now < u.cooldown) continue;
        let enemy = null, bestDist = u.range + 0.6;
        for (const t of [...game.units, ...game.buildings]) {
            if (t.owner === u.owner || t.hp <= 0 || (t.progress !== undefined && t.progress < 1)) continue;
            const d = Math.hypot(t.x - u.x, t.z - u.z);
            if (d < bestDist) { bestDist = d; enemy = t; }
        }
        if (enemy) {
            enemy.hp -= u.attack;
            u.cooldown = now + 1100;
            spawnParticle3D(enemy.x, getHeightAt(enemy.x, enemy.z) + 0.8, enemy.z, 'hit');
            // Animación de ataque
            if (u.mesh.userData.sword) u.mesh.userData.sword.rotation.z = 0.9;
            if (enemy.hp <= 0) {
                const idx = game.units.indexOf(enemy);
                if (idx >= 0) {
                    scene.remove(enemy.mesh);
                    game.units.splice(idx, 1);
                } else {
                    const bi = game.buildings.indexOf(enemy);
                    if (bi >= 0) {
                        scene.remove(enemy.mesh);
                        game.buildings.splice(bi, 1);
                    }
                }
            }
        } else {
            if (u.mesh.userData.sword) u.mesh.userData.sword.rotation.z = 0;
            if (u.owner === 'enemy') {
                const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
                if (enemyTC && Math.hypot(enemyTC.x - u.x, enemyTC.z - u.z) > 4) {
                    u.tx = enemyTC.x + (Math.random() - 0.5) * 4;
                    u.tz = enemyTC.z + (Math.random() - 0.5) * 4;
                    u.state = 'moving';
                }
            }
        }
    }

    // IA pacífica
    game.aiTimer += dt;
    if (game.aiTimer > 28000) {
        game.aiTimer = 0;
        const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
        if (enemyTC && game.units.filter(u => u.owner === 'enemy').length < 6) {
            if (Math.random() < 0.5) addUnitEntity('soldier', enemyTC.x - 1, enemyTC.z, 'enemy');
            else addUnitEntity('archer', enemyTC.x - 1, enemyTC.z, 'enemy');
        }
    }

    // Victoria / derrota
    const playerTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    const enemyTC = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'enemy');
    if (!playerTC) { game.gameOver = true; setStatus('💀 DERROTA - Tu centro urbano ha caído'); }
    if (!enemyTC) { game.gameOver = true; setStatus('🏆 VICTORIA - Has destruido al enemigo'); }

    // Población
    game.playerPop = game.units.filter(u => u.owner === 'player').length;
    game.maxPop = 15 + game.buildings.filter(b => b.type === 'house' && b.owner === 'player' && b.progress >= 1).length * 5;
    document.getElementById('pop').innerText = `${game.playerPop}/${game.maxPop}`;
    document.getElementById('enemy-count').innerText = game.units.filter(u => u.owner === 'enemy').length;

    // Fantasma de colocación
    if (game.placing && ghostTile) {
        tileHighlight.visible = true;
        const valid = canPlace(ghostTile.x, ghostTile.z);
        tileHighlight.position.set(ghostTile.x - HALF, getHeightAt(ghostTile.x, ghostTile.z) + 0.14, ghostTile.z - HALF);
        tileHighlightMat.color.set(valid ? '#40ff60' : '#ff4040');
        if (ghostMesh) ghostMesh.position.set(ghostTile.x - HALF, getHeightAt(ghostTile.x, ghostTile.z), ghostTile.z - HALF);
    } else {
        tileHighlight.visible = false;
    }

    updateParticles3D(dt);
}

function setStatus(msg) {
    const el = document.getElementById('status-msg');
    el.innerText = msg;
}

// ---------- RAYCAST AL TERRENO ----------
function raycastGround(clientX, clientY) {
    game.mouse.x = (clientX / window.innerWidth) * 2 - 1;
    game.mouse.y = -(clientY / window.innerHeight) * 2 + 1;
    game.raycaster.setFromCamera(game.mouse, camera);
    const target = new THREE.Vector3();
    const hit = game.raycaster.ray.intersectPlane(game.groundPlane, target);
    if (!hit) return null;
    // Convertir a coordenadas de mapa
    const mx = target.x + HALF;
    const mz = target.z + HALF;
    return { x: Math.round(mx), z: Math.round(mz), fx: mx, fz: mz };
}

// ---------- SELECCIÓN ----------
function pickEntity(clientX, clientY) {
    game.mouse.x = (clientX / window.innerWidth) * 2 - 1;
    game.mouse.y = -(clientY / window.innerHeight) * 2 + 1;
    game.raycaster.setFromCamera(game.mouse, camera);
    const all = [...game.units.map(u => u.mesh), ...game.buildings.map(b => b.mesh)];
    const hits = game.raycaster.intersectObjects(all, true);
    if (hits.length === 0) return null;
    let obj = hits[0].object;
    while (obj && !game.units.some(u => u.mesh === obj) && !game.buildings.some(b => b.mesh === obj)) {
        obj = obj.parent;
    }
    if (!obj) return null;
    return game.units.find(u => u.mesh === obj) || game.buildings.find(b => b.mesh === obj);
}

// ---------- EVENTOS DE RATÓN ----------
const raycasterBox = new THREE.Raycaster();

canvas.addEventListener('mousemove', (e) => {
    const g = raycastGround(e.clientX, e.clientY);
    if (g) ghostTile = { x: g.x, z: g.z };

    // Bordes de pantalla para mover cámara
    const edge = 16;
    const dx = e.clientX, dy = e.clientY;
    const bw = window.innerWidth, bh = window.innerHeight;
    const camStep = 0.25;
    const ca = camState.angle;
    if (dx < edge) { camState.target.x -= Math.cos(ca) * camStep; camState.target.z += Math.sin(ca) * camStep; }
    if (dx > bw - edge) { camState.target.x += Math.cos(ca) * camStep; camState.target.z -= Math.sin(ca) * camStep; }
    if (dy < edge + 44 && dy > 44) { camState.target.x -= Math.sin(ca) * camStep; camState.target.z -= Math.cos(ca) * camStep; }
    if (dy > bh - edge) { camState.target.x += Math.sin(ca) * camStep; camState.target.z += Math.cos(ca) * camStep; }

    // Actualizar caja de selección visual
    if (game.isSelecting && game.pointerDown) {
        drawSelectionBox(e.clientX, e.clientY);
    }
});

canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1) {
        e.preventDefault();
        game.isPanning = true;
        game.panPrev = { x: e.clientX, y: e.clientY };
        return;
    }
    if (e.button === 0) {
        if (game.placing) {
            confirmPlacement();
            return;
        }
        game.pointerDown = { x: e.clientX, y: e.clientY };
        game.isSelecting = true;
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 1) { game.isPanning = false; return; }
    if (e.button !== 0) return;
    if (!game.pointerDown) return;
    const dx = Math.abs(e.clientX - game.pointerDown.x);
    const dy = Math.abs(e.clientY - game.pointerDown.y);

    if (dx < 6 && dy < 6) {
        // Clic simple: seleccionar
        const ent = pickEntity(e.clientX, e.clientY);
        for (const u of game.units) u.selected = false;
        for (const b of game.buildings) b.selected = false;
        game.selected = ent ? [ent] : [];
        if (ent) {
            ent.selected = true;
            showInfo(ent);
        } else {
            document.getElementById('selection-info').innerText = 'Nada seleccionado';
        }
    } else {
        // Caja de selección
        const x1 = Math.min(game.pointerDown.x, e.clientX), x2 = Math.max(game.pointerDown.x, e.clientX);
        const y1 = Math.min(game.pointerDown.y, e.clientY), y2 = Math.max(game.pointerDown.y, e.clientY);
        for (const u of game.units) u.selected = false;
        for (const b of game.buildings) b.selected = false;
        game.selected = [];
        for (const u of game.units) {
            if (u.owner !== 'player') continue;
            const v = u.mesh.position.clone().project(camera);
            const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
            const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
            if (sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) {
                u.selected = true;
                game.selected.push(u);
            }
        }
        document.getElementById('selection-info').innerHTML = game.selected.length > 0
            ? `✅ <b>${game.selected.length}</b> unidades seleccionadas`
            : 'Nada seleccionado';
    }
    removeSelectionBox();
    game.pointerDown = null;
    game.isSelecting = false;
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (game.placing) {
        cancelPlacement();
        return;
    }
    const g = raycastGround(e.clientX, e.clientY);
    if (!g) return;

    // Buscar enemigo cerca
    let targetEnemy = null, bestDist = 1.8;
    for (const t of [...game.units, ...game.buildings]) {
        if (t.owner === 'enemy') {
            const d = Math.hypot(t.x - g.fx, t.z - g.fz);
            if (d < bestDist) { bestDist = d; targetEnemy = t; }
        }
    }
    const res = map[Math.max(0, Math.min(MAP_SIZE - 1, g.z))]?.[Math.max(0, Math.min(MAP_SIZE - 1, g.x))]?.resource;
    const buildingHere = game.buildings.find(b => b.owner === 'player' && b.progress < 1 && Math.hypot(b.x - g.fx, b.z - g.fz) < 1.2);

    for (const u of game.units) {
        if (!u.selected || u.owner !== 'player') continue;
        if (targetEnemy) {
            u.tx = targetEnemy.x; u.tz = targetEnemy.z;
            if (u.type !== 'villager') u.state = 'moving';
        } else if (buildingHere && u.type === 'villager') {
            u.tx = buildingHere.x; u.tz = buildingHere.z; u.state = 'toBuild';
        } else if (res && u.type === 'villager') {
            u.tx = g.x; u.tz = g.z; u.state = 'toResource';
        } else {
            u.tx = g.fx + (Math.random() - 0.5) * 0.8;
            u.tz = g.fz + (Math.random() - 0.5) * 0.8;
            u.state = 'moving';
        }
    }
    // Marcador 3D
    moveMarker.visible = true;
    moveMarker.position.set(g.fx - HALF, getHeightAt(g.fx, g.fz) + 0.15, g.fz - HALF);
    moveMarker.scale.setScalar(1);
    moveMarker.material.opacity = 0.8;
    markerLife = 1;
});

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camState.zoom = Math.max(0.55, Math.min(2.4, camState.zoom - e.deltaY * 0.0012));
    updateCamera();
}, { passive: false });

// Panning con botón central
window.addEventListener('mousemove', (e) => {
    if (game.isPanning && game.panPrev) {
        const dx = (e.clientX - game.panPrev.x) * 0.03;
        const dy = (e.clientY - game.panPrev.y) * 0.03;
        const ca = camState.angle;
        camState.target.x -= (dx * Math.cos(ca) - dy * Math.sin(ca));
        camState.target.z -= (dx * Math.sin(ca) + dy * Math.cos(ca));
        camState.target.x = Math.max(-HALF + 4, Math.min(HALF - 4, camState.target.x));
        camState.target.z = Math.max(-HALF + 4, Math.min(HALF - 4, camState.target.z));
        game.panPrev = { x: e.clientX, y: e.clientY };
        updateCamera();
    }
});

// ---------- CAJA DE SELECCIÓN VISUAL ----------
let selBox = null;
function drawSelectionBox(x2, y2) {
    if (!selBox) {
        selBox = document.createElement('div');
        selBox.style.position = 'fixed';
        selBox.style.border = '2px dashed #40ff60';
        selBox.style.background = 'rgba(64,255,96,0.08)';
        selBox.style.pointerEvents = 'none';
        selBox.style.zIndex = '20';
        document.body.appendChild(selBox);
    }
    const x1 = Math.min(game.pointerDown.x, x2), y1 = Math.min(game.pointerDown.y, y2);
    const w = Math.abs(x2 - game.pointerDown.x), h = Math.abs(y2 - game.pointerDown.y);
    selBox.style.left = x1 + 'px'; selBox.style.top = y1 + 'px';
    selBox.style.width = w + 'px'; selBox.style.height = h + 'px';
    selBox.style.display = 'block';
}
function removeSelectionBox() {
    if (selBox) selBox.style.display = 'none';
}

// ---------- TECLADO ----------
window.addEventListener('keydown', e => {
    game.keys[e.key] = true;
    if (e.key === 'Escape') { cancelPlacement(); }
    if (e.key === 'q' || e.key === 'Q') rotateCamera(1);
    if (e.key === 'e' || e.key === 'E') rotateCamera(-1);
});
window.addEventListener('keyup', e => { game.keys[e.key] = false; });

// ---------- COLOCACIÓN ----------
function canPlace(x, z) {
    if (x < 0 || x >= MAP_SIZE || z < 0 || z >= MAP_SIZE) return false;
    const t = map[z][x];
    if (t.terrain === 'water' || t.resource) return false;
    if (game.buildings.some(b => Math.round(b.x) === x && Math.round(b.z) === z)) return false;
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player');
    if (tc && Math.hypot(tc.x - x, tc.z - z) > 12) return false;
    return true;
}

function startPlacementInternal(type) {
    const cost = COSTS[type];
    for (const k in cost) if (game.resources[k] < cost[k]) {
        setStatus(`❌ Faltan recursos: ${k}`);
        return;
    }
    game.placing = type;
    if (ghostMesh) { scene.remove(ghostMesh); ghostMesh = null; }
    ghostMesh = buildBuildingMesh(type, 'player');
    ghostMesh.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.65; } });
    scene.add(ghostMesh);
    setStatus('🖱️ Clic izquierdo para colocar. Clic derecho o Esc para cancelar.');
}

function cancelPlacement() {
    game.placing = null;
    if (ghostMesh) { scene.remove(ghostMesh); ghostMesh = null; }
    tileHighlight.visible = false;
    setStatus('');
}

function confirmPlacement() {
    if (!game.placing || !ghostTile) return;
    const { x, z } = ghostTile;
    if (!canPlace(x, z)) { setStatus('❌ No se puede construir aquí'); return; }
    const cost = COSTS[game.placing];
    for (const k in cost) game.resources[k] -= cost[k];
    addBuildingEntity(game.placing, x, z, 'player', false);
    updateUI();
    setStatus('🔨 Edificio en construcción. ¡Tus aldeanos irán a trabajar!');
    cancelPlacement();
}

// ---------- CONTROLES DE CÁMARA UI ----------
window.rotateCamera = function(dir) {
    camState.angle += dir * Math.PI / 2;
    updateCamera();
};
window.resetCamera = function() {
    camState.target.set(0, 0.5, 0);
    camState.zoom = 1;
    camState.angle = Math.PI / 4;
    updateCamera();
};

// ---------- UI FUNCTIONS ----------
function showInfo(ent) {
    const info = document.getElementById('selection-info');
    const ownerLabel = ent.owner === 'enemy' ? '👹 Enemigo' : '🟢 Tuyo';
    if (ent.progress !== undefined && ent.progress < 1) {
        info.innerHTML = `🚧 <b>En construcción</b> (${Math.floor(ent.progress * 100)}%)<br>HP: ${ent.hp}/${ent.maxHp}`;
        return;
    }
    const names = {
        villager: '👷 Aldeano', soldier: '🗡️ Espadachín', archer: '🏹 Arquero', knight: '🐎 Caballero',
        towncenter: '🏛️ Centro Urbano', house: '🏠 Casa', farm: '🌾 Granja', lumber: '🪓 Aserradero',
        mine: '⛏️ Mina', barracks: '⚔️ Cuartel', tower: '🗼 Torre', wall: '🧱 Muralla',
        market: '🏪 Mercado', smith: '🔨 Herrería'
    };
    info.innerHTML = `${names[ent.type] || ent.type} (${ownerLabel})<br>HP: ${ent.hp}/${ent.maxHp}${ent.attack ? ' · ATK ' + ent.attack : ''}`;
}

function updateUI() {
    document.getElementById('wood').innerText = Math.floor(game.resources.wood);
    document.getElementById('food').innerText = Math.floor(game.resources.food);
    document.getElementById('gold').innerText = Math.floor(game.resources.gold);
    document.getElementById('stone').innerText = Math.floor(game.resources.stone);
    document.getElementById('iron').innerText = Math.floor(game.resources.iron);
}

window.switchTab = function(tab, ev) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.menu-content').forEach(m => m.classList.remove('active'));
    if (ev && ev.target) ev.target.classList.add('active');
    document.getElementById(tab + '-menu').classList.add('active');
};

window.startPlacement = function(type) { startPlacementInternal(type); };

window.train = function(type) {
    const tc = game.buildings.find(b => b.type === 'towncenter' && b.owner === 'player' && b.progress >= 1);
    if (!tc) return;
    if (game.playerPop >= game.maxPop) { setStatus('⚠️ Población máxima. Construye casas.'); return; }
    if (type === 'villager') {
        if (game.resources.food < 50) return;
        game.resources.food -= 50;
        addUnitEntity('villager', tc.x + (Math.random() - 0.5) * 1.2, tc.z + 1.6, 'player');
    } else if (type === 'soldier') {
        if (game.resources.food < 60 || game.resources.gold < 20) return;
        game.resources.food -= 60; game.resources.gold -= 20;
        addUnitEntity('soldier', tc.x + (Math.random() - 0.5) * 1.2, tc.z + 1.6, 'player');
    } else if (type === 'archer') {
        if (game.resources.wood < 40 || game.resources.gold < 30) return;
        game.resources.wood -= 40; game.resources.gold -= 30;
        addUnitEntity('archer', tc.x + (Math.random() - 0.5) * 1.2, tc.z + 1.6, 'player');
    } else if (type === 'knight') {
        if (game.age < 1) { setStatus('🐎 Necesitas Edad Feudal para Caballeros.'); return; }
        if (game.resources.food < 80 || game.resources.gold < 40 || game.resources.iron < 20) return;
        game.resources.food -= 80; game.resources.gold -= 40; game.resources.iron -= 20;
        addUnitEntity('knight', tc.x + (Math.random() - 0.5) * 1.2, tc.z + 1.6, 'player');
    }
    updateUI();
};

window.upgradeAge = function() {
    if (game.age >= 2) { setStatus('🏰 Ya estás en la Edad Imperial.'); return; }
    const cost = AGE_COSTS[game.age];
    for (const k in cost) if (game.resources[k] < cost[k]) { setStatus('❌ Recursos insuficientes.'); return; }
    for (const k in cost) game.resources[k] -= cost[k];
    game.age++;
    document.getElementById('age-name').innerText = AGE_NAMES[game.age];
    document.getElementById('age-cost').innerText = game.age === 1 ? '400🍖 200🪙 100⛓️' : 'MÁXIMO';
    updateUI();
    setStatus(`🏰 ¡Avanzas a ${AGE_NAMES[game.age]}!`);
};

window.upgradeTech = function(type) {
    if (type === 'attack') {
        if (game.resources.gold < 100 || game.resources.iron < 50) return;
        game.resources.gold -= 100; game.resources.iron -= 50; game.attackBonus += 2;
        for (const u of game.units) if (u.owner === 'player' && u.attack) u.attack += 2;
        setStatus('⚔️ Ataque +2');
    } else if (type === 'defense') {
        if (game.resources.stone < 100 || game.resources.iron < 50) return;
        game.resources.stone -= 100; game.resources.iron -= 50; game.defenseBonus += 2;
        for (const u of game.units) if (u.owner === 'player') { u.maxHp += 2; u.hp += 2; }
        setStatus('🛡️ Defensa +2');
    }
    updateUI();
};

// ---------- RESIZE ----------
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- BUCLE PRINCIPAL ----------
let lastT = performance.now();
function animate(t) {
    const dt = Math.min(t - lastT, 50);
    lastT = t;
    update(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}
updateUI();
requestAnimationFrame(animate);
