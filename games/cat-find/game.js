/* ==========================================================
 * 고양이를 찾아라 - 메인 게임 컨트롤러
 * ========================================================== */
(function () {
  "use strict";

  const Puzzle = window.CatQueensPuzzle;
  const STORAGE_KEY = "cat_queens_save_v1";

  // 에셋 사전 로드 (첫 클릭 시 깜빡임 방지)
  [
    "assets/cat.png",
    "assets/cat_win.png",
    "assets/ico_dice.png",
    "assets/ico_undo.png",
    "assets/ico_restart.png",
    "assets/ico_x.png",
  ].forEach((src) => {
    const img = new Image();
    img.src = src;
  });

  // 효과음 합성기 (Web Audio API)
  const Sound = {
    ctx: null,
    enabled: true,
    ensure() {
      if (!this.enabled) return null;
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
        }
        if (this.ctx.state === "suspended") this.ctx.resume();
        return this.ctx;
      } catch (e) {
        return null;
      }
    },
    tone(freq, dur, type, vol, startOffset, endFreq) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime + (startOffset || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol || 0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    },
    playX(adding) {
      if (adding) this.tone(420, 0.06, "triangle", 0.085, 0, 320);
      else this.tone(300, 0.05, "sine", 0.065, 0, 240);
    },
    playCat() {
      this.tone(523.25, 0.11, "triangle", 0.1, 0);
      this.tone(659.25, 0.13, "triangle", 0.09, 0.05);
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime + 0.07;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(590, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.075);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.24);
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1100, now);
      filter.Q.value = 1.6;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.13, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    },
    playWin() {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
        this.tone(n, 0.28, "triangle", 0.13, i * 0.09);
      });
      this.tone(1318.5, 0.45, "sine", 0.1, 0.36);
    },
  };

  // 커스텀 스피커 SVG (이모지 대체)
  const SOUND_SVG_ON = `
    <path d="M5 9.5H8.5L13 5.5V18.5L8.5 14.5H5V9.5Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M16.2 8.8a4.5 4.5 0 0 1 0 6.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M18.8 6.4a8 8 0 0 1 0 11.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  `;
  const SOUND_SVG_OFF = `
    <path d="M5 9.5H8.5L13 5.5V18.5L8.5 14.5H5V9.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    <line x1="16.5" y1="9.5" x2="21" y2="14.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="21" y1="9.5" x2="16.5" y2="14.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
  `;

  // DOM 참조
  const el = {
    stageBadge: document.getElementById("stage-badge"),
    timer: document.getElementById("timer-display"),
    btnSound: document.getElementById("btn-sound"),
    soundSvg: document.getElementById("sound-svg"),
    btnBorder: document.getElementById("btn-border"),
    catCurrent: document.getElementById("cat-current"),
    catTotal: document.getElementById("cat-total"),
    toast: document.getElementById("toast-message"),
    boardWrapper: document.getElementById("board-wrapper"),
    board: document.getElementById("board"),
    dangerRing: document.getElementById("danger-ring"),
    modeBtns: document.querySelectorAll(".mode-btn"),
    btnUndo: document.getElementById("btn-undo"),
    btnAutoX: document.getElementById("btn-autox"),
    btnRestart: document.getElementById("btn-restart"),
    btnNew: document.getElementById("btn-new"),
    sizeBtns: document.querySelectorAll(".size-btn"),
    statSolved: document.getElementById("stat-solved"),
    statBest: document.getElementById("stat-best"),
    modal: document.getElementById("result-modal"),
    modalTitle: document.getElementById("modal-title"),
    modalSub: document.getElementById("modal-sub"),
    modalStars: document.getElementById("modal-stars"),
    modalTime: document.getElementById("modal-time"),
    modalSize: document.getElementById("modal-size"),
    modalRetry: document.getElementById("modal-retry"),
    modalNext: document.getElementById("modal-next"),
    confettiCanvas: document.getElementById("confetti-canvas"),
  };

  // 게임 상태
  const state = {
    size: 8,
    stageNum: 1,
    puzzle: null,
    userGrid: [],       // 0=빈칸, 1=수동X, 3=고양이
    autoX: [],          // boolean[][]
    mode: "cycle",      // "cycle" | "x" | "cat"
    autoXEnabled: true,
    strongBorders: false,
    soundEnabled: true,
    history: [],
    elapsedSec: 0,
    timerId: null,
    status: "playing",  // "playing" | "won"
    dangerTimer: null,
    toastTimer: null,
    pointerDown: false,
    pointerId: null,
    dragStartCell: null,
    dragAction: null,
    dragMoved: false,
    dragHistoryPushed: false,
    dragVisited: new Set(),
    stats: {
      solved: 0,
      bestTimes: {},
    },
  };

  // 손그림 고양이 스티커 이미지
  function catImgHtml() {
    return `<img src="assets/cat.png" alt="고양이" class="cat-sprite" draggable="false" />`;
  }

  // 살짝 유기적인 손그림 분필 X 마크
  function xSvg() {
    return `<svg class="x-mark" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path d="M23 24 Q49 48 77 77" />
      <path d="M77 23 Q51 50 22 77" />
    </svg>`;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function saveSettingsAndStats() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          stats: state.stats,
          prefs: {
            autoXEnabled: state.autoXEnabled,
            strongBorders: state.strongBorders,
            soundEnabled: state.soundEnabled,
            mode: state.mode,
          },
          size: state.size,
          stageNum: state.stageNum,
        })
      );
    } catch (e) {
      // 저장 불가 환경 무시
    }
  }

  function loadSettingsAndStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.stats) {
        state.stats.solved = Number(data.stats.solved) || 0;
        state.stats.bestTimes = data.stats.bestTimes || {};
      }
      if (data.prefs) {
        if (typeof data.prefs.autoXEnabled === "boolean") state.autoXEnabled = data.prefs.autoXEnabled;
        if (typeof data.prefs.strongBorders === "boolean") state.strongBorders = data.prefs.strongBorders;
        if (typeof data.prefs.soundEnabled === "boolean") state.soundEnabled = data.prefs.soundEnabled;
        if (["cycle", "x", "cat"].includes(data.prefs.mode)) state.mode = data.prefs.mode;
      }
    } catch (e) {
      // 손상된 데이터 무시
    }
  }

  function showToast(msg, durationMs) {
    clearTimeout(state.toastTimer);
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    state.toastTimer = setTimeout(() => {
      el.toast.classList.remove("show");
    }, durationMs || 2000);
  }

  // 놓인 고양이 기준 자동 X 계산
  function recomputeAutoX() {
    const n = state.size;
    const auto = Array.from({ length: n }, () => new Array(n).fill(false));
    if (!state.autoXEnabled || !state.puzzle) {
      state.autoX = auto;
      return;
    }
    const regions = state.puzzle.regions;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (state.userGrid[r][c] !== 3) continue;
        const reg = regions[r][c];
        for (let k = 0; k < n; k++) {
          if (k !== c) auto[r][k] = true;
          if (k !== r) auto[k][c] = true;
        }
        for (let rr = 0; rr < n; rr++) {
          for (let cc = 0; cc < n; cc++) {
            if ((rr !== r || cc !== c) && regions[rr][cc] === reg) auto[rr][cc] = true;
          }
        }
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n) auto[nr][nc] = true;
          }
        }
      }
    }
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (state.userGrid[r][c] === 3) auto[r][c] = false;
      }
    }
    state.autoX = auto;
  }

  function pushHistory() {
    state.history.push({ userGrid: state.userGrid.map((row) => row.slice()) });
    if (state.history.length > 100) state.history.shift();
    updateUndoBtn();
  }

  function undo() {
    if (state.status !== "playing") return;
    if (state.history.length === 0) {
      showToast("되돌릴 칸이 없어요", 1200);
      return;
    }
    const prev = state.history.pop();
    state.userGrid = prev.userGrid;
    recomputeAutoX();
    renderBoardState();
    updateHud();
    updateUndoBtn();
    Sound.playX(false);
  }

  function updateUndoBtn() {
    el.btnUndo.disabled = state.history.length === 0 || state.status !== "playing";
  }

  function startTimer() {
    stopTimer();
    el.timer.textContent = formatTime(state.elapsedSec);
    state.timerId = setInterval(() => {
      if (state.status !== "playing") return;
      state.elapsedSec++;
      el.timer.textContent = formatTime(state.elapsedSec);
    }, 1000);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function showDangerRing(r, c, durationMs) {
    const n = state.size;
    const r1 = Math.max(0, r - 1);
    const c1 = Math.max(0, c - 1);
    const r2 = Math.min(n - 1, r + 1);
    const c2 = Math.min(n - 1, c + 1);
    const cellA = el.board.children[r1 * n + c1];
    const cellB = el.board.children[r2 * n + c2];
    if (!cellA || !cellB) return;

    const wrapRect = el.boardWrapper.getBoundingClientRect();
    const rectA = cellA.getBoundingClientRect();
    const rectB = cellB.getBoundingClientRect();
    const pad = 2.5;

    el.dangerRing.style.left = rectA.left - wrapRect.left - pad + "px";
    el.dangerRing.style.top = rectA.top - wrapRect.top - pad + "px";
    el.dangerRing.style.width = rectB.right - rectA.left + pad * 2 + "px";
    el.dangerRing.style.height = rectB.bottom - rectA.top + pad * 2 + "px";
    el.dangerRing.classList.add("show");

    clearTimeout(state.dangerTimer);
    if (durationMs !== 0) {
      state.dangerTimer = setTimeout(() => {
        el.dangerRing.classList.remove("show");
      }, durationMs || 1550);
    }
  }

  function hideDangerRing() {
    clearTimeout(state.dangerTimer);
    el.dangerRing.classList.remove("show");
  }

  function startNewPuzzle(size, useSeed) {
    const n = size || state.size;
    state.size = n;
    hideDangerRing();
    closeModal();
    stopConfetti();

    let puzzle = null;
    if (useSeed && Puzzle.SEED_STAGES[n]) {
      const seeds = Puzzle.SEED_STAGES[n];
      const seed = seeds[(state.stageNum - 1) % seeds.length];
      puzzle = Puzzle.generatePuzzle(n, { seed });
    } else {
      puzzle = Puzzle.generatePuzzle(n);
    }

    if (!Puzzle.verifyPuzzle(puzzle)) {
      puzzle = Puzzle.generatePuzzle(n, { maxAttempts: 500 });
    }

    state.puzzle = puzzle;
    resetBoardState();
    buildBoardDom();
    renderBoardState();
    updateHud();
    updateControlsUi();
    startTimer();
    saveSettingsAndStats();
  }

  function resetBoardState() {
    const n = state.size;
    state.userGrid = Array.from({ length: n }, () => new Array(n).fill(0));
    state.autoX = Array.from({ length: n }, () => new Array(n).fill(false));
    state.history = [];
    state.elapsedSec = 0;
    state.status = "playing";
    hideDangerRing();
    updateUndoBtn();
  }

  function buildBoardDom() {
    const n = state.size;
    const regions = state.puzzle.regions;
    el.board.innerHTML = "";
    el.board.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    el.board.style.gridTemplateRows = `repeat(${n}, minmax(0, 1fr))`;
    el.board.style.gap = n >= 9 ? "2.5px" : "3px";

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const reg = regions[r][c];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `cell reg-${reg}`;
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        btn.setAttribute("role", "gridcell");
        btn.setAttribute("aria-label", `${r + 1}행 ${c + 1}열, 색깔 ${reg + 1}`);

        if (r === 0 || regions[r - 1][c] !== reg) btn.classList.add("edge-top");
        if (r === n - 1 || regions[r + 1][c] !== reg) btn.classList.add("edge-bottom");
        if (c === 0 || regions[r][c - 1] !== reg) btn.classList.add("edge-left");
        if (c === n - 1 || regions[r][c + 1] !== reg) btn.classList.add("edge-right");

        el.board.appendChild(btn);
      }
    }
  }

  function renderBoardState() {
    const n = state.size;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cell = el.board.children[r * n + c];
        if (!cell) continue;
        const val = state.userGrid[r][c];
        const isAutoX = state.autoX[r][c];

        let wantType = "empty";
        if (val === 3) wantType = "cat";
        else if (val === 1) wantType = "manual_x";
        else if (isAutoX) wantType = "auto_x";

        cell.classList.toggle("has-cat", wantType === "cat");
        cell.classList.toggle("is-manual-x", wantType === "manual_x");
        cell.classList.toggle("is-auto-x", wantType === "auto_x");

        if (cell.dataset.visual !== wantType) {
          cell.dataset.visual = wantType;
          if (wantType === "cat") cell.innerHTML = catImgHtml();
          else if (wantType === "manual_x" || wantType === "auto_x") cell.innerHTML = xSvg();
          else cell.innerHTML = "";
        }
      }
    }
  }

  function countPlacedCats() {
    let cnt = 0;
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.userGrid[r][c] === 3) cnt++;
      }
    }
    return cnt;
  }

  function updateHud(bumpCount) {
    el.catCurrent.textContent = String(countPlacedCats());
    el.catTotal.textContent = String(state.size);
    if (bumpCount) {
      el.catCurrent.classList.remove("bump");
      void el.catCurrent.offsetWidth;
      el.catCurrent.classList.add("bump");
      setTimeout(() => el.catCurrent.classList.remove("bump"), 210);
    }

    el.stageBadge.textContent = `${state.size}×${state.size} · #${state.stageNum}`;
    el.statSolved.textContent = `클리어 ${state.stats.solved}`;
    const best = state.stats.bestTimes[state.size];
    el.statBest.textContent = `최고 ${best !== undefined ? formatTime(best) : "--:--"}`;
  }

  function updateControlsUi() {
    el.soundSvg.innerHTML = state.soundEnabled ? SOUND_SVG_ON : SOUND_SVG_OFF;
    el.btnSound.classList.toggle("active", state.soundEnabled);
    Sound.enabled = state.soundEnabled;

    document.body.classList.toggle("strong-borders", state.strongBorders);
    el.btnBorder.classList.toggle("active", state.strongBorders);

    el.btnAutoX.classList.toggle("is-on", state.autoXEnabled);

    el.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    el.sizeBtns.forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.size) === state.size);
    });
  }

  // 고양이 배치 / 제거 (오답·생선 판정 없이 자유 배치)
  function attemptPlaceCat(r, c) {
    if (state.status !== "playing") return;
    if (state.userGrid[r][c] === 3) {
      pushHistory();
      state.userGrid[r][c] = 0;
      recomputeAutoX();
      renderBoardState();
      updateHud();
      hideDangerRing();
      Sound.playX(false);
      return;
    }

    pushHistory();
    state.userGrid[r][c] = 3;
    recomputeAutoX();
    renderBoardState();
    updateHud(true);
    Sound.playCat();
    showDangerRing(r, c, 1450);
    checkWin();
  }

  function toggleX(r, c, forceAction) {
    if (state.status !== "playing") return;
    if (state.userGrid[r][c] === 3) return;
    if (state.autoX[r][c] && state.userGrid[r][c] === 0) {
      if (!forceAction) showToast("놓인 고양이 때문에 막힌 칸이에요", 1200);
      return;
    }

    const isCurrentlyX = state.userGrid[r][c] === 1;
    let shouldAdd = !isCurrentlyX;
    if (forceAction === "add_x") shouldAdd = true;
    if (forceAction === "rem_x") shouldAdd = false;

    if (shouldAdd && isCurrentlyX) return;
    if (!shouldAdd && !isCurrentlyX) return;

    if (!forceAction) pushHistory();
    else if (!state.dragHistoryPushed) {
      pushHistory();
      state.dragHistoryPushed = true;
    }

    state.userGrid[r][c] = shouldAdd ? 1 : 0;
    renderBoardState();
    Sound.playX(shouldAdd);
  }

  function handleSingleTap(r, c) {
    if (state.status !== "playing") return;
    const val = state.userGrid[r][c];
    if (val === 3) {
      attemptPlaceCat(r, c);
      return;
    }

    if (state.mode === "x") {
      toggleX(r, c);
    } else if (state.mode === "cat") {
      attemptPlaceCat(r, c);
    } else {
      if (state.autoX[r][c] && val === 0) {
        showToast("놓인 고양이 때문에 막힌 칸이에요", 1200);
        return;
      }
      if (val === 0) toggleX(r, c);
      else if (val === 1) attemptPlaceCat(r, c);
    }
  }

  function checkWin() {
    const n = state.size;
    if (countPlacedCats() !== n) return;
    const cats = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (state.userGrid[r][c] === 3) cats.push({ r, c, reg: state.puzzle.regions[r][c] });
      }
    }
    if (Puzzle.findConflicts(n, cats).size > 0) {
      showToast("아직 규칙에 맞지 않는 배치가 있어요", 2000);
      return;
    }

    state.status = "won";
    stopTimer();
    hideDangerRing();
    Sound.playWin();

    state.stats.solved++;
    const prevBest = state.stats.bestTimes[n];
    const isRecord = prevBest === undefined || state.elapsedSec < prevBest;
    if (isRecord) state.stats.bestTimes[n] = state.elapsedSec;
    saveSettingsAndStats();
    updateHud();

    el.modalTitle.textContent = isRecord && state.stats.solved > 1 ? "신기록!" : "찾았다!";
    el.modalSub.textContent = "스스로 끝까지 해냈어요!";
    el.modalStars.innerHTML = `<span class="star-on">★</span><span class="star-on">★</span><span class="star-on">★</span>`;
    el.modalTime.textContent = formatTime(state.elapsedSec);
    el.modalSize.textContent = `${n}×${n}`;

    setTimeout(() => {
      openModal();
      launchConfetti();
    }, 380);
  }

  function openModal() {
    el.modal.classList.remove("hidden");
  }

  function closeModal() {
    el.modal.classList.add("hidden");
  }

  // 색종이 파티클
  let confettiRaf = null;
  let confettiPieces = [];

  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#9b84e0", "#9dd65a", "#eea1b7", "#edd04c", "#7acae0", "#e98f55", "#fffaf0"];
    confettiPieces = Array.from({ length: 82 }, () => ({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.34 + (Math.random() - 0.5) * 50,
      vx: (Math.random() - 0.5) * 10.5,
      vy: -7.5 - Math.random() * 8,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.24,
      color: colors[(Math.random() * colors.length) | 0],
      life: 0,
    }));

    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (let i = 0; i < confettiPieces.length; i++) {
        const p = confettiPieces[i];
        p.life++;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.vx *= 0.99;
        p.rot += p.vrot;
        if (p.y < canvas.height + 30 && p.life < 200) {
          alive++;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0, 1 - p.life / 200);
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
        }
      }
      if (alive > 0) {
        confettiRaf = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        confettiRaf = null;
      }
    }
    stopConfetti();
    confettiRaf = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    if (confettiRaf) {
      cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    const ctx = el.confettiCanvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, el.confettiCanvas.width, el.confettiCanvas.height);
  }

  function getCellFromPoint(clientX, clientY) {
    const elem = document.elementFromPoint(clientX, clientY);
    if (!elem) return null;
    const cell = elem.closest(".cell");
    if (!cell || !el.board.contains(cell)) return null;
    return { r: Number(cell.dataset.r), c: Number(cell.dataset.c) };
  }

  function bindEvents() {
    el.board.addEventListener("contextmenu", (e) => e.preventDefault());

    el.board.addEventListener("pointerdown", (e) => {
      if (state.status !== "playing") return;
      const hit = getCellFromPoint(e.clientX, e.clientY);
      if (!hit) return;

      const isRight = e.button === 2;
      state.pointerDown = true;
      state.pointerId = e.pointerId;
      state.dragStartCell = { r: hit.r, c: hit.c };
      state.dragMoved = false;
      state.dragHistoryPushed = false;
      state.dragVisited = new Set([hit.r + "," + hit.c]);

      const val = state.userGrid[hit.r][hit.c];
      if (isRight) {
        state.dragAction = val === 1 ? "rem_x" : "add_x";
        if (val !== 3 && !(state.autoX[hit.r][hit.c] && val === 0)) {
          toggleX(hit.r, hit.c, state.dragAction);
        }
      } else {
        state.dragAction = val === 1 ? "rem_x" : val === 0 ? "add_x" : null;
      }

      if (el.board.setPointerCapture) {
        try {
          el.board.setPointerCapture(e.pointerId);
        } catch (err) {
          // 무시
        }
      }
      e.preventDefault();
    });

    el.board.addEventListener("pointermove", (e) => {
      if (!state.pointerDown || e.pointerId !== state.pointerId) return;
      if (!state.dragAction || state.status !== "playing") return;
      const hit = getCellFromPoint(e.clientX, e.clientY);
      if (!hit) return;
      const key = hit.r + "," + hit.c;
      if (state.dragVisited.has(key)) return;

      if (!state.dragMoved) {
        state.dragMoved = true;
        if (state.dragStartCell) {
          const s = state.dragStartCell;
          const sval = state.userGrid[s.r][s.c];
          if (sval !== 3 && !(state.autoX[s.r][s.c] && sval === 0)) {
            toggleX(s.r, s.c, state.dragAction);
          }
        }
      }

      state.dragVisited.add(key);
      if (state.userGrid[hit.r][hit.c] !== 3 && !(state.autoX[hit.r][hit.c] && state.userGrid[hit.r][hit.c] === 0)) {
        toggleX(hit.r, hit.c, state.dragAction);
      }
    });

    function finishPointer(e) {
      if (!state.pointerDown || (state.pointerId !== null && e.pointerId !== state.pointerId)) return;
      const wasRight = e.button === 2;
      const moved = state.dragMoved;
      const start = state.dragStartCell;
      state.pointerDown = false;
      state.pointerId = null;
      state.dragStartCell = null;
      state.dragAction = null;
      state.dragMoved = false;
      state.dragHistoryPushed = false;
      state.dragVisited.clear();

      if (!wasRight && !moved && start) {
        handleSingleTap(start.r, start.c);
      }
    }

    el.board.addEventListener("pointerup", finishPointer);
    el.board.addEventListener("pointercancel", finishPointer);

    el.modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode;
        updateControlsUi();
        saveSettingsAndStats();
        Sound.playX(true);
      });
    });

    el.btnUndo.addEventListener("click", undo);

    el.btnAutoX.addEventListener("click", () => {
      state.autoXEnabled = !state.autoXEnabled;
      recomputeAutoX();
      renderBoardState();
      updateControlsUi();
      saveSettingsAndStats();
      showToast(state.autoXEnabled ? "자동 X 켜짐" : "자동 X 꺼짐", 1300);
    });

    el.btnRestart.addEventListener("click", () => {
      resetBoardState();
      renderBoardState();
      updateHud();
      startTimer();
      closeModal();
      showToast("처음부터 다시 시작합니다", 1300);
    });

    el.btnNew.addEventListener("click", () => {
      state.stageNum++;
      startNewPuzzle(state.size, false);
      showToast(`새 ${state.size}×${state.size} 판`, 1200);
    });

    el.sizeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextSize = Number(btn.dataset.size);
        if (nextSize === state.size) return;
        state.stageNum = 1;
        startNewPuzzle(nextSize, true);
      });
    });

    el.btnSound.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      updateControlsUi();
      saveSettingsAndStats();
      if (state.soundEnabled) Sound.playX(true);
    });

    el.btnBorder.addEventListener("click", () => {
      state.strongBorders = !state.strongBorders;
      updateControlsUi();
      saveSettingsAndStats();
      showToast(state.strongBorders ? "영역 경계 강조 켜짐" : "영역 경계 강조 꺼짐", 1200);
    });

    el.modalRetry.addEventListener("click", () => {
      closeModal();
      stopConfetti();
      resetBoardState();
      renderBoardState();
      updateHud();
      startTimer();
    });

    el.modalNext.addEventListener("click", () => {
      closeModal();
      stopConfetti();
      state.stageNum++;
      startNewPuzzle(state.size, false);
    });

    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if (e.key === "1") {
        state.mode = "cycle";
        updateControlsUi();
      } else if (e.key === "2") {
        state.mode = "x";
        updateControlsUi();
      } else if (e.key === "3") {
        state.mode = "cat";
        updateControlsUi();
      } else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) {
        resetBoardState();
        renderBoardState();
        updateHud();
        startTimer();
      }
    });

    window.addEventListener("resize", () => {
      hideDangerRing();
    });
  }

  function init() {
    loadSettingsAndStats();
    bindEvents();
    startNewPuzzle(8, true);
  }

  window.CatQueensDebug = {
    getState: () => ({
      size: state.size,
      status: state.status,
      placed: countPlacedCats(),
      regions: state.puzzle && state.puzzle.regions,
      solution: state.puzzle && state.puzzle.solution,
    }),
  };

  init();
})();
