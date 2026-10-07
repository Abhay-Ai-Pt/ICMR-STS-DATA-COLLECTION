// ICMR STS Questionnaire - Core Application Logic
// Offline-capable PWA with IndexedDB, Excel Export, Device Sync

// ===================== DATABASE =====================
const db = new Dexie('ICMRQuestionnaireDB');
db.version(1).stores({
  responses: '++id, patientId, interviewerId, createdAt, status',
  counters: 'interviewerLetter'
});
db.version(2).stores({
  responses: '++id, patientId, interviewerId, createdAt, status, syncedToCloud',
  counters: 'interviewerLetter'
});

// ===================== FIREBASE CLOUD SYNC (ENCRYPTED VAULT) =====================
const _ENC_FIREBASE_VAULT = 'AXR2glq5ejixbmsbbxzKslAvR7OxFOQ4apJX97U22kZEs3nt6H5frx758gdOPMZ68w4LHo47WUqZrad58MPOnXTT5bGsJhb4MtdKWXJ3tYXiubBG6b0BeXg5i+XTxe4k2X0AffeoGZGLZjBWCZ3+4fuJx3Ihail+pTdY6hVFQ8dtUjzFloHE08zwLapc0eKQBgeX1mjblYFZL9oY0bu/VV7Y6pPRKCK3gagtKIzBBdmXoxFoi26LC9YWJL4W+oqXotM9VNy15hLpmG/219S66+wiR3pZEVbFAubMOCsnxsVgbCuEvkPVSihxgkULwmm2lFJwVjJJI2dmb4K2lEur1bMz2dL14E1qvM5m3Ntuo7x4fILmgCLUyp57Bw==';

let cloudDb = null;
try {
  const firebaseConfig = typeof _icmrDecryptVault === 'function'
    ? JSON.parse(_icmrDecryptVault(_ENC_FIREBASE_VAULT))
    : null;
  if (firebaseConfig && firebaseConfig.apiKey) {
    firebase.initializeApp(firebaseConfig);
    cloudDb = firebase.firestore();
  }
} catch (e) {
  console.error('Firebase initialization error:', e);
}

// ===================== DATA PURGE UTILITY =====================
async function clearAllPastData() {
  try {
    await db.responses.clear();
    await db.counters.clear();
    console.log('All local interview records and ID counters cleared.');
  } catch (e) {
    console.error('Error clearing local data:', e);
  }
}

async function resetPastInterviewDataForNewProject() {
  const RESET_FLAG = 'icmr_data_reset_v2026_icmr_data';
  if (localStorage.getItem(RESET_FLAG) !== 'completed') {
    await clearAllPastData();
    localStorage.setItem(RESET_FLAG, 'completed');
  }
}

// ===================== STATE =====================
let currentUser = null;
let engine = null;
let interviewStartTime = null;
let currentRecordId = null;

// ===================== AUTH & SESSION =====================
function showWelcomeSplash(welcomeNameText, insideNameText, role, isReturn = false) {
  const greetingPrefix = document.getElementById('welcome-greeting-prefix');
  const nameTitle = document.getElementById('welcome-name-title');
  const roleText = document.getElementById('welcome-role-text');
  
  if (greetingPrefix) greetingPrefix.textContent = isReturn ? 'Welcome back,' : 'Welcome,';
  if (nameTitle) nameTitle.textContent = `${welcomeNameText}!`;
  if (roleText) roleText.textContent = role === 'superuser' ? '👑 Superuser' : 'Invigilator';
  
  // Fallback for older element IDs if present
  const welcomeName = document.getElementById('welcome-name');
  const welcomeRole = document.getElementById('welcome-role');
  if (welcomeName) welcomeName.textContent = isReturn ? `Welcome back, ${welcomeNameText}!` : `Welcome, ${welcomeNameText}!`;
  if (welcomeRole) welcomeRole.textContent = role === 'superuser' ? '👑 Superuser' : '📋 Invigilator';
  
  showScreen('welcome');
  
  setTimeout(() => {
    const userBadge = document.getElementById('user-badge');
    if (userBadge) {
      userBadge.innerHTML = `<span class="ub-avatar"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z"/></svg></span><span>Hi, ${escHtml(insideNameText)}</span>`;
    }
    showScreen('dashboard');
    loadDashboard();
  }, 2500);
}

function togglePasswordVisibility() {
  const passInput = document.getElementById('login-password');
  if (!passInput) return;
  passInput.type = passInput.type === 'password' ? 'text' : 'password';
}

function login() {
  const code = document.getElementById('login-input').value.trim().toUpperCase();
  const pass = document.getElementById('login-password').value.trim();
  
  const authDict = typeof CREDENTIALS !== 'undefined' ? CREDENTIALS : INVIGILATOR_AUTH;
  const userCred = authDict[code];
  
  if (!userCred) {
    showToast('Invalid ID. Use INV01 – INV16 or ADMIN_99', 'error');
    return;
  }
  const isValid = typeof verifyInvigilatorPassword === 'function'
    ? verifyInvigilatorPassword(code, pass)
    : (pass === (userCred.password || userCred.pass));
  if (!isValid) {
    showToast('Incorrect password', 'error');
    return;
  }
  
  const displayName = userCred.displayName || userCred.name || code;
  const welcomeName = userCred.welcomeName || displayName;
  const num = userCred.num || code.replace(/\D/g, '') || '01';
  const role = userCred.role || (code === 'INV01' || code === 'ADMIN_99' ? 'superuser' : 'standard');
  
  currentUser = { id: code, num: num, name: displayName, displayName: displayName, welcomeName: welcomeName, role: role };
  localStorage.setItem('currentUser', JSON.stringify(currentUser));
  
  showWelcomeSplash(welcomeName, displayName, role, false);
}

// Logout: only via confirmation modal — never auto-logs out
function logout() {
  currentUser = null;
  localStorage.removeItem('currentUser');
  const loginInput = document.getElementById('login-input');
  const loginPass = document.getElementById('login-password');
  if (loginInput) loginInput.value = '';
  if (loginPass) loginPass.value = '';
  showScreen('login');
  showToast('Signed out successfully', 'info');
}

function showLogoutModal() {
  const modal = document.getElementById('logout-modal');
  if (modal) modal.style.display = 'flex';
}

function closeLogoutModal() {
  const modal = document.getElementById('logout-modal');
  if (modal) modal.style.display = 'none';
}

function confirmLogout() {
  closeLogoutModal();
  logout();
}

// Session check: permanent localStorage stamp
// Even if they close the tab, restart the device, or go offline,
// the app recognizes them and shows the animated welcome splash.
function checkSession() {
  const saved = localStorage.getItem('currentUser');
  if (saved) {
    try {
      currentUser = JSON.parse(saved);
      if (currentUser && currentUser.id) {
        const authDict = typeof CREDENTIALS !== 'undefined' ? CREDENTIALS : INVIGILATOR_AUTH;
        const auth = authDict[currentUser.id];
        
        const displayName = auth ? (auth.displayName || auth.name) : (currentUser.displayName || currentUser.name || currentUser.id);
        const welcomeName = auth ? (auth.welcomeName || displayName) : (currentUser.welcomeName || displayName);
        const role = currentUser.role || (auth ? auth.role : (currentUser.id === 'INV01' || currentUser.id === 'ADMIN_99' ? 'superuser' : 'standard'));
        
        currentUser.name = displayName;
        currentUser.displayName = displayName;
        currentUser.welcomeName = welcomeName;
        currentUser.role = role;
        
        showWelcomeSplash(welcomeName, displayName, role, true);
        return;
      }
    } catch (e) {
      console.error('Error restoring session:', e);
      localStorage.removeItem('currentUser');
    }
  }
  // No active session: show login screen
  showScreen('login');
}

// ===================== NAVIGATION =====================
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`screen-${name}`).classList.add('active');
}

function showToast(msg, type = 'info') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `toast show ${type}`;
  setTimeout(() => t.className = 'toast', 3000);
}

