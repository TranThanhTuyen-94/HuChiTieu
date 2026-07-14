// ============ CẤU HÌNH ============
// Dán URL Web App Apps Script của bạn vào đây (Deploy > New deployment > Web app)
const API_URL = 'https://script.google.com/macros/s/AKfycbydLoFv6wkQC2ZJpjY_4Zhemztd0hQq5Z7MCwQaAoHHOygB-nTsatXdq9-16P10GVJrfQ/exec';

let currentMonth = null;
let currentData = null;
let pendingCategory = null;
let chartInstance = null;

// ============ HELPERS ============
function fmt(n) {
  n = Math.round(Number(n) || 0);
  return n.toLocaleString('vi-VN') + 'đ';
}
function monthCodeFromInput(val) { // "2026-07" -> "202607"
  return val.replace('-', '');
}
function inputFromMonthCode(code) { // "202607" -> "2026-07"
  return code.substring(0, 4) + '-' + code.substring(4, 6);
}
function todayMonthCode() {
  const d = new Date();
  const m = d.getMonth() + 1;
  return '' + d.getFullYear() + (m < 10 ? '0' + m : m);
}
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
}
function openOverlay(id) { document.getElementById(id).classList.add('show'); }
function closeOverlay(id) { document.getElementById(id).classList.remove('show'); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ============ API CALLS ============
async function apiGet(action, params) {
  const url = new URL(API_URL);
  url.searchParams.set('action', action);
  Object.keys(params || {}).forEach(k => url.searchParams.set(k, params[k]));
  const res = await fetch(url.toString());
  return res.json();
}
async function apiPost(action, payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tránh CORS preflight
    body: JSON.stringify(Object.assign({ action }, payload))
  });
  return res.json();
}

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
  currentMonth = todayMonthCode();
  document.getElementById('monthInput').value = inputFromMonthCode(currentMonth);
  document.getElementById('monthInput').addEventListener('change', (e) => {
    currentMonth = monthCodeFromInput(e.target.value);
    loadMonth();
  });

  if (!API_URL || API_URL.indexOf('PASTE_YOUR') !== -1) {
    document.getElementById('catList').innerHTML =
      '<div class="empty-state">⚠️ Chưa cấu hình API.<br>Mở file <b>app.js</b>, thay dòng <code>API_URL</code> ở đầu file bằng URL Web App Apps Script của bạn (dạng https://script.google.com/macros/s/.../exec), sau đó tải lại trang.</div>';
    return;
  }

  loadMonth();
});

async function loadMonth() {
  document.getElementById('catList').innerHTML = '<div class="spinner">Đang tải...</div>';
  let data;
  try {
    data = await apiGet('getMonthData', { month: currentMonth });
  } catch (err) {
    document.getElementById('catList').innerHTML =
      '<div class="empty-state">⚠️ Không kết nối được API.<br>Kiểm tra lại: (1) URL trong app.js đã đúng chưa, (2) Apps Script đã Deploy dạng Web App với quyền "Anyone" chưa, (3) đường mạng có chặn không.<br><br>Chi tiết lỗi: ' + escapeHtml(String(err)) + '</div>';
    return;
  }
  if (data.error) {
    document.getElementById('catList').innerHTML = '<div class="empty-state">⚠️ Lỗi từ server: ' + escapeHtml(data.error) + '</div>';
    showToast('Lỗi: ' + data.error);
    return;
  }
  currentData = data;

  if (!data.exists) {
    document.getElementById('createMonthTitle').textContent = data.label + ' chưa có dữ liệu';
    document.getElementById('createMonthLuong').value = data.prevLuong || '';

    const hasPrevMonth = data.soSanh && data.soSanh.coThangTruoc;
    const copyBtn = document.getElementById('copyMonthBtn');
    const manualBtn = document.getElementById('manualMonthBtn');
    const hint = document.getElementById('createMonthHint');

    if (hasPrevMonth) {
      copyBtn.style.display = 'block';
      hint.textContent = 'Nhập lương tháng này, sau đó chọn cách khởi tạo dự kiến:';
      manualBtn.textContent = 'Nhập tay từ đầu';
    } else {
      copyBtn.style.display = 'none';
      hint.textContent = 'Đây là tháng đầu tiên bạn dùng Hũ Chi Tiêu 🍯 — nhập lương rồi bắt đầu nhé!';
      manualBtn.textContent = 'Bắt đầu';
    }

    openOverlay('createMonthOverlay');
    document.getElementById('catList').innerHTML = '<div class="empty-state">Tạo tháng để bắt đầu nhé 🍯</div>';
  }
  renderHeader();
  renderCategories();

  // Nếu khối biểu đồ đang mở, vẽ lại theo tháng mới
  const chartBox = document.getElementById('chartInline');
  if (chartBox.style.display !== 'none') {
    await renderChart();
    chartLoadedForMonth = currentMonth;
  }
}

