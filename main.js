"use strict";

class FourColorGame {
  constructor() {
    this.canvas = document.getElementById("puzzle-canvas");
    this.ctx = this.canvas.getContext("2d");

    // 進行状況の読み込み
    this.currentStage = this._loadProgress();
    // ステージごとのベスト記録と解放済みステージ
    this.records = this._loadRecords();

    // ゲーム状態
    this.regions = [];
    this.sharedEdges = [];
    this.selectedColor = 1;
    this.hoveredRegionId = -1;
    this.history = [];
    this.moveCount = 0;
    this.isCleared = false;
    this.hintRegionId = -1;

    this._setupCanvasResolution();
    this._bindEvents();
    this.startStage(this.currentStage);
  }

  _loadProgress() {
    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        return Math.max(CONFIG.INITIAL_STAGE, Number(data.currentStage) || 1);
      }
    } catch (_) {
      // localStorage無効時は初期値を使用
    }
    return CONFIG.INITIAL_STAGE;
  }

  _saveProgress() {
    try {
      localStorage.setItem(
        CONFIG.STORAGE_KEY,
        JSON.stringify({ currentStage: this.currentStage })
      );
    } catch (_) {
      // 保存失敗時は無視
    }
  }

  _loadRecords() {
    const fallback = { unlocked: CONFIG.INITIAL_STAGE, best: {} };
    try {
      const raw = localStorage.getItem(CONFIG.RECORDS_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        return {
          unlocked: Math.max(CONFIG.INITIAL_STAGE, Number(data.unlocked) || 1),
          best: data.best && typeof data.best === "object" ? data.best : {}
        };
      }
    } catch (_) {
      // localStorage無効時は初期値を使用
    }
    return fallback;
  }

  _saveRecords() {
    try {
      localStorage.setItem(CONFIG.RECORDS_KEY, JSON.stringify(this.records));
    } catch (_) {
      // 保存失敗時は無視
    }
  }

  // 手数から★評価（1〜3）を算出する。最少手数は領域数（全領域を1回ずつ塗る）なので、
  // 領域数の1.25倍以内で★3、1.75倍以内で★2、それを超えたら★1とする
  _calcStars(moves, regionCount) {
    if (moves <= Math.ceil(regionCount * 1.25)) return 3;
    if (moves <= Math.ceil(regionCount * 1.75)) return 2;
    return 1;
  }

  _starsText(stars) {
    return "★".repeat(stars) + "☆".repeat(3 - stars);
  }

  openStageSelect() {
    const grid = document.getElementById("stage-grid");
    grid.innerHTML = "";
    for (let s = 1; s <= this.records.unlocked; s++) {
      const rec = this.records.best[s];
      const cell = document.createElement("button");
      cell.className = "stage-cell" + (s === this.currentStage ? " current" : "");
      cell.dataset.stage = s;

      const num = document.createElement("span");
      num.className = "stage-cell-num";
      num.textContent = `STAGE ${s}`;
      cell.appendChild(num);

      const stars = document.createElement("span");
      stars.className = "stage-cell-stars";
      stars.textContent = rec ? this._starsText(rec.stars) : "";
      cell.appendChild(stars);

      const best = document.createElement("span");
      best.className = "stage-cell-best";
      best.textContent = rec ? `ベスト ${rec.moves}手` : "未クリア";
      cell.appendChild(best);

      cell.addEventListener("click", () => {
        this.closeStageSelect();
        this.startStage(s);
      });
      grid.appendChild(cell);
    }
    document.getElementById("stage-select-overlay").classList.remove("hidden");
  }

  closeStageSelect() {
    document.getElementById("stage-select-overlay").classList.add("hidden");
  }

  _setupCanvasResolution() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = CONFIG.LOGICAL_WIDTH * dpr;
    this.canvas.height = CONFIG.LOGICAL_HEIGHT * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  startStage(stageNum) {
    this.currentStage = Math.max(1, Math.floor(stageNum));
    this._saveProgress();
    if (this.currentStage > this.records.unlocked) {
      this.records.unlocked = this.currentStage;
      this._saveRecords();
    }

    // ステージ数 ＝ 分割領域数
    const board = BoardGenerator.generate(
      this.currentStage,
      CONFIG.LOGICAL_WIDTH,
      CONFIG.LOGICAL_HEIGHT
    );
    this.regions = board.regions;
    this.sharedEdges = board.sharedEdges;
    this.history = [];
    this.moveCount = 0;
    this.isCleared = false;
    this.hintRegionId = -1;

    document.getElementById("clear-overlay").classList.add("hidden");
    this._updateStageUI();
    this._updateStatusUI();
    this.render();
  }

  _updateStageUI() {
    document.getElementById("stage-number").textContent = this.currentStage;
    document.getElementById("stage-regions").textContent = this.currentStage;
  }

  _bindEvents() {
    // ステージ遷移・再生成
    document.getElementById("btn-reroll").addEventListener("click", () => {
      this.startStage(this.currentStage);
    });
    document.getElementById("btn-next-stage").addEventListener("click", () => {
      this.startStage(this.currentStage + 1);
    });
    document.getElementById("btn-stage-select").addEventListener("click", () => {
      this.openStageSelect();
    });
    document.getElementById("btn-stage-close").addEventListener("click", () => {
      this.closeStageSelect();
    });

    // 盤面操作
    document.getElementById("btn-undo").addEventListener("click", () => this.undo());
    document.getElementById("btn-clear").addEventListener("click", () => this.resetColors());
    document.getElementById("btn-hint").addEventListener("click", () => this.giveHint());
    document.getElementById("btn-solve").addEventListener("click", () => this.autoSolve());

    // カラーパレット選択
    document.querySelectorAll(".color-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const color = Number(btn.dataset.color);
        this.selectColor(color);
      });
    });

    // キャンバス上のポインター操作
    this.canvas.addEventListener("mousemove", (e) => {
      const pt = this._getLogicalPoint(e);
      const hit = this._findRegionAt(pt.x, pt.y);
      const nextId = hit ? hit.id : -1;
      if (nextId !== this.hoveredRegionId) {
        this.hoveredRegionId = nextId;
        this.render();
      }
    });

    this.canvas.addEventListener("mouseleave", () => {
      this.hoveredRegionId = -1;
      this.render();
    });

    this.canvas.addEventListener("click", (e) => {
      if (this.isCleared) return;
      const pt = this._getLogicalPoint(e);
      const region = this._findRegionAt(pt.x, pt.y);
      if (!region) return;

      const isCycleMode = document.getElementById("cycle-mode-checkbox").checked;
      let nextColor = this.selectedColor;

      if (isCycleMode) {
        nextColor = (region.color + 1) % 5;
      } else if (region.color === this.selectedColor) {
        // 同じ色を再度クリックした場合は消去トグル
        nextColor = 0;
      }

      this.paintRegion(region.id, nextColor);
    });

    // 右クリックで消去
    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (this.isCleared) return;
      const pt = this._getLogicalPoint(e);
      const region = this._findRegionAt(pt.x, pt.y);
      if (region && region.color !== 0) {
        this.paintRegion(region.id, 0);
      }
    });

    // キーボードショートカット
    window.addEventListener("keydown", (e) => {
      if (e.key >= "1" && e.key <= "4") {
        this.selectColor(Number(e.key));
      } else if (e.key === "0" || e.key === "Backspace" || e.key === "Delete") {
        this.selectColor(0);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        this.undo();
      }
    });
  }

  selectColor(colorId) {
    this.selectedColor = colorId;
    document.querySelectorAll(".color-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.color) === colorId);
    });
  }

  paintRegion(regionId, newColor, recordHistory = true) {
    const region = this.regions[regionId];
    if (!region || region.color === newColor) return;

    if (recordHistory) {
      this.history.push({ regionId, prevColor: region.color, nextColor: newColor });
      this.moveCount++;
    }

    region.color = newColor;
    if (this.hintRegionId === regionId) {
      this.hintRegionId = -1;
    }

    this._updateStatusUI();
    this.render();
    this._checkClearCondition();
  }

  undo() {
    if (this.history.length === 0 || this.isCleared) return;
    const last = this.history.pop();
    this.regions[last.regionId].color = last.prevColor;
    this.moveCount++;
    this._updateStatusUI();
    this.render();
  }

  resetColors() {
    if (this.regions.every((r) => r.color === 0)) return;
    this.regions.forEach((r) => (r.color = 0));
    this.history = [];
    this.moveCount = 0;
    this.isCleared = false;
    this.hintRegionId = -1;
    document.getElementById("clear-overlay").classList.add("hidden");
    this._updateStatusUI();
    this.render();
  }

  giveHint() {
    if (this.isCleared) return;

    let solution = FourColorSolver.solve(this.regions);

    if (!solution) {
      const blankRegions = this.regions.map((r) => ({ ...r, color: 0 }));
      solution = FourColorSolver.solve(blankRegions);
      if (!solution) return;

      const wrongRegion = this.regions.find((r, i) => r.color !== 0 && r.color !== solution[i]);
      if (wrongRegion) {
        this.hintRegionId = wrongRegion.id;
        this.paintRegion(wrongRegion.id, solution[wrongRegion.id]);
        return;
      }
    }

    const uncolored = this.regions.find((r) => r.color === 0);
    if (uncolored) {
      this.hintRegionId = uncolored.id;
      this.paintRegion(uncolored.id, solution[uncolored.id]);
    }
  }

  autoSolve() {
    if (this.isCleared) return;
    let solution = FourColorSolver.solve(this.regions);
    if (!solution) {
      const blankRegions = this.regions.map((r) => ({ ...r, color: 0 }));
      solution = FourColorSolver.solve(blankRegions);
    }
    if (!solution) return;

    this.regions.forEach((r, idx) => {
      r.color = solution[idx];
    });
    this.hintRegionId = -1;
    this.isCleared = true;
    this._updateStatusUI();
    this.render();
  }

  _getConflicts() {
    const conflicts = [];
    for (const edge of this.sharedEdges) {
      const cA = this.regions[edge.a].color;
      const cB = this.regions[edge.b].color;
      if (cA !== 0 && cA === cB) {
        conflicts.push(edge);
      }
    }
    return conflicts;
  }

  _updateStatusUI() {
    const total = this.regions.length;
    const painted = this.regions.filter((r) => r.color !== 0).length;
    const conflicts = this._getConflicts();

    document.getElementById("painted-count").textContent = painted;
    document.getElementById("total-count").textContent = total;
    document.getElementById("move-count").textContent = this.moveCount;

    const conflictEl = document.getElementById("conflict-count");
    conflictEl.textContent = conflicts.length;
    conflictEl.className = conflicts.length > 0 ? "conflict-warn" : "conflict-ok";
  }

  _checkClearCondition() {
    const allPainted = this.regions.every((r) => r.color !== 0);
    const conflicts = this._getConflicts();

    if (allPainted && conflicts.length === 0) {
      this.isCleared = true;

      // ★評価とベスト記録の更新
      const stars = this._calcStars(this.moveCount, this.regions.length);
      const prevBest = this.records.best[this.currentStage];
      const isNewRecord = !prevBest || this.moveCount < prevBest.moves;
      if (isNewRecord) {
        this.records.best[this.currentStage] = { moves: this.moveCount, stars };
        this._saveRecords();
      }
      document.getElementById("clear-stage-label").textContent =
        `STAGE ${this.currentStage} CLEAR!`;
      document.getElementById("clear-stars").textContent = this._starsText(stars);
      document.getElementById("clear-stats").textContent =
        `${this.regions.length}分割の盤面を ${this.moveCount}手で塗り分けました！`;
      document.getElementById("clear-record").textContent = isNewRecord
        ? (prevBest ? `新記録！（前回ベスト ${prevBest.moves}手）` : "ベスト記録を登録しました！")
        : `ベスト記録: ${prevBest.moves}手`;

      setTimeout(() => {
        if (this.isCleared) {
          document.getElementById("clear-overlay").classList.remove("hidden");
        }
      }, 400);
    }
  }

  _getLogicalPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = CONFIG.LOGICAL_WIDTH / rect.width;
    const scaleY = CONFIG.LOGICAL_HEIGHT / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY
    };
  }

  _findRegionAt(x, y) {
    for (const region of this.regions) {
      if (this._pointInPolygon(x, y, region.polygon)) {
        return region;
      }
    }
    return null;
  }

  _pointInPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > y) !== (yj > y)) &&
        (x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CONFIG.LOGICAL_WIDTH, CONFIG.LOGICAL_HEIGHT);

    // 1. 各多角形領域の塗りつぶしと基本境界線
    for (const region of this.regions) {
      const poly = region.polygon;
      if (poly.length === 0) continue;

      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();

      ctx.fillStyle = CONFIG.COLORS[region.color].fill;
      ctx.fill();

      // ホバーハイライト
      if (region.id === this.hoveredRegionId && !this.isCleared) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
        ctx.fill();
      }

      ctx.lineWidth = 2;
      ctx.strokeStyle = "#334155";
      ctx.stroke();

      // ヒント直後の領域に目印を表示
      if (region.id === this.hintRegionId) {
        ctx.save();
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 16px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("★", region.center.x, region.center.y);
        ctx.restore();
      }
    }

    // 2. 隣接重複している境界線を赤く太線で強調
    const conflicts = this._getConflicts();
    if (conflicts.length > 0) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#dc2626";
      for (const edge of conflicts) {
        ctx.beginPath();
        ctx.moveTo(edge.p1.x, edge.p1.y);
        ctx.lineTo(edge.p2.x, edge.p2.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

// 起動処理
window.addEventListener("DOMContentLoaded", () => {
  window.game = new FourColorGame();
});