// ===================== DASHBOARD =====================
async function loadDashboard() {
  // Pull cloud data first so dashboard shows ALL devices' data
  await pullFromCloud();

  // --- Global stats (all devices/invigilators) ---
  const allRecords = await db.responses.toArray();
  const globalTotal = allRecords.length;
  const globalCompleted = allRecords.filter(r => r.status === 'completed').length;
  const globalInProgress = allRecords.filter(r => r.status === 'in_progress').length;
  const pendingSync = allRecords.filter(r => r.status === 'completed' && !r.syncedToCloud).length;

  document.getElementById('stat-total').textContent = globalTotal;
  document.getElementById('stat-completed').textContent = globalCompleted;
  document.getElementById('stat-progress').textContent = globalInProgress;
  document.getElementById('stat-pending').textContent = pendingSync;

  // --- Recent Interviews: show current user's records for quick access ---
  const myRecords = allRecords
    .filter(r => r.interviewerId === currentUser.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const list = document.getElementById('recent-list');
  list.innerHTML = '';
  myRecords.slice(0, 20).forEach(r => {
    const dt = new Date(r.createdAt);
    const card = document.createElement('div');
    card.className = `record-card ${r.status}`;
    card.innerHTML = `
      <div class="record-header">
        <span class="record-pid">${r.patientId}</span>
        <span class="record-status status-${r.status}">${r.status === 'completed' ? '✓ Complete' : '⏳ In Progress'}</span>
      </div>
      <div class="record-meta">
        <span>${dt.toLocaleDateString('en-IN')} ${dt.toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'})}</span>
        <span>${r.answers?.Q5 || '—'}</span>
      </div>
    `;
    if (r.status === 'in_progress') {
      card.onclick = () => resumeInterview(r.id);
    }
    list.appendChild(card);
  });

  // --- Occupation Radial Charts (ALL devices) ---
  const occColors = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6'];
  const occLabels = {
    'Agri wage labourer': 0,
    'Cultivator/Farmer': 1,
    'Informal daily-wage': 2,
    'Salaried professional': 3
  };
  const occCounts = [0, 0, 0, 0];
  const allCompleted = allRecords.filter(r => r.status === 'completed');

  allCompleted.forEach(r => {
    const occ = r.answers?.Q5;
    if (occ && occLabels[occ] !== undefined) {
      occCounts[occLabels[occ]]++;
    }
  });

  const names = ['Agri Labour', 'Farmer', 'Daily-Wage', 'Salaried'];
  const occIcons = ['🌾', '🧑‍🌾', '🏗', '👤'];
  const container = document.getElementById('dashboard-charts');
  container.innerHTML = '';

  const TARGET_PER_GROUP = 100;

  occCounts.forEach((count, i) => {
    const percentage = Math.min(100, (count / TARGET_PER_GROUP) * 100);
    const targetDegrees = (percentage / 100) * 360;
    
    const wrap = document.createElement('div');
    wrap.className = 'radial-chart-wrap';
    
    wrap.innerHTML = `
      <div class="radial-chart" id="radial-chart-${i}">
        <div class="radial-chart-value" id="radial-val-${i}">0</div>
      </div>
      <div class="rc-info">
        <div class="radial-chart-label">${names[i]}</div>
        <div class="radial-chart-pct" style="color:${occColors[i]};">${percentage.toFixed(1)}% (${count}/100)</div>
        <div class="occ-mini-bar"><div class="occ-mini-fill" style="width:${percentage}%;background:${occColors[i]};"></div></div>
      </div>
    `;
    container.appendChild(wrap);

    // Animate
    setTimeout(() => {
      const chart = document.getElementById(`radial-chart-${i}`);
      const val = document.getElementById(`radial-val-${i}`);
      if (!chart || !val) return;
      
      const duration = 1000;
      const startTime = performance.now();

      function animate(time) {
        const elapsed = time - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        // easeOutQuart
        const easeProgress = 1 - Math.pow(1 - progress, 4);
        
        const currentDeg = easeProgress * targetDegrees;
        const currentCount = Math.round(easeProgress * count);
        
        if (targetDegrees > 0) {
           chart.style.background = `conic-gradient(${occColors[i]} ${currentDeg}deg, var(--border) ${currentDeg}deg 360deg)`;
        } else {
           chart.style.background = `conic-gradient(var(--border) 0 360deg)`;
        }
        val.textContent = currentCount;
        
        if (progress < 1) {
          requestAnimationFrame(animate);
        }
      }
      requestAnimationFrame(animate);
    }, 100);
  });
}

// ===================== PATIENT ID GENERATION =====================
async function generatePatientId() {
  const num = currentUser.num;
  let counter = await db.counters.get(num);
  if (!counter) {
    counter = { interviewerLetter: num, count: 0 };
  }
  counter.count++;
  await db.counters.put(counter);
  return `${currentUser.id}-${String(counter.count).padStart(3, '0')}`;
}

// ===================== QUESTIONNAIRE ENGINE =====================
const QUESTION_SECTIONS = [
  { code: 'PS', shortLabel: 'Pre-Screening', fullLabel: 'Pre-Screening — Eligibility' },
  { code: 'A', shortLabel: 'Section A', fullLabel: 'Section A — Sociodemographic Profile' },
  { code: 'B', shortLabel: 'Section B', fullLabel: 'Section B — Antibiotic Use History' },
  { code: 'C', shortLabel: 'Section C', fullLabel: 'Section C — Self-Medication Practices' },
  { code: 'D', shortLabel: 'Section D', fullLabel: 'Section D — Course Adherence' },
  { code: 'E', shortLabel: 'Section E', fullLabel: 'Section E — Healthcare Barriers' },
  { code: 'F', shortLabel: 'Section F', fullLabel: 'Section F — Knowledge Score' },
  { code: 'summary', shortLabel: 'Summary', fullLabel: 'Investigator Summary' }
];

class QuestionnaireEngine {
  constructor(questions, answers = {}) {
    this.allQuestions = questions;
    this.answers = { ...answers };
    // Backward compatibility for records created before PS0 existed
    if (this.answers.PS0 === undefined && this.answers.PS1 === 'No' && this.answers.PS2 === 'Yes' && this.answers.PS3 === 'No') {
      this.answers.PS0 = 'Eligible';
    }
    this.currentQId = null;
    this.history = [];
  }

  getVisibleQuestions() {
    return this.allQuestions.filter(q => this.shouldShow(q));
  }

  shouldShow(q) {
    if (!q.conditions) return true;
    return q.conditions.every(c => {
      const ans = this.answers[c.qId];
      if (ans === undefined || ans === null) return false;
      switch (c.op) {
        case 'eq': return ans === c.val;
        case 'neq': return ans !== c.val;
        case 'in': return c.val.includes(ans);
        case 'nin': return !c.val.includes(ans);
        default: return true;
      }
    });
  }

  start() {
    const visible = this.getVisibleQuestions();
    this.currentQId = visible[0]?.id;
    this.history = [this.currentQId];
  }

  getCurrentQuestion() {
    return this.allQuestions.find(q => q.id === this.currentQId);
  }

  getProgress() {
    const visible = this.getVisibleQuestions();
    const idx = Math.max(0, visible.findIndex(q => q.id === this.currentQId));
    const total = Math.max(1, visible.length);
    return { current: idx + 1, total, percent: ((idx + 1) / total) * 100 };
  }

  goNext() {
    const visible = this.getVisibleQuestions();
    const idx = visible.findIndex(q => q.id === this.currentQId);
    if (idx < visible.length - 1) {
      this.currentQId = visible[idx + 1].id;
      this.history.push(this.currentQId);
      return true;
    }
    return false;
  }

  goPrevious() {
    const visibleIds = new Set(this.getVisibleQuestions().map(q => q.id));
    while (this.history.length > 1) {
      this.history.pop();
      const prevId = this.history[this.history.length - 1];
      if (visibleIds.has(prevId)) {
        this.currentQId = prevId;
        return true;
      }
    }
    const visible = this.getVisibleQuestions();
    const idx = visible.findIndex(q => q.id === this.currentQId);
    if (idx > 0) {
      this.currentQId = visible[idx - 1].id;
      this.history.push(this.currentQId);
      return true;
    }
    return false;
  }

  setAnswer(qId, value) {
    this.answers[qId] = value;
    // Eligibility gate logic: if Eligible is chosen, auto-fill non-excluded PS1–PS3 and skip them
    if (qId === 'PS0') {
      if (value === 'Eligible') {
        this.answers['PS1'] = 'No';
        this.answers['PS2'] = 'Yes';
        this.answers['PS3'] = 'No';
      } else if (value === 'Not Eligible') {
        if (this.answers['PS1'] === 'No' && this.answers['PS2'] === 'Yes' && this.answers['PS3'] === 'No') {
          delete this.answers['PS1'];
          delete this.answers['PS2'];
          delete this.answers['PS3'];
        }
      }
    }
    // Auto-compute Kuppuswamy SES whenever Q6a or Q6b is updated
    if (qId === 'Q6a' || qId === 'Q6b') {
      const q6a = this.answers['Q6a'];
      const q6b = this.answers['Q6b'];
      if (q6a && q6a > 0 && q6b !== undefined && q6b !== null && q6b !== '') {
        const pcmi = Math.round(q6b / q6a);
        const ses = calculateSES(pcmi);
        this.answers['Q6_PCMI'] = pcmi;
        this.answers['Q6_SES'] = ses.label;
      }
    }
  }

  isAtEnd() {
    const visible = this.getVisibleQuestions();
    const idx = visible.findIndex(q => q.id === this.currentQId);
    return idx === visible.length - 1;
  }
}

function isQuestionValidlyAnswered(q, answers) {
  if (!q) return true;
  if (q.type === 'display_ses') {
    const q6a = answers['Q6a'];
    const q6b = answers['Q6b'];
    return Boolean(q6a && q6a > 0 && q6b !== undefined && q6b !== null && q6b !== '');
  }
  if (!q.required) return true;
  const ans = answers[q.id];
  if (ans === undefined || ans === null || ans === '') return false;
  if (q.type === 'multi' && (!Array.isArray(ans) || ans.length === 0)) return false;
  if (q.type === 'number' && q.validation) {
    if (typeof ans !== 'number' || isNaN(ans) || ans < q.validation.min || ans > q.validation.max) {
      return false;
    }
  }
  if (q.excludeIf && ans === q.excludeIf) return false;
  return true;
}

// ===================== SECTION JUMPER =====================
function toggleSectionJumper(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('section-jumper-menu');
  if (!menu) return;
  const isOpen = menu.style.display === 'block';
  menu.style.display = isOpen ? 'none' : 'block';
}

function closeSectionJumper() {
  const menu = document.getElementById('section-jumper-menu');
  if (menu) menu.style.display = 'none';
}

document.addEventListener('click', (e) => {
  const wrap = document.getElementById('section-jumper-wrap');
  if (wrap && !wrap.contains(e.target)) {
    closeSectionJumper();
  }
});

function jumpToSection(sectionCode) {
  if (!engine) return;
  const visible = engine.getVisibleQuestions();
  const secVisibleQs = visible.filter(q => q.section === sectionCode);

  if (secVisibleQs.length === 0) {
    showToast('This section is skipped based on current responses', 'info');
    closeSectionJumper();
    return;
  }

  // Block jumping past Not Eligible pre-screening flow
  if (sectionCode !== 'PS' && engine.answers['PS0'] === 'Not Eligible') {
    showToast('Please complete Pre-Screening questions first', 'error');
    closeSectionJumper();
    return;
  }

  const firstTargetIdx = visible.findIndex(q => q.id === secVisibleQs[0].id);
  const precedingQs = visible.slice(0, firstTargetIdx);
  const firstMissingPrior = precedingQs.find(pq => !isQuestionValidlyAnswered(pq, engine.answers));

  if (firstMissingPrior) {
    const qLabel = firstMissingPrior.id === 'PS0' ? 'Pre-Screening Eligibility' : firstMissingPrior.id;
    showToast(`Complete mandatory question (${qLabel}) first`, 'error');
    closeSectionJumper();
    return;
  }

  // Jump to first unanswered question in target section (or first question of section if all are already answered)
  const firstUnansweredInSec = secVisibleQs.find(sq => !isQuestionValidlyAnswered(sq, engine.answers));
  const targetQ = firstUnansweredInSec || secVisibleQs[0];

  engine.currentQId = targetQ.id;
  if (engine.history[engine.history.length - 1] !== targetQ.id) {
    engine.history.push(targetQ.id);
  }
  closeSectionJumper();
  saveProgress();
  renderQuestion();
  const qCard = document.getElementById('q-card');
  if (qCard) qCard.scrollTop = 0;
}

function updateSectionJumperUI(currentQuestion) {
  const labelEl = document.getElementById('section-jumper-label');
  const menuEl = document.getElementById('section-jumper-menu');
  if (!labelEl || !menuEl || !engine) return;

  const currentSecMeta = QUESTION_SECTIONS.find(s => s.code === currentQuestion.section) || QUESTION_SECTIONS[0];
  labelEl.textContent = currentSecMeta.shortLabel;

  const visible = engine.getVisibleQuestions();
  menuEl.innerHTML = '';

  QUESTION_SECTIONS.forEach(sec => {
    const secVisibleQs = visible.filter(q => q.section === sec.code);
    const isSkipped = secVisibleQs.length === 0;
    const isActive = currentQuestion.section === sec.code;

    let isLocked = false;
    if (!isSkipped && !isActive) {
      if (sec.code !== 'PS' && engine.answers['PS0'] === 'Not Eligible') {
        isLocked = true;
      } else {
        const firstTargetIdx = visible.findIndex(q => q.id === secVisibleQs[0].id);
        const precedingQs = visible.slice(0, firstTargetIdx);
        isLocked = precedingQs.some(pq => !isQuestionValidlyAnswered(pq, engine.answers));
      }
    }

    const answeredCount = secVisibleQs.filter(q => {
      if (q.type === 'display_ses') {
        return Boolean(engine.answers['Q6_SES'] || (engine.answers['Q6a'] > 0 && engine.answers['Q6b'] !== undefined));
      }
      const a = engine.answers[q.id];
      return a !== undefined && a !== null && a !== '' && (!Array.isArray(a) || a.length > 0);
    }).length;

    const allSecAnswered = !isSkipped && secVisibleQs.every(q => isQuestionValidlyAnswered(q, engine.answers));

    let badgeText = '';
    if (isSkipped) {
      badgeText = 'Skipped';
    } else if (isLocked) {
      badgeText = '🔒 Locked';
    } else {
      badgeText = `${answeredCount}/${secVisibleQs.length}`;
    }

    const item = document.createElement('button');
    item.type = 'button';
    item.className = `sj-menu-item ${isActive ? 'active' : ''} ${(isSkipped || isLocked) ? 'disabled' : ''}`;
    item.innerHTML = `
      <div class="sj-item-left">
        <span class="sj-item-dot ${isActive ? 'active' : (allSecAnswered && answeredCount > 0 ? 'done' : '')}"></span>
        <div class="sj-item-text">
          <div class="sj-item-title">${escHtml(sec.shortLabel)}</div>
          <div class="sj-item-sub">${escHtml(sec.fullLabel.replace(/^Section [A-F] — |^Pre-Screening — /, ''))}</div>
        </div>
      </div>
      <span class="sj-item-badge">${badgeText}</span>
    `;
    item.onclick = () => jumpToSection(sec.code);
    menuEl.appendChild(item);
  });
}

// Helper for option card right-side watermark SVG icon
function getOptionSideIconSvg(idx) {
  const icons = [
    `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><circle cx="16" cy="16" r="3"/></svg>`,
    `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h6"/><path d="M12 6v6"/><path d="M9 21v-5h6v5"/></svg>`,
    `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><circle cx="18" cy="16" r="4"/><path d="M18 14v2l1 1"/></svg>`,
    `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`
  ];
  return icons[idx % icons.length];
}

// ===================== INTERVIEW FLOW =====================
let currentPatientIdLabel = '';

async function startNewInterview() {
  const patientId = await generatePatientId();
  currentPatientIdLabel = patientId;
  interviewStartTime = Date.now();
  engine = new QuestionnaireEngine(QUESTIONS);
  engine.start();

  const record = {
    patientId,
    interviewerId: currentUser.id,
    interviewerNum: currentUser.num,
    interviewerName: currentUser.name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'in_progress',
    answers: {},
    duration: 0,
    excluded: false
  };
  currentRecordId = await db.responses.add(record);
  showScreen('questionnaire');
  renderQuestion();
}

async function resumeInterview(recordId) {
  const record = await db.responses.get(recordId);
  if (!record) return;
  currentRecordId = recordId;
  currentPatientIdLabel = record.patientId || '';
  interviewStartTime = Date.now();
  engine = new QuestionnaireEngine(QUESTIONS, record.answers);
  engine.start();
  // Navigate to the last answered question
  const visible = engine.getVisibleQuestions();
  for (const q of visible) {
    if (engine.answers[q.id] !== undefined && q.id !== 'PS1' && q.id !== 'PS2' && q.id !== 'PS3') {
      engine.currentQId = q.id;
      if (engine.history[engine.history.length - 1] !== q.id) {
        engine.history.push(q.id);
      }
    }
  }
  showScreen('questionnaire');
  renderQuestion();
}

function renderQuestion() {
  const q = engine.getCurrentQuestion();
  if (!q) return;
  const progress = engine.getProgress();

  // Patient badge in top bar
  const pidBadge = document.getElementById('q-patient-badge');
  if (pidBadge) {
    pidBadge.textContent = currentPatientIdLabel ? `📋 ${currentPatientIdLabel}` : '📋 Interview';
  }

  // Update Section Jumper button and dropdown
  updateSectionJumperUI(q);

  // Progress bar
  document.getElementById('progress-fill').style.width = `${progress.percent}%`;
  document.getElementById('progress-text').textContent = `${progress.current} / ${progress.total}`;

  // Section & Question ID
  document.getElementById('q-section').textContent = (q.sectionTitle || 'Questionnaire').toUpperCase();
  const qIdEl = document.getElementById('q-id');
  if (q.id === 'PS0') {
    qIdEl.textContent = 'ELIGIBILITY';
    qIdEl.style.display = 'inline-block';
  } else if (q.id.startsWith('Q') || q.id.startsWith('PS')) {
    qIdEl.textContent = q.id;
    qIdEl.style.display = 'inline-block';
  } else {
    qIdEl.textContent = 'SUMMARY';
    qIdEl.style.display = 'inline-block';
  }
  document.getElementById('q-text').textContent = q.text;

  // Decorative mini clipboard art on Section F (Knowledge Score) and Pre-Screening
  const artEl = document.getElementById('q-box-art');
  if (artEl) {
    artEl.style.display = (q.section === 'F' || q.section === 'PS') ? 'block' : 'none';
  }

  // Instruction box with exclamation badge
  const instrBox = document.getElementById('q-instruction-box');
  const instrEl = document.getElementById('q-instruction');
  if (instrEl) instrEl.textContent = q.instruction || '';
  if (instrBox) instrBox.style.display = q.instruction ? 'flex' : 'none';

  // Options container (always single-column, top-aligned, dynamically scaled only if needed for current device/orientation)
  const container = document.getElementById('options-container');
  container.innerHTML = '';
  container.className = 'options-stack';

  const qCardEl = document.getElementById('q-card');
  if (qCardEl) {
    qCardEl.className = 'q-card';
  }

  const currentAnswer = engine.answers[q.id];
  const isKnowledgeQ = q.section === 'F';
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  if (q.type === 'single') {
    q.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const themeIdx = idx % 4;
      const isSelected = currentAnswer === opt.value;
      btn.className = `option-btn opt-theme-${themeIdx} ${isKnowledgeQ ? 'opt-knowledge' : ''} ${isSelected ? 'selected' : ''}`;

      if (isKnowledgeQ) {
        btn.innerHTML = `
          <span class="opt-letter-badge letter-theme-${themeIdx}">${letters[idx] || (idx + 1)}</span>
          <span class="opt-content">
            <span class="opt-main-label">${escHtml(opt.label)}</span>
            ${opt.hint ? `<span class="option-hint">${escHtml(opt.hint)}</span>` : ''}
          </span>
          <span class="opt-check-circle"><span class="opt-check-mark">✓</span></span>
        `;
      } else {
        btn.innerHTML = `
          <span class="opt-check-circle"><span class="opt-check-mark">✓</span></span>
          <span class="opt-content">
            <span class="opt-main-label">${escHtml(opt.label)}</span>
            ${opt.hint ? `<span class="option-hint">${escHtml(opt.hint)}</span>` : ''}
          </span>
          <span class="opt-side-icon">${getOptionSideIconSvg(idx)}</span>
        `;
      }

      btn.onclick = () => {
        engine.setAnswer(q.id, opt.value);
        container.querySelectorAll('.option-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        // Refresh progress & section jumper immediately if PS0 or branching question changed
        const newProg = engine.getVisibleQuestions ? engine.getProgress() : null;
        if (newProg) {
          document.getElementById('progress-fill').style.width = `${newProg.percent}%`;
          document.getElementById('progress-text').textContent = `${newProg.current} / ${newProg.total}`;
        }
        updateSectionJumperUI(q);
      };
      container.appendChild(btn);
    });
  } else if (q.type === 'multi') {
    const selected = Array.isArray(currentAnswer) ? [...currentAnswer] : [];
    const otherText = engine.answers[q.id + '_other'] || '';

    q.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const themeIdx = idx % 4;
      btn.className = `option-btn multi opt-theme-${themeIdx} ${selected.includes(opt.value) ? 'selected' : ''}`;
      btn.innerHTML = `
        <span class="opt-check-circle"><span class="opt-check-mark">✓</span></span>
        <span class="opt-content">
          <span class="opt-main-label">${escHtml(opt.label)}</span>
          ${opt.hint ? `<span class="option-hint">${escHtml(opt.hint)}</span>` : ''}
        </span>
        <span class="opt-side-icon">${getOptionSideIconSvg(idx)}</span>
      `;
      btn.onclick = () => {
        const i = selected.indexOf(opt.value);
        if (i > -1) {
          selected.splice(i, 1);
          btn.classList.remove('selected');
        } else {
          if (q.maxSelect && selected.filter(s => s !== '__other__').length >= q.maxSelect) {
            showToast(`Select up to ${q.maxSelect} options`, 'error');
            return;
          }
          selected.push(opt.value);
          btn.classList.add('selected');
        }
        engine.setAnswer(q.id, [...selected]);
        updateSectionJumperUI(q);
      };
      container.appendChild(btn);
    });

    if (q.hasOther) {
      const otherWrap = document.createElement('div');
      otherWrap.className = 'other-wrap';
      const otherBtn = document.createElement('button');
      otherBtn.type = 'button';
      otherBtn.className = `option-btn multi opt-theme-2 ${selected.includes('__other__') ? 'selected' : ''}`;
      otherBtn.innerHTML = `
        <span class="opt-check-circle"><span class="opt-check-mark">✓</span></span>
        <span class="opt-content"><span class="opt-main-label">Other (specify)</span></span>
      `;
      otherBtn.onclick = () => {
        const i = selected.indexOf('__other__');
        if (i > -1) {
          selected.splice(i, 1);
          otherBtn.classList.remove('selected');
          otherInput.style.display = 'none';
        } else {
          selected.push('__other__');
          otherBtn.classList.add('selected');
          otherInput.style.display = 'block';
          otherInput.focus();
        }
        engine.setAnswer(q.id, [...selected]);
        updateSectionJumperUI(q);
        fitQuestionToViewport();
      };
      const otherInput = document.createElement('input');
      otherInput.type = 'text';
      otherInput.className = 'other-input';
      otherInput.placeholder = 'Please specify...';
      otherInput.value = otherText;
      otherInput.style.display = selected.includes('__other__') ? 'block' : 'none';
      otherInput.oninput = () => engine.setAnswer(q.id + '_other', otherInput.value);
      otherWrap.appendChild(otherBtn);
      otherWrap.appendChild(otherInput);
      container.appendChild(otherWrap);
    }
  } else if (q.type === 'number') {
    let numStr = currentAnswer !== null && currentAnswer !== undefined ? String(currentAnswer) : '';
    
    const wrap = document.createElement('div');
    wrap.className = 'numpad-container';
    
    const display = document.createElement('div');
    display.className = `numpad-display ${numStr ? '' : 'empty'}`;
    display.textContent = numStr ? Number(numStr).toLocaleString('en-IN') : (q.placeholder || 'Enter number');
    
    const updateVal = (newStr) => {
      numStr = newStr;
      display.textContent = numStr ? Number(numStr).toLocaleString('en-IN') : (q.placeholder || 'Enter number');
      if (numStr) display.classList.remove('empty');
      else display.classList.add('empty');
      engine.setAnswer(q.id, numStr ? Number(numStr) : null);
      updateSectionJumperUI(q);
    };

    const grid = document.createElement('div');
    grid.className = 'numpad-grid';
    
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
    keys.forEach(k => {
      const key = document.createElement('div');
      key.className = 'numpad-btn';
      if (k === 'C' || k === '⌫') key.classList.add('action');
      if (k === 'C') key.classList.add('delete');
      key.textContent = k;
      key.setAttribute('role', 'button');
      
      key.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        key.classList.add('pressed');
        if (k === 'C') {
          updateVal('');
        } else if (k === '⌫') {
          updateVal(numStr.slice(0, -1));
        } else {
          if (numStr === '0') updateVal(k);
          else if (numStr.length < 8) updateVal(numStr + k);
        }
        setTimeout(() => key.classList.remove('pressed'), 150);
      });

      grid.appendChild(key);
    });
    
    wrap.appendChild(display);
    wrap.appendChild(grid);
    container.appendChild(wrap);
  } else if (q.type === 'textarea') {
    const ta = document.createElement('textarea');
    ta.className = 'text-input';
    ta.placeholder = q.placeholder || '';
    ta.value = currentAnswer || '';
    ta.rows = 4;
    ta.oninput = () => engine.setAnswer(q.id, ta.value);
    container.appendChild(ta);
  } else if (q.type === 'display_ses') {
    const q6a = engine.answers['Q6a'];
    const q6b = engine.answers['Q6b'];
    if (q6a && q6b && q6a > 0) {
      const pcmi = Math.round(q6b / q6a);
      const ses = calculateSES(pcmi);
      engine.setAnswer('Q6_PCMI', pcmi);
      engine.setAnswer('Q6_SES', ses.label);
      container.innerHTML = `
        <div class="ses-display">
          <div class="ses-row"><span>Household Income (Q6b):</span><strong>₹${q6b.toLocaleString('en-IN')}</strong></div>
          <div class="ses-row"><span>Household Size (Q6a):</span><strong>${q6a}</strong></div>
          <div class="ses-row highlight"><span>Per Capita Monthly Income:</span><strong>₹${pcmi.toLocaleString('en-IN')}</strong></div>
          <div class="ses-class">${ses.label}</div>
        </div>`;
    } else {
      container.innerHTML = '<div class="ses-display"><p>Please answer Q6a and Q6b first.</p></div>';
    }
  }

  // Navigation buttons
  const visible = engine.getVisibleQuestions();
  const isFirst = visible[0]?.id === q.id && engine.history.length <= 1;
  document.getElementById('btn-prev').style.visibility = isFirst ? 'hidden' : 'visible';
  const nextBtn = document.getElementById('btn-next');
  const nextLbl = document.getElementById('btn-next-label');
  if (engine.isAtEnd()) {
    if (nextLbl) nextLbl.textContent = '✓ Submit';
    else nextBtn.textContent = '✓ Submit';
    nextBtn.classList.add('submit');
  } else {
    if (nextLbl) nextLbl.textContent = 'Next';
    else nextBtn.textContent = 'Next →';
    nextBtn.classList.remove('submit');
  }

  // Dynamically adjust font/UI sizes ONLY if this question overflows on the current device/orientation
  fitQuestionToViewport();
}

