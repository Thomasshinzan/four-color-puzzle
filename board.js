"use strict";

const BoardGenerator = {
  /**
   * 指定された領域数（ステージ番号）でランダムな多角形分割盤面を生成する
   */
  generate(regionCount, width, height) {
    const count = Math.max(1, Math.floor(regionCount));

    // ステージ1（1分割）は長方形全体をそのまま1領域とする
    if (count === 1) {
      const rectPoly = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height }
      ];
      return {
        regions: [{
          id: 0,
          polygon: rectPoly,
          center: { x: width / 2, y: height / 2 },
          color: 0,
          neighbors: []
        }],
        sharedEdges: []
      };
    }

    let sites = this._createInitialSites(count, width, height);
    let cells = [];

    // Lloyd緩和法でボロノイ領域を整形
    for (let step = 0; step <= CONFIG.RELAXATION_STEPS; step++) {
      cells = this._computeVoronoiCells(sites, width, height);
      if (step < CONFIG.RELAXATION_STEPS) {
        sites = cells.map((poly, idx) => this._polygonCentroid(poly) || sites[idx]);
      }
    }

    // 隣接グラフ（辺を共有する領域ペア）の構築
    const { adjacency, sharedEdges } = this._buildAdjacencyGraph(cells);

    // 各領域オブジェクトの構築
    const regions = cells.map((polygon, id) => ({
      id,
      polygon,
      center: this._polygonCentroid(polygon) || sites[id],
      color: 0,
      neighbors: Array.from(adjacency[id])
    }));

    return { regions, sharedEdges };
  },

  /**
   * 少ない母点数でも重なりが起きないよう最小距離を確保してランダム配置
   */
  _createInitialSites(count, width, height) {
    const sites = [];
    const margin = Math.min(40, width * 0.1);
    const minDist = Math.min(width, height) / (Math.sqrt(count) * 2.2);

    for (let i = 0; i < count; i++) {
      let candidate = null;
      for (let attempt = 0; attempt < 30; attempt++) {
        const x = margin + Math.random() * (width - margin * 2);
        const y = margin + Math.random() * (height - margin * 2);
        const tooClose = sites.some((s) => Math.hypot(s.x - x, s.y - y) < minDist);
        candidate = { x, y };
        if (!tooClose) break;
      }
      sites.push(candidate);
    }
    return sites;
  },

  /**
   * 半平面クリッピングによる厳密なボロノイ多角形計算
   */
  _computeVoronoiCells(sites, width, height) {
    const baseRect = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height }
    ];

    return sites.map((siteA, i) => {
      let poly = baseRect.slice();
      for (let j = 0; j < sites.length; j++) {
        if (i === j) continue;
        const siteB = sites[j];
        const midX = (siteA.x + siteB.x) / 2;
        const midY = (siteA.y + siteB.y) / 2;
        const nx = siteA.x - siteB.x;
        const ny = siteA.y - siteB.y;
        poly = this._clipPolygonByHalfPlane(poly, midX, midY, nx, ny);
        if (poly.length === 0) break;
      }
      return poly;
    });
  },

  /**
   * Sutherland-Hodgman法による半平面クリッピング
   */
  _clipPolygonByHalfPlane(poly, px, py, nx, ny) {
    const result = [];
    const len = poly.length;
    if (len === 0) return result;

    const isInside = (pt) => (pt.x - px) * nx + (pt.y - py) * ny >= 0;

    for (let i = 0; i < len; i++) {
      const curr = poly[i];
      const prev = poly[(i + len - 1) % len];
      const currIn = isInside(curr);
      const prevIn = isInside(prev);

      if (currIn !== prevIn) {
        const dPrev = (prev.x - px) * nx + (prev.y - py) * ny;
        const dCurr = (curr.x - px) * nx + (curr.y - py) * ny;
        const t = dPrev / (dPrev - dCurr);
        result.push({
          x: prev.x + t * (curr.x - prev.x),
          y: prev.y + t * (curr.y - prev.y)
        });
      }
      if (currIn) {
        result.push(curr);
      }
    }
    return result;
  },

  _polygonCentroid(poly) {
    if (!poly || poly.length === 0) return null;
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const cross = p1.x * p2.y - p2.x * p1.y;
      area += cross;
      cx += (p1.x + p2.x) * cross;
      cy += (p1.y + p2.y) * cross;
    }
    if (Math.abs(area) < 1e-5) {
      const sum = poly.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
      return { x: sum.x / poly.length, y: sum.y / poly.length };
    }
    area *= 0.5;
    return { x: cx / (6 * area), y: cy / (6 * area) };
  },

  /**
   * 辺同士の重なり長さを計算し、線分で接する隣接関係のみを抽出
   */
  _buildAdjacencyGraph(cells) {
    const n = cells.length;
    const adjacency = Array.from({ length: n }, () => new Set());
    const sharedEdges = [];

    for (let i = 0; i < n; i++) {
      const polyA = cells[i];
      for (let j = i + 1; j < n; j++) {
        const polyB = cells[j];
        const overlap = this._findSharedSegment(polyA, polyB);
        if (overlap) {
          adjacency[i].add(j);
          adjacency[j].add(i);
          sharedEdges.push({
            a: i,
            b: j,
            p1: overlap.p1,
            p2: overlap.p2
          });
        }
      }
    }
    return { adjacency, sharedEdges };
  },

  _findSharedSegment(polyA, polyB) {
    for (let i = 0; i < polyA.length; i++) {
      const a1 = polyA[i];
      const a2 = polyA[(i + 1) % polyA.length];
      for (let j = 0; j < polyB.length; j++) {
        const b1 = polyB[j];
        const b2 = polyB[(j + 1) % polyB.length];
        const seg = this._segmentOverlap(a1, a2, b1, b2);
        if (seg) return seg;
      }
    }
    return null;
  },

  _segmentOverlap(a1, a2, b1, b2) {
    const dx = a2.x - a1.x;
    const dy = a2.y - a1.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return null;
    const len = Math.sqrt(lenSq);
    const ux = dx / len;
    const uy = dy / len;

    // b1, b2 が直線 a1-a2 上にあるか（法線距離チェック）
    const dist1 = Math.abs((b1.x - a1.x) * uy - (b1.y - a1.y) * ux);
    const dist2 = Math.abs((b2.x - a1.x) * uy - (b2.y - a1.y) * ux);
    if (dist1 > 1.0 || dist2 > 1.0) return null;

    // 直線上の射影区間 [0, len] と [t1, t2] の重なりを計算
    const t1 = (b1.x - a1.x) * ux + (b1.y - a1.y) * uy;
    const t2 = (b2.x - a1.x) * ux + (b2.y - a1.y) * uy;
    const minT = Math.max(0, Math.min(t1, t2));
    const maxT = Math.min(len, Math.max(t1, t2));

    if (maxT - minT >= CONFIG.MIN_SHARED_EDGE_LENGTH) {
      return {
        p1: { x: a1.x + ux * minT, y: a1.y + uy * minT },
        p2: { x: a1.x + ux * maxT, y: a1.y + uy * maxT }
      };
    }
    return null;
  }
};
