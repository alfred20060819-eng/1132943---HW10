const SIZE = 8;
let board = []; // 0:Empty, 1:Black, 2:White
let current = 1; // 1:Black, 2:White
let isGameOver = false;
let isAnimating = false; // 動畫鎖定旗標

// 設定
let gameMode = "pve"; 
let difficulty = 1; 
const HUMAN = 1;
const COMPUTER = 2;

// DOM
const boardEl = document.getElementById("board");
const currentPlayerEl = document.getElementById("currentPlayer");
const aiThinkingEl = document.getElementById("aiThinking");
const blackScoreEl = document.getElementById("blackScore");
const whiteScoreEl = document.getElementById("whiteScore");
const restartBtn = document.getElementById("restartBtn");
const modeSelect = document.getElementById("gameMode");
const diffSelect = document.getElementById("difficulty");

const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const WEIGHTS = [
    [100,-20,10,5,5,10,-20,100], [-20,-50,-2,-2,-2,-2,-50,-20],
    [10,-2,-1,-1,-1,-1,-2,10],   [5,-2,-1,-1,-1,-1,-2,5],
    [5,-2,-1,-1,-1,-1,-2,5],     [10,-2,-1,-1,-1,-1,-2,10],
    [-20,-50,-2,-2,-2,-2,-50,-20],[100,-20,10,5,5,10,-20,100]
];

// --- 初始化與 DOM 建構 ---

function initGrid() {
    boardEl.innerHTML = "";
    // 建立 64 個格子，且不刪除它們
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const cell = document.createElement("div");
            cell.classList.add("cell");
            cell.id = `cell-${r}-${c}`; // 給予唯一 ID 方便查找
            cell.dataset.r = r;
            cell.dataset.c = c;
            
            // 提示點元素
            const dot = document.createElement("div");
            dot.classList.add("hint-dot");
            cell.appendChild(dot);

            cell.addEventListener("click", () => handleCellClick(r, c));
            boardEl.appendChild(cell);
        }
    }
}

function initGame() {
    board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    current = 1;
    isGameOver = false;
    isAnimating = false;
    gameMode = modeSelect.value;
    difficulty = parseInt(diffSelect.value);

    // 清空棋盤上的棋子（保留格子）
    document.querySelectorAll('.piece').forEach(el => el.remove());
    
    // 初始四子
    addPieceVisual(3, 3, 2, false);
    addPieceVisual(4, 4, 2, false);
    addPieceVisual(3, 4, 1, false);
    addPieceVisual(4, 3, 1, false);
    
    // 邏輯數據更新
    board[3][3] = board[4][4] = 2;
    board[3][4] = board[4][3] = 1;

    updateUIInfo();
    updateHints();
    
    // 若設定為電腦先手(保留擴充性)
    checkComputerTurn();
}

// --- 修改後的 JS 函式 ---

// --- 修改後的 JS 函式 (配合 3D 結構) ---

// 在指定格子增加棋子視覺 (3D版)
function addPieceVisual(r, c, player, animate = true) {
    const cell = document.getElementById(`cell-${r}-${c}`);
    const old = cell.querySelector('.piece');
    if (old) old.remove();

    // 建立 3D 結構：外層容器 + 正面 + 背面
    const piece = document.createElement('div');
    piece.classList.add('piece');
    
    const front = document.createElement('div');
    front.classList.add('face', 'front');
    
    const back = document.createElement('div');
    back.classList.add('face', 'back');
    
    piece.appendChild(front);
    piece.appendChild(back);

    // 如果是白棋，加上類別，CSS 會自動將其旋轉 180 度
    if (player === 2) piece.classList.add('is-white');
    
    if (animate) {
        piece.classList.add('new-piece');
        // 動畫結束後移除 class
        piece.addEventListener('animationend', () => {
            piece.classList.remove('new-piece');
        }, { once: true });
    }
    
    cell.appendChild(piece);
}