function fitQuestionToViewport() {
  const qScreen = document.getElementById('screen-questionnaire');
  if (!qScreen || !qScreen.classList.contains('active')) return;
  const qCard = document.getElementById('q-card');
  if (!qCard) return;

  // Start at normal comfortable sizing (no scale reduction)
  qCard.className = 'q-card';
  qCard.scrollTop = 0;

  // Progressively step down font & UI padding ONLY if content exceeds the card's visible height on this device/orientation
  const maxScale = 5;
  for (let level = 1; level <= maxScale; level++) {
    if (qCard.scrollHeight <= qCard.clientHeight + 1) {
      break;
    }
    qCard.className = `q-card fit-scale-${level}`;
  }
}

window.addEventListener('resize', () => {
  fitQuestionToViewport();
});
window.addEventListener('orientationchange', () => {
  setTimeout(fitQuestionToViewport, 80);
  setTimeout(fitQuestionToViewport, 250);
});

function validateCurrentAnswer() {
  const q = engine.getCurrentQuestion();
  if (!q || !q.required) return true;
  const ans = engine.answers[q.id];
  if (q.type === 'display_ses') return true;
  if (ans === undefined || ans === null || ans === '') {
    showToast('Please answer this question', 'error');
    return false;
  }
  if (q.type === 'multi' && Array.isArray(ans) && ans.length === 0) {
    showToast('Please select at least one option', 'error');
    return false;
  }
  if (q.type === 'number' && q.validation) {
    if (ans < q.validation.min || ans > q.validation.max) {
      showToast(`Value must be between ${q.validation.min} and ${q.validation.max}`, 'error');
      return false;
    }
  }
  return true;
}

