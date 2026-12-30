/* ==========================================================
 * 냥이 퀸즈 - 유일해 퍼즐 생성기 & 솔버
 * 규칙:
 *  1. 색깔 영역마다 고양이 1마리
 *  2. 가로·세로 줄마다 고양이 1마리
 *  3. 주변 8칸(대각선 포함)엔 다른 고양이가 올 수 없음
 *  4. 모든 퍼즐은 상하좌우로 연결된 영역 + 정확히 1개의 유일해 보장
 * ========================================================== */
(function (global) {
  "use strict";

  // 난이도별 프리셋 메타
  const DIFFICULTIES = {
    5: { size: 5, label: "입문", sub: "5×5", maxSingle: 1, minAreaTarget: 2 },
    6: { size: 6, label: "초급", sub: "6×6", maxSingle: 1, minAreaTarget: 2 },
    7: { size: 7, label: "중급", sub: "7×7", maxSingle: 1, minAreaTarget: 2 },
    8: { size: 8, label: "도전", sub: "8×8", maxSingle: 1, minAreaTarget: 2 },
    9: { size: 9, label: "마스터", sub: "9×9", maxSingle: 2, minAreaTarget: 2 },
  };

  function shuffle(arr, rng) {
    const r = rng || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  // 시드 기반 PRNG (필요시 결정론적 생성)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 1. 무작위 유효 고양이 배치 (행 r -> 열 sol[r])
  function randomPlacement(n, rng) {
    const cols = new Array(n).fill(-1);
    const usedCol = new Uint8Array(n);

    function bt(row) {
      if (row === n) return true;
      const candidates = [];
      for (let c = 0; c < n; c++) {
        if (usedCol[c]) continue;
        if (row > 0 && Math.abs(cols[row - 1] - c) <= 1) continue;
        candidates.push(c);
      }
      shuffle(candidates, rng);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        cols[row] = c;
        usedCol[c] = 1;
        if (bt(row + 1)) return true;
        usedCol[c] = 0;
        cols[row] = -1;
      }
      return false;
    }

    return bt(0) ? cols : null;
  }

  // 2. 영역 연결성 검사 (4-연결)
  function isAllRegionsConnected(grid) {
    const n = grid.length;
    const seen = new Uint8Array(n * n);
    const counts = new Int32Array(n);
    const total = new Int32Array(n);

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const id = grid[r][c];
        if (id < 0 || id >= n) return false;
        total[id]++;
      }
    }
    for (let id = 0; id < n; id++) {
      if (total[id] === 0) return false;
    }

    const q = new Int32Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        if (seen[idx]) continue;
        const id = grid[r][c];
        if (counts[id] > 0) return false; // 이미 같은 id 컴포넌트가 존재함 -> 끊겨있음
        let head = 0;
        let tail = 0;
        q[tail++] = idx;
        seen[idx] = 1;
        while (head < tail) {
          const cur = q[head++];
          counts[id]++;
          const cr = (cur / n) | 0;
          const cc = cur % n;
          if (cr > 0 && !seen[cur - n] && grid[cr - 1][cc] === id) {
            seen[cur - n] = 1;
            q[tail++] = cur - n;
          }
          if (cr + 1 < n && !seen[cur + n] && grid[cr + 1][cc] === id) {
            seen[cur + n] = 1;
            q[tail++] = cur + n;
          }
          if (cc > 0 && !seen[cur - 1] && grid[cr][cc - 1] === id) {
            seen[cur - 1] = 1;
            q[tail++] = cur - 1;
          }
          if (cc + 1 < n && !seen[cur + 1] && grid[cr][cc + 1] === id) {
            seen[cur + 1] = 1;
            q[tail++] = cur + 1;
          }
        }
      }
    }
    for (let id = 0; id < n; id++) {
      if (counts[id] !== total[id]) return false;
    }
    return true;
  }

  // 3. MRV 백트래킹 솔버 (최대 limit개 해 수집)
  function solveRegions(grid, limit) {
    const maxSols = limit || 2;
    const n = grid.length;
    const solutions = [];
    const placement = new Int32Array(n).fill(-1);
    const rowUsed = new Uint8Array(n);
    const colUsed = new Uint8Array(n);
    const regUsed = new Uint8Array(n);
    // blocked[r*n+c]: 현재까지 놓인 고양이들에 의해 차단된 횟수
    const blocked = new Int32Array(n * n);

    const regionCells = Array.from({ length: n }, () => []);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        regionCells[grid[r][c]].push(r * n + c);
      }
    }

    function place(r, c, delta) {
      const reg = grid[r][c];
      if (delta === 1) {
        rowUsed[r] = 1;
        colUsed[c] = 1;
        regUsed[reg] = 1;
        placement[r] = c;
      } else {
        rowUsed[r] = 0;
        colUsed[c] = 0;
        regUsed[reg] = 0;
        placement[r] = -1;
      }
      // 행/열/주변8칸 차단 카운트 업데이트
      for (let cc = 0; cc < n; cc++) blocked[r * n + cc] += delta;
      for (let rr = 0; rr < n; rr++) blocked[rr * n + c] += delta;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= n) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= n) continue;
          blocked[rr * n + cc] += delta;
        }
      }
    }

    function search(placedCount) {
      if (solutions.length >= maxSols) return;
      if (placedCount === n) {
        solutions.push(Array.from(placement));
        return;
      }

      // MRV: 남은 행/열/영역 중 가능한 칸이 가장 적은 그룹 선택
      let bestList = null;
      let bestLen = 1e9;

      for (let r = 0; r < n; r++) {
        if (rowUsed[r]) continue;
        const list = [];
        for (let c = 0; c < n; c++) {
          const idx = r * n + c;
          if (!colUsed[c] && !regUsed[grid[r][c]] && blocked[idx] === 0) {
            list.push(idx);
          }
        }
        if (list.length === 0) return;
        if (list.length < bestLen) {
          bestLen = list.length;
          bestList = list;
          if (bestLen === 1) break;
        }
      }

      if (bestLen > 1) {
        for (let c = 0; c < n; c++) {
          if (colUsed[c]) continue;
          const list = [];
          for (let r = 0; r < n; r++) {
            const idx = r * n + c;
            if (!rowUsed[r] && !regUsed[grid[r][c]] && blocked[idx] === 0) {
              list.push(idx);
            }
          }
          if (list.length === 0) return;
          if (list.length < bestLen) {
            bestLen = list.length;
            bestList = list;
            if (bestLen === 1) break;
          }
        }
      }

      if (bestLen > 1) {
        for (let reg = 0; reg < n; reg++) {
          if (regUsed[reg]) continue;
          const cells = regionCells[reg];
          const list = [];
          for (let i = 0; i < cells.length; i++) {
            const idx = cells[i];
            const r = (idx / n) | 0;
            const c = idx % n;
            if (!rowUsed[r] && !colUsed[c] && blocked[idx] === 0) {
              list.push(idx);
            }
          }
          if (list.length === 0) return;
          if (list.length < bestLen) {
            bestLen = list.length;
            bestList = list;
            if (bestLen === 1) break;
          }
        }
      }

      for (let i = 0; i < bestList.length; i++) {
        const idx = bestList[i];
        const r = (idx / n) | 0;
        const c = idx % n;
        place(r, c, 1);
        search(placedCount + 1);
        place(r, c, -1);
        if (solutions.length >= maxSols) return;
      }
    }

    search(0);
    return solutions;
  }

  // 4. 영역 확장 생성 (그림처럼 예쁘고 통통한 덩어리 + 자연스러운 비대칭)
  function growRegionsFromSolution(n, sol, rng, styleBias) {
    const grid = Array.from({ length: n }, () => new Int32Array(n).fill(-1));
    const sizes = new Int32Array(n);
    const remaining = n * n - n;

    // 영역마다 씨앗 배치
    for (let r = 0; r < n; r++) {
      grid[r][sol[r]] = r;
      sizes[r] = 1;
    }

    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];

    // 영역별 목표 크기 느낌을 다양화 (너무 균일하면 밋밋, 너무 극단적이면 재미 감소)
    const targetWeights = new Array(n);
    for (let i = 0; i < n; i++) {
      targetWeights[i] = 0.55 + rng() * 1.15;
    }

    // 영역별 "네모/덩어리 선호도"
    let filled = n;
    while (filled < n * n) {
      const candidates = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (grid[r][c] !== -1) continue;
          const adjMap = new Map();
          for (let d = 0; d < 4; d++) {
            const nr = r + dirs[d][0];
            const nc = c + dirs[d][1];
            if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
              const id = grid[nr][nc];
              if (id !== -1) {
                adjMap.set(id, (adjMap.get(id) || 0) + 1);
              }
            }
          }
          if (adjMap.size === 0) continue;
          adjMap.forEach((sameNeighbors, id) => {
            // 작은 영역 우선 + 같은 색 이웃이 많을수록(통통하게) 선호 + 약간의 랜덤
            const sizeFactor = Math.max(0.25, targetWeights[id] * n - sizes[id] * 0.72);
            const blobFactor = sameNeighbors === 1 ? 1.0 : sameNeighbors === 2 ? 2.4 : 4.2;
            const noise = 0.25 + rng() * (styleBias || 2.1);
            const weight = sizeFactor * blobFactor * noise;
            candidates.push({ r, c, id, weight });
          });
        }
      }

      if (candidates.length === 0) return null;

      // 가중 랜덤 선택
      let totalW = 0;
      for (let i = 0; i < candidates.length; i++) totalW += candidates[i].weight;
      let pick = rng() * totalW;
      let chosen = candidates[candidates.length - 1];
      for (let i = 0; i < candidates.length; i++) {
        pick -= candidates[i].weight;
        if (pick <= 0) {
          chosen = candidates[i];
          break;
        }
      }

      grid[chosen.r][chosen.c] = chosen.id;
      sizes[chosen.id]++;
      filled++;
    }

    // 일반 배열로 변환
    return grid.map((row) => Array.from(row));
  }

  // 영역을 1칸씩 수리하여 다중해 깨뜨리기
  function isRegionStillConnectedAfterRemoval(grid, r, c) {
    const n = grid.length;
    const id = grid[r][c];
    const startCells = [];
    let total = 0;
    for (let rr = 0; rr < n; rr++) {
      for (let cc = 0; cc < n; cc++) {
        if ((rr !== r || cc !== c) && grid[rr][cc] === id) {
          total++;
          if (startCells.length === 0) startCells.push(rr * n + cc);
        }
      }
    }
    if (total === 0) return false;
    const seen = new Uint8Array(n * n);
    const q = new Int32Array(n * n);
    let head = 0;
    let tail = 0;
    q[tail++] = startCells[0];
    seen[startCells[0]] = 1;
    let cnt = 0;
    while (head < tail) {
      const cur = q[head++];
      cnt++;
      const cr = (cur / n) | 0;
      const cc = cur % n;
      if (cr > 0 && !seen[cur - n] && (cr - 1 !== r || cc !== c) && grid[cr - 1][cc] === id) {
        seen[cur - n] = 1;
        q[tail++] = cur - n;
      }
      if (cr + 1 < n && !seen[cur + n] && (cr + 1 !== r || cc !== c) && grid[cr + 1][cc] === id) {
        seen[cur + n] = 1;
        q[tail++] = cur + n;
      }
      if (cc > 0 && !seen[cur - 1] && (cr !== r || cc - 1 !== c) && grid[cr][cc - 1] === id) {
        seen[cur - 1] = 1;
        q[tail++] = cur - 1;
      }
      if (cc + 1 < n && !seen[cur + 1] && (cr !== r || cc + 1 !== c) && grid[cr][cc + 1] === id) {
        seen[cur + 1] = 1;
        q[tail++] = cur + 1;
      }
    }
    return cnt === total;
  }

  function countSingletons(grid) {
    const n = grid.length;
    const counts = new Int32Array(n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) counts[grid[r][c]]++;
    }
    let single = 0;
    for (let i = 0; i < n; i++) if (counts[i] === 1) single++;
    return single;
  }

  // 영역 색 ID를 위→아래, 왼쪽→오른쪽 등장 순으로 정렬하고 인접 영역이 서로 다른 색상 팔레트 인덱스를 받게 재매핑
  function prettifyRegionColors(grid, sol) {
    const n = grid.length;
    // 인접 그래프 구축
    const adj = Array.from({ length: n }, () => new Set());
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const a = grid[r][c];
        if (r + 1 < n && grid[r + 1][c] !== a) {
          adj[a].add(grid[r + 1][c]);
          adj[grid[r + 1][c]].add(a);
        }
        if (c + 1 < n && grid[r][c + 1] !== a) {
          adj[a].add(grid[r][c + 1]);
          adj[grid[r][c + 1]].add(a);
        }
      }
    }

    // 첫 등장 순서대로 정렬(그림처럼 좌상단 연보라, 상단중앙 연두, 우상단 연분홍... 자연스럽게 배치)
    const firstPos = new Array(n).fill(1e9);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const id = grid[r][c];
        if (firstPos[id] === 1e9) firstPos[id] = r * n + c;
      }
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => firstPos[a] - firstPos[b]);
    const colorMap = new Array(n);
    order.forEach((origId, newId) => {
      colorMap[origId] = newId;
    });

    const out = grid.map((row) => row.map((id) => colorMap[id]));
    const newSol = sol.slice();
    return { regions: out, solution: newSol };
  }

  // 인접 색상이 너무 비슷하지 않도록 그래프 컬러링 기반 최적화 (팔레트 인덱스 0..n-1)
  function optimizeColorContrast(regions) {
    const n = regions.length;
    // 팔레트에서 시각적으로 가까운 쌍 (페널티)
    // 0 연보라, 1 연두, 2 연분홍, 3 노랑, 4 자주핑크, 5 하늘, 6 초록, 7 코랄, 8 민트, 9 카라멜
    const closePairs = new Set(["1-6", "6-1", "2-4", "4-2", "5-8", "8-5", "2-7", "7-2", "3-7", "7-3"]);

    const adj = Array.from({ length: n }, () => new Set());
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const a = regions[r][c];
        if (r + 1 < n && regions[r + 1][c] !== a) {
          adj[a].add(regions[r + 1][c]);
          adj[regions[r + 1][c]].add(a);
        }
        if (c + 1 < n && regions[r][c + 1] !== a) {
          adj[a].add(regions[r][c + 1]);
          adj[regions[r][c + 1]].add(a);
        }
      }
    }

    const perm = Array.from({ length: n }, (_, i) => i);
    function score(p) {
      let s = 0;
      for (let a = 0; a < n; a++) {
        adj[a].forEach((b) => {
          if (b > a && closePairs.has(p[a] + "-" + p[b])) s++;
        });
      }
      return s;
    }

    let bestScore = score(perm);
    // 간단한 그리디 스왑 개선 (최대 60회)
    for (let pass = 0; pass < 3 && bestScore > 0; pass++) {
      for (let i = 0; i < n && bestScore > 0; i++) {
        for (let j = i + 1; j < n && bestScore > 0; j++) {
          const tmp = perm[i];
          perm[i] = perm[j];
          perm[j] = tmp;
          const sc = score(perm);
          if (sc < bestScore) {
            bestScore = sc;
          } else {
            perm[j] = perm[i];
            perm[i] = tmp;
          }
        }
      }
    }
    return regions.map((row) => row.map((id) => perm[id]));
  }

  // 5. 메인 유일해 퍼즐 생성 함수
  function generatePuzzle(size, options) {
    const opts = options || {};
    const n = size || 8;
    const cfg = DIFFICULTIES[n] || { size: n, maxSingle: 1, minAreaTarget: 2 };
    const rng = opts.seed !== undefined ? mulberry32(opts.seed) : Math.random;
    const maxAttempts = opts.maxAttempts || (n <= 7 ? 240 : n === 8 ? 360 : 520);
    const maxSingles = opts.maxSingles !== undefined ? opts.maxSingles : cfg.maxSingle;

    let bestFallback = null;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const sol = randomPlacement(n, rng);
      if (!sol) continue;

      const bias = 1.6 + (attempt % 4) * 0.55;
      const grid = growRegionsFromSolution(n, sol, rng, bias);
      if (!grid) continue;

      let sols = solveRegions(grid, 2);

      // 다중해라면 최대 28회 스마트 수리로 유일해 유도!
      if (sols.length === 2) {
        const work = grid.map((r) => r.slice());
        for (let fix = 0; fix < 28 && sols.length === 2; fix++) {
          const alt = sols[0].every((v, i) => v === sol[i]) ? sols[1] : sols[0];
          // alt와 sol이 다른 행의 alt 칸을 주변 다른 영역으로 넘기면 alt 해를 직접 깨뜨릴 수 있음!
          const diffRows = [];
          for (let r = 0; r < n; r++) {
            if (alt[r] !== sol[r]) diffRows.push(r);
          }
          shuffle(diffRows, rng);

          let changed = false;
          for (let i = 0; i < diffRows.length && !changed; i++) {
            const r = diffRows[i];
            const c = alt[r];
            const curId = work[r][c];
            // 원래 정답 칸은 건드리면 안 됨 (sol[r] !== c 보장됨)
            if (!isRegionStillConnectedAfterRemoval(work, r, c)) continue;

            const neighbors = [];
            for (let d = 0; d < 4; d++) {
              const nr = r + dirs[d][0];
              const nc = c + dirs[d][1];
              if (nr >= 0 && nr < n && nc >= 0 && nc < n && work[nr][nc] !== curId) {
                neighbors.push(work[nr][nc]);
              }
            }
            if (neighbors.length === 0) continue;
            shuffle(neighbors, rng);
            const prevId = work[r][c];
            work[r][c] = neighbors[0];
            const nextSols = solveRegions(work, 2);
            if (nextSols.length === 1) {
              sols = nextSols;
              changed = true;
            } else if (nextSols.length === 2) {
              // 유지하되 계속 좁히기
              sols = nextSols;
              changed = true;
            } else {
              work[r][c] = prevId;
            }
          }
          if (!changed) break;
        }

        if (sols.length === 1 && isAllRegionsConnected(work)) {
          const singles = countSingletons(work);
          const pretty = optimizeColorContrast(prettifyRegionColors(work, sols[0]).regions);
          const result = {
            size: n,
            regions: pretty,
            solution: sols[0],
            singles,
          };
          if (singles <= maxSingles) return result;
          if (!bestFallback || singles < bestFallback.singles) {
            bestFallback = result;
          }
        }
        continue;
      }

      if (sols.length === 1 && isAllRegionsConnected(grid)) {
        const singles = countSingletons(grid);
        const pretty = optimizeColorContrast(prettifyRegionColors(grid, sols[0]).regions);
        const result = {
          size: n,
          regions: pretty,
          solution: sols[0],
          singles,
        };
        if (singles <= maxSingles) return result;
        if (!bestFallback || singles < bestFallback.singles) {
          bestFallback = result;
        }
      }
    }

    // fallback도 반드시 유일해 검증 통과한 것만 반환
    if (bestFallback) return bestFallback;

    // 극단적 상황 안전망: 1칸짜리 제한 없이 다시 시도
    return generatePuzzle(n, {
      maxAttempts: 400,
      maxSingles: n,
      seed: opts.seed !== undefined ? opts.seed + 9973 : undefined,
    });
  }

  // 6. 규칙 위반 검사 (자유 모드 / 디버그용)
  function findConflicts(size, cats) {
    // cats: array of {r, c}
    const conflictSet = new Set();
    for (let i = 0; i < cats.length; i++) {
      for (let j = i + 1; j < cats.length; j++) {
        const a = cats[i];
        const b = cats[j];
        if (
          a.r === b.r ||
          a.c === b.c ||
          a.reg === b.reg ||
          (Math.abs(a.r - b.r) <= 1 && Math.abs(a.c - b.c) <= 1)
        ) {
          conflictSet.add(a.r + "," + a.c);
          conflictSet.add(b.r + "," + b.c);
        }
      }
    }
    return conflictSet;
  }

  // 검증된 초기 8×8 / 기본 스테이지 시드 (빠르고 예쁜 시작 보드)
  // 로드 시 항상 solveRegions로 유일해 재확인 가능
  const SEED_STAGES = {
    5: [101, 202, 303],
    6: [601, 602, 603],
    7: [701, 702, 703],
    8: [811, 824, 837],
    9: [905, 918, 929],
  };

  // 보드 전체에 대해 모든 행/열/영역/주변8칸 자동 검증
  function verifyPuzzle(puzzle) {
    if (!puzzle || !puzzle.regions || !puzzle.solution) return false;
    const n = puzzle.regions.length;
    if (puzzle.solution.length !== n) return false;
    if (!isAllRegionsConnected(puzzle.regions)) return false;
    const sols = solveRegions(puzzle.regions, 2);
    if (sols.length !== 1) return false;
    for (let r = 0; r < n; r++) {
      if (sols[0][r] !== puzzle.solution[r]) return false;
    }
    return true;
  }

  global.CatQueensPuzzle = {
    DIFFICULTIES,
    SEED_STAGES,
    generatePuzzle,
    solveRegions,
    isAllRegionsConnected,
    findConflicts,
    verifyPuzzle,
  };
})(window);