// 翻轉棋子視覺 (3D版)
function flipPieceVisual(r, c, targetPlayer) {
    const cell = document.getElementById(`cell-${r}-${c}`);
    const piece = cell.querySelector('.piece');
    if (!piece) return;
    
    // 3D 翻轉非常簡單，只需要切換 class
    // CSS 的 transition 會自動處理旋轉動畫
    if (targetPlayer === 2) {
        piece.classList.add('is-white');
    } else {
        piece.classList.remove('is-white');
    }
}

// --- 遊戲邏輯 ---

function within(r, c) { return r >= 0 && r < SIZE && c >= 0 && c < SIZE; }

function getFlips(r, c, player) {
    if (board[r][c] !== 0) return [];
    const opponent = player === 1 ? 2 : 1;
    let result = [];
    for (const [dr, dc] of DIRS) {
        let rr = r + dr, cc = c + dc;
        let line = [];
        while (within(rr, cc) && board[rr][cc] === opponent) {
            line.push({r: rr, c: cc});
            rr += dr;
            cc += dc;
        }
        if (line.length > 0 && within(rr, cc) && board[rr][cc] === player) {
            result.push(...line);
        }
    }
    return result;
}

function getLegalMoves(player) {
    const moves = new Map();
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const flips = getFlips(r, c, player);
            if (flips.length > 0) moves.set(`${r},${c}`, flips);
        }
    }
    return moves;
}

// 更新畫面上的提示點與翻轉數
function updateHints() {
    // --- 修正開始 ---
    // 1. 強制遍歷「整個棋盤」的所有格子來清理，確保萬無一失
    // 不再只依賴 .possible class，因為它可能已經被移除了
    const cells = document.querySelectorAll('.cell');
    cells.forEach(cell => {
        cell.classList.remove('possible');
        const dot = cell.querySelector('.hint-dot');
        if (dot) dot.textContent = ''; // 確實清空殘留的數字
    });
    // --- 修正結束 ---
    
    // 如果遊戲結束、動畫中、或是電腦回合，就不顯示新提示
    if (isGameOver || isAnimating) return;
    if (gameMode === 'pve' && current === COMPUTER) return;

    // 2. 取得當前所有合法步數
    const moves = getLegalMoves(current);

    // 3. 顯示新的提示
    for (const [key, flips] of moves.entries()) {
        const [r, c] = key.split(',').map(Number);
        const cell = document.getElementById(`cell-${r}-${c}`);
        
        if (cell) {
            cell.classList.add('possible');
            
            const dot = cell.querySelector('.hint-dot');
            if (dot) {
                dot.textContent = flips.length;
            }
        }
    }
}

function updateUIInfo() {
    let b = 0, w = 0;
    for(let r=0; r<SIZE; r++) for(let c=0; c<SIZE; c++) {
        if(board[r][c]===1) b++; else if(board[r][c]===2) w++;
    }
    blackScoreEl.textContent = b;
    whiteScoreEl.textContent = w;
    currentPlayerEl.className = `player-indicator ${current===1?'black':'white'}`;
}

// --- 核心互動流程 ---

function handleCellClick(r, c) {
    if (isGameOver || isAnimating) return;
    if (gameMode === 'pve' && current === COMPUTER) return;

    const flips = getFlips(r, c, current);
    if (flips.length > 0) {
        executeMove(r, c, flips);
    }
}