async function goNext() {
  if (!validateCurrentAnswer()) return;
  const q = engine.getCurrentQuestion();

  // Check exclusion (Pre-Screening PS1–PS3)
  if (q.excludeIf && engine.answers[q.id] === q.excludeIf) {
    const excludeReasons = {
      'PS1': 'Participant excluded (currently pregnant)',
      'PS2': 'Participant excluded (age outside 18–65)',
      'PS3': 'Participant excluded (same household already enrolled)'
    };
    await db.responses.update(currentRecordId, {
      answers: { ...engine.answers },
      status: 'excluded',
      excluded: true,
      excludeReason: excludeReasons[q.id] || 'Participant excluded',
      updatedAt: new Date().toISOString()
    });
    showToast(excludeReasons[q.id] || 'Participant excluded', 'info');
    showScreen('dashboard');
    loadDashboard();
    return;
  }

  // If user selected "Not Eligible" on PS0, and then answered PS1=No, PS2=Yes, PS3=No on PS3, warn or allow
  if (q.id === 'PS3' && engine.answers['PS0'] === 'Not Eligible' && engine.answers['PS1'] === 'No' && engine.answers['PS2'] === 'Yes' && engine.answers['PS3'] === 'No') {
    engine.setAnswer('PS0', 'Eligible');
    showToast('All criteria met — marked as Eligible', 'info');
  }

  // Save progress
  await saveProgress();

  if (engine.isAtEnd()) {
    await submitInterview();
  } else {
    engine.goNext();
    renderQuestion();
    document.getElementById('q-card').scrollTop = 0;
  }
}

