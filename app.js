let accounts = JSON.parse(localStorage.getItem('ru_accounts')) || [
  { id: 'acc-1', name: 'BCA', type: 'Bank', initialBalance: 0 },
  { id: 'acc-2', name: 'GoPay', type: 'E-Wallet', initialBalance: 0 },
  { id: 'acc-3', name: 'Tunai', type: 'Tunai', initialBalance: 0 }
];
let transactions = JSON.parse(localStorage.getItem('ru_transactions')) || [];
let currentRekapPeriod = 'daily';
let chartInstance = null;
let isAppReady = false;

const formatRp = (num) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(num);
const todayISO = () => new Date().toISOString().split('T')[0];

// --- TEMA TERANG / GELAP ---
function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  try {
    localStorage.setItem('ru_theme', theme);
  } catch {}
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = isDark ? '☀️' : '🌙';
  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#020617' : '#f8fafc');
  if (isAppReady) renderChart();
}

function toggleTheme() {
  const current = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function saveData() {
  try {
    localStorage.setItem('ru_accounts', JSON.stringify(accounts));
    localStorage.setItem('ru_transactions', JSON.stringify(transactions));
  } catch {}
}

function switchPage(page) {
  ['dashboard', 'rekap', 'akun'].forEach(p => {
    const sec = document.getElementById(`page-${p}`);
    if (sec) sec.classList.toggle('hidden', p !== page);
    const btn = document.getElementById(`nav-${p}`);
    if (btn) {
      btn.classList.toggle('tab-active', p === page);
      btn.classList.toggle('text-slate-600', p !== page);
      btn.classList.toggle('dark:text-slate-400', p !== page);
    }
  });
  renderAll();
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function populateAccountSelect(selectId, selectedId = '') {
  const select = document.getElementById(selectId);
  if (!select) return;
  if (accounts.length === 0) {
    select.innerHTML = `<option value="">Buat akun dulu di menu Bank & E-Wallet</option>`;
    return;
  }
  select.innerHTML = accounts.map(a => `<option value="${a.id}">${a.name} (${a.type})</option>`).join('');
  if (selectedId && accounts.some(a => a.id === selectedId)) {
    select.value = selectedId;
  }
}

// --- TRANSAKSI (TAMBAH / EDIT / HAPUS) ---
function openTxModal(txId = null) {
  const form = document.getElementById('txForm');
  if (form) form.reset();
  document.getElementById('txEditId').value = '';

  if (txId) {
    const tx = transactions.find(t => t.id === txId);
    if (!tx) return;
    document.getElementById('txModalTitle').textContent = 'Edit Transaksi';
    document.getElementById('txEditId').value = tx.id;
    const radio = document.querySelector(`input[name="txType"][value="${tx.type}"]`);
    if (radio) radio.checked = true;
    document.getElementById('txAmount').value = tx.amount;
    document.getElementById('txTitle').value = tx.title;
    document.getElementById('txDate').value = tx.date;
    populateAccountSelect('txAccount', tx.accountId);
  } else {
    document.getElementById('txModalTitle').textContent = 'Catat Transaksi';
    const radio = document.querySelector('input[name="txType"][value="expense"]');
    if (radio) radio.checked = true;
    document.getElementById('txDate').value = todayISO();
    populateAccountSelect('txAccount');
  }
  document.getElementById('txModal').classList.remove('hidden');
}

function saveTransaction(e) {
  e.preventDefault();
  if (accounts.length === 0) {
    alert('Tambahkan minimal 1 akun Bank / E-Wallet terlebih dahulu.');
    return;
  }
  const editId = document.getElementById('txEditId').value;
  const type = document.querySelector('input[name="txType"]:checked').value;
  const amount = Number(document.getElementById('txAmount').value);
  const title = document.getElementById('txTitle').value.trim();
  const accountId = document.getElementById('txAccount').value;
  const date = document.getElementById('txDate').value;

  if (editId) {
    const idx = transactions.findIndex(t => t.id === editId);
    if (idx !== -1) transactions[idx] = { ...transactions[idx], type, amount, title, accountId, date };
  } else {
    transactions.unshift({ id: 'tx-' + Date.now(), type, amount, title, accountId, date });
  }
  transactions.sort((a, b) => b.date.localeCompare(a.date));
  saveData();
  closeModal('txModal');
  renderAll();
}

function deleteTransaction(id) {
  if (!confirm('Hapus transaksi ini?')) return;
  transactions = transactions.filter(t => t.id !== id);
  saveData();
  renderAll();
}

// --- TRANSFER ANTAR AKUN ---
function openTransferModal() {
  if (accounts.length < 2) {
    alert('Minimal perlu 2 akun Bank / E-Wallet untuk melakukan transfer.');
    return;
  }
  document.getElementById('transferForm').reset();
  document.getElementById('tfDate').value = todayISO();
  populateAccountSelect('tfFrom', accounts[0].id);
  populateAccountSelect('tfTo', accounts[1].id);
  document.getElementById('transferModal').classList.remove('hidden');
}

function saveTransfer(e) {
  e.preventDefault();
  const fromId = document.getElementById('tfFrom').value;
  const toId = document.getElementById('tfTo').value;
  const amount = Number(document.getElementById('tfAmount').value);
  const note = document.getElementById('tfNote').value.trim();
  const date = document.getElementById('tfDate').value;

  if (fromId === toId) {
    alert('Akun asal dan tujuan tidak boleh sama.');
    return;
  }
  const fromAcc = accounts.find(a => a.id === fromId);
  const toAcc = accounts.find(a => a.id === toId);
  const suffix = note ? ` (${note})` : '';
  const ts = Date.now();

  transactions.unshift(
    { id: `tx-${ts}-out`, type: 'expense', amount, title: `Transfer ke ${toAcc.name}${suffix}`, accountId: fromId, date, isTransfer: true },
    { id: `tx-${ts}-in`, type: 'income', amount, title: `Transfer dari ${fromAcc.name}${suffix}`, accountId: toId, date, isTransfer: true }
  );
  transactions.sort((a, b) => b.date.localeCompare(a.date));
  saveData();
  closeModal('transferModal');
  renderAll();
}

// --- AKUN BANK & E-WALLET ---
function openAccountModal(accId = null) {
  const form = document.getElementById('accountForm');
  if (form) form.reset();
  document.getElementById('accEditId').value = '';

  if (accId) {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return;
    document.getElementById('accountModalTitle').textContent = 'Edit Akun Bank / E-Wallet';
    document.getElementById('accEditId').value = acc.id;
    document.getElementById('accName').value = acc.name;
    document.getElementById('accType').value = acc.type;
    document.getElementById('accInitial').value = acc.initialBalance;
  } else {
    document.getElementById('accountModalTitle').textContent = 'Tambah Akun Bank / E-Wallet';
    document.getElementById('accInitial').value = 0;
  }
  document.getElementById('accountModal').classList.remove('hidden');
}

function saveAccount(e) {
  e.preventDefault();
  const editId = document.getElementById('accEditId').value;
  const name = document.getElementById('accName').value.trim();
  const type = document.getElementById('accType').value;
  const initialBalance = Number(document.getElementById('accInitial').value);

  if (editId) {
    const idx = accounts.findIndex(a => a.id === editId);
    if (idx !== -1) accounts[idx] = { ...accounts[idx], name, type, initialBalance };
  } else {
    accounts.push({ id: 'acc-' + Date.now(), name, type, initialBalance });
  }
  saveData();
  closeModal('accountModal');
  renderAll();
}

function deleteAccount(id) {
  const usedCount = transactions.filter(t => t.accountId === id).length;
  if (usedCount > 0) {
    alert(`Akun ini masih dipakai oleh ${usedCount} transaksi. Edit atau hapus transaksi terkait terlebih dahulu.`);
    return;
  }
  if (!confirm('Hapus akun ini?')) return;
  accounts = accounts.filter(a => a.id !== id);
  saveData();
  renderAll();
}

function getAccountBalance(acc) {
  return transactions.reduce((sum, t) => {
    if (t.accountId !== acc.id) return sum;
    return t.type === 'income' ? sum + t.amount : sum - t.amount;
  }, acc.initialBalance);
}

// --- BACKUP & RESTORE JSON ---
function exportData() {
  const payload = { app: 'ZiiWallet', exportedAt: new Date().toISOString(), accounts, transactions };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ziiwallet-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!Array.isArray(data.accounts) || !Array.isArray(data.transactions)) {
        throw new Error('Format file tidak sesuai');
      }
      if (!confirm('Import akan mengganti data saat ini. Lanjutkan?')) return;
      accounts = data.accounts;
      transactions = data.transactions;
      saveData();
      renderAll();
      alert('Data berhasil dipulihkan.');
    } catch {
      alert('Gagal membaca file backup JSON.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

// --- RENDER ---
function renderDashboardAccounts() {
  const grid = document.getElementById('dashboard-accounts-grid');
  if (!grid) return;
  if (accounts.length === 0) {
    grid.innerHTML = `<p class="text-sm text-slate-400 col-span-full py-4 text-center">Belum ada akun bank atau e-wallet.</p>`;
    return;
  }

  const positiveTotal = accounts.reduce((sum, a) => {
    const bal = getAccountBalance(a);
    return bal > 0 ? sum + bal : sum;
  }, 0);

  grid.innerHTML = accounts.map(a => {
    const bal = getAccountBalance(a);
    const share = positiveTotal > 0 && bal > 0 ? Math.min(100, Math.round((bal / positiveTotal) * 100)) : 0;
    const txCount = transactions.filter(t => t.accountId === a.id).length;
    const balColor = bal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100';

    return `
      <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-sm truncate">${a.name}</span>
          <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">${a.type}</span>
        </div>
        <p class="text-lg font-bold ${balColor}">${formatRp(bal)}</p>
        <div class="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div class="h-full bg-slate-900 dark:bg-slate-200 rounded-full transition-all" style="width: ${share}%"></div>
        </div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>${share}% porsi saldo</span>
          <span>${txCount} transaksi</span>
        </div>
      </div>`;
  }).join('');
}

function renderDashboard() {
  const totalBalance = accounts.reduce((sum, a) => sum + getAccountBalance(a), 0);
  document.getElementById('total-balance').textContent = formatRp(totalBalance);

  const curMonth = todayISO().slice(0, 7);
  const monthTx = transactions.filter(t => t.date.startsWith(curMonth) && !t.isTransfer);
  const income = monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = monthTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  document.getElementById('month-income').textContent = formatRp(income);
  document.getElementById('month-expense').textContent = formatRp(expense);

  renderDashboardAccounts();
  renderTxList('recent-tx-list', transactions.slice(0, 5));
  renderChart();
}

function renderChart() {
  if (typeof Chart === 'undefined') return;
  const canvas = document.getElementById('cashflowChart');
  if (!canvas) return;
  const isDark = document.documentElement.classList.contains('dark');
  const labels = [], incomeData = [], expenseData = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const key = d.toISOString().slice(0, 7);
    labels.push(d.toLocaleDateString('id-ID', { month: 'short' }));
    const mTx = transactions.filter(t => t.date.startsWith(key) && !t.isTransfer);
    incomeData.push(mTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0));
    expenseData.push(mTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
  }

  const ctx = canvas.getContext('2d');
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Masuk', data: incomeData, backgroundColor: '#10b981', borderRadius: 6 },
        { label: 'Keluar', data: expenseData, backgroundColor: '#f43f5e', borderRadius: 6 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { color: isDark ? '#cbd5e1' : '#334155' } } },
      scales: {
        y: {
          beginAtZero: true,
          grid: { color: isDark ? '#1e293b' : '#f1f5f9' },
          ticks: { color: isDark ? '#94a3b8' : '#64748b' }
        },
        x: {
          grid: { display: false },
          ticks: { color: isDark ? '#94a3b8' : '#64748b' }
        }
      }
    }
  });
}