// 執行下子動作 (包含動畫排程)
function executeMove(r, c, flips) {
    isAnimating = true;
    
    // --- 修改點：優先處理「消失」 ---
    
    // 1. 第一步：馬上清除所有提示點和數字
    // 我們強制遍歷所有格子，把綠色提示(.possible)和數字(.hint-dot)都清掉
    // 這樣在棋子落下前，畫面就會先變乾淨
    document.querySelectorAll('.cell').forEach(cell => {
        cell.classList.remove('possible');
        const dot = cell.querySelector('.hint-dot');
        if (dot) dot.textContent = ''; // 徹底清空殘留數字
    });

    // 2. 第二步：才顯示下子的視覺效果 (落下棋子)
    board[r][c] = current;
    addPieceVisual(r, c, current, true); 

    // 3. 第三步：處理翻轉動畫 (維持原本的波浪效果)
    flips.sort((a, b) => {
        const distA = Math.max(Math.abs(a.r - r), Math.abs(a.c - c));
        const distB = Math.max(Math.abs(b.r - r), Math.abs(b.c - c));
        return distA - distB;
    });

    let maxDelay = 0;
    flips.forEach((pt, index) => {
        const delay = (index + 1) * 100; 
        maxDelay = Math.max(maxDelay, delay);

        setTimeout(() => {
            board[pt.r][pt.c] = current; 
            flipPieceVisual(pt.r, pt.c, current); 
            updateUIInfo(); 
        }, delay);
    });

    // 4. 動畫全部結束後，換手
    setTimeout(() => {
        current = current === 1 ? 2 : 1;
        isAnimating = false;
        updateUIInfo();
        checkFlow();
    }, maxDelay + 400); 
}

function checkFlow() {
    const moves = getLegalMoves(current);
    if (moves.size === 0) {
        const opponent = current === 1 ? 2 : 1;
        const oppMoves = getLegalMoves(opponent);
        if (oppMoves.size === 0) {
            endGame();
        } else {
            alert(`${current === 1 ? '黑' : '白'}方無步可走，Pass！`);
            current = opponent;
            updateUIInfo();
            // 遞迴檢查，因為換人後可能輪到電腦
            setTimeout(checkFlow, 100); 
        }
        return;
    }
    
    updateHints();
    checkComputerTurn();
}

function endGame() {
    isGameOver = true;
    let b=0, w=0;
    for(let r=0; r<SIZE; r++) for(let c=0; c<SIZE; c++) {
        if(board[r][c]===1) b++; else if(board[r][c]===2) w++;
    }
    let msg = `遊戲結束! 黑:${b} 白:${w}`;
    if(b>w) msg += "\n黑方獲勝!";
    else if(w>b) msg += "\n白方獲勝!";
    else msg += "\n平手!";
    setTimeout(() => alert(msg), 100);
}

// --- AI 部分 ---

function checkComputerTurn() {
    if (gameMode === 'pve' && current === COMPUTER && !isGameOver) {
        aiThinkingEl.style.opacity = '1';
        
        // 電腦思考延遲
        setTimeout(() => {
            const moves = getLegalMoves(COMPUTER);
            if (moves.size > 0) {
                const bestMove = getBestMove(moves);
                executeMove(bestMove.r, bestMove.c, bestMove.flips);
            }
            aiThinkingEl.style.opacity = '0';
        }, 800);
    }
}

function getBestMove(moves) {
    const movesArr = Array.from(moves.entries());
    // 難度 0: 隨機
    if (difficulty === 0) {
        const rand = movesArr[Math.floor(Math.random() * movesArr.length)];
        const [k, f] = rand;
        const [r, c] = k.split(',').map(Number);
        return {r, c, flips: f};
    }

    // 難度 1: 權重 + 翻轉數
    let bestScore = -Infinity;
    let best = null;
    
    for (const [key, flips] of movesArr) {
        const [r, c] = key.split(',').map(Number);
        let score = WEIGHTS[r][c];
        score += flips.length; 
        score += Math.random(); // 避免完全固定
        if (score > bestScore) {
            bestScore = score;
            best = {r, c, flips};
        }
    }
    return best;
}

// 綁定事件
restartBtn.addEventListener("click", initGame);
modeSelect.addEventListener("change", initGame);
diffSelect.addEventListener("change", () => difficulty = parseInt(diffSelect.value));

// 啟動
initGrid(); // 先建 DOM
initGame(); // 再初始化邏輯