function goPrevious() {
  if (engine.goPrevious()) {
    renderQuestion();
    document.getElementById('q-card').scrollTop = 0;
  }
}

async function saveProgress() {
  const duration = Math.round((Date.now() - interviewStartTime) / 1000);
  await db.responses.update(currentRecordId, {
    answers: { ...engine.answers },
    updatedAt: new Date().toISOString(),
    duration
  });
}

// ===================== 100 ENCOURAGING MESSAGES =====================
const THANK_YOU_MESSAGES = [
  "Great work! Keep going, you're making a difference!",
  "Awesome job! Every interview counts toward better health.",
  "You're a star! Thank you for your dedication today.",
  "One step closer to stronger public health data!",
  "Fantastic effort! Your hard work truly shines.",
  "Your contribution to this ICMR study is invaluable!",
  "Outstanding work! Keep this great momentum going.",
  "You are making a real impact in the community!",
  "Brilliant! Another quality interview completed.",
  "Excellent progress! You're doing phenomenal field work.",
  "Kudos to you! Thank you for your patience and care.",
  "Superb job! Every response strengthens our research.",
  "You're doing amazing! Keep up the wonderful spirit.",
  "Thank you! Your accuracy and dedication matter so much.",
  "Terrific job! You're on a roll today!",
  "Marvelous effort! Keep shining in the field.",
  "You're doing a wonderful job—thank you for your commitment!",
  "Stellar performance! Every participant story matters.",
  "Thank you for being so thorough and attentive!",
  "Phenomenal work! You're helping combat antibiotic resistance.",
  "Way to go! Another milestone reached with excellence.",
  "Your dedication brings us closer to our research goal!",
  "Incredible job! Careful data collection changes lives.",
  "Keep it up! Your consistency is truly inspiring.",
  "Bravo! That was a smooth and complete interview.",
  "Thank you for lending your voice and effort to science!",
  "Spot-on work! Every single record builds the bigger picture.",
  "You're unstoppable today! Keep the great energy flowing.",
  "Hats off to your focus and fieldwork dedication!",
  "Another insightful interview logged—fantastic work!",
  "Your effort today shapes healthier communities tomorrow!",
  "Great going! Quality research starts with invigilators like you.",
  "Wonderful job! Thank you for capturing every detail.",
  "You're making waves in public health research—keep going!",
  "Super effort! Every completed form is a victory for science.",
  "Thank you for your energy, empathy, and precision!",
  "Top-notch work! You're setting a gold standard today.",
  "High five! Another participant record safely recorded.",
  "Your perseverance in the field is deeply appreciated!",
  "Splendid job! You make complex data collection look easy.",
  "Keep smiling and keep going—you're doing great work!",
  "Every question you ask helps solve a vital health puzzle!",
  "Remarkable progress! Thank you for staying so focused.",
  "You're a champion of community health research!",
  "Well done! Accurate field data is the heart of discovery.",
  "Fantastic pace! Thank you for giving your best today.",
  "Your commitment to quality interviews is truly admirable!",
  "Another step forward for the ICMR STS project—thank you!",
  "Great job listening carefully and recording accurately!",
  "You're building a healthier future one interview at a time!",
  "Exceptional work! Your steady progress is awesome to see.",
  "Thank you for going the extra mile for this study!",
  "Shining bright! Another successful interaction completed.",
  "Your patience with participants makes all the difference!",
  "Rockstar effort! Keep that positive momentum rolling.",
  "Every record you complete adds power to our findings!",
  "Thank you for your unwavering focus and dedication!",
  "Superb milestone! You're doing meaningful scientific work.",
  "Keep up the stellar effort—your work truly matters!",
  "Another great interview in the books! Well done!",
  "Your careful work helps protect future generations!",
  "Impressive dedication! Thank you for your time and care.",
  "You're doing first-class research work—keep it up!",
  "Thank you! Good data begins with a great invigilator.",
  "Awesome milestone! Your contribution is making history.",
  "Steady and strong—thank you for another complete record!",
  "You bring heart and accuracy to every single interview!",
  "Great achievement! Let's keep the research moving forward.",
  "Your fieldwork is the backbone of this entire study!",
  "Wonderful focus! Thank you for your continued excellence.",
  "Cheers to another well-conducted participant interview!",
  "You're making every conversation count—fantastic job!",
  "Thank you for championing rational antibiotic awareness!",
  "Brilliant consistency! Your hard work does not go unnoticed.",
  "Step by step, you're helping create impactful evidence!",
  "Outstanding contribution! Keep that great energy alive.",
  "You handled that interview with care—thank you so much!",
  "Gold-star effort! Every single data point is precious.",
  "Thank you for bringing professionalism and warmth today!",
  "Awesome progress! Together we're building better health data.",
  "Your attention to detail makes this research stronger!",
  "Keep going strong—you're doing an extraordinary job!",
  "Another meaningful voice captured for public health!",
  "Thank you for your tireless enthusiasm in the field!",
  "Magnificent work! You're right on track for success.",
  "Every completed interview is a step toward safer medicine!",
  "You're doing a first-rate job—thank you for your effort!",
  "Great rhythm today! Keep logging those valuable insights.",
  "Your hard work turns community voices into action!",
  "Bravo on another completed interview—keep up the spirit!",
  "Thank you for your reliability and research excellence!",
  "Fantastic milestone! Your dedication inspires the whole team.",
  "You're helping uncover vital healthcare access insights!",
  "Super work! Every participant record brings new clarity.",
  "Thank you for making today's data collection a success!",
  " Admirable effort! Keep moving forward with confidence.",
  "Another quality record saved—you're doing brilliantly!",
  "Your field insights will help shape better health policies!",
  "Thank you for your dedication, kindness, and precision!",
  "Incredible job! You're making a lasting difference today!"
];

let _lastTyMsgIndex = -1;
let _thankYouTimer = null;

function returnHomeFromThankYou() {
  if (_thankYouTimer) {
    clearTimeout(_thankYouTimer);
    _thankYouTimer = null;
  }
  showScreen('dashboard');
  loadDashboard();
  syncAllPending();
}

async function submitInterview() {
  // Ensure every visible mandatory question has been validly answered before completing
  const visible = engine.getVisibleQuestions();
  const missingQ = visible.find(vq => !isQuestionValidlyAnswered(vq, engine.answers));
  if (missingQ) {
    engine.currentQId = missingQ.id;
    if (engine.history[engine.history.length - 1] !== missingQ.id) {
      engine.history.push(missingQ.id);
    }
    renderQuestion();
    const qLabel = missingQ.id === 'PS0' ? 'Pre-Screening Eligibility' : missingQ.id;
    showToast(`Please complete mandatory question (${qLabel}) before submitting`, 'error');
    return;
  }

  const duration = Math.round((Date.now() - interviewStartTime) / 1000);
  const knowledgeScore = calculateKnowledgeScore(engine.answers);
  engine.setAnswer('knowledgeScore', knowledgeScore);

  await db.responses.update(currentRecordId, {
    answers: { ...engine.answers },
    status: 'completed',
    syncedToCloud: 0,
    duration
  });
  
  // Update Thank You Screen UI
  const allRecords = await db.responses.toArray();
  const myCompleted = allRecords.filter(r => r.interviewerId === currentUser.id && r.status === 'completed').length;
  
  const userName = currentUser.welcomeName || currentUser.displayName || 'Invigilator';
  document.getElementById('ty-name').textContent = `${userName}!`;
  document.getElementById('ty-count').textContent = myCompleted;
  
  // Pick a different random message each time from the 100 messages
  let msgIndex = Math.floor(Math.random() * THANK_YOU_MESSAGES.length);
  if (msgIndex === _lastTyMsgIndex) {
    msgIndex = (msgIndex + 1) % THANK_YOU_MESSAGES.length;
  }
  _lastTyMsgIndex = msgIndex;
  document.getElementById('ty-message-text').textContent = THANK_YOU_MESSAGES[msgIndex];

  showScreen('thankyou');
  
  if (_thankYouTimer) clearTimeout(_thankYouTimer);
  // Show for 2 seconds then go to dashboard
  _thankYouTimer = setTimeout(() => {
    _thankYouTimer = null;
    if (document.getElementById('screen-thankyou').classList.contains('active')) {
      showScreen('dashboard');
      loadDashboard();
      syncAllPending();
    }
  }, 2000);
}

