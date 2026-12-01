"use strict";

const CONFIG = {
  // 論理座標サイズ（高DPI環境でも座標計算を統一するため固定）
  LOGICAL_WIDTH: 800,
  LOGICAL_HEIGHT: 600,
  // ステージ設定
  INITIAL_STAGE: 1,
  STORAGE_KEY: "four_color_puzzle_progress_v1",
  // ステージごとのベスト記録（最少手数と★評価）と解放済みステージの保存キー
  RECORDS_KEY: "four_color_puzzle_records_v1",
  // カラーパレット定義（0は未着色）
  COLORS: {
    0: { fill: "#ffffff", name: "未着色" },
    1: { fill: "#fca5a5", stroke: "#ef4444", name: "赤" },
    2: { fill: "#93c5fd", stroke: "#3b82f6", name: "青" },
    3: { fill: "#6ee7b7", stroke: "#10b981", name: "緑" },
    4: { fill: "#fcd34d", stroke: "#f59e0b", name: "黄" }
  },
  // Lloyd緩和の反復回数（増やすほど領域の大きさが均一になる）
  RELAXATION_STEPS: 3,
  // 辺共有とみなす最小接触長（点接触を除外するしきい値）
  MIN_SHARED_EDGE_LENGTH: 4.0
};
