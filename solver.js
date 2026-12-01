"use strict";

const FourColorSolver = {
  /**
   * 現在の盤面状態（一部塗られている状態も可）から4色解を探索する
   * 解が存在する場合は色配列 [1..4] を返し、矛盾がある場合は null を返す
   */
  solve(regions) {
    const n = regions.length;
    const colors = regions.map((r) => r.color);

    // 初期状態にすでに隣接重複があるかチェック
    for (let i = 0; i < n; i++) {
      if (colors[i] === 0) continue;
      for (const nb of regions[i].neighbors) {
        if (colors[nb] === colors[i]) return null;
      }
    }

    const backtrack = () => {
      // 未着色の中で使用可能な色数が最も少ない領域（MRV）を選択
      let target = -1;
      let minOptions = 5;
      let bestAvailable = [];

      for (let i = 0; i < n; i++) {
        if (colors[i] !== 0) continue;
        const used = new Set();
        for (const nb of regions[i].neighbors) {
          if (colors[nb] !== 0) used.add(colors[nb]);
        }
        const available = [1, 2, 3, 4].filter((c) => !used.has(c));
        if (available.length === 0) return false; // 行き止まり
        if (available.length < minOptions) {
          minOptions = available.length;
          target = i;
          bestAvailable = available;
        }
      }

      // すべて塗り終えた
      if (target === -1) return true;

      for (const c of bestAvailable) {
        colors[target] = c;
        if (backtrack()) return true;
        colors[target] = 0;
      }
      return false;
    };

    return backtrack() ? colors : null;
  }
};