function cancelInterview() {
  const modal = document.getElementById('exit-modal');
  if (modal) {
    modal.style.display = 'flex';
  } else {
    confirmExitInterview();
  }
}

function closeExitModal() {
  const modal = document.getElementById('exit-modal');
  if (modal) modal.style.display = 'none';
}

async function confirmExitInterview() {
  closeExitModal();
  await saveProgress();
  showToast('Progress saved', 'info');
  showScreen('dashboard');
  loadDashboard();
}

// ===================== DATA VIEW =====================
let _cachedDataRecords = [];

async function showDataView() {
  showScreen('data');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const allRecords = await db.responses.toArray();
  // Sort newest first
  allRecords.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  _cachedDataRecords = allRecords;

  const searchInput = document.getElementById('record-search');
  if (searchInput) searchInput.value = '';

  renderRecordsTable(allRecords);
  renderAnalysis(allRecords);
}

function renderRecordsTable(records) {
  const tbody = document.getElementById('data-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  records.forEach(r => {
    const dt = new Date(r.createdAt);
    const tr = document.createElement('tr');
    
    const canEdit = (currentUser && (currentUser.id === 'INV01' || currentUser.id === 'ADMIN_99' || r.interviewerId === currentUser.id));
    
    let actionButtons = `<div class="table-actions-cell">`;
    actionButtons += `<button class="btn-sm btn-view" onclick="viewRecord(${r.id})">View</button>`;
    
    if (canEdit) {
      if (r.status === 'in_progress') {
        actionButtons += `<button class="btn-sm btn-edit" onclick="resumeInterview(${r.id})">Resume</button>`;
      } else {
        actionButtons += `<button class="btn-sm btn-edit" onclick="editRecord(${r.id})">Edit</button>`;
      }
    }
    actionButtons += `<button class="btn-sm btn-delete" onclick="deleteRecord(${r.id})">Delete</button>`;
    actionButtons += `</div>`;

    const statusLabel = r.status === 'completed' ? 'Completed' : (r.status === 'in_progress' ? 'In_progress' : 'Excluded');

    tr.innerHTML = `
      <td style="font-weight:700;color:#0f172a;">${r.patientId}</td>
      <td>${r.interviewerId}</td>
      <td>${dt.toLocaleDateString('en-IN')}</td>
      <td>${dt.toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'})}</td>
      <td><span class="badge badge-${r.status}">${statusLabel}</span></td>
      <td>${r.answers?.Q5 || '—'}</td>
      <td>${actionButtons}</td>
    `;
    tbody.appendChild(tr);
  });
  const countEl = document.getElementById('data-count');
  if (countEl) countEl.textContent = `${records.length} record(s)`;
}

function filterRecords() {
  const q = (document.getElementById('record-search')?.value || '').trim().toLowerCase();
  if (!q) {
    renderRecordsTable(_cachedDataRecords);
    return;
  }
  const filtered = _cachedDataRecords.filter(r => {
    const dt = new Date(r.createdAt).toLocaleDateString('en-IN').toLowerCase();
    const pid = (r.patientId || '').toLowerCase();
    const inv = (r.interviewerId || '').toLowerCase();
    const st = (r.status || '').toLowerCase();
    const occ = (r.answers?.Q5 || '').toLowerCase();
    return pid.includes(q) || inv.includes(q) || st.includes(q) || occ.includes(q) || dt.includes(q);
  });
  renderRecordsTable(filtered);
}

async function viewRecord(id) {
  const record = await db.responses.get(id);
  if (!record) return;
  const content = document.getElementById('view-modal-content');
  
  let html = `<div style="margin-bottom: 16px; background: #f8fafc; padding: 12px 14px; border-radius: 12px; border: 1px solid #e2e8f0;">
    <div><strong>Patient ID:</strong> ${record.patientId}</div>
    <div><strong>Interviewer:</strong> ${record.interviewerId} (${record.interviewerName || ''})</div>
    <div><strong>Status:</strong> <span style="text-transform:capitalize;font-weight:700;">${record.status}</span></div>
    <div><strong>Date:</strong> ${new Date(record.createdAt).toLocaleString('en-IN')}</div>
  </div>`;

  html += `<h4 style="border-bottom: 1px solid var(--border); padding-bottom: 6px; margin-bottom: 10px; color: #0f172a;">Recorded Responses:</h4>`;
  html += `<table style="width: 100%; border-collapse: collapse;">`;
  
  if (record.answers && Object.keys(record.answers).length > 0) {
    Object.keys(record.answers).forEach(qId => {
      let ans = record.answers[qId];
      if (Array.isArray(ans)) ans = ans.join(', ');
      const qObj = QUESTIONS.find(item => item.id === qId);
      const qTitle = qObj ? `${qId} — ${qObj.text}` : qId;
      html += `<tr>
        <td style="padding: 8px 6px; border-bottom: 1px solid #f1f5f9; font-weight: 600; width: 45%; color: #334155; font-size: 0.85rem;">${escHtml(qTitle)}</td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #f1f5f9; color: #0f172a; font-weight: 500; font-size: 0.88rem;">${escHtml(String(ans ?? '—'))}</td>
      </tr>`;
    });
  } else {
    html += `<tr><td colspan="2" style="padding: 12px; text-align: center; color: #94a3b8;">No answers recorded yet.</td></tr>`;
  }
  
  html += `</table>`;
  content.innerHTML = html;
  
  const modal = document.getElementById('view-modal');
  if (modal) modal.style.display = 'flex';
}

function closeViewModal() {
  const modal = document.getElementById('view-modal');
  if (modal) modal.style.display = 'none';
}

async function editRecord(id) {
  const record = await db.responses.get(id);
  if (!record) return;
  
  currentRecordId = id;
  currentPatientIdLabel = record.patientId || '';
  interviewStartTime = Date.now();
  engine = new QuestionnaireEngine(QUESTIONS, record.answers);
  engine.start();
  
  // Navigate to Q1 if already marked Eligible so editing starts right at Section A
  const visible = engine.getVisibleQuestions();
  if (engine.answers['PS0'] === 'Eligible' && visible.length > 1) {
    engine.currentQId = visible[1].id;
    engine.history = [visible[0].id, visible[1].id];
  }
  showScreen('questionnaire');
  renderQuestion();
}

// ===================== ANALYSIS (MOCKUP 2 + 15 IMPORTANT QUESTIONS) =====================
let analysisCharts = [];