function setRekapPeriod(period) {
  currentRekapPeriod = period;
  ['daily', 'monthly', 'yearly'].forEach(p => {
    const btn = document.getElementById(`period-${p}`);
    btn.classList.toggle('tab-active', p === period);
    btn.classList.toggle('text-slate-600', p !== period);
    btn.classList.toggle('dark:text-slate-300', p !== period);
  });
  document.getElementById('rekap-date').classList.toggle('hidden', period !== 'daily');
  document.getElementById('rekap-month').classList.toggle('hidden', period !== 'monthly');
  document.getElementById('rekap-year').classList.toggle('hidden', period !== 'yearly');
  renderRekap();
}

function renderRekap() {
  let filterKey = '';
  if (currentRekapPeriod === 'daily') filterKey = document.getElementById('rekap-date').value;
  if (currentRekapPeriod === 'monthly') filterKey = document.getElementById('rekap-month').value;
  if (currentRekapPeriod === 'yearly') filterKey = document.getElementById('rekap-year').value;

  const filtered = transactions.filter(t => t.date.startsWith(filterKey));
  const summaryTx = filtered.filter(t => !t.isTransfer);
  const income = summaryTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = summaryTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  document.getElementById('rekap-income').textContent = formatRp(income);
  document.getElementById('rekap-expense').textContent = formatRp(expense);
  document.getElementById('rekap-net').textContent = formatRp(income - expense);

  renderTxList('rekap-tx-list', filtered);
}