function renderHeader() {
  const d = currentData;
  document.getElementById('chipLuong').textContent = fmt(d.luong);
  document.getElementById('chipChi').textContent = fmt(d.tongChi);
  document.getElementById('chipCon').textContent = fmt(d.hienCon);

  const cmp = d.soSanh;
  const compareEl = document.getElementById('compareRow');
  if (!cmp || !cmp.coThangTruoc) {
    compareEl.innerHTML = '<span>Chưa có tháng trước để so sánh</span>';
  } else {
    const chiUp = cmp.tongChiChenhLech > 0;
    const conUp = cmp.hienConChenhLech > 0;
    compareEl.innerHTML =
      `<span>Tổng chi: <span class="${chiUp ? 'arrow-up' : 'arrow-down'}">${chiUp ? '▲' : '▼'} ${fmt(Math.abs(cmp.tongChiChenhLech))}</span> so tháng trước</span>` +
      `<span>Còn lại: <span class="${conUp ? 'arrow-down' : 'arrow-up'}">${conUp ? '▲' : '▼'} ${fmt(Math.abs(cmp.hienConChenhLech))}</span> so tháng trước</span>`;
  }
}

function renderCategories() {
  const d = currentData;
  const list = document.getElementById('catList');
  if (!d.categories || d.categories.length === 0) {
    list.innerHTML = '<div class="empty-state">Chưa có khoản chi tiêu nào. Bấm "+ Thêm khoản chi tiêu" bên trên.</div>';
    return;
  }
  list.innerHTML = d.categories.map(c => {
    const over = c.conLai < 0;
    return `
    <div class="cat-card" style="--cat-color:${c.color}" data-name="${escapeAttr(c.name)}">
      <div class="cat-head" onclick="toggleCard(this)">
        <div class="left">
          <div class="name">${escapeHtml(c.name)}</div>
          <div class="sub">Dự kiến ${fmt(c.duKien)} · Đã chi ${fmt(c.daChi)}</div>
        </div>
        <div class="right">
          <div class="conlai-mini" style="color:${over ? 'var(--red)' : 'var(--green)'}">${fmt(c.conLai)}</div>
          <div class="chevron">▼</div>
        </div>
      </div>
      <div class="cat-body">
        <div class="stat-row duKien"><span class="stat-label">Dự kiến</span><span class="stat-value">${fmt(c.duKien)}</span></div>
        <div class="stat-row daChi"><span class="stat-label">Đã chi</span><span class="stat-label"></span><span class="stat-value">${fmt(c.daChi)}</span></div>
        <div class="stat-row conLai"><span class="stat-label">Còn lại</span><span class="stat-value" style="color:${over ? 'var(--red)' : 'var(--green)'}">${fmt(c.conLai)}</span></div>
        <div class="cat-actions">
          <button class="btn-plus" onclick="event.stopPropagation(); openAllocate('${escapeAttr(c.name)}')">+ Thêm dự kiến</button>
          <button class="btn-minus" onclick="event.stopPropagation(); openSpend('${escapeAttr(c.name)}')">− Đã chi</button>
        </div>
        ${!c.coDinh ? `<button class="btn-delete" onclick="event.stopPropagation(); deleteCategory('${escapeAttr(c.name)}')">Xoá khoản này</button>` : ''}
      </div>
    </div>`;
  }).join('');
}
function escapeAttr(s) { return String(s).replace(/'/g, "\\'"); }

function toggleCard(headEl) {
  headEl.parentElement.classList.toggle('open');
}

// ============ TẠO THÁNG MỚI ============
async function submitCreateMonth(mode) {
  const luong = document.getElementById('createMonthLuong').value || 0;
  await apiPost('createMonth', { month: currentMonth, mode });
  const data = await apiPost('setLuong', { month: currentMonth, luong });
  currentData = data;
  closeOverlay('createMonthOverlay');
  renderHeader();
  renderCategories();
  showToast('Đã tạo ' + data.label);
}

// ============ SỬA LƯƠNG ============
function openEditLuong() {
  document.getElementById('luongInput').value = currentData.luong || '';
  openOverlay('luongOverlay');
}
function submitLuong() {
  const val = document.getElementById('luongInput').value || 0;
  apiPost('setLuong', { month: currentMonth, luong: val }).then(data => {
    currentData = data; renderHeader(); renderCategories(); closeOverlay('luongOverlay');
    showToast('Server xác nhận lương = ' + fmt(data.luong));
  });
}

// ============ THÊM KHOẢN MỚI ============
let newCatSource = 'LuongChinh';
function openAddCategory() {
  document.getElementById('newCatName').value = '';
  document.getElementById('newCatAmount').value = '0';
  setNewCatSource('LuongChinh');
  openOverlay('addCatOverlay');
}
function setNewCatSource(src) {
  newCatSource = src;
  document.getElementById('srcLuongBtn2').classList.toggle('active', src === 'LuongChinh');
  document.getElementById('srcNgoaiBtn2').classList.toggle('active', src === 'TienNgoai');
}
function submitAddCategory() {
  const name = document.getElementById('newCatName').value.trim();
  const amount = document.getElementById('newCatAmount').value || 0;
  if (!name) { showToast('Nhập tên khoản'); return; }
  apiPost('addCategory', { month: currentMonth, name, initialAmount: amount, source: newCatSource }).then(data => {
    currentData = data; renderHeader(); renderCategories(); closeOverlay('addCatOverlay'); showToast('Đã thêm khoản mới');
  });
}
function deleteCategory(name) {
  if (!confirm('Xoá khoản "' + name + '"?')) return;
  apiPost('deleteCategory', { month: currentMonth, category: name }).then(data => {
    currentData = data; renderHeader(); renderCategories(); showToast('Đã xoá');
  });
}

// ============ THÊM DỰ KIẾN (phân bổ) ============
let allocateSource = 'LuongChinh';
function openAllocate(name) {
  pendingCategory = name;
  document.getElementById('allocateTitle').textContent = 'Thêm dự kiến: ' + name;
  document.getElementById('allocateAmount').value = '';
  setAllocateSource('LuongChinh');
  openOverlay('allocateOverlay');
}
function setAllocateSource(src) {
  allocateSource = src;
  document.getElementById('srcLuongBtn').classList.toggle('active', src === 'LuongChinh');
  document.getElementById('srcNgoaiBtn').classList.toggle('active', src === 'TienNgoai');
}
function submitAllocate() {
  const amount = document.getElementById('allocateAmount').value;
  if (!amount || Number(amount) <= 0) { showToast('Nhập số tiền hợp lệ'); return; }
  apiPost('allocate', { month: currentMonth, category: pendingCategory, amount, source: allocateSource }).then(data => {
    currentData = data; renderHeader(); renderCategories(); closeOverlay('allocateOverlay'); showToast('Đã thêm dự kiến');
  });
}

// ============ GHI NHẬN ĐÃ CHI ============
function openSpend(name) {
  pendingCategory = name;
  document.getElementById('spendTitle').textContent = 'Đã chi: ' + name;
  document.getElementById('spendAmount').value = '';
  document.getElementById('spendNote').value = '';
  openOverlay('spendOverlay');
}
function submitSpend() {
  const amount = document.getElementById('spendAmount').value;
  const note = document.getElementById('spendNote').value;
  if (!amount || Number(amount) <= 0) { showToast('Nhập số tiền hợp lệ'); return; }
  apiPost('spend', { month: currentMonth, category: pendingCategory, amount, note }).then(data => {
    currentData = data; renderHeader(); renderCategories(); closeOverlay('spendOverlay'); showToast('Đã ghi nhận chi tiêu');
  });
}

// ============ BIỂU ĐỒ 3 THÁNG (ẩn/hiện tại chỗ) ============
let chartLoadedForMonth = null;

async function toggleChart() {
  const box = document.getElementById('chartInline');
  const btn = document.getElementById('chartToggleBtn');
  const isHidden = box.style.display === 'none';

  if (isHidden) {
    box.style.display = 'block';
    btn.textContent = '📉 Ẩn biểu đồ';
    // Chỉ load lại dữ liệu nếu chưa từng vẽ cho tháng hiện tại
    if (chartLoadedForMonth !== currentMonth) {
      await renderChart();
      chartLoadedForMonth = currentMonth;
    }
  } else {
    box.style.display = 'none';
    btn.textContent = '📈 Xem biểu đồ chi tiêu 3 tháng gần nhất';
  }
}

async function renderChart() {
  const data = await apiGet('getChart3Months', { month: currentMonth });
  const labels = data.map(d => d.label);
  const tongChi = data.map(d => d.tongChi);
  const hienCon = data.map(d => d.hienCon);

  const ctx = document.getElementById('chartCanvas').getContext('2d');
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Tổng chi', data: tongChi, borderColor: '#EF4444', backgroundColor: '#EF4444', tension: 0.3, fill: false },
        { label: 'Hiện còn', data: hienCon, borderColor: '#10B981', backgroundColor: '#10B981', tension: 0.3, fill: false }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { y: { ticks: { callback: v => (v / 1000000).toFixed(1) + 'tr' } } }
    }
  });
}