function renderAnalysis(records) {
  const panel = document.getElementById('analysis-panel');
  if (!panel) return;
  const completed = records.filter(r => r.status === 'completed');

  // Clear previous Chart.js instances
  analysisCharts.forEach(c => {
    try { c.destroy(); } catch (e) {}
  });
  analysisCharts = [];

  // Summary Metrics
  const abxUsers = completed.filter(r => r.answers?.Q8b && r.answers.Q8b !== 'Never');
  const selfMed = abxUsers.filter(r => r.answers?.Q8c && r.answers.Q8c !== 'All prescribed');
  const nonAdherent = abxUsers.filter(r => r.answers?.Q13 && r.answers.Q13 !== 'Yes');

  let totalKS = 0;
  let ksCount = 0;
  completed.forEach(r => {
    const ks = r.answers?.knowledgeScore;
    if (ks !== undefined && ks !== null) { totalKS += Number(ks); ksCount++; }
  });
  const avgKS = ksCount > 0 ? (totalKS / ksCount).toFixed(1) : '0.0';

  // Define the 15 Important Questions to display in responsive graphs
  const importantChartConfigs = [
    {
      id: 'Q5',
      icon: '👥',
      title: '1. Occupation Groups (Q5)',
      subtitle: 'Primary occupational distribution',
      chartType: 'bar',
      palette: ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6'],
      customData: () => {
        const map = {
          'Agri wage labourer': 'Agri Wage Labourer',
          'Cultivator/Farmer': 'Cultivator / Farmer',
          'Informal daily-wage': 'Daily-Wage Worker',
          'Salaried professional': 'Salaried Professional'
        };
        const counts = { 'Agri wage labourer': 0, 'Cultivator/Farmer': 0, 'Informal daily-wage': 0, 'Salaried professional': 0 };
        completed.forEach(r => { if (counts[r.answers?.Q5] !== undefined) counts[r.answers.Q5]++; });
        return { labels: Object.values(map), values: Object.values(counts) };
      }
    },
    {
      id: 'Q2',
      icon: '⚧',
      title: '2. Gender Distribution (Q2)',
      subtitle: 'Participant gender breakdown',
      chartType: 'pie',
      palette: ['#3b82f6', '#ec4899', '#94a3b8'],
      customData: () => {
        const counts = { Male: 0, Female: 0, Other: 0 };
        completed.forEach(r => { if (counts[r.answers?.Q2] !== undefined) counts[r.answers.Q2]++; });
        return { labels: ['Male', 'Female', 'Other'], values: Object.values(counts) };
      }
    },
    {
      id: 'ABX_SUMMARY',
      icon: '💊',
      title: '3. Antibiotic Usage & Adherence',
      subtitle: 'ABX users vs self-medicated vs non-adherent',
      chartType: 'doughnut',
      palette: ['#8b5cf6', '#f59e0b', '#ec4899'],
      customData: () => ({
        labels: ['ABX Users', 'Self-Medicated', 'Non-Adherent'],
        values: [abxUsers.length, selfMed.length, nonAdherent.length]
      })
    },
    { id: 'Q3', icon: '🎓', title: '4. Education Level (Q3)', subtitle: 'Highest educational qualification', chartType: 'bar', palette: ['#38bdf8', '#60a5fa', '#818cf8', '#a78bfa', '#c084fc'] },
    {
      id: 'Q6_SES',
      icon: '📈',
      title: '5. Socioeconomic Class (Q6 SES)',
      subtitle: 'B.G. Prasad SES classification',
      chartType: 'bar',
      palette: ['#10b981', '#34d399', '#38bdf8', '#fbbf24', '#f87171'],
      customData: () => {
        const classes = ['Class I (Upper)', 'Class II (Upper Middle)', 'Class III (Middle)', 'Class IV (Lower Middle)', 'Class V (Lower)'];
        const counts = [0, 0, 0, 0, 0];
        completed.forEach(r => {
          const idx = classes.indexOf(r.answers?.Q6_SES);
          if (idx > -1) counts[idx]++;
        });
        return { labels: ['Class I', 'Class II', 'Class III', 'Class IV', 'Class V'], values: counts };
      }
    },
    { id: 'Q4a', icon: '🏥', title: '6. First Healthcare Contact (Q4a)', subtitle: 'Where participants usually go first', chartType: 'horizontalBar', palette: ['#3b82f6', '#06b6d4', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#64748b'] },
    { id: 'Q6c', icon: '🏠', title: '7. Antibiotics Stored at Home (Q6c)', subtitle: 'Home storage of leftover or unprescribed ABX', chartType: 'doughnut', palette: ['#f59e0b', '#ef4444', '#22c55e'] },
    { id: 'Q7', icon: '⏰', title: '8. Work Timing Barriers (Q7)', subtitle: 'Difficulty visiting facility during work hours', chartType: 'pie', palette: ['#ef4444', '#22c55e', '#94a3b8'] },
    { id: 'Q8b', icon: '🗓', title: '9. Antibiotic Frequency in 3 Months (Q8b)', subtitle: 'Number of antibiotic episodes in past 3 months', chartType: 'bar', palette: ['#22c55e', '#38bdf8', '#f59e0b', '#ef4444'] },
    { id: 'Q8c', icon: '🩺', title: '10. Prescription Status (Q8c)', subtitle: 'Prescribed by doctor vs self-medicated', chartType: 'doughnut', palette: ['#22c55e', '#f59e0b', '#ef4444'] },
    { id: 'Q9', icon: '🤒', title: '11. Symptoms Treated with ABX (Q9)', subtitle: 'Illnesses for which antibiotics were taken', chartType: 'horizontalBar', palette: ['#6366f1'] },
    { id: 'Q10', icon: '🗣', title: '12. Source of Self-Med Advice (Q10)', subtitle: 'Who advised taking antibiotics without Rx', chartType: 'horizontalBar', palette: ['#f59e0b'] },
    { id: 'Q11', icon: '🏪', title: '13. Source of Obtaining ABX (Q11)', subtitle: 'Where unprescribed antibiotics were obtained', chartType: 'bar', palette: ['#8b5cf6', '#ec4899', '#f97316', '#ef4444', '#06b6d4'] },
    { id: 'Q12', icon: '🚫', title: '14. Reasons for Skipping Doctor (Q12)', subtitle: 'Main barriers to consulting a doctor first', chartType: 'horizontalBar', palette: ['#ec4899'] },
    { id: 'Q14', icon: '⏹', title: '15. Reasons for Stopping Early (Q14)', subtitle: 'Why full antibiotic course was not completed', chartType: 'horizontalBar', palette: ['#ef4444'] }
  ];

  // Build HTML matching Mockup 2
  let html = `
    <div class="summary-section-card">
      <div class="summary-section-header">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="3" y="12" width="4" height="9" rx="1.5" fill="#60a5fa"/>
          <rect x="10" y="7" width="4" height="14" rx="1.5" fill="#3b82f6"/>
          <rect x="17" y="3" width="4" height="18" rx="1.5" fill="#1d4ed8"/>
        </svg>
        <span>Summary Statistics</span>
      </div>
      <div class="summary-kpi-grid">
        <div class="kpi-card kpi-green">
          <div class="kpi-icon-circle">✓</div>
          <div class="kpi-num">${completed.length}</div>
          <div class="kpi-label">Total Completed</div>
          <div class="kpi-bar"></div>
        </div>
        <div class="kpi-card kpi-blue">
          <div class="kpi-icon-circle">👥</div>
          <div class="kpi-num">${abxUsers.length}</div>
          <div class="kpi-label">Antibiotic Users</div>
          <div class="kpi-bar"></div>
        </div>
        <div class="kpi-card kpi-amber">
          <div class="kpi-icon-circle">👤</div>
          <div class="kpi-num">${selfMed.length}</div>
          <div class="kpi-label">Self-Medicated</div>
          <div class="kpi-bar"></div>
        </div>
        <div class="kpi-card kpi-rose">
          <div class="kpi-icon-circle">⊘</div>
          <div class="kpi-num">${nonAdherent.length}</div>
          <div class="kpi-label">Non-Adherent</div>
          <div class="kpi-bar"></div>
        </div>
      </div>
      <div class="knowledge-score-pill-wrap">
        <div class="knowledge-score-pill">
          <div class="ks-pill-val">${avgKS}/5</div>
          <div class="ks-pill-lbl">★ AVG KNOWLEDGE SCORE</div>
        </div>
      </div>
    </div>

    <div class="modern-charts-grid">
  `;

  importantChartConfigs.forEach(cfg => {
    html += `
      <div class="modern-chart-card">
        <div class="mc-header">
          <div class="mc-title-group">
            <div class="mc-icon">${cfg.icon}</div>
            <div>
              <div class="mc-title">${escHtml(cfg.title)}</div>
              <div class="mc-subtitle">${escHtml(cfg.subtitle)}</div>
            </div>
          </div>
          <span class="mc-dots">•••</span>
        </div>
        <div class="mc-canvas-wrap">
          <canvas id="chart-imp-${cfg.id}"></canvas>
        </div>
      </div>
    `;
  });

  html += `</div>`;
  panel.innerHTML = html;

  // Render all 15 charts via Chart.js
  setTimeout(() => {
    if (typeof Chart === 'undefined') return;

    importantChartConfigs.forEach(cfg => {
      const canvas = document.getElementById(`chart-imp-${cfg.id}`);
      if (!canvas) return;

      let labels = [];
      let values = [];

      if (cfg.customData) {
        const res = cfg.customData();
        labels = res.labels;
        values = res.values;
      } else {
        const qObj = QUESTIONS.find(q => q.id === cfg.id);
        if (!qObj || !qObj.options) return;
        const counts = {};
        qObj.options.forEach(opt => counts[opt.value] = 0);
        if (qObj.hasOther) counts['__other__'] = 0;

        completed.forEach(r => {
          const ans = r.answers?.[cfg.id];
          if (ans !== undefined && ans !== null) {
            if (Array.isArray(ans)) {
              ans.forEach(a => { if (counts[a] !== undefined) counts[a]++; });
            } else if (counts[ans] !== undefined) {
              counts[ans]++;
            }
          }
        });

        labels = Object.keys(counts).map(k => {
          if (k === '__other__') return 'Other';
          const opt = qObj.options.find(o => o.value === k);
          // Keep labels concise so charts fit cleanly on mobile screens
          const raw = opt ? opt.label : k;
          return raw.length > 26 ? raw.slice(0, 24) + '…' : raw;
        });
        values = Object.values(counts);
      }

      const isCircular = cfg.chartType === 'pie' || cfg.chartType === 'doughnut';
      const isHorizontal = cfg.chartType === 'horizontalBar';
      const actualType = isHorizontal ? 'bar' : cfg.chartType;

      // For pie/doughnut when all values are 0, provide a subtle placeholder slice so the chart ring is still visible
      const allZero = values.every(v => v === 0);
      const chartDataValues = (isCircular && allZero) ? values.map(() => 1) : values;
      const bgColors = isCircular
        ? (allZero ? labels.map(() => '#e2e8f0') : cfg.palette)
        : (cfg.palette.length === 1 ? cfg.palette[0] : cfg.palette);

      analysisCharts.push(new Chart(canvas, {
        type: actualType,
        data: {
          labels,
          datasets: [{
            label: 'Responses',
            data: chartDataValues,
            backgroundColor: bgColors,
            borderRadius: isCircular ? 0 : 6,
            borderWidth: isCircular ? 2 : 0,
            borderColor: '#ffffff'
          }]
        },
        options: {
          indexAxis: isHorizontal ? 'y' : 'x',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: isCircular,
              position: 'right',
              labels: {
                boxWidth: 12,
                padding: 12,
                font: { size: 11, family: 'Inter, sans-serif' }
              }
            },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const realVal = values[ctx.dataIndex] ?? 0;
                  return ` ${ctx.label}: ${realVal}`;
                }
              }
            }
          },
          scales: isCircular ? {} : {
            x: {
              beginAtZero: true,
              ticks: { stepSize: 1, font: { size: 10 } },
              grid: { display: isHorizontal }
            },
            y: {
              beginAtZero: true,
              ticks: { stepSize: 1, font: { size: 10 } },
              grid: { display: !isHorizontal }
            }
          }
        }
      }));
    });
  }, 80);
}

