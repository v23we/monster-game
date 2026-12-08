// world.js — 无限分块流式高密度市中心城市生成（640×640 Chunk / 对象池 / 分帧预加载 / 废墟记忆 / 跨块运河与分级路网）
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;
  const CS = 640; // 每块 640×640 世界像素（5×5 非均匀逻辑格，100% 对齐 32px 空间网格）
  const CN = 5;

  const mod = (n, m) => ((n % m) + m) % m;
  const chunkKey = (cx, cy) => cx + ',' + cy;

  function hashSeed(base, a, b, c) {
    let h = (base ^ 0x9e3779b9) | 0;
    h = Math.imul(h ^ (a | 0), 0x85ebca6b);
    h = Math.imul(h ^ (b | 0), 0xc2b2ae35);
    h = Math.imul(h ^ ((c || 0) | 0), 0x27d4eb2f);
    h ^= h >>> 15;
    return (h >>> 0) || 1;
  }

  // ================= 空间网格（支持滑动原点，兼容无限世界与 debug.html） =================
  class Grid {
    constructor(cs, size) {
      this.cs = cs; this.n = Math.ceil(size / cs) + 1;
      this.ox = 0; this.oy = 0;
      this.cells = Array.from({ length: this.n * this.n }, () => []);
      this.stamp = 1;
    }
    setOrigin(ox, oy) { this.ox = ox; this.oy = oy; }
    clear() { for (const c of this.cells) c.length = 0; }
    _rx(v) { return MG.clamp(Math.floor((v - this.ox) / this.cs), 0, this.n - 1); }
    _ry(v) { return MG.clamp(Math.floor((v - this.oy) / this.cs), 0, this.n - 1); }
    insert(o, x0, y0, x1, y1) {
      const i0 = this._rx(x0), i1 = this._rx(x1), j0 = this._ry(y0), j1 = this._ry(y1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * this.n + i].push(o);
    }
    query(x0, y0, x1, y1, out, sharedStamp) {
      const res = out || [];
      const st = sharedStamp || ++this.stamp;
      const i0 = this._rx(x0), i1 = this._rx(x1), j0 = this._ry(y0), j1 = this._ry(y1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const arr = this.cells[j * this.n + i];
        for (let k = 0; k < arr.length; k++) {
          const o = arr[k];
          if (o._qs !== st) { o._qs = st; res.push(o); }
        }
      }
      return res;
    }
  }
  MG.Grid = Grid;

  function normalizeSpans(arr, target, minV, maxV, rng) {
    const out = arr.map((v) => Math.max(minV, Math.min(maxV, Math.round(v / 2) * 2)));
    let sum = out.reduce((a, b) => a + b, 0);
    let guard = 0;
    while (sum !== target && guard++ < 400) {
      const k = rng.int(0, out.length - 1);
      if (sum < target && out[k] + 2 <= maxV) { out[k] += 2; sum += 2; }
      else if (sum > target && out[k] - 2 >= minV) { out[k] -= 2; sum -= 2; }
    }
    if (sum !== target) out[0] += target - sum;
    return out;
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // 共享时间戳（用于跨 Chunk 静态查询去重）
  let globalQueryStamp = 1;

  const World = (MG.World = {
    CHUNK_SIZE: CS,
    CN,
    infinite: false,
    ground: null,
    roads: null,
    canal: null,
    canalHoriz: true,
    bridges: [],
    ponds: [],
    slabs: [],
    chunks: new Map(),
    deltas: new Map(),
    canvasPool: [],
    axisXCache: new Map(),
    axisYCache: new Map(),
    canalCache: new Map(),
    loadQueue: [],
    streamFrame: 0,
    seed: CFG.seed,
    stats: { created: 0, reused: 0, unloaded: 0, restored: 0 },

    // ---------- Canvas 对象池（641×641，多 1px 精确边缘重叠，彻底消除旋转 1px 裂缝） ----------
    acquireCanvas() {
      if (this.canvasPool.length) {
        this.stats.reused++;
        return this.canvasPool.pop();
      }
      this.stats.created++;
      const cv = document.createElement('canvas');
      cv.width = CS + 1;
      cv.height = CS + 1;
      return cv;
    },
    releaseCanvas(cv) {
      if (cv && this.canvasPool.length < 28) this.canvasPool.push(cv);
    },

    // ---------- 1D 非均匀道路/街区坐标（同列 cx / 同行 cy 共享，保证跨块道路 100% 严丝合缝） ----------
    getAxisX(cx) {
      let ax = this.axisXCache.get(cx);
      if (ax) return ax;
      if (this.axisXCache.size > 256) this.axisXCache.clear();
      const rng = new MG.RNG(hashSeed(this.seed, cx, 101, 1));
      const isAve = mod(cx, 2) === 0; // 每 2 块 (1280px) 一条 46px 四车道绿化主干道
      const rw = [isAve ? 46 : 28];
      for (let i = 1; i < CN; i++) rw.push(rng.pick([22, 26, 26, 30, 30]));
      const sumR = rw.reduce((a, b) => a + b, 0);
      const pool = [78, 86, 94, 102, 110, 118, 126, 130];
      const raw = Array.from({ length: CN }, () => rng.pick(pool));
      if (cx === 0) raw[0] = Math.max(raw[0], 108); // 出生广场宽敞
      const bw = normalizeSpans(raw, CS - sumR, 74, 136, rng);
      const rx0 = [], xs = [], bx0 = [];
      let cur = 0;
      for (let i = 0; i < CN; i++) {
        rx0.push(cur); xs.push(cur + rw[i] * 0.5); cur += rw[i];
        bx0.push(cur); cur += bw[i];
      }
      ax = { isAve, rw, rx0, xs, bx0, bw };
      this.axisXCache.set(cx, ax);
      return ax;
    },
    getAxisY(cy) {
      let ay = this.axisYCache.get(cy);
      if (ay) return ay;
      if (this.axisYCache.size > 256) this.axisYCache.clear();
      const rng = new MG.RNG(hashSeed(this.seed, cy, 202, 2));
      const isAve = mod(cy, 2) === 0;
      const rw = [isAve ? 46 : 28];
      for (let j = 1; j < CN; j++) rw.push(rng.pick([22, 26, 26, 30, 30]));
      const sumR = rw.reduce((a, b) => a + b, 0);
      const pool = [78, 86, 94, 102, 110, 118, 126, 130];
      const raw = Array.from({ length: CN }, () => rng.pick(pool));
      if (cy === 0) raw[0] = Math.max(raw[0], 108);
      const bh = normalizeSpans(raw, CS - sumR, 74, 136, rng);
      const ry0 = [], ys = [], by0 = [];
      let cur = 0;
      for (let j = 0; j < CN; j++) {
        ry0.push(cur); ys.push(cur + rw[j] * 0.5); cur += rw[j];
        by0.push(cur); cur += bh[j];
      }
      ay = { isAve, rw, ry0, ys, by0, bh };
      this.axisYCache.set(cy, ay);
      return ay;
    },

    // ---------- 无限连续蜿蜒运河（每 3 个 Chunk 一条，全局确定性函数，跨块像素级对齐） ----------
    isCanalBand(bandC) { return mod(bandC, 3) === 2; }, // ..., -4, -1, 2, 5, ...（-1 就在出生点附近雷达可见！）
    getCanalSpec(bandC) {
      if (!this.isCanalBand(bandC)) return null;
      let sp = this.canalCache.get(bandC);
      if (sp) return sp;
      if (this.canalCache.size > 128) this.canalCache.clear();
      const rng = new MG.RNG(hashSeed(this.seed, bandC, 777, 3));
      const ax = this.canalHoriz ? this.getAxisY(bandC) : this.getAxisX(bandC);
      const base = bandC * CS + (this.canalHoriz ? (ax.by0[2] + ax.bh[2] * 0.5) : (ax.bx0[2] + ax.bw[2] * 0.5));
      sp = {
        bandC,
        horiz: this.canalHoriz,
        base,
        halfW: 16,
        bankW: 5,
        a1: rng.range(16, 22), f1: (Math.PI * 2) / rng.range(620, 820), p1: rng.range(0, Math.PI * 2),
        a2: rng.range(5, 9), f2: (Math.PI * 2) / rng.range(290, 410), p2: rng.range(0, Math.PI * 2),
      };
      this.canalCache.set(bandC, sp);
      return sp;
    },
    canalAtSpec(sp, t) {
      return sp.base + Math.sin(t * sp.f1 + sp.p1) * sp.a1 + Math.sin(t * sp.f2 + sp.p2) * sp.a2;
    },
    canalSlopeSpec(sp, t) {
      return Math.cos(t * sp.f1 + sp.p1) * sp.a1 * sp.f1 + Math.cos(t * sp.f2 + sp.p2) * sp.a2 * sp.f2;
    },
    canalDistSpec(sp, x, y) {
      const t = sp.horiz ? x : y;
      const v = sp.horiz ? y : x;
      return Math.abs(v - this.canalAtSpec(sp, t)) / Math.hypot(1, this.canalSlopeSpec(sp, t));
    },
    canalAt(t, bandC) {
      const sp = this.getCanalSpec(bandC !== undefined ? bandC : -1);
      return sp ? this.canalAtSpec(sp, t) : -9999;
    },
    canalDist(x, y) {
      if (!this.infinite) return 9999;
      const v = this.canalHoriz ? y : x;
      const bc = Math.floor(v / CS);
      const sp = this.getCanalSpec(bc);
      if (!sp) return 9999;
      return this.canalDistSpec(sp, x, y);
    },
    isOnBridge(x, y) {
      if (!this.infinite) return false;
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
      const ch = this.chunks.get(chunkKey(cx, cy));
      if (ch && ch.bridges.length) {
        for (let i = 0; i < ch.bridges.length; i++) {
          const br = ch.bridges[i];
          if (x >= br.x0 && x <= br.x1 && y >= br.y0 && y <= br.y1) return true;
        }
      }
      return false;
    },
    isWater(x, y) {
      if (!this.infinite) return false;
      const d = this.canalDist(x, y);
      if (d < 15 && !this.isOnBridge(x, y)) return true;
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
      const ch = this.chunks.get(chunkKey(cx, cy));
      if (ch && ch.ponds.length) {
        for (let i = 0; i < ch.ponds.length; i++) {
          const p = ch.ponds[i];
          const nx = (x - p.x) / p.rx, ny = (y - p.y) / p.ry;
          if (nx * nx + ny * ny <= 0.92) return true;
        }
      }
      return false;
    },
    boxHitsCanal(x, y, hx, hy, pad, forcedSpec) {
      const sp = forcedSpec !== undefined ? forcedSpec : (this.infinite ? this.getCanalSpec(Math.floor((this.canalHoriz ? y : x) / CS)) : null);
      if (!sp) return false;
      const thr = sp.halfW + sp.bankW + (pad || 0);
      const pts = [
        [x, y],
        [x - hx, y - hy], [x + hx, y - hy], [x - hx, y + hy], [x + hx, y + hy],
        [x, y - hy], [x, y + hy], [x - hx, y], [x + hx, y],
      ];
      for (const [px, py] of pts) if (this.canalDistSpec(sp, px, py) < thr) return true;
      if (sp.horiz) {
        const cy = this.canalAtSpec(sp, x);
        if (cy >= y - hy - thr && cy <= y + hy + thr) return true;
      } else {
        const cx = this.canalAtSpec(sp, y);
        if (cx >= x - hx - thr && cx <= x + hx + thr) return true;
      }
      return false;
    },

    // 平滑跨块高密度市中心噪声（无空洞郊区，自然形成多个高楼群与商业带）
    districtDensity(wx, wy) {
      const s = this._noisePhase || 0;
      const v1 = Math.sin(wx * 0.0029 + s) * Math.cos(wy * 0.0031 - s * 0.7);
      const v2 = Math.sin((wx + wy) * 0.0018 - s * 1.3) * 0.6;
      const v3 = Math.cos((wx - wy) * 0.0042 + s * 0.4) * 0.35;
      // 出生广场周边略微提高 CBD 密度，首帧天际线更有气势
      const d0 = Math.hypot(wx - 90, wy - 90) / 480;
      const boost = 0.28 * Math.exp(-d0 * d0);
      return MG.clamp(0.56 + (v1 + v2 + v3) * 0.24 + boost, 0.22, 0.98);
    },

    // 风情大区定义（无限地图按 2×2 大区自然切换，开局 3×3 周边即展示全部 5 大风情！）
    BIOME_LABELS: {
      metro: '现代都会',
      euro: '欧式古典',
      sakura: '樱花和风',
      desert: '沙漠遗址',
      industrial: '工业油库',
    },
    getBiome(cx, cy) {
      if (cx >= -1 && cx <= 1 && cy >= -1 && cy <= 1) {
        if (cx === 1 && cy === 0) return 'sakura';
        if (cx === 1 && cy === -1) return 'sakura';
        if (cx === 1 && cy === 1) return 'desert';
        if (cx === 0 && cy === 1) return 'industrial';
        if ((cx === -1 && cy === 1) || (cx === 0 && cy === -1)) return 'euro';
        return 'metro';
      }
      if (cx === -2 && cy === 0) return 'euro';
      const mx = Math.floor(cx / 2), my = Math.floor(cy / 2);
      const list = ['metro', 'euro', 'sakura', 'desert', 'industrial'];
      const idx = hashSeed(this.seed, mx, my, 515) % list.length;
      return list[idx];
    },
    biomeAt(wx, wy) {
      if (!this.infinite) return 'metro';
      return this.getBiome(Math.floor(wx / CS), Math.floor(wy / CS));
    },

    // 2×2 大区世界地标分配（首批 9 大地标全覆盖：埃菲尔/自由女神/大本钟/金字塔/比萨斜塔/悉尼歌剧院/五重塔/体育馆/电视塔）
    macroRole(cx, cy, biome) {
      if (cx === 0 && cy === 0) return 'spawn_tv';
      if (cx === -1 && cy === 0) return 'stadium';
      if (cx === 1 && cy === 0) return 'pagoda';
      if (cx === -1 && cy === 1) return 'eiffel';
      if (cx === 1 && cy === 1) return 'pyramid';
      if (cx === 0 && cy === 1) return 'bigpark';
      if (cx === 0 && cy === -1) return 'opera';
      if (cx === -1 && cy === -1) return 'liberty';
      if (cx === 1 && cy === -1) return 'bigben';
      if (cx === -2 && cy === 0) return 'pisa';
      const mx = Math.floor(cx / 2), my = Math.floor(cy / 2);
      const rng = new MG.RNG(hashSeed(this.seed, mx, my, 909));
      const slots = [[0, 0], [1, 0], [0, 1], [1, 1]];
      shuffle(slots, rng);
      const isDry = ([dx, dy]) => !this.isCanalBand(this.canalHoriz ? my * 2 + dy : mx * 2 + dx);
      slots.sort((a, b) => (isDry(b) ? 1 : 0) - (isDry(a) ? 1 : 0));
      const lx = cx - mx * 2, ly = cy - my * 2;
      if (slots[0][0] === lx && slots[0][1] === ly) {
        if (biome === 'euro') return rng.pick(['eiffel', 'bigben', 'pisa']);
        if (biome === 'desert') return 'pyramid';
        if (biome === 'sakura') return rng.pick(['pagoda', 'pagoda', 'tvTower']);
        if (biome === 'industrial') return 'oildepot';
        return rng.pick(['liberty', 'opera', 'stadium', 'tvTower']);
      }
      if (slots[1][0] === lx && slots[1][1] === ly && isDry(slots[1])) {
        return biome === 'industrial' ? 'oildepot' : 'bigpark';
      }
      return null;
    },

    // ---------- 标记脏块 & 保存/还原极轻量废墟记忆 ----------
    markDirty(key) {
      if (!key || !this.infinite) return;
      const ch = this.chunks.get(key);
      if (ch) ch.dirty = true;
    },
    markDirtyAt(x, y) {
      if (!this.infinite) return;
      const ch = this.chunks.get(chunkKey(Math.floor(x / CS), Math.floor(y / CS)));
      if (ch) ch.dirty = true;
    },
    saveDelta(ch) {
      if (!ch.dirty) return;
      const nb = ch.buildings.length;
      const b = new Uint8Array(nb);
      const bhp = [];
      for (let i = 0; i < nb; i++) {
        const bd = ch.buildings[i];
        if (bd.state === 'rubble' || bd.state === 'collapsing') b[i] = 2;
        else if (bd.damaged || bd.hp < bd.maxHp) {
          b[i] = bd.damaged ? 1 : 0;
          bhp.push(i, Math.max(1, Math.round(bd.hp)));
        }
      }
      const np = ch.props.length;
      const p = new Uint8Array(np);
      for (let i = 0; i < np; i++) {
        const pr = ch.props[i];
        if (pr.gone || pr.gushing > 0) p[i] = 2;
        else if (pr.burnt) p[i] = 1;
      }
      const nc = ch.parkedCars.length;
      const pc = new Uint8Array(nc);
      for (let i = 0; i < nc; i++) {
        const car = ch.parkedCars[i];
        if (!car || car.gone || !car.parked || car.state !== 'drive') pc[i] = 1;
      }
      const nk = ch.blocks.length;
      const clr = new Uint8Array(nk);
      for (let i = 0; i < nk; i++) if (ch.blocks[i].cleared) clr[i] = 1;
      this.deltas.set(ch.key, { b, bhp, p, pc, clr, dec: ch.decals.slice() });
    },
    applyDelta(ch, delta) {
      ch.dirty = true;
      this.stats.restored++;
      // 还原街区已夷平标记（防止回头重复计入已毁街区）
      for (let i = 0; i < ch.blocks.length && i < delta.clr.length; i++) {
        if (delta.clr[i]) ch.blocks[i].cleared = true;
      }
      // 还原楼房状态与瓦砾地面污渍
      for (let i = 0; i < ch.buildings.length && i < delta.b.length; i++) {
        const st = delta.b[i];
        const bd = ch.buildings[i];
        if (st === 2) {
          bd.state = 'rubble';
          bd.damaged = true;
          bd.hp = 0;
          bd.hgt = bd.tpl.rubble.count;
          if (bd.block && bd.block.bldAlive > 0) bd.block.bldAlive--;
          this._paintRubbleOnChunk(ch, bd);
        } else if (st === 1) {
          bd.damaged = true;
        }
      }
      for (let k = 0; k < delta.bhp.length; k += 2) {
        const bd = ch.buildings[delta.bhp[k]];
        if (bd && bd.state === 'ok') bd.hp = delta.bhp[k + 1];
      }
      // 还原道具状态
      for (let i = 0; i < ch.props.length && i < delta.p.length; i++) {
        const st = delta.p[i];
        const pr = ch.props[i];
        if (st === 2) pr.gone = true;
        else if (st === 1) { pr.burnt = true; pr.burning = 0; }
      }
      // 重放焦痕与弹坑贴花
      ch.decals = delta.dec.slice();
      for (let k = 0; k < delta.dec.length; k += 4) {
        const typ = delta.dec[k], lx = delta.dec[k + 1], ly = delta.dec[k + 2], r = delta.dec[k + 3];
        if (typ === 0) this._paintScorchCtx(ch.gctx, lx, ly, r, 0.34);
        else this._paintCraterCtx(ch.gctx, lx, ly, r, hashSeed(this.seed, lx, ly, k));
      }
    },

    // ---------- 卸载远距 Chunk（归还 Canvas 到对象池） ----------
    unloadChunk(ch) {
      this.saveDelta(ch);
      for (const blk of ch.blocks) blk._unloaded = true;
      // 清理仍停在车位上的该块静态车（已被撞飞/爆炸的留在 W.cars 自然播完）
      let removedCar = false;
      for (let i = 0; i < ch.parkedCars.length; i++) {
        const c = ch.parkedCars[i];
        if (c && !c.gone && c.parked && c.state === 'drive') {
          c.gone = true;
          c._unloaded = true;
          removedCar = true;
        }
      }
      if (removedCar) {
        let w = 0;
        for (let i = 0; i < this.cars.length; i++) {
          if (!this.cars[i]._unloaded) this.cars[w++] = this.cars[i];
        }
        this.cars.length = w;
      }
      this.releaseCanvas(ch.ground);
      ch.ground = null;
      ch.gctx = null;
      this.chunks.delete(ch.key);
      this.stats.unloaded++;
    },

    // ---------- 世界初始化 ----------
    gen(seed) {
      // 先释放旧块画布回到对象池
      for (const ch of this.chunks.values()) this.releaseCanvas(ch.ground);
      this.chunks.clear();
      this.deltas.clear();
      this.axisXCache.clear();
      this.axisYCache.clear();
      this.canalCache.clear();
      this.loadQueue.length = 0;
      this.stats = { created: this.canvasPool.length, reused: 0, unloaded: 0, restored: 0 };

      this.infinite = true;
      this.seed = seed >>> 0 || 1;
      const rng = new MG.RNG(this.seed);
      this.rng = rng;
      this.size = 1e9; // 仅作占位，无限模式下不做边界限制
      this.ground = null;
      this.buildings = []; this.props = []; this.blocks = [];
      this.cars = []; this.peds = []; this.slabs = [];
      this.fireZones = []; this.fissures = [];
      this.totalValue = 0; this.destroyedValue = 0;
      this.canalHoriz = rng.chance(0.75);
      this._noisePhase = rng.range(0, Math.PI * 2);
      this.streamFrame = 0;

      // 滑动原点动态网格（每帧围绕怪兽居中，覆盖 2048×2048，零 GC）
      this.dgrid = new Grid(32, 2048);

      // 多块静态查询门面（与 particles.js / entities.js / monster.js 100% 兼容）
      const self = this;
      this.grid = {
        query(x0, y0, x1, y1) {
          const out = [];
          const st = ++globalQueryStamp;
          const cx0 = Math.floor(x0 / CS), cx1 = Math.floor(x1 / CS);
          const cy0 = Math.floor(y0 / CS), cy1 = Math.floor(y1 / CS);
          for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
            const ch = self.chunks.get(chunkKey(cx, cy));
            if (ch) ch.grid.query(x0, y0, x1, y1, out, st);
          }
          return out;
        },
      };

      // 跨块统一路网图门面（与 entities.js Car AI 100% 兼容）
      this.roads = {
        nearestNode(x, y) {
          const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
          const ax = self.getAxisX(cx), axN = self.getAxisX(cx + 1);
          const ay = self.getAxisY(cy), ayN = self.getAxisY(cy + 1);
          const lx = x - cx * CS, ly = y - cy * CS;
          let bi = 0, bdx = Math.abs(lx - ax.xs[0]), wx = cx * CS + ax.xs[0];
          for (let i = 1; i < CN; i++) {
            const d = Math.abs(lx - ax.xs[i]);
            if (d < bdx) { bdx = d; bi = i; wx = cx * CS + ax.xs[i]; }
          }
          if (Math.abs(lx - (CS + axN.xs[0])) < bdx) { bi = CN; wx = (cx + 1) * CS + axN.xs[0]; }
          let bj = 0, bdy = Math.abs(ly - ay.ys[0]), wy = cy * CS + ay.ys[0];
          for (let j = 1; j < CN; j++) {
            const d = Math.abs(ly - ay.ys[j]);
            if (d < bdy) { bdy = d; bj = j; wy = cy * CS + ay.ys[j]; }
          }
          if (Math.abs(ly - (CS + ayN.ys[0])) < bdy) { bj = CN; wy = (cy + 1) * CS + ayN.ys[0]; }
          const gci = cx * CN + bi;
          const gcj = cy * CN + bj;
          return { ci: gci, cj: gcj, cx: wx, cy: wy, cid: gci * 1048576 + gcj };
        },
        openDirs(gci, gcj) {
          const out = [];
          const cx = Math.floor(gci / CN), i = mod(gci, CN);
          const cy = Math.floor(gcj / CN), j = mod(gcj, CN);
          const ch = self.chunks.get(chunkKey(cx, cy));
          const ax = self.getAxisX(cx), ay = self.getAxisY(cy);
          const rwx = ax.rw[i], rwy = ay.rw[j];
          const wx = cx * CS + ax.xs[i], wy = cy * CS + ay.ys[j];
          // 东 (+x)
          if (ch && ch.hOpen[j][i]) out.push({ vertical: false, dir: 1, rc: wy, rw: rwy });
          // 西 (-x)
          const cxW = i === 0 ? cx - 1 : cx, iW = i === 0 ? CN - 1 : i - 1;
          const chW = cxW === cx ? ch : self.chunks.get(chunkKey(cxW, cy));
          if (chW && chW.hOpen[j][iW]) out.push({ vertical: false, dir: -1, rc: wy, rw: rwy });
          // 南 (+y)
          if (ch && ch.vOpen[j][i]) out.push({ vertical: true, dir: 1, rc: wx, rw: rwx });
          // 北 (-y)
          const cyN = j === 0 ? cy - 1 : cy, jN = j === 0 ? CN - 1 : j - 1;
          const chN = cyN === cy ? ch : self.chunks.get(chunkKey(cx, cyN));
          if (chN && chN.vOpen[jN][i]) out.push({ vertical: true, dir: -1, rc: wx, rw: rwx });
          return out;
        },
      };

      // 首帧同步加载中心 3×3 Chunk（[-1..1]×[-1..1]，开局即刻满视野零闪烁）
      for (let cy = -1; cy <= 1; cy++) for (let cx = -1; cx <= 1; cx++) this.ensureChunk(cx, cy);

      // 怪兽出生在 (0, 0) 块中央喷泉广场略偏东南侧，直面双主干道十字路口与高楼天际线
      const originCh = this.chunks.get('0,0');
      const plaza = originCh.plazaBlock || originCh.blocks[0];
      this.plazaBlock = plaza;
      const mx = Math.round(plaza.cx + 16), my = Math.round(plaza.cy + 14);
      this.spawnX = mx; this.spawnY = my;
      this.monster = new MG.Monster(mx, my);
      this.dgrid.setOrigin(mx - 1024, my - 1024);

      // 行驶车辆与行人固定预算池
      for (let i = 0; i < CFG.cars; i++) this.spawnCar(rng, mx, my, 80, 620);
      for (let i = 0; i < 22; i++) this.spawnPed(rng, plaza);
      for (let i = 0; i < CFG.peds; i++) this.spawnPed(rng, null, mx, my, 40, 620);

      MG.Particles.clear();
      MG.Score.reset();
    },

    // ---------- 每帧流式调度（分帧预加载 + 滞回卸载 + 车人随身泡泡回收） ----------
    updateStreaming(Cam, m) {
      if (!this.infinite || !m) return;
      this.streamFrame++;
      const viewR = Math.hypot(Cam.W * 0.5, (Cam.H / CFG.squash) * 0.5) + 96;
      // 1) 当前屏幕严格可见范围内的块若缺失，立即补齐（防止快速缩放/传送露黑边）
      const vx0 = Math.floor((Cam.x - viewR) / CS), vx1 = Math.floor((Cam.x + viewR) / CS);
      const vy0 = Math.floor((Cam.y - viewR) / CS), vy1 = Math.floor((Cam.y + viewR) / CS);
      let loadedNow = 0;
      for (let cy = vy0; cy <= vy1; cy++) for (let cx = vx0; cx <= vx1; cx++) {
        if (!this.chunks.has(chunkKey(cx, cy))) {
          this.ensureChunk(cx, cy);
          loadedNow++;
        }
      }

      // 2) 视野外预加载缓冲圈：每帧最多生成 1 块，优先生成怪兽前进方向
      const preR = viewR + 280;
      if (loadedNow === 0) {
        const px0 = Math.floor((Cam.x - preR) / CS), px1 = Math.floor((Cam.x + preR) / CS);
        const py0 = Math.floor((Cam.y - preR) / CS), py1 = Math.floor((Cam.y + preR) / CS);
        const leadX = m.x + m.vx * 3.5, leadY = m.y + m.vy * 3.5;
        let bestCx = 0, bestCy = 0, bestD = Infinity;
        for (let cy = py0; cy <= py1; cy++) for (let cx = px0; cx <= px1; cx++) {
          if (this.chunks.has(chunkKey(cx, cy))) continue;
          const d = Math.hypot((cx + 0.5) * CS - leadX, (cy + 0.5) * CS - leadY);
          if (d < bestD) { bestD = d; bestCx = cx; bestCy = cy; }
        }
        if (bestD < Infinity) this.ensureChunk(bestCx, bestCy);
      }

      // 3) 远距滞回卸载（每 8 帧扫一次；若本帧触发大跨度加载则立即回收，防止画布池膨胀）
      if (loadedNow > 0 || (this.streamFrame & 7) === 0) {
        const dropR = preR + 420;
        const toDrop = [];
        for (const ch of this.chunks.values()) {
          const d = Math.max(Math.abs(ch.ox + CS * 0.5 - Cam.x), Math.abs(ch.oy + CS * 0.5 - Cam.y));
          if (d > dropR + CS * 0.5) toDrop.push(ch);
        }
        for (const ch of toDrop) this.unloadChunk(ch);
      }

      // 4) 行驶车流 & 行人“随身泡泡”回收（距离怪兽超 760px 自动迁回前方新街区，总数恒定！）
      if ((this.streamFrame & 3) === 0) {
        const maxR = Math.max(720, viewR + 220);
        const minSpawn = Math.max(320, viewR * 0.72);
        const maxSpawn = maxR - 40;
        const leadX = m.x + m.vx * 2.5, leadY = m.y + m.vy * 2.5;
        let activeMoving = 0;
        for (let i = 0; i < this.cars.length; i++) {
          const c = this.cars[i];
          if (c.gone || c.wasParked) continue;
          activeMoving++;
          if ((c.state === 'drive' || c.state === 'panic') && Math.hypot(c.x - m.x, c.y - m.y) > maxR) {
            this.relocateCar(c, this.rng, leadX, leadY, minSpawn, maxSpawn);
          }
        }
        if (activeMoving < CFG.cars) this.spawnCar(this.rng, leadX, leadY, minSpawn, maxSpawn);
        // 清理已消失的残骸条目防止 W.cars 随游玩时长变长
        if ((this.streamFrame & 63) === 0 && this.cars.length > CFG.cars + 160) {
          let w = 0;
          for (let i = 0; i < this.cars.length; i++) if (!this.cars[i].gone) this.cars[w++] = this.cars[i];
          this.cars.length = w;
        }
        // 行人回收
        let alivePeds = 0;
        for (let i = 0; i < this.peds.length; i++) {
          const p = this.peds[i];
          if (p.dead) continue;
          alivePeds++;
          if (p.block._unloaded || Math.hypot(p.x - m.x, p.y - m.y) > maxR) {
            this.relocatePed(p, this.rng, leadX, leadY, minSpawn * 0.85, maxSpawn);
          }
        }
        if ((this.streamFrame & 31) === 0 && alivePeds < CFG.peds * 0.85) {
          // 优先复用死亡槽位
          let added = 0;
          for (let i = 0; i < this.peds.length && added < 8; i++) {
            const p = this.peds[i];
            if (!p.dead) continue;
            if (this.relocatePed(p, this.rng, leadX, leadY, minSpawn * 0.85, maxSpawn)) { p.dead = false; p.panic = 0; p.alert = 0; p.onFire = 0; p.fireGen = 0; p.fallingPit = null; p.fallT = 0; added++; }
          }
          while (added < 8 && this.peds.length < CFG.peds + 32) {
            this.spawnPed(this.rng, null, leadX, leadY, minSpawn * 0.85, maxSpawn);
            added++;
          }
        }
      }
    },

    forEachVisibleChunk(minX, minY, maxX, maxY, fn) {
      const cx0 = Math.floor(minX / CS), cx1 = Math.floor(maxX / CS);
      const cy0 = Math.floor(minY / CS), cy1 = Math.floor(maxY / CS);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const ch = this.chunks.get(chunkKey(cx, cy));
        if (ch) fn(ch);
      }
    },
    nearBlocks(x, y) {
      if (!this.infinite) return this.blocks;
      const out = [];
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ch = this.chunks.get(chunkKey(cx + dx, cy + dy));
        if (ch) for (let i = 0; i < ch.blocks.length; i++) out.push(ch.blocks[i]);
      }
      return out;
    },
    countLoadedBuildings() {
      if (!this.infinite) return { ok: this.buildings.reduce((n, b) => n + (b.state === 'ok' ? 1 : 0), 0), total: this.buildings.length };
      let ok = 0, total = 0;
      for (const ch of this.chunks.values()) {
        total += ch.buildings.length;
        for (let i = 0; i < ch.buildings.length; i++) if (ch.buildings[i].state === 'ok') ok++;
      }
      return { ok, total };
    },

    // ---------- 单个 Chunk 生成 ----------
    ensureChunk(cx, cy) {
      const key = chunkKey(cx, cy);
      let ch = this.chunks.get(key);
      if (ch) return ch;

      const ox = cx * CS, oy = cy * CS;
      const rng = new MG.RNG(hashSeed(this.seed, cx, cy, 42));
      const ax = this.getAxisX(cx), axN = this.getAxisX(cx + 1);
      const ay = this.getAxisY(cy), ayN = this.getAxisY(cy + 1);
      const canalSpec = this.getCanalSpec(this.canalHoriz ? cy : cx);

      const hOpen = Array.from({ length: CN }, () => Array(CN).fill(true));
      const vOpen = Array.from({ length: CN }, () => Array(CN).fill(true));
      const grid = new Grid(32, CS);
      grid.setOrigin(ox, oy);

      const cv = this.acquireCanvas();
      const gctx = cv.getContext('2d');
      const delta = this.deltas.get(key) || null;

      const biome = this.getBiome(cx, cy);
      ch = {
        cx, cy, key, ox, oy, ax, ay, axN, ayN, canalSpec, biome,
        hOpen, vOpen, grid, ground: cv, gctx,
        blocks: [], buildings: [], props: [], parkedCars: [],
        bridges: [], ponds: [], medians: [], decals: [],
        dirty: false, plazaBlock: null,
      };
      this.chunks.set(key, ch);

      // 1) 合并大街区（绝不擦除外框道路 i=0 / j=0，保证相邻块无缝连通）
      const owner = Array.from({ length: CN }, () => Array(CN).fill(-1));
      const rectFree = (i0, j0, cw, chh) => {
        if (i0 < 0 || j0 < 0 || i0 + cw > CN || j0 + chh > CN) return false;
        for (let j = j0; j < j0 + chh; j++) for (let i = i0; i < i0 + cw; i++) if (owner[j][i] !== -1) return false;
        return true;
      };
      const makeBlock = (i0, j0, cw, chh, fixedType) => {
        const id = ch.blocks.length;
        for (let j = j0; j < j0 + chh; j++) for (let i = i0; i < i0 + cw; i++) owner[j][i] = id;
        for (let j = j0; j < j0 + chh; j++) for (let i = i0 + 1; i < i0 + cw; i++) vOpen[j][i] = false;
        for (let j = j0 + 1; j < j0 + chh; j++) for (let i = i0; i < i0 + cw; i++) hOpen[j][i] = false;
        const x = ox + ax.bx0[i0], y = oy + ay.by0[j0];
        const x1 = ox + ax.bx0[i0 + cw - 1] + ax.bw[i0 + cw - 1];
        const y1 = oy + ay.by0[j0 + chh - 1] + ay.bh[j0 + chh - 1];
        const b = {
          id, _ck: key, i: i0, j: j0, cw, ch: chh,
          x, y, w: x1 - x, h: y1 - y,
          cx: (x + x1) * 0.5, cy: (y + y1) * 0.5,
          type: fixedType || null,
          bldTotal: 0, bldAlive: 0, cleared: false, _unloaded: false,
          touchesCanal: canalSpec ? this.boxHitsCanal((x + x1) * 0.5, (y + y1) * 0.5, (x1 - x) * 0.5, (y1 - y) * 0.5, 4, canalSpec) : false,
          touchesAve: (i0 === 0 && ax.isAve) || (i0 + cw === CN && axN.isAve) || (j0 === 0 && ay.isAve) || (j0 + chh === CN && ayN.isAve),
        };
        ch.blocks.push(b);
        return b;
      };

      const placeSpecial = (shapes, type, avoidCanal, prefNear0) => {
        const cands = [];
        for (const [cw, chh] of shapes) {
          for (let j = 0; j <= CN - chh; j++) for (let i = 0; i <= CN - cw; i++) {
            if (!rectFree(i, j, cw, chh)) continue;
            const x = ox + ax.bx0[i], y = oy + ay.by0[j];
            const x1 = ox + ax.bx0[i + cw - 1] + ax.bw[i + cw - 1];
            const y1 = oy + ay.by0[j + chh - 1] + ay.bh[j + chh - 1];
            if (avoidCanal && canalSpec && this.boxHitsCanal((x + x1) * 0.5, (y + y1) * 0.5, (x1 - x) * 0.5, (y1 - y) * 0.5, 8, canalSpec)) continue;
            const d0 = Math.hypot(i, j);
            if (prefNear0 && (d0 < 0.9 || d0 > 3.2)) continue;
            cands.push({ i, j, cw, chh });
          }
        }
        if (!cands.length) return null;
        const p = rng.pick(cands);
        return makeBlock(p.i, p.j, p.cw, p.chh, type);
      };

      const role = this.macroRole(cx, cy, biome);
      if (role === 'spawn_tv') {
        ch.plazaBlock = makeBlock(0, 0, 1, 1, 'plaza');
        const tvB = placeSpecial([[2, 1], [1, 2]], 'landmark', true, true)
          || placeSpecial([[2, 1], [1, 2]], 'landmark', true, false);
        if (tvB) tvB.landmarkKind = 'tvTower';
      } else if (role === 'stadium' || role === 'pyramid') {
        const lm = placeSpecial([[2, 2]], 'landmark', true, false)
          || placeSpecial([[2, 1], [1, 2]], 'landmark', true, false);
        if (lm) lm.landmarkKind = role;
      } else if (role === 'opera') {
        const lm = placeSpecial([[2, 1], [1, 2]], 'landmark', true, false)
          || placeSpecial([[2, 2]], 'landmark', true, false);
        if (lm) lm.landmarkKind = 'opera';
      } else if (role === 'eiffel' || role === 'liberty' || role === 'bigben' || role === 'pisa' || role === 'pagoda' || role === 'tvTower') {
        const lm = placeSpecial([[2, 1], [1, 2]], 'landmark', true, false)
          || placeSpecial([[1, 1]], 'landmark', true, false);
        if (lm) lm.landmarkKind = role;
      } else if (role === 'oildepot') {
        placeSpecial([[2, 1], [1, 2]], 'oildepot', true, false)
          || placeSpecial([[1, 1]], 'oildepot', true, false);
      } else if (role === 'bigpark') {
        placeSpecial([[2, 1], [1, 2]], 'bigpark', true, false);
      }
      // 工业油库大区额外保底 1 个巨型高爆油罐场！
      if (biome === 'industrial' && !ch.blocks.some((b) => b.type === 'oildepot')) {
        placeSpecial([[2, 1], [1, 2]], 'oildepot', true, false)
          || placeSpecial([[1, 1]], 'oildepot', true, false);
      }

      // 随机合并 3~5 个 2×1 / 1×2 长条大街区
      const targetMerges = rng.int(3, 5);
      const order = [];
      for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) order.push([i, j]);
      shuffle(order, rng);
      let merged = 0;
      for (const [i, j] of order) {
        if (merged >= targetMerges) break;
        if (owner[j][i] !== -1) continue;
        const dirs = rng.chance(0.5) ? [[2, 1], [1, 2]] : [[1, 2], [2, 1]];
        for (const [cw, chh] of dirs) {
          if (!rectFree(i, j, cw, chh)) continue;
          // 运河正穿过的第 2 行/列减少顺河合并，保持桥梁密集
          if (canalSpec) {
            const onBand = canalSpec.horiz ? (j === 2 || j + chh - 1 === 2) : (i === 2 || i + cw - 1 === 2);
            if (onBand && ((canalSpec.horiz && cw === 2) || (!canalSpec.horiz && chh === 2)) && rng.chance(0.7)) continue;
          }
          makeBlock(i, j, cw, chh, null);
          merged++;
          break;
        }
      }
      for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
        if (owner[j][i] === -1) makeBlock(i, j, 1, 1, null);
      }

      // 2) 分区赋值（全员高密度热闹市中心 + 呼吸区）
      const un = ch.blocks.filter((b) => !b.type);
      if (role === 'spawn_tv' && ch.plazaBlock) {
        const pb = ch.plazaBlock;
        const nearDry = un.filter((b) => !b.touchesCanal && b.cw * b.ch === 1 && Math.hypot(b.cx - pb.cx, b.cy - pb.cy) < 280);
        shuffle(nearDry, rng);
        if (nearDry.length) nearDry.shift().type = 'parking';
        if (nearDry.length) nearDry.shift().type = 'gas';
        const hero = un.filter((b) => !b.type && !b.touchesCanal && b.touchesAve && Math.hypot(b.cx - pb.cx, b.cy - pb.cy) < 240);
        for (const hb of hero.slice(0, 2)) hb.type = 'cbd';
      }

      const drySingle = shuffle(un.filter((b) => !b.type && !b.touchesCanal && b.cw * b.ch === 1), rng);
      const dryAny = shuffle(un.filter((b) => !b.type && !b.touchesCanal), rng);
      const canalBlks = shuffle(un.filter((b) => !b.type && b.touchesCanal), rng);

      const assignCount = (pool, target, type, minGap) => {
        const got = ch.blocks.filter((b) => b.type === type);
        for (const b of pool) {
          if (got.length >= target) break;
          if (b.type) continue;
          if (got.some((g) => Math.hypot(g.cx - b.cx, g.cy - b.cy) < minGap)) continue;
          b.type = type; got.push(b);
        }
      };

      // 每块 1~2 个高爆加油站、1~2 个满车停车场、1~2 个袖珍公园（工业区大幅加密油库与加油站！）
      if (biome === 'industrial') assignCount(dryAny, 3, 'oildepot', 190);
      assignCount(drySingle, biome === 'industrial' ? 3 : (rng.chance(0.45) ? 2 : 1), 'gas', biome === 'industrial' ? 170 : 220);
      assignCount(dryAny, rng.chance(0.55) ? 2 : 1, 'parking', 220);
      assignCount([...canalBlks, ...drySingle], biome === 'sakura' ? 3 : canalSpec ? 2 : 1, 'park', 180);
      // 偶尔点缀一座街头小广场
      if (role !== 'spawn_tv' && rng.chance(0.18)) {
        const sq = drySingle.find((b) => !b.type);
        if (sq) sq.type = 'plaza';
      }

      for (const b of un) {
        if (b.type) continue;
        let dens = this.districtDensity(b.cx, b.cy);
        if (b.touchesAve) dens += 0.14;
        dens += rng.range(-0.16, 0.16);
        if (b.cw * b.ch >= 2 && rng.chance(0.55)) b.type = dens > 0.64 ? 'cbd' : 'commercial';
        else if (dens > 0.63) b.type = 'cbd';
        else if (dens > 0.42) b.type = 'commercial';
        else b.type = 'mixed';
      }

      // 3) 预计算跨河桥梁（包含 i=CN / j=CN 接缝边道路，保证桥栏与阴影跨块无裁切）
      if (canalSpec) this.computeChunkBridges(ch);

      // 4) 绘制该 Chunk 的 641×641 地面纹理
      this.paintChunkGround(ch, rng);

      // 5) 填充楼房、停车场静态车、人行道/绿化带/河岸道具
      for (const b of ch.blocks) this.fillBlock(ch, b, rng, delta);
      for (const b of ch.blocks) this.sidewalkProps(ch, b, rng);
      this.addMedianProps(ch, rng);
      if (canalSpec) this.addCanalBankProps(ch, rng);

      // 6) 若玩家曾破坏过此块，按极简 delta 精准还原废墟/受损/烧焦树/焦痕弹坑
      if (delta) this.applyDelta(ch, delta);

      return ch;
    },

    // ---------- 跨河桥梁计算（含相邻接缝道路投影） ----------
    computeChunkBridges(ch) {
      const c = ch.canalSpec;
      const { ox, oy, ax, ay, axN, ayN } = ch;
      const span = c.halfW + c.bankW + 7;
      // 纵向道路（0..CN，其中 CN 是右邻块的左边界主路，必连通）
      for (let i = 0; i <= CN; i++) {
        const rw = i === CN ? axN.rw[0] : ax.rw[i];
        const wcx = ox + (i === CN ? CS + axN.xs[0] : ax.xs[i]);
        const hw = rw * 0.5;
        for (let j = 0; j < CN; j++) {
          if (i < CN && !ch.vOpen[j][i]) continue;
          const segY0 = oy + ay.ry0[j];
          const segY1 = oy + (j === CN - 1 ? CS + ayN.rw[0] : ay.ry0[j + 1] + ay.rw[j + 1]);
          if (c.horiz) {
            const wcy = this.canalAtSpec(c, wcx);
            if (wcy >= segY0 - span && wcy <= segY1 + span) {
              const sl = Math.abs(this.canalSlopeSpec(c, wcx));
              const pad = Math.ceil(span + hw * sl + 3);
              ch.bridges.push({ vertical: true, ave: rw >= 40, cx: wcx, cy: wcy, rw, x0: wcx - hw - 1, x1: wcx + hw + 1, y0: wcy - pad, y1: wcy + pad });
            }
          } else {
            let hit = false, hy0 = segY1, hy1 = segY0;
            for (let ty = segY0; ty <= segY1; ty += 8) {
              if (Math.abs(wcx - this.canalAtSpec(c, ty)) < hw + c.halfW + c.bankW + 2) {
                hit = true; hy0 = Math.min(hy0, ty - 10); hy1 = Math.max(hy1, ty + 10);
              }
            }
            if (hit) {
              ch.bridges.push({ vertical: true, ave: rw >= 40, cx: wcx, cy: (hy0 + hy1) * 0.5, rw, x0: wcx - hw - 1, x1: wcx + hw + 1, y0: hy0, y1: hy1 });
            }
          }
        }
      }
      // 横向道路（0..CN）
      for (let j = 0; j <= CN; j++) {
        const rw = j === CN ? ayN.rw[0] : ay.rw[j];
        const wcy = oy + (j === CN ? CS + ayN.ys[0] : ay.ys[j]);
        const hw = rw * 0.5;
        for (let i = 0; i < CN; i++) {
          if (j < CN && !ch.hOpen[j][i]) continue;
          const segX0 = ox + ax.rx0[i];
          const segX1 = ox + (i === CN - 1 ? CS + axN.rw[0] : ax.rx0[i + 1] + ax.rw[i + 1]);
          if (!c.horiz) {
            const wcx = this.canalAtSpec(c, wcy);
            if (wcx >= segX0 - span && wcx <= segX1 + span) {
              const sl = Math.abs(this.canalSlopeSpec(c, wcy));
              const pad = Math.ceil(span + hw * sl + 3);
              ch.bridges.push({ vertical: false, ave: rw >= 40, cx: wcx, cy: wcy, rw, x0: wcx - pad, x1: wcx + pad, y0: wcy - hw - 1, y1: wcy + hw + 1 });
            }
          } else {
            let hit = false, hx0 = segX1, hx1 = segX0;
            for (let tx = segX0; tx <= segX1; tx += 8) {
              if (Math.abs(wcy - this.canalAtSpec(c, tx)) < hw + c.halfW + c.bankW + 2) {
                hit = true; hx0 = Math.min(hx0, tx - 10); hx1 = Math.max(hx1, tx + 10);
              }
            }
            if (hit) {
              ch.bridges.push({ vertical: false, ave: rw >= 40, cx: (hx0 + hx1) * 0.5, cy: wcy, rw, x0: hx0, x1: hx1, y0: wcy - hw - 1, y1: wcy + hw + 1 });
            }
          }
        }
      }
    },

    // ---------- 面向最近街道的 90° 朝向 ----------
    faceRoadRot(b, x, y) {
      const dS = (b.y + b.h) - y, dN = y - b.y, dW = x - b.x, dE = (b.x + b.w) - x;
      const m = Math.min(dS, dN, dW, dE);
      if (m === dS) return 0;
      if (m === dW) return 1;
      if (m === dN) return 2;
      return 3;
    },

    canPlaceBuilding(ch, x, y, rw, rd, pad) {
      const hx = rw * 0.5, hy = rd * 0.5, p = pad ?? 3;
      if (ch.canalSpec && this.boxHitsCanal(x, y, hx, hy, 5, ch.canalSpec)) return false;
      const near = ch.grid.query(x - hx - p, y - hy - p, x + hx + p, y + hy + p);
      for (const o of near) {
        if (o.box && Math.abs(x - o.x) < hx + o.hx + p && Math.abs(y - o.y) < hy + o.hy + p) return false;
      }
      return true;
    },

    tryPlaceInSlot(ch, tpl, sx, sy, sw, sh, b, rng, prefRot, jitter) {
      const baseRot = prefRot !== undefined ? prefRot : this.faceRoadRot(b, sx + sw * 0.5, sy + sh * 0.5);
      const rots = [baseRot, (baseRot + 2) & 3, (baseRot + 1) & 3, (baseRot + 3) & 3];
      for (const r of rots) {
        const rw = (r & 1) ? tpl.d : tpl.w;
        const rd = (r & 1) ? tpl.w : tpl.d;
        if (rw > sw - 1 || rd > sh - 1) continue;
        const jx = jitter ? Math.max(0, (sw - rw) * 0.5 - 1) : 0;
        const jy = jitter ? Math.max(0, (sh - rd) * 0.5 - 1) : 0;
        const px = Math.round(sx + sw * 0.5 + (jx > 0 ? rng.range(-jx, jx) : 0));
        const py = Math.round(sy + sh * 0.5 + (jy > 0 ? rng.range(-jy, jy) : 0));
        if (this.canPlaceBuilding(ch, px, py, rw, rd, 3)) {
          return this.addBuildingTo(ch, b, tpl, px, py, r);
        }
      }
      return null;
    },

    splitLots(x, y, w, h, rng, minS, maxS, out) {
      const canX = w >= minS * 2 + 4, canY = h >= minS * 2 + 4;
      if ((!canX && !canY) || (w <= maxS && h <= maxS && rng.chance(0.55))) {
        out.push({ x, y, w, h });
        return;
      }
      const splitX = canX && (!canY || (w > h * 1.18 ? rng.chance(0.85) : h > w * 1.18 ? rng.chance(0.15) : rng.chance(0.5)));
      const gap = 4;
      if (splitX) {
        const cut = Math.round(rng.range(minS, w - minS - gap) / 2) * 2;
        this.splitLots(x, y, cut, h, rng, minS, maxS, out);
        this.splitLots(x + cut + gap, y, w - cut - gap, h, rng, minS, maxS, out);
      } else {
        const cut = Math.round(rng.range(minS, h - minS - gap) / 2) * 2;
        this.splitLots(x, y, w, cut, rng, minS, maxS, out);
        this.splitLots(x, y + cut + gap, w, h - cut - gap, rng, minS, maxS, out);
      }
    },

    addParkedCar(ch, x, y, heading, rng, delta) {
      if (ch.canalSpec && this.canalDistSpec(ch.canalSpec, x, y) < ch.canalSpec.halfW) return null;
      const tpl = rng.pick(MG.Assets.cars.slice(0, 11)); // 保持 RNG 消费确定性
      const idx = ch.parkedCars.length;
      if (delta && delta.pc && delta.pc[idx] === 1) {
        ch.parkedCars.push(null);
        return null;
      }
      const c = new MG.Car(tpl, false, y, x, 1, 0, true);
      c.x = x; c.y = y;
      c.heading = heading;
      c.turn = heading - Math.PI / 2;
      c._ck = ch.key;
      ch.parkedCars.push(c);
      this.cars.push(c);
      return c;
    },

    fillParkingRect(ch, x, y, w, h, rng, fillRate, delta) {
      const g = ch.gctx, lx = x - ch.ox, ly = y - ch.oy;
      const horizStalls = w >= h;
      g.fillStyle = '#484e63';
      g.fillRect(lx, ly, w, h);
      g.strokeStyle = 'rgba(244,241,232,0.55)';
      g.lineWidth = 1;
      g.strokeRect(lx + 1.5, ly + 1.5, w - 3, h - 3);
      g.fillStyle = 'rgba(255,211,77,0.45)';
      g.fillRect(lx + 1, ly + 1, w - 2, 1);
      g.fillRect(lx + 1, ly + h - 2, w - 2, 1);

      const rate = fillRate ?? 0.72;
      if (horizStalls) {
        const rows = h >= 62 ? [y + 11, y + h - 11] : [y + h * 0.5];
        const step = 13, n = Math.max(1, Math.floor((w - 10) / step));
        const oxS = x + (w - n * step) * 0.5;
        g.fillStyle = 'rgba(244,241,232,0.72)';
        for (let r = 0; r < rows.length; r++) {
          const ry = rows[r];
          for (let k = 0; k <= n; k++) g.fillRect(Math.round(oxS + k * step - ch.ox), Math.round(ry - 8 - ch.oy), 1, 16);
          for (let k = 0; k < n; k++) {
            if (!rng.chance(rate)) continue;
            const cx = Math.round(oxS + k * step + step * 0.5);
            const hd = (r === 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng.chance(0.18) ? Math.PI : 0);
            this.addParkedCar(ch, cx, Math.round(ry), hd, rng, delta);
          }
        }
        if (rows.length === 2) {
          g.fillStyle = 'rgba(255,211,77,0.5)';
          for (let tx = lx + 6; tx < lx + w - 8; tx += 10) g.fillRect(tx, Math.round(ly + h * 0.5), 5, 1);
        }
      } else {
        const cols = w >= 62 ? [x + 11, x + w - 11] : [x + w * 0.5];
        const step = 13, n = Math.max(1, Math.floor((h - 10) / step));
        const oyS = y + (h - n * step) * 0.5;
        g.fillStyle = 'rgba(244,241,232,0.72)';
        for (let c = 0; c < cols.length; c++) {
          const rx = cols[c];
          for (let k = 0; k <= n; k++) g.fillRect(Math.round(rx - 8 - ch.ox), Math.round(oyS + k * step - ch.oy), 16, 1);
          for (let k = 0; k < n; k++) {
            if (!rng.chance(rate)) continue;
            const cy = Math.round(oyS + k * step + step * 0.5);
            const hd = (c === 0 ? 0 : Math.PI) + (rng.chance(0.18) ? Math.PI : 0);
            this.addParkedCar(ch, Math.round(rx), cy, hd, rng, delta);
          }
        }
      }
    },

    // ---------- 街区填充 ----------
    fillBlock(ch, b, rng, delta) {
      const sw = CFG.sidewalk;
      const ix = b.x + sw, iy = b.y + sw, iw = b.w - sw * 2, ih = b.h - sw * 2;
      const A = MG.Assets.buildings;
      const inPond = (x, y) => ch.ponds.some((p) => ((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2 <= 1.05);
      const safeTree = (x, y) => {
        if ((ch.canalSpec && this.boxHitsCanal(x, y, 4, 4, 2, ch.canalSpec)) || inPond(x, y)) return;
        const near = ch.grid.query(x - 7, y - 7, x + 7, y + 7);
        for (const o of near) {
          if (o.box && Math.abs(x - o.x) < o.hx + 4 && Math.abs(y - o.y) < o.hy + 4) return;
          if (!o.box && Math.hypot(x - o.x, y - o.y) < 10) return;
        }
        this.addTreeTo(ch, x, y, rng);
      };

      if (b.type === 'plaza') {
        const fx = Math.round(b.cx - 12), fy = Math.round(b.cy - 12);
        this.addPropTo(ch, 'fountain', fx, fy);
        for (const [tx, ty] of [[ix + 9, iy + 9], [ix + iw - 9, iy + 9], [ix + 9, iy + ih - 9], [ix + iw - 9, iy + ih - 9]]) safeTree(tx, ty);
        return;
      }

      if (b.type === 'landmark') {
        const lKind = b.landmarkKind || 'tvTower';
        const tpl = A.landmark.find((t) => t.kind === lKind) || A.landmark[0];
        if (lKind === 'stadium' || lKind === 'pyramid') {
          const sx = Math.round(b.cx), sy = Math.round(b.cy - (ih > 155 ? 18 : 0));
          const rot = lKind === 'pyramid' ? 0 : (iw >= ih ? 0 : 1);
          this.addBuildingTo(ch, b, tpl, sx, sy, rot);
          if (ih >= 155 && lKind === 'stadium') {
            this.fillParkingRect(ch, ix + 14, iy + ih - 50, iw - 28, 44, rng, 0.78, delta);
            this.addPropTo(ch, 'fountain', ix + 24, iy + 24);
            this.addPropTo(ch, 'fountain', ix + iw - 24, iy + 24);
          } else if (lKind === 'pyramid') {
            // 金字塔四角绿洲棕榈树与喷泉
            this.addPropTo(ch, 'fountain', ix + 22, iy + ih - 22);
            this.addPropTo(ch, 'fountain', ix + iw - 22, iy + ih - 22);
          }
          for (let k = 0; k < 14; k++) safeTree(rng.range(ix + 8, ix + iw - 8), rng.range(iy + 8, iy + ih - (ih >= 155 && lKind === 'stadium' ? 58 : 8)));
        } else if (lKind === 'opera') {
          const rot = iw >= ih ? 0 : 1;
          this.addBuildingTo(ch, b, tpl, Math.round(b.cx), Math.round(b.cy), rot);
          if (iw >= ih && iw > 140) {
            this.addPropTo(ch, 'fountain', ix + 18, Math.round(b.cy));
            this.addPropTo(ch, 'fountain', ix + iw - 18, Math.round(b.cy));
          }
          for (let k = 0; k < 10; k++) safeTree(rng.range(ix + 7, ix + iw - 7), rng.range(iy + 7, iy + ih - 7));
        } else {
          // 塔形世界地标：tvTower / eiffel / liberty / bigben / pisa / pagoda
          const horiz = iw >= ih;
          const bigBlock = Math.max(iw, ih) > 138;
          const tx = Math.round(bigBlock && horiz ? ix + iw * 0.36 : b.cx);
          const ty = Math.round(bigBlock && !horiz ? iy + ih * 0.36 : b.cy);
          this.addBuildingTo(ch, b, tpl, tx, ty, 0);
          const shops = A.small.filter((t) => t.kind === 'shop');
          if (bigBlock && horiz) {
            this.addPropTo(ch, 'fountain', Math.round(ix + iw * 0.72), Math.round(b.cy));
            this.tryPlaceInSlot(ch, rng.pick(shops), ix + iw - 30, iy + 2, 28, 28, b, rng, undefined, false);
            this.tryPlaceInSlot(ch, rng.pick(shops), ix + iw - 30, iy + ih - 30, 28, 28, b, rng, undefined, false);
          } else if (bigBlock && !horiz) {
            this.addPropTo(ch, 'fountain', Math.round(b.cx), Math.round(iy + ih * 0.72));
            this.tryPlaceInSlot(ch, rng.pick(shops), ix + 2, iy + ih - 30, 28, 28, b, rng, undefined, false);
            this.tryPlaceInSlot(ch, rng.pick(shops), ix + iw - 30, iy + ih - 30, 28, 28, b, rng, undefined, false);
          }
          for (let k = 0; k < 12; k++) safeTree(rng.range(ix + 7, ix + iw - 7), rng.range(iy + 7, iy + ih - 7));
        }
        return;
      }

      if (b.type === 'oildepot') {
        // 工业油库区：密集排列 2~6 座巨型高爆储油罐 + 旁停待装汽车，一拳引爆整片冲天连环！
        const stepX = 38, stepY = 38;
        const cols = Math.max(1, Math.floor((iw - 4) / stepX));
        const rows = Math.max(1, Math.floor((ih - 4) / stepY));
        const sx0 = ix + (iw - cols * stepX) * 0.5 + stepX * 0.5;
        const sy0 = iy + (ih - rows * stepY) * 0.5 + stepY * 0.5;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const px = Math.round(sx0 + c * stepX), py = Math.round(sy0 + r * stepY);
          const ot = rng.pick(A.oil);
          if (this.canPlaceBuilding(ch, px, py, ot.w, ot.d, 2)) this.addBuildingTo(ch, b, ot, px, py, 0);
        }
        for (let k = 0; k < 3; k++) {
          const cxP = Math.round(rng.range(ix + 10, ix + iw - 10)), cyP = Math.round(rng.range(iy + 10, iy + ih - 10));
          if (ch.grid.query(cxP - 6, cyP - 6, cxP + 6, cyP + 6).every((o) => !o.box || Math.abs(cxP - o.x) > o.hx + 5 || Math.abs(cyP - o.y) > o.hy + 5)) {
            this.addParkedCar(ch, cxP, cyP, rng.chance(0.5) ? 0 : Math.PI * 0.5, rng, delta);
          }
        }
        return;
      }

      if (b.type === 'park' || b.type === 'bigpark') {
        const fx = Math.round(b.cx - (b.type === 'bigpark' && iw > ih ? iw * 0.22 : 0));
        const fy = Math.round(b.cy - (b.type === 'bigpark' && ih >= iw ? ih * 0.22 : 0));
        if (!(ch.canalSpec && this.boxHitsCanal(fx, fy, 12, 12, 2, ch.canalSpec)) && !inPond(fx, fy)) {
          this.addPropTo(ch, 'fountain', fx, fy);
        }
        const treeCount = Math.round((iw * ih) / 420);
        for (let k = 0; k < treeCount; k++) {
          const x = rng.range(ix + 6, ix + iw - 6), y = rng.range(iy + 6, iy + ih - 6);
          if (Math.hypot(x - fx, y - fy) < 17) continue;
          safeTree(x, y);
        }
        return;
      }

      if (b.type === 'parking') {
        if (b.cw * b.ch >= 2 && iw > ih) {
          const pw = Math.round(iw * 0.64);
          this.fillParkingRect(ch, ix + 2, iy + 2, pw - 4, ih - 4, rng, 0.78, delta);
          this.fillLotArea(ch, ix + pw + 3, iy, iw - pw - 3, ih, b, rng, 'commercial');
        } else if (b.cw * b.ch >= 2) {
          const ph = Math.round(ih * 0.64);
          this.fillParkingRect(ch, ix + 2, iy + 2, iw - 4, ph - 4, rng, 0.78, delta);
          this.fillLotArea(ch, ix, iy + ph + 3, iw, ih - ph - 3, b, rng, 'commercial');
        } else {
          this.fillParkingRect(ch, ix + 2, iy + 2, iw - 4, ih - 4, rng, 0.76, delta);
        }
        safeTree(ix + 5, iy + 5);
        safeTree(ix + iw - 5, iy + ih - 5);
        return;
      }

      if (b.type === 'gas') {
        const gasTpl = rng.pick(A.gas);
        const corner = rng.int(0, 3);
        const gx = corner & 1 ? ix + iw - 24 : ix + 24;
        const gy = corner & 2 ? iy + ih - 20 : iy + 20;
        const placed = this.tryPlaceInSlot(ch, gasTpl, gx - 21, gy - 19, 42, 38, b, rng, undefined, false)
          || this.tryPlaceInSlot(ch, gasTpl, ix + 2, iy + 2, iw - 4, ih - 4, b, rng, undefined, false);
        if (placed) {
          const offs = [
            [placed.x - placed.hx - 8, placed.y, Math.PI * 0.5],
            [placed.x + placed.hx + 8, placed.y, -Math.PI * 0.5],
            [placed.x, placed.y - placed.hy - 8, 0],
            [placed.x, placed.y + placed.hy + 8, Math.PI],
          ];
          shuffle(offs, rng);
          let cnt = 0;
          for (const [cx, cy, hd] of offs) {
            if (cnt >= 3) break;
            if (cx < ix + 6 || cx > ix + iw - 6 || cy < iy + 6 || cy > iy + ih - 6) continue;
            this.addParkedCar(ch, Math.round(cx), Math.round(cy), hd, rng, delta);
            cnt++;
          }
        }
        const subPool = [...A.small.slice(4), ...A.medium.slice(0, 4)];
        const lots = [];
        this.splitLots(ix, iy, iw, ih, rng, 28, 44, lots);
        for (const l of lots) {
          if (rng.chance(0.25)) continue;
          this.tryPlaceInSlot(ch, rng.pick(subPool), l.x, l.y, l.w, l.h, b, rng, undefined, true);
        }
        safeTree(ix + iw - 7, iy + 7);
        return;
      }

      this.fillLotArea(ch, ix, iy, iw, ih, b, rng, b.type);
    },

    fillLotArea(ch, ix, iy, iw, ih, b, rng, zone) {
      const A = MG.Assets.buildings;
      const lots = [];
      if (zone === 'cbd') {
        if (iw >= 70 && ih >= 70 && b.cw * b.ch === 1 && !b.touchesCanal && rng.chance(0.42)) {
          const hero = rng.pick(A.large);
          if (this.tryPlaceInSlot(ch, hero, ix, iy, iw, ih, b, rng, undefined, true)) {
            const shops = A.small.filter((t) => t.kind === 'shop');
            for (const [cx, cy] of [[ix, iy], [ix + iw - 24, iy], [ix, iy + ih - 24], [ix + iw - 24, iy + ih - 24]]) {
              if (rng.chance(0.45)) this.tryPlaceInSlot(ch, rng.pick(shops), cx, cy, 24, 24, b, rng, undefined, false);
              else if (rng.chance(0.5) && !(ch.canalSpec && this.boxHitsCanal(cx + 8, cy + 8, 4, 4, 2, ch.canalSpec))) this.addTreeTo(ch, cx + 8, cy + 8, rng);
            }
            return;
          }
        }
        this.splitLots(ix, iy, iw, ih, rng, 34, 66, lots);
      } else if (zone === 'commercial') {
        if (Math.max(iw, ih) >= 58 && Math.min(iw, ih) >= 38 && rng.chance(0.55)) {
          const mall = rng.pick(A.mall);
          const putFirst = iw >= ih
            ? this.tryPlaceInSlot(ch, mall, ix, iy, Math.min(iw, 64), ih, b, rng, undefined, true)
            : this.tryPlaceInSlot(ch, mall, ix, iy, iw, Math.min(ih, 64), b, rng, undefined, true);
          if (putFirst) {
            if (iw >= ih && iw - 68 >= 26) this.splitLots(ix + 68, iy, iw - 68, ih, rng, 26, 48, lots);
            else if (ih > iw && ih - 68 >= 26) this.splitLots(ix, iy + 68, iw, ih - 68, rng, 26, 48, lots);
          } else this.splitLots(ix, iy, iw, ih, rng, 28, 52, lots);
        } else this.splitLots(ix, iy, iw, ih, rng, 28, 52, lots);
      } else {
        this.splitLots(ix, iy, iw, ih, rng, 24, 42, lots);
      }

      const lBuilds = A.medium.filter((t) => t.kind === 'lBuilding');
      const cyls = [...A.medium, ...A.large].filter((t) => t.kind === 'cylTower');
      const poolFor = (lw, lh) => {
        const mx = Math.max(lw, lh), mn = Math.min(lw, lh);
        if (zone === 'cbd') {
          if (mx >= 58 && mn >= 36 && rng.chance(0.74)) return A.large;
          if (mx >= 44 && mn >= 42 && rng.chance(0.45)) return [...lBuilds, ...cyls];
          if (mx >= 36 && mn >= 34 && rng.chance(0.84)) return [...A.medium, ...cyls];
          return [...A.small.slice(4), ...A.medium];
        }
        if (zone === 'commercial') {
          if (mx >= 52 && mn >= 36 && rng.chance(0.45)) return [...A.mall, ...A.large.slice(4)];
          if (mx >= 43 && mn >= 41 && rng.chance(0.48)) return lBuilds;
          if (mx >= 34 && mn >= 32 && rng.chance(0.74)) return A.medium;
          return A.small.slice(4);
        }
        if (mx >= 43 && mn >= 41 && rng.chance(0.32)) return [...lBuilds, ...cyls];
        if (mx >= 36 && mn >= 34 && rng.chance(0.48)) return A.medium;
        return A.small;
      };

      let lastTpl = null;
      const pickDistinct = (arr) => {
        const diff = arr.length > 1 && lastTpl ? arr.filter((t) => t !== lastTpl) : arr;
        return rng.pick(diff.length ? diff : arr);
      };

      for (const l of lots) {
        if (ch.canalSpec && this.boxHitsCanal(l.x + l.w * 0.5, l.y + l.h * 0.5, l.w * 0.35, l.h * 0.35, 1, ch.canalSpec)) {
          const smallShops = A.small.filter((t) => t.kind === 'shop' || t.kind === 'house');
          for (const [oxF, oyF] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
            const px = l.x + l.w * oxF, py = l.y + l.h * oyF;
            if (this.boxHitsCanal(px, py, 10, 10, 4, ch.canalSpec)) continue;
            const st = rng.pick(smallShops);
            if (rng.chance(0.55) && this.canPlaceBuilding(ch, Math.round(px), Math.round(py), st.w, st.d, 3)) {
              this.addBuildingTo(ch, b, st, Math.round(px), Math.round(py), this.faceRoadRot(b, px, py));
            } else if (!this.boxHitsCanal(px, py, 4, 4, 2, ch.canalSpec)) {
              const near = ch.grid.query(px - 7, py - 7, px + 7, py + 7);
              if (!near.some((o) => o.box ? (Math.abs(px - o.x) < o.hx + 3 && Math.abs(py - o.y) < o.hy + 3) : Math.hypot(px - o.x, py - o.y) < 10)) {
                this.addTreeTo(ch, px, py, rng);
              }
            }
          }
          continue;
        }
        if (rng.chance(zone === 'cbd' ? 0.08 : 0.12)) {
          this.addTreeTo(ch, l.x + l.w * 0.5, l.y + l.h * 0.5, rng);
          continue;
        }
        const cand = poolFor(l.w, l.h);
        const fit = cand.filter((t) => (t.w <= l.w - 1 && t.d <= l.h - 1) || (t.d <= l.w - 1 && t.w <= l.h - 1));
        let placed = null;
        if (fit.length) {
          const chosen = pickDistinct(fit);
          placed = this.tryPlaceInSlot(ch, chosen, l.x, l.y, l.w, l.h, b, rng, undefined, true);
          if (placed) lastTpl = chosen;
        }
        if (!placed) {
          const smallFit = A.small.filter((t) => (t.w <= l.w - 1 && t.d <= l.h - 1) || (t.d <= l.w - 1 && t.w <= l.h - 1));
          if (smallFit.length) {
            const chosen = pickDistinct(smallFit);
            placed = this.tryPlaceInSlot(ch, chosen, l.x, l.y, l.w, l.h, b, rng, undefined, true);
            if (placed) lastTpl = chosen;
          }
        }
        if (!placed && !(ch.canalSpec && this.boxHitsCanal(l.x + l.w * 0.5, l.y + l.h * 0.5, 4, 4, 2, ch.canalSpec))) {
          this.addTreeTo(ch, l.x + l.w * 0.5, l.y + l.h * 0.5, rng);
        }
      }
    },

    addBuildingTo(ch, block, tpl, x, y, rot) {
      const bd = new MG.Building(tpl, x, y, rot || 0);
      bd._ck = ch.key;
      bd.block = block;
      if (block) { block.bldTotal++; block.bldAlive++; }
      ch.buildings.push(bd);
      ch.grid.insert(bd, x - bd.hx, y - bd.hy, x + bd.hx, y + bd.hy);
      const g = ch.gctx;
      g.fillStyle = tpl.landmark ? '#9995a8' : '#8b8799';
      g.fillRect(Math.round(x - bd.hx - 1 - ch.ox), Math.round(y - bd.hy - 1 - ch.oy), Math.round(bd.hx * 2 + 2), Math.round(bd.hy * 2 + 2));
      return bd;
    },
    addPropTo(ch, kind, x, y, extra) {
      const p = new MG.Prop(kind, x, y, extra);
      p._ck = ch.key;
      ch.props.push(p);
      ch.grid.insert(p, x - p.rad, y - p.rad, x + p.rad, y + p.rad);
      return p;
    },
    addTreeTo(ch, x, y, rng) {
      let v;
      if (ch.biome === 'sakura') v = rng.chance(0.82) ? rng.pick([4, 5]) : rng.int(0, 2);
      else if (ch.biome === 'desert') v = rng.chance(0.85) ? 6 : 2;
      else if (ch.biome === 'euro') v = rng.chance(0.45) ? 3 : rng.int(0, 2);
      else v = rng.int(0, 3);
      return this.addPropTo(ch, 'tree', Math.round(x), Math.round(y), v);
    },

    sidewalkProps(ch, b, rng) {
      const x0 = b.x + 3, y0 = b.y + 3, x1 = b.x + b.w - 3, y1 = b.y + b.h - 3;
      const ok = (x, y) => !(ch.canalSpec && this.boxHitsCanal(x, y, 2, 2, 1, ch.canalSpec));
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) if (ok(x, y)) this.addPropTo(ch, 'lamp', x, y);
      if (b.w > 150) {
        if (ok(b.cx, y0)) this.addPropTo(ch, 'lamp', Math.round(b.cx), y0);
        if (ok(b.cx, y1)) this.addPropTo(ch, 'lamp', Math.round(b.cx), y1);
      }
      if (b.h > 150) {
        if (ok(x0, b.cy)) this.addPropTo(ch, 'lamp', x0, Math.round(b.cy));
        if (ok(x1, b.cy)) this.addPropTo(ch, 'lamp', x1, Math.round(b.cy));
      }
      const treeP = (b.type === 'park' || b.type === 'bigpark' || b.type === 'plaza') ? 0.48 : b.type === 'mixed' ? 0.36 : 0.22;
      for (let t = 22; t < b.w - 20; t += 24) {
        if (rng.chance(treeP) && ok(x0 + t, y0)) this.addTreeTo(ch, x0 + t, y0, rng);
        if (rng.chance(treeP) && ok(x0 + t, y1)) this.addTreeTo(ch, x0 + t, y1, rng);
      }
      for (let t = 22; t < b.h - 20; t += 24) {
        if (rng.chance(treeP * 0.75) && ok(x0, y0 + t)) this.addTreeTo(ch, x0, y0 + t, rng);
        if (rng.chance(treeP * 0.75) && ok(x1, y0 + t)) this.addTreeTo(ch, x1, y0 + t, rng);
      }
      if (rng.chance(0.55)) {
        const hx = Math.round(x0 + rng.range(12, Math.max(14, b.w - 18)));
        const hy = rng.chance(0.5) ? y0 : y1;
        if (ok(hx, hy)) this.addPropTo(ch, 'hydrant', hx, hy);
      }
    },

    addMedianProps(ch, rng) {
      for (const m of ch.medians) {
        if (m.vertical) {
          if (m.y1 - m.y0 < 28) continue;
          for (let y = m.y0 + 12; y <= m.y1 - 12; y += 26) {
            if (ch.canalSpec && this.boxHitsCanal(m.cx, y, 4, 4, 4, ch.canalSpec)) continue;
            if (rng.chance(0.62)) this.addTreeTo(ch, m.cx, y, rng);
            else this.addPropTo(ch, 'lamp', m.cx, y);
          }
        } else {
          if (m.x1 - m.x0 < 28) continue;
          for (let x = m.x0 + 12; x <= m.x1 - 12; x += 26) {
            if (ch.canalSpec && this.boxHitsCanal(x, m.cy, 4, 4, 4, ch.canalSpec)) continue;
            if (rng.chance(0.62)) this.addTreeTo(ch, x, m.cy, rng);
            else this.addPropTo(ch, 'lamp', x, m.cy);
          }
        }
      }
    },

    addCanalBankProps(ch, rng) {
      const c = ch.canalSpec;
      const off = c.halfW + c.bankW + 4;
      const { ox, oy, ax, ay } = ch;
      for (let lt = 22; lt < CS - 14; lt += 34) {
        const wt = (c.horiz ? ox : oy) + lt;
        const center = this.canalAtSpec(c, wt);
        for (const side of [-1, 1]) {
          const x = Math.round(c.horiz ? wt : center + side * off);
          const y = Math.round(c.horiz ? center + side * off : wt);
          const lx = x - ox, ly = y - oy;
          if (lx < 4 || lx > CS - 4 || ly < 4 || ly > CS - 4) continue;
          let onRoad = false;
          for (let i = 0; i < CN; i++) if (Math.abs(lx - ax.xs[i]) < ax.rw[i] * 0.5 + 3) { onRoad = true; break; }
          if (!onRoad) for (let j = 0; j < CN; j++) if (Math.abs(ly - ay.ys[j]) < ay.rw[j] * 0.5 + 3) { onRoad = true; break; }
          if (onRoad) continue;
          const near = ch.grid.query(x - 6, y - 6, x + 6, y + 6);
          if (near.some((o) => o.box ? (Math.abs(x - o.x) < o.hx + 4 && Math.abs(y - o.y) < o.hy + 4) : Math.hypot(x - o.x, y - o.y) < 11)) continue;
          if (rng.chance(0.55)) this.addTreeTo(ch, x, y, rng);
          else if (rng.chance(0.6)) this.addPropTo(ch, 'lamp', x, y);
        }
      }
    },

    // ---------- 车流 & 行人随身泡泡生成/回收 ----------
    _pickRoadPose(rng, refX, refY, minD, maxD) {
      const list = Array.from(this.chunks.values());
      if (!list.length) return null;
      for (let tries = 0; tries < 28; tries++) {
        const ch = rng.pick(list);
        const vertical = rng.chance(0.5);
        const dir = rng.chance(0.5) ? 1 : -1;
        let rc, along, rw, wx, wy;
        if (vertical) {
          const i = (ch.ax.isAve && rng.chance(0.32)) ? 0 : rng.int(0, CN - 1);
          const j = rng.int(0, CN - 1);
          if (!ch.vOpen[j][i]) continue;
          const a0 = ch.oy + ch.ay.by0[j] + 10, a1 = ch.oy + ch.ay.by0[j] + ch.ay.bh[j] - 10;
          if (a1 <= a0) continue;
          rw = ch.ax.rw[i]; rc = ch.ox + ch.ax.xs[i]; along = rng.range(a0, a1);
          wx = rc; wy = along;
        } else {
          const j = (ch.ay.isAve && rng.chance(0.32)) ? 0 : rng.int(0, CN - 1);
          const i = rng.int(0, CN - 1);
          if (!ch.hOpen[j][i]) continue;
          const a0 = ch.ox + ch.ax.bx0[i] + 10, a1 = ch.ox + ch.ax.bx0[i] + ch.ax.bw[i] - 10;
          if (a1 <= a0) continue;
          rw = ch.ay.rw[j]; rc = ch.oy + ch.ay.ys[j]; along = rng.range(a0, a1);
          wx = along; wy = rc;
        }
        if (refX !== undefined) {
          const d = Math.hypot(wx - refX, wy - refY);
          if (d < minD || d > maxD) continue;
        }
        return { vertical, dir, rc, along, rw };
      }
      return null;
    },
    spawnCar(rng, refX, refY, minD, maxD) {
      const m = this.monster;
      const rx = refX !== undefined ? refX : (m ? m.x : 0);
      const ry = refY !== undefined ? refY : (m ? m.y : 0);
      const pose = this._pickRoadPose(rng, rx, ry, minD ?? 260, maxD ?? 680) || this._pickRoadPose(rng);
      if (!pose) return;
      // 主干道与工业油库区高频刷新高爆移动油罐车！
      const bio = this.biomeAt(pose.vertical ? pose.rc : pose.along, pose.vertical ? pose.along : pose.rc);
      const tankerP = bio === 'industrial' ? 0.26 : pose.rw >= 40 ? 0.16 : 0.04;
      const tpl = (MG.Assets.tanker && rng.chance(tankerP)) ? MG.Assets.tanker : rng.pick(MG.Assets.cars);
      const lo = pose.rw >= 40 ? ((tpl.kind === 'bus' || tpl.kind === 'truck' || tpl.kind === 'tanker') ? 13.5 : rng.pick([10, 16])) : Math.max(5, pose.rw * 0.24);
      this.cars.push(new MG.Car(tpl, pose.vertical, pose.rc, pose.along, pose.dir, lo, false));
    },
    relocateCar(c, rng, refX, refY, minD, maxD) {
      const pose = this._pickRoadPose(rng, refX, refY, minD, maxD);
      if (!pose) return false;
      const lo = pose.rw >= 40 ? ((c.tpl.kind === 'bus' || c.tpl.kind === 'truck' || c.tpl.kind === 'tanker') ? 13.5 : rng.pick([10, 16])) : Math.max(5, pose.rw * 0.24);
      c.vertical = pose.vertical; c.dir = pose.dir; c.rc = pose.rc; c.laneOff = lo;
      c.lastCross = -1; c.state = 'drive'; c.curSpeed = c.speed;
      c.pit = null; c.pitT = 0; c.burnT = 0; c.z = 0; c.vx = 0; c.vy = 0; c.vz = 0; c.pitch = 0;
      if (pose.vertical) {
        c.x = pose.rc - pose.dir * lo; c.y = pose.along;
        c.heading = pose.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        c.x = pose.along; c.y = pose.rc + pose.dir * lo;
        c.heading = pose.dir > 0 ? 0 : Math.PI;
      }
      c.turn = c.heading - Math.PI / 2;
      return true;
    },
    _pickDryBlock(rng, refX, refY, minD, maxD) {
      const list = Array.from(this.chunks.values());
      if (!list.length) return null;
      for (let tries = 0; tries < 20; tries++) {
        const ch = rng.pick(list);
        if (!ch.blocks.length) continue;
        const b = rng.pick(ch.blocks);
        if (refX !== undefined) {
          const d = Math.hypot(b.cx - refX, b.cy - refY);
          if (d < minD || d > maxD) continue;
        }
        return b;
      }
      const ch = rng.pick(list);
      return ch && ch.blocks.length ? rng.pick(ch.blocks) : null;
    },
    spawnPed(rng, forcedBlock, refX, refY, minD, maxD) {
      for (let tries = 0; tries < 10; tries++) {
        const b = forcedBlock || this._pickDryBlock(rng, refX, refY, minD ?? 220, maxD ?? 660);
        if (!b) return;
        const perim = ((b.w - 6) + (b.h - 6)) * 2;
        const ped = new MG.Ped(rng.pick(MG.Assets.peds), b, rng.range(0, perim));
        if (!this.isWater(ped.x, ped.y)) { this.peds.push(ped); return; }
      }
    },
    relocatePed(p, rng, refX, refY, minD, maxD) {
      for (let tries = 0; tries < 8; tries++) {
        const b = this._pickDryBlock(rng, refX, refY, minD, maxD);
        if (!b) return false;
        const perim = ((b.w - 6) + (b.h - 6)) * 2;
        p.block = b; p.pos = rng.range(0, perim); p.x = undefined;
        p._placeOnSidewalk();
        if (!this.isWater(p.x, p.y)) { p.panic = 0; p.alert = 0; p.onFire = 0; p.fireGen = 0; p.fallingPit = null; p.fallT = 0; return true; }
      }
      return false;
    },

    // ---------- 绘制单块 641×641 地面纹理 ----------
    paintChunkGround(ch, rng) {
      const g = ch.gctx;
      const { ox, oy, ax, ay } = ch;
      const S = CS + 1;

      // 1) 沥青基底 + 细微颗粒
      g.fillStyle = '#50566f';
      g.fillRect(0, 0, S, S);
      for (let i = 0; i < (CS * CS) / 72; i++) {
        g.fillStyle = rng.chance(0.5) ? '#494f66' : '#585f79';
        g.fillRect(rng.int(0, CS - 1), rng.int(0, CS - 1), 1, 1);
      }

      // 2) 分级绘制连通道路标线
      for (let j = 0; j < CN; j++) {
        const y0 = ay.ry0[j], rw = ay.rw[j], cy = ay.ys[j];
        const isAve = rw >= 40, isNarrow = rw <= 22;
        for (let i = 0; i < CN; i++) {
          if (!ch.hOpen[j][i]) continue;
          const x0 = ax.bx0[i], x1 = x0 + ax.bw[i];
          if (isNarrow) { g.fillStyle = '#484d64'; g.fillRect(x0, y0, x1 - x0, rw); }
          g.fillStyle = 'rgba(240,238,230,0.48)';
          g.fillRect(x0, y0 + 2, x1 - x0, 1);
          g.fillRect(x0, y0 + rw - 3, x1 - x0, 1);
          if (isAve) {
            g.fillStyle = 'rgba(244,242,235,0.68)';
            for (let tx = x0 + 6; tx < x1 - 10; tx += 12) {
              g.fillRect(tx, cy - 13, 6, 1);
              g.fillRect(tx, cy + 12, 6, 1);
            }
            const mx0 = x0 + 11, mx1 = x1 - 11;
            if (mx1 - mx0 >= 20) {
              g.fillStyle = '#b9b1a1'; g.fillRect(mx0, cy - 3, mx1 - mx0, 6);
              g.fillStyle = '#73be50'; g.fillRect(mx0 + 1, cy - 2, mx1 - mx0 - 2, 4);
              g.fillStyle = '#8ed468';
              for (let tx = mx0 + 3; tx < mx1 - 3; tx += 5) g.fillRect(tx, cy - 1, 2, 1);
              ch.medians.push({ vertical: false, x0: ox + mx0, x1: ox + mx1, cy: oy + cy });
            } else {
              g.fillStyle = '#ffd34d'; g.fillRect(x0 + 4, cy - 1, x1 - x0 - 8, 2);
            }
          } else {
            g.fillStyle = isNarrow ? 'rgba(244,230,170,0.62)' : '#ffd34d';
            for (let tx = x0 + 4; tx < x1 - 8; tx += 12) g.fillRect(tx, cy - (isNarrow ? 0 : 1), 6, isNarrow ? 1 : 2);
          }
        }
      }
      for (let i = 0; i < CN; i++) {
        const x0 = ax.rx0[i], rw = ax.rw[i], cx = ax.xs[i];
        const isAve = rw >= 40, isNarrow = rw <= 22;
        for (let j = 0; j < CN; j++) {
          if (!ch.vOpen[j][i]) continue;
          const y0 = ay.by0[j], y1 = y0 + ay.bh[j];
          if (isNarrow) { g.fillStyle = '#484d64'; g.fillRect(x0, y0, rw, y1 - y0); }
          g.fillStyle = 'rgba(240,238,230,0.48)';
          g.fillRect(x0 + 2, y0, 1, y1 - y0);
          g.fillRect(x0 + rw - 3, y0, 1, y1 - y0);
          if (isAve) {
            g.fillStyle = 'rgba(244,242,235,0.68)';
            for (let ty = y0 + 6; ty < y1 - 10; ty += 12) {
              g.fillRect(cx - 13, ty, 1, 6);
              g.fillRect(cx + 12, ty, 1, 6);
            }
            const my0 = y0 + 11, my1 = y1 - 11;
            if (my1 - my0 >= 20) {
              g.fillStyle = '#b9b1a1'; g.fillRect(cx - 3, my0, 6, my1 - my0);
              g.fillStyle = '#73be50'; g.fillRect(cx - 2, my0 + 1, 4, my1 - my0 - 2);
              g.fillStyle = '#8ed468';
              for (let ty = my0 + 3; ty < my1 - 3; ty += 5) g.fillRect(cx - 1, ty, 1, 2);
              ch.medians.push({ vertical: true, y0: oy + my0, y1: oy + my1, cx: ox + cx });
            } else {
              g.fillStyle = '#ffd34d'; g.fillRect(cx - 1, y0 + 4, 2, y1 - y0 - 8);
            }
          } else {
            g.fillStyle = isNarrow ? 'rgba(244,230,170,0.62)' : '#ffd34d';
            for (let ty = y0 + 4; ty < y1 - 8; ty += 12) g.fillRect(cx - (isNarrow ? 0 : 1), ty, isNarrow ? 1 : 2, 6);
          }
        }
      }

      // 3) 斑马线（含右/下接缝口，保证跨块 4 向路口完整对齐）
      g.fillStyle = '#f4f1e8';
      for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
        const hasL = i > 0 ? ch.hOpen[j][i - 1] : (j === 0 || ch.hOpen[j][0]);
        const hasR = ch.hOpen[j][i];
        const hasU = j > 0 ? ch.vOpen[j - 1][i] : (i === 0 || ch.vOpen[0][i]);
        const hasD = ch.vOpen[j][i];
        const deg = (hasL ? 1 : 0) + (hasR ? 1 : 0) + (hasU ? 1 : 0) + (hasD ? 1 : 0);
        if (deg < 3) continue;
        const x0 = ax.rx0[i], y0 = ay.ry0[j], rwx = ax.rw[i], rwy = ay.rw[j];
        if (i > 0 && hasL) for (let s = 4; s < rwy - 4; s += 4) g.fillRect(x0 - 7, y0 + s, 5, 2);
        if (hasR) for (let s = 4; s < rwy - 4; s += 4) g.fillRect(x0 + rwx + 2, y0 + s, 5, 2);
        if (j > 0 && hasU) for (let s = 4; s < rwx - 4; s += 4) g.fillRect(x0 + s, y0 - 7, 2, 5);
        if (hasD) for (let s = 4; s < rwx - 4; s += 4) g.fillRect(x0 + s, y0 + rwy + 2, 2, 5);
      }
      // 右边界 (x = CS) 接缝左侧斑马线
      for (let j = 0; j < CN; j++) {
        if (!ch.hOpen[j][CN - 1]) continue;
        const y0 = ay.ry0[j], rwy = ay.rw[j];
        for (let s = 4; s < rwy - 4; s += 4) g.fillRect(CS - 7, y0 + s, 5, 2);
      }
      // 下边界 (y = CS) 接缝上侧斑马线
      for (let i = 0; i < CN; i++) {
        if (!ch.vOpen[CN - 1][i]) continue;
        const x0 = ax.rx0[i], rwx = ax.rw[i];
        for (let s = 4; s < rwx - 4; s += 4) g.fillRect(x0 + s, CS - 7, 2, 5);
      }

      // 井盖细节
      g.fillStyle = '#3b4054';
      for (let k = 0; k < 18; k++) {
        if (rng.chance(0.5)) {
          const j = rng.int(0, CN - 1), i = rng.int(0, CN - 1);
          if (!ch.hOpen[j][i]) continue;
          const x = rng.int(ax.bx0[i] + 10, ax.bx0[i] + ax.bw[i] - 10);
          const y = ay.ry0[j] + rng.int(5, ay.rw[j] - 6);
          g.fillRect(x - 2, y - 1, 4, 3); g.fillRect(x - 1, y - 2, 2, 5);
        } else {
          const i = rng.int(0, CN - 1), j = rng.int(0, CN - 1);
          if (!ch.vOpen[j][i]) continue;
          const x = ax.rx0[i] + rng.int(5, ax.rw[i] - 6);
          const y = rng.int(ay.by0[j] + 10, ay.by0[j] + ay.bh[j] - 10);
          g.fillRect(x - 2, y - 1, 4, 3); g.fillRect(x - 1, y - 2, 2, 5);
        }
      }

      // 4) 不规则街区底面（随 5 大风情大区自动变化铺装色调、樱花瓣、沙地与工业警示线）
      const bio = ch.biome || 'metro';
      const swBase = bio === 'desert' ? '#e8d4a6' : bio === 'sakura' ? '#e6d8dc' : bio === 'euro' ? '#dfd3bc' : bio === 'industrial' ? '#babcc4' : '#d8d1c2';
      const swLine = bio === 'desert' ? '#d4bd8c' : bio === 'sakura' ? '#d4c1c8' : bio === 'euro' ? '#c9baa0' : bio === 'industrial' ? '#a2a5b0' : '#c6bead';
      for (const b of ch.blocks) {
        const bx = b.x - ox, by = b.y - oy, bcx = b.cx - ox, bcy = b.cy - oy;
        g.fillStyle = swBase; g.fillRect(bx, by, b.w, b.h);
        g.fillStyle = swLine;
        for (let t = 0; t < b.w; t += 6) g.fillRect(bx + t, by, 1, b.h);
        for (let t = 0; t < b.h; t += 6) g.fillRect(bx, by + t, b.w, 1);
        g.fillStyle = bio === 'desert' ? '#b09a6e' : '#978f80';
        g.fillRect(bx, by, b.w, 1); g.fillRect(bx, by + b.h - 1, b.w, 1);
        g.fillRect(bx, by, 1, b.h); g.fillRect(bx + b.w - 1, by, 1, b.h);

        const sw = CFG.sidewalk;
        const ix = bx + sw, iy = by + sw, iw = b.w - sw * 2, ih = b.h - sw * 2;
        if (b.type === 'plaza') {
          g.fillStyle = '#e7decb'; g.fillRect(ix, iy, iw, ih);
          g.fillStyle = '#d8ccb5';
          for (let py = 0; py < ih; py += 12) for (let px = 0; px < iw; px += 12) {
            if (((px / 12 + py / 12) & 1) === 0) g.fillRect(ix + px, iy + py, Math.min(12, iw - px), Math.min(12, ih - py));
          }
          g.strokeStyle = '#c0b093'; g.lineWidth = 2;
          g.strokeRect(ix + 6, iy + 6, iw - 12, ih - 12);
          const fx = Math.round(bcx - 12), fy = Math.round(bcy - 12);
          g.fillStyle = '#cbbba0'; g.beginPath(); g.arc(fx, fy, 18, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#efe7d6'; g.beginPath(); g.arc(fx, fy, 14, 0, Math.PI * 2); g.fill();
        } else if (b.type === 'park' || b.type === 'bigpark') {
          g.fillStyle = '#73c64c'; g.fillRect(ix, iy, iw, ih);
          for (let k = 0; k < Math.round((iw * ih) / 900); k++) {
            g.fillStyle = rng.chance(0.5) ? '#81d25a' : '#65b640';
            g.beginPath();
            g.ellipse(ix + rng.range(8, iw - 8), iy + rng.range(8, ih - 8), rng.range(10, 22), rng.range(8, 18), 0, 0, Math.PI * 2);
            g.fill();
          }
          for (let i = 0; i < Math.round((iw * ih) / 28); i++) {
            g.fillStyle = rng.chance(0.5) ? '#9be070' : '#5aa638';
            g.fillRect(ix + rng.int(0, iw - 2), iy + rng.int(0, ih - 2), rng.int(1, 2), 1);
          }
          g.fillStyle = '#e7d49e';
          g.fillRect(ix, Math.round(bcy - 3), iw, 6);
          g.fillRect(Math.round(bcx - 3), iy, 6, ih);
          g.fillStyle = '#d5c088';
          g.fillRect(ix, Math.round(bcy - 4), iw, 1);
          g.fillRect(ix, Math.round(bcy + 3), iw, 1);
          if (b.type === 'bigpark') {
            const horiz = iw >= ih;
            const px = Math.round(horiz ? bcx + iw * 0.2 : bcx);
            const py = Math.round(horiz ? bcy : bcy + ih * 0.2);
            const rx = horiz ? Math.min(34, iw * 0.19) : Math.min(28, iw * 0.34);
            const ry = horiz ? Math.min(24, ih * 0.32) : Math.min(32, ih * 0.19);
            g.fillStyle = '#c4baa8'; g.beginPath(); g.ellipse(px, py, rx + 3, ry + 3, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#4aa8db'; g.beginPath(); g.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#3286c4'; g.beginPath(); g.ellipse(px, py + 1, rx - 3, ry - 3, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#8ee0ff';
            for (let s = 0; s < 10; s++) g.fillRect(Math.round(px + rng.range(-rx * 0.55, rx * 0.55)), Math.round(py + rng.range(-ry * 0.5, ry * 0.5)), rng.int(3, 6), 1);
            g.fillStyle = '#4eb84b';
            for (let s = 0; s < 4; s++) g.fillRect(Math.round(px + rng.range(-rx * 0.5, rx * 0.5)), Math.round(py + rng.range(-ry * 0.45, ry * 0.45)), 3, 2);
            ch.ponds.push({ x: ox + px, y: oy + py, rx, ry });
          }
          for (let i = 0; i < Math.round((iw * ih) / 180); i++) {
            g.fillStyle = bio === 'sakura'
              ? rng.pick(['#ff9ec7', '#ffd2e6', '#ffffff', '#ff7fb5'])
              : rng.pick(['#ff7ac8', '#ffd34d', '#ffffff', '#ff4d5e', '#8ff6ff']);
            g.fillRect(ix + rng.int(2, iw - 3), iy + rng.int(2, ih - 3), 1, 1);
          }
        } else if (b.type === 'landmark') {
          const isPyr = b.landmarkKind === 'pyramid';
          const isPag = b.landmarkKind === 'pagoda';
          g.fillStyle = isPyr ? '#ecd296' : isPag ? '#dfd6d8' : bio === 'euro' ? '#e3d8c6' : '#d6d2df';
          g.fillRect(ix, iy, iw, ih);
          g.fillStyle = isPyr ? '#dec080' : isPag ? '#cfc3c6' : bio === 'euro' ? '#d1c4ad' : '#c6c1d1';
          for (let t = 0; t < iw; t += 10) g.fillRect(ix + t, iy, 1, ih);
          for (let t = 0; t < ih; t += 10) g.fillRect(ix, iy + t, iw, 1);
          g.fillStyle = isPyr ? '#f4dfa8' : isPag ? '#efe6e8' : '#e4e0ec';
          const bigBlock = Math.max(iw, ih) > 138;
          const isWide = b.landmarkKind === 'stadium' || isPyr || b.landmarkKind === 'opera';
          const r = (b.landmarkKind === 'stadium' || isPyr) ? 50 : b.landmarkKind === 'opera' ? 40 : 28;
          const rx = (!isWide && bigBlock && iw >= ih) ? ix + iw * 0.36 : bcx;
          const ry = (!isWide && bigBlock && ih > iw) ? iy + ih * 0.36 : ((b.landmarkKind === 'stadium' || isPyr) && ih > 155 ? bcy - 18 : bcy);
          g.beginPath(); g.arc(rx, ry, r, 0, Math.PI * 2); g.fill();
          if (isPag) {
            for (let s = 0; s < 35; s++) { g.fillStyle = rng.chance(0.5) ? '#ff9ec7' : '#ffd2e6'; g.fillRect(ix + rng.int(2, iw - 3), iy + rng.int(2, ih - 3), 2, 1); }
          }
        } else if (b.type === 'oildepot') {
          // 工业油库区：深灰铆钉水泥 + 醒目黑黄工业警示斑马边线！
          g.fillStyle = '#4e5466'; g.fillRect(ix, iy, iw, ih);
          g.fillStyle = '#434859';
          for (let t = 0; t < iw; t += 14) g.fillRect(ix + t, iy, 1, ih);
          for (let t = 0; t < ih; t += 14) g.fillRect(ix, iy + t, iw, 1);
          for (let t = 0; t < iw; t += 6) {
            g.fillStyle = (t / 6) & 1 ? '#ffd34d' : '#262936';
            g.fillRect(ix + t, iy, Math.min(6, iw - t), 3);
            g.fillRect(ix + t, iy + ih - 3, Math.min(6, iw - t), 3);
          }
          for (let t = 0; t < ih; t += 6) {
            g.fillStyle = (t / 6) & 1 ? '#ffd34d' : '#262936';
            g.fillRect(ix, iy + t, 3, Math.min(6, ih - t));
            g.fillRect(ix + iw - 3, iy + t, 3, Math.min(6, ih - t));
          }
        } else if (b.type === 'gas') {
          g.fillStyle = '#5c6276'; g.fillRect(ix, iy, iw, ih);
          g.fillStyle = '#52586b';
          for (let t = 0; t < iw; t += 12) g.fillRect(ix + t, iy, 1, ih);
          for (let t = 0; t < iw; t += 8) {
            g.fillStyle = (t >> 3) & 1 ? '#f25252' : '#f4f1e8';
            g.fillRect(ix + t, iy, Math.min(8, iw - t), 2);
            g.fillRect(ix + t, iy + ih - 2, Math.min(8, iw - t), 2);
          }
        } else if (b.type === 'parking') {
          g.fillStyle = '#c5c0ce'; g.fillRect(ix, iy, iw, ih);
        } else if (b.type === 'cbd') {
          g.fillStyle = bio === 'desert' ? '#e5cb93' : bio === 'euro' ? '#d4c9b8' : bio === 'sakura' ? '#cbc2cc' : bio === 'industrial' ? '#8c90a0' : '#b9b4c7';
          g.fillRect(ix, iy, iw, ih);
          g.fillStyle = bio === 'desert' ? '#d6ba80' : bio === 'industrial' ? '#7b7f8f' : '#aba6ba';
          for (let t = 0; t < iw; t += 8) g.fillRect(ix + t, iy, 1, ih);
          for (let t = 0; t < ih; t += 8) g.fillRect(ix, iy + t, iw, 1);
          if (bio === 'sakura') {
            for (let s = 0; s < 16; s++) { g.fillStyle = '#ffbdd9'; g.fillRect(ix + rng.int(2, iw - 3), iy + rng.int(2, ih - 3), 1, 1); }
          }
        } else if (b.type === 'commercial') {
          g.fillStyle = bio === 'desert' ? '#ebd4a0' : bio === 'euro' ? '#ddd2c0' : bio === 'sakura' ? '#d9cdd4' : bio === 'industrial' ? '#989ca8' : '#cac3d1';
          g.fillRect(ix, iy, iw, ih);
          g.fillStyle = bio === 'desert' ? '#dcc38c' : '#bcb5c4';
          for (let t = 0; t < iw; t += 10) g.fillRect(ix + t, iy, 1, ih);
          for (let t = 0; t < ih; t += 10) g.fillRect(ix, iy + t, iw, 1);
        } else {
          g.fillStyle = bio === 'desert' ? '#edd7a5' : bio === 'euro' ? '#ded4c2' : bio === 'sakura' ? '#d8ced2' : bio === 'industrial' ? '#9598a4' : '#c8c5cf';
          g.fillRect(ix, iy, iw, ih);
          g.fillStyle = bio === 'desert' ? '#e0c27e' : bio === 'industrial' ? '#7f8390' : '#92d268';
          const gx = ix + rng.int(2, Math.max(4, iw - 34));
          const gy = iy + rng.int(2, Math.max(4, ih - 34));
          g.fillRect(gx, gy, Math.min(28, iw - 4), Math.min(24, ih - 4));
          if (bio === 'sakura') {
            for (let s = 0; s < 22; s++) { g.fillStyle = rng.chance(0.5) ? '#ff9ec7' : '#ffd2e6'; g.fillRect(ix + rng.int(2, iw - 3), iy + rng.int(2, ih - 3), 1, 1); }
          }
          g.fillStyle = bio === 'desert' ? '#ddc590' : '#bbb7c3';
          for (let t = 0; t < iw; t += 9) g.fillRect(ix + t, iy, 1, ih);
        }
      }

      // 5) 连续蜿蜒运河与石砌桥梁（画到 0..CS 含 1px 接缝像素）
      const c = ch.canalSpec;
      if (c) {
        const hw = c.halfW, bk = c.bankW;
        for (let lt = 0; lt <= CS; lt++) {
          const wt = (c.horiz ? ox : oy) + lt;
          const mid = this.canalAtSpec(c, wt) - (c.horiz ? oy : ox);
          const sec = Math.hypot(1, this.canalSlopeSpec(c, wt));
          const rOut = Math.round((hw + bk) * sec);
          const rWall = Math.round((hw + 2) * sec);
          const rWat = Math.round(hw * sec);
          const rDeep = Math.round((hw - 3) * sec);
          const m = Math.round(mid);
          if (c.horiz) {
            g.fillStyle = '#7ec956'; g.fillRect(lt, m - rOut - 3, 1, 3); g.fillRect(lt, m + rOut, 1, 3);
            g.fillStyle = '#c9c1b0'; g.fillRect(lt, m - rOut, 1, rOut * 2);
            g.fillStyle = '#9b9382'; g.fillRect(lt, m - rOut, 1, 1); g.fillRect(lt, m + rOut - 1, 1, 1);
            g.fillStyle = '#686e7d'; g.fillRect(lt, m - rWall, 1, rWall * 2);
            g.fillStyle = '#4ea6d6'; g.fillRect(lt, m - rWat, 1, rWat * 2);
            g.fillStyle = '#2f7fbe'; g.fillRect(lt, m - rDeep + 1, 1, rDeep * 2 - 1);
            g.fillStyle = '#226398'; g.fillRect(lt, m - rWat, 1, 3);
            if ((wt & 7) === 0) { g.fillStyle = '#a89f8e'; g.fillRect(lt, m - rOut + 1, 1, rOut - rWall); g.fillRect(lt, m + rWall, 1, rOut - rWall); }
          } else {
            g.fillStyle = '#7ec956'; g.fillRect(m - rOut - 3, lt, 3, 1); g.fillRect(m + rOut, lt, 3, 1);
            g.fillStyle = '#c9c1b0'; g.fillRect(m - rOut, lt, rOut * 2, 1);
            g.fillStyle = '#9b9382'; g.fillRect(m - rOut, lt, 1, 1); g.fillRect(m + rOut - 1, lt, 1, 1);
            g.fillStyle = '#686e7d'; g.fillRect(m - rWall, lt, rWall * 2, 1);
            g.fillStyle = '#4ea6d6'; g.fillRect(m - rWat, lt, rWat * 2, 1);
            g.fillStyle = '#2f7fbe'; g.fillRect(m - rDeep + 1, lt, rDeep * 2 - 1, 1);
            g.fillStyle = '#226398'; g.fillRect(m - rWat, lt, 3, 1);
            if ((wt & 7) === 0) { g.fillStyle = '#a89f8e'; g.fillRect(m - rOut + 1, lt, rOut - rWall, 1); g.fillRect(m + rWall, lt, rOut - rWall, 1); }
          }
        }
        // 水面波光
        for (let k = 0; k < 88; k++) {
          const lt = rng.range(4, CS - 10);
          const wt = (c.horiz ? ox : oy) + lt;
          const off = rng.range(-(hw - 4), hw - 4);
          const len = rng.int(4, 11);
          g.fillStyle = rng.chance(0.32) ? '#b2ecff' : '#6cc8f2';
          if (c.horiz) g.fillRect(Math.round(lt), Math.round(this.canalAtSpec(c, wt) - oy + off), len, 1);
          else g.fillRect(Math.round(this.canalAtSpec(c, wt) - ox + off), Math.round(lt), 1, len);
        }
        // 桥梁（压在运河之上）
        for (const br of ch.bridges) {
          const bx = Math.round(br.x0 - ox), by = Math.round(br.y0 - oy);
          const bwB = Math.round(br.x1 - br.x0), bhB = Math.round(br.y1 - br.y0);
          g.fillStyle = 'rgba(14, 24, 48, 0.34)';
          g.fillRect(bx + 3, by + 4, bwB, bhB);
          g.fillStyle = '#5c627c';
          g.fillRect(bx, by, bwB, bhB);
          if (br.vertical) {
            const lcx = Math.round(br.cx - ox);
            g.fillStyle = '#dcd5c6'; g.fillRect(bx - 1, by, 3, bhB); g.fillRect(bx + bwB - 2, by, 3, bhB);
            g.fillStyle = '#928a7c'; g.fillRect(bx - 2, by, 1, bhB); g.fillRect(bx + bwB + 1, by, 1, bhB);
            g.fillStyle = '#f2ede2';
            for (let py = by; py <= by + bhB - 2; py += 9) { g.fillRect(bx - 2, py, 3, 2); g.fillRect(bx + bwB - 1, py, 3, 2); }
            if (br.ave) {
              g.fillStyle = '#ffd34d'; g.fillRect(lcx - 1, by, 2, bhB);
              g.fillStyle = 'rgba(244,242,235,0.72)';
              for (let py = by + 3; py < by + bhB - 5; py += 10) { g.fillRect(lcx - 12, py, 1, 5); g.fillRect(lcx + 11, py, 1, 5); }
            } else {
              g.fillStyle = '#ffd34d';
              for (let py = by + 3; py < by + bhB - 5; py += 10) g.fillRect(lcx - 1, py, 2, 5);
            }
          } else {
            const lcy = Math.round(br.cy - oy);
            g.fillStyle = '#dcd5c6'; g.fillRect(bx, by - 1, bwB, 3); g.fillRect(bx, by + bhB - 2, bwB, 3);
            g.fillStyle = '#928a7c'; g.fillRect(bx, by - 2, bwB, 1); g.fillRect(bx, by + bhB + 1, bwB, 1);
            g.fillStyle = '#f2ede2';
            for (let px = bx; px <= bx + bwB - 2; px += 9) { g.fillRect(px, by - 2, 2, 3); g.fillRect(px, by + bhB - 1, 2, 3); }
            if (br.ave) {
              g.fillStyle = '#ffd34d'; g.fillRect(bx, lcy - 1, bwB, 2);
              g.fillStyle = 'rgba(244,242,235,0.72)';
              for (let px = bx + 3; px < bx + bwB - 5; px += 10) { g.fillRect(px, lcy - 12, 5, 1); g.fillRect(px, lcy + 11, 5, 1); }
            } else {
              g.fillStyle = '#ffd34d';
              for (let px = bx + 3; px < bx + bwB - 5; px += 10) g.fillRect(px, lcy - 1, 5, 2);
            }
          }
        }
      }
    },

    // ---------- 跨块地面贴花（同步写入相交 1–4 块，并记录轻量记忆） ----------
    _paintScorchCtx(g, lx, ly, r, a) {
      const grd = g.createRadialGradient(lx, ly, 0, lx, ly, r);
      grd.addColorStop(0, `rgba(28,20,24,${a || 0.35})`);
      grd.addColorStop(1, 'rgba(28,20,24,0)');
      g.fillStyle = grd;
      g.fillRect(lx - r, ly - r, r * 2, r * 2);
    },
    _paintCraterCtx(g, lx, ly, r, seed) {
      this._paintScorchCtx(g, lx, ly, r * 1.3, 0.45);
      g.fillStyle = 'rgba(30,24,30,0.7)';
      const rng = new MG.RNG(seed || 1);
      for (let k = 0; k < 7; k++) {
        const a = rng.range(0, Math.PI * 2);
        let px = lx, py = ly;
        for (let s = 0; s < r * 1.4; s += 2) {
          px += Math.cos(a + rng.range(-0.5, 0.5)) * 2;
          py += Math.sin(a + rng.range(-0.5, 0.5)) * 2;
          g.fillRect(Math.round(px), Math.round(py), 1, 1);
        }
      }
    },
    _paintRubbleOnChunk(ch, b) {
      const g = ch.gctx;
      const lx = b.x - ch.ox, ly = b.y - ch.oy;
      g.fillStyle = '#9a9488';
      g.fillRect(lx - b.hx - 3, ly - b.hy - 3, b.hx * 2 + 6, b.hy * 2 + 6);
      const rng = new MG.RNG(hashSeed(this.seed, Math.round(b.x), Math.round(b.y), 55));
      const cnt = Math.min(180, Math.round(b.hx * b.hy * 0.4));
      for (let i = 0; i < cnt; i++) {
        g.fillStyle = rng.pick(['#7f796e', '#b3ad9f', '#6b6670', '#8b8799']);
        g.fillRect(lx + rng.range(-b.hx - 8, b.hx + 6), ly + rng.range(-b.hy - 8, b.hy + 6), rng.int(1, 3), rng.int(1, 2));
      }
    },
    scorch(x, y, r, a) {
      if (this.isWater(x, y)) return;
      if (!this.infinite) { if (this.gctx) this._paintScorchCtx(this.gctx, x, y, r, a); return; }
      this.forEachVisibleChunk(x - r, y - r, x + r, y + r, (ch) => {
        const lx = Math.round(x - ch.ox), ly = Math.round(y - ch.oy);
        this._paintScorchCtx(ch.gctx, lx, ly, r, a);
        ch.dirty = true;
        if (ch.decals.length < 192 && r >= 6) ch.decals.push(0, lx, ly, Math.round(r));
      });
    },
    crater(x, y, r) {
      if (this.isWater(x, y)) return;
      if (!this.infinite) { if (this.gctx) this._paintCraterCtx(this.gctx, x, y, r, (Math.random() * 1e9) | 0); return; }
      const cr = r * 1.4;
      const sd = hashSeed(this.seed, Math.round(x), Math.round(y), 88);
      this.forEachVisibleChunk(x - cr, y - cr, x + cr, y + cr, (ch) => {
        const lx = Math.round(x - ch.ox), ly = Math.round(y - ch.oy);
        this._paintCraterCtx(ch.gctx, lx, ly, r, sd);
        ch.dirty = true;
        if (ch.decals.length < 192) ch.decals.push(1, lx, ly, Math.round(r));
      });
    },
    rubbleStain(b) {
      if (!this.infinite) {
        if (!this.gctx) return;
        const g = this.gctx;
        g.fillStyle = '#9a9488';
        g.fillRect(b.x - b.hx - 3, b.y - b.hy - 3, b.hx * 2 + 6, b.hy * 2 + 6);
        for (let i = 0; i < b.hx * b.hy * 0.4; i++) {
          g.fillStyle = MG.pick(['#7f796e', '#b3ad9f', '#6b6670', '#8b8799']);
          g.fillRect(b.x + MG.rr(-b.hx - 8, b.hx + 6), b.y + MG.rr(-b.hy - 8, b.hy + 6), MG.ri(1, 3), MG.ri(1, 2));
        }
        return;
      }
      const pad = 10;
      this.forEachVisibleChunk(b.x - b.hx - pad, b.y - b.hy - pad, b.x + b.hx + pad, b.y + b.hy + pad, (ch) => {
        this._paintRubbleOnChunk(ch, b);
        ch.dirty = true;
      });
    },
  });
})(window.MG);