function renderTxList(containerId, list) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (list.length === 0) {
    el.innerHTML = `<p class="text-sm text-slate-400 py-4 text-center">Belum ada transaksi.</p>`;
    return;
  }
  el.innerHTML = list.map(t => {
    const acc = accounts.find(a => a.id === t.accountId);
    const sign = t.type === 'income' ? '+' : '-';
    const color = t.isTransfer
      ? 'text-slate-600 dark:text-slate-300'
      : (t.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
    return `
      <div class="py-3 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-medium truncate">${t.title}</p>
          <p class="text-xs text-slate-400 dark:text-slate-500">${t.date} · ${acc ? acc.name : 'Akun dihapus'}</p>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <span class="text-sm font-semibold ${color}">${sign}${formatRp(t.amount)}</span>
          <button type="button" onclick="openTxModal('${t.id}')" class="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">Edit</button>
          <button type="button" onclick="deleteTransaction('${t.id}')" class="text-xs font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400">Hapus</button>
        </div>
      </div>`;
  }).join('');
}

function renderAccounts() {
  const grid = document.getElementById('accounts-grid');
  if (!grid) return;
  if (accounts.length === 0) {
    grid.innerHTML = `<p class="text-sm text-slate-400 col-span-2 py-6 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">Belum ada akun. Klik "+ Tambah Akun".</p>`;
    return;
  }
  grid.innerHTML = accounts.map(a => `
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex justify-between items-start gap-3">
      <div>
        <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${a.type}</span>
        <h3 class="text-base font-semibold mt-2">${a.name}</h3>
        <p class="text-xl font-bold mt-1">${formatRp(getAccountBalance(a))}</p>
        <p class="text-xs text-slate-400 dark:text-slate-500 mt-1">Saldo awal: ${formatRp(a.initialBalance)}</p>
      </div>
      <div class="flex gap-2">
        <button type="button" onclick="openAccountModal('${a.id}')" class="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Edit</button>
        <button type="button" onclick="deleteAccount('${a.id}')" class="text-xs font-medium px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">Hapus</button>
      </div>
    </div>`).join('');
}

function renderAll() {
  renderDashboard();
  renderRekap();
  renderAccounts();
}

// Inisialisasi tanggal, tema, & render awal
document.getElementById('rekap-date').value = todayISO();
document.getElementById('rekap-month').value = todayISO().slice(0, 7);
document.getElementById('rekap-year').value = new Date().getFullYear();

let savedTheme = 'light';
try {
  savedTheme = localStorage.getItem('ru_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch {}
applyTheme(savedTheme);
isAppReady = true;
renderAll();