async function deleteRecord(id) {
  if (!confirm('Delete this record permanently?')) return;
  await db.responses.delete(id);
  showDataView();
  showToast('Record deleted', 'info');
}

// ===================== EXCEL EXPORT =====================
async function exportExcel() {
  const records = await db.responses.where('status').equals('completed').toArray();
  if (records.length === 0) {
    showToast('No completed records to export', 'error');
    return;
  }

  const wb = XLSX.utils.book_new();
  const allQIds = QUESTIONS.map(q => q.id).filter(id => id !== 'Q6_SES');
  const metaCols = ['patientId', 'date', 'time', 'duration_sec', 'status'];

  // Master sheet
  const masterData = records.map(r => {
    const dt = new Date(r.createdAt);
    const row = {
      patientId: r.patientId,
      date: dt.toLocaleDateString('en-IN'),
      time: dt.toLocaleTimeString('en-IN'),
      duration_sec: r.duration || 0,
      status: r.status
    };
    allQIds.forEach(qId => {
      const ans = r.answers?.[qId];
      row[qId] = Array.isArray(ans) ? ans.join('; ') : (ans !== undefined && ans !== null && ans !== '' ? ans : '-');
      if (r.answers?.[qId + '_other']) row[qId + '_other'] = r.answers[qId + '_other'];
    });
    row['PCMI'] = r.answers?.Q6_PCMI || '-';
    row['SES_Class'] = r.answers?.Q6_SES || '-';
    row['Knowledge_Score'] = r.answers?.knowledgeScore ?? '-';
    return row;
  });
  const masterWs = XLSX.utils.json_to_sheet(masterData);
  XLSX.utils.book_append_sheet(wb, masterWs, 'Questionnaire Data');

  const now = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `ICMR_STS_Data_${currentUser.id}_${now}.xlsx`);
  showToast('Excel file downloaded!', 'success');
}

// ===================== JSON EXPORT / IMPORT (ENCRYPTED SYNC) =====================
async function exportJSON() {
  const records = await db.responses.toArray();
  if (records.length === 0) { showToast('No data to export', 'error'); return; }
  const encryptedEnvelope = typeof _icmrEncryptVault === 'function'
    ? { _icmrEncrypted: true, v: 1, payload: _icmrEncryptVault(JSON.stringify(records)) }
    : records;
  const blob = new Blob([JSON.stringify(encryptedEnvelope, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const now = new Date().toISOString().slice(0, 10);
  a.download = `ICMR_STS_Sync_${currentUser.id}_${now}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Encrypted JSON exported for device sync', 'success');
}

function triggerImport() {
  document.getElementById('import-file').click();
}

async function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const rawParsed = JSON.parse(text);
    const imported = (rawParsed && rawParsed._icmrEncrypted && rawParsed.payload && typeof _icmrDecryptVault === 'function')
      ? JSON.parse(_icmrDecryptVault(rawParsed.payload))
      : rawParsed;
    let added = 0, skipped = 0;

    for (const record of imported) {
      const existing = await db.responses.where('patientId').equals(record.patientId).first();
      if (existing) {
        if (new Date(record.updatedAt) > new Date(existing.updatedAt)) {
          await db.responses.update(existing.id, { ...record, id: existing.id });
          added++;
        } else {
          skipped++;
        }
      } else {
        const { id, ...rest } = record;
        await db.responses.add(rest);
        added++;
      }
    }
    showToast(`Imported: ${added} new/updated, ${skipped} skipped (older)`, 'success');
    event.target.value = '';
    if (document.getElementById('screen-data').classList.contains('active')) showDataView();
    loadDashboard();
  } catch (e) {
    showToast('Error importing file: ' + e.message, 'error');
  }
}

// ===================== THEME =====================
function toggleTheme() {
  const body = document.body;
  body.classList.toggle('light-theme');
  localStorage.setItem('theme', body.classList.contains('light-theme') ? 'light' : 'dark');
}

// ===================== PWA INSTALL =====================
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  document.getElementById('install-btn').style.display = 'inline-flex';
});

function installApp() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => { deferredPrompt = null; });
  }
}

// ===================== UTILITIES =====================
function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// ===================== INIT =====================
window.addEventListener('DOMContentLoaded', async () => {
  // Purge past interview data for new Firebase project setup
  await resetPastInterviewDataForNewProject();

  // Theme (default to light)
  if (localStorage.getItem('theme') !== 'dark') {
    document.body.classList.add('light-theme');
    localStorage.setItem('theme', 'light');
  }
  // Session
  checkSession();
  // Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(e => console.log('SW reg failed:', e));
  }
  // Online/offline indicator
  function updateOnline() {
    const el = document.getElementById('online-status');
    el.textContent = navigator.onLine ? '🟢 Online' : '🔴 Offline';
    el.className = navigator.onLine ? 'online' : 'offline';
    if (navigator.onLine) {
      syncAllPending();
    }
  }
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  updateOnline();

  // Login enter key
  document.getElementById('login-input').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
  const passInput = document.getElementById('login-password');
  if (passInput) passInput.addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
});

// ===================== BACKGROUND SYNC ENGINE =====================

// Pull all records from Firebase Firestore into local IndexedDB (supports both encrypted and legacy documents)
let _pullInProgress = false;
async function pullFromCloud() {
  if (!navigator.onLine || !cloudDb || _pullInProgress) return;
  _pullInProgress = true;
  try {
    const snapshot = await cloudDb.collection('interviews').get();
    let pulled = 0;
    for (const doc of snapshot.docs) {
      const rawDoc = doc.data();
      let cloudRecord = rawDoc;
      if (rawDoc._encrypted && rawDoc._encPayload && typeof _icmrDecryptVault === 'function') {
        try {
          cloudRecord = JSON.parse(_icmrDecryptVault(rawDoc._encPayload));
        } catch (decErr) {
          console.error('Failed to decrypt cloud record:', decErr);
          continue;
        }
      }
      // Skip records without a patientId
      if (!cloudRecord.patientId) continue;

      const existing = await db.responses
        .where('patientId').equals(cloudRecord.patientId).first();

      if (existing) {
        // Only update if cloud version is newer
        const cloudTime = cloudRecord.updatedAt ? new Date(cloudRecord.updatedAt) : new Date(0);
        const localTime = existing.updatedAt ? new Date(existing.updatedAt) : new Date(0);
        if (cloudTime > localTime) {
          // Preserve local auto-increment id
          await db.responses.update(existing.id, {
            ...cloudRecord,
            id: existing.id,
            syncedToCloud: 1
          });
          pulled++;
        }
      } else {
        // New record from another device — add it locally
        const { id, syncedAt, ...rest } = cloudRecord;
        await db.responses.add({ ...rest, syncedToCloud: 1 });
        pulled++;
      }
    }
    if (pulled > 0) {
      console.log(`Pulled ${pulled} record(s) from cloud`);
    }
  } catch (e) {
    console.error('Pull from cloud failed:', e);
  } finally {
    _pullInProgress = false;
  }
}

// Push local pending records to Firebase (encrypted), then pull new data from cloud
async function syncAllPending() {
  if (!navigator.onLine || !cloudDb) return;

  // --- PUSH ---
  const pendingRecords = await db.responses
    .where('status').equals('completed')
    .filter(r => !r.syncedToCloud)
    .toArray();

  if (pendingRecords.length > 0) {
    console.log(`Pushing ${pendingRecords.length} encrypted records to Firebase...`);
    for (let record of pendingRecords) {
      try {
        const cloudPayload = typeof _icmrEncryptVault === 'function'
          ? {
              patientId: record.patientId,
              interviewerId: record.interviewerId,
              status: record.status,
              createdAt: record.createdAt,
              updatedAt: record.updatedAt,
              _encrypted: true,
              _encPayload: _icmrEncryptVault(JSON.stringify(record)),
              syncedAt: firebase.firestore.FieldValue.serverTimestamp()
            }
          : {
              ...record,
              syncedAt: firebase.firestore.FieldValue.serverTimestamp()
            };
        await cloudDb.collection('interviews').doc(record.patientId).set(cloudPayload);
        await db.responses.update(record.id, { syncedToCloud: 1 });
        console.log(`Pushed ${record.patientId}`);
      } catch (e) {
        console.error(`Failed to push ${record.patientId}:`, e);
      }
    }
  }

  // --- PULL (get data from other devices) ---
  await pullFromCloud();

  // Refresh dashboard to reflect new data
  if (document.getElementById('screen-dashboard').classList.contains('active')) {
    loadDashboard();
  }
}

// Manual sync button handler
async function manualSync() {
  if (!navigator.onLine) {
    showToast('You are offline. Connect to the internet first.', 'error');
    return;
  }
  if (!cloudDb) {
    showToast('Cloud sync is not configured.', 'error');
    return;
  }
  showToast('Syncing…', 'info');
  await syncAllPending();
  showToast('Sync complete! Dashboard updated with all devices\' data.', 'success');
}
