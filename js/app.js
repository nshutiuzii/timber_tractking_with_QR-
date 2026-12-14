const API_URL = "api/api.php";
const today = () => new Date().toISOString().slice(0, 10);
const uid = (prefix) => prefix + "-" + Date.now().toString().slice(-7) + "-" + Math.floor(Math.random() * 90 + 10);

let currentUser = null;
let db = {
  forests: [],
  timber: [],
  warehouses: [],
  transports: [],
  customers: [],
  sales: [],
  users: [],
  settings: { company: "TimberTrack", currency: "RWF" }
};
let currentPage = "dashboard", charts = [];
let qrObserver = null, qrRenderToken = 0, qrFilterTimer = null;

async function apiCall(action, payload = null, queryParams = "") {
  const options = {
    method: payload ? "POST" : "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" }
  };
  if (payload) options.body = JSON.stringify(payload);
  const res = await fetch(`${API_URL}?action=${encodeURIComponent(action)}${queryParams}`, options);
  const data = await res.json();
  if (res.status === 401 && action !== "login" && action !== "check_auth") {
    showLoginScreen();
    throw new Error("Session expired. Please sign in again.");
  }
  if (!res.ok || data.status === "error") {
    throw new Error(data.message || "Server request failed");
  }
  return data;
}

// ==========================================
// AUTHENTICATION HANDLERS
// ==========================================
function showLoginScreen() {
  currentUser = null;
  document.getElementById("appShell").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
}

function showAppShell(user) {
  currentUser = user;
  const initials = (user.fullName || user.username || "AD").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  document.getElementById("sideAvatar").textContent = initials;
  document.getElementById("topAvatar").textContent = initials;
  document.getElementById("sideUserName").textContent = user.fullName || user.username;
  document.getElementById("topUserName").textContent = user.fullName || user.username;
  document.getElementById("sideUserRole").textContent = user.role || "System Admin";
  document.getElementById("topUserRole").textContent = user.role || "Admin account";

  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;
  const btn = document.getElementById("loginBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Signing in...`;
  try {
    const res = await apiCall("login", { username, password });
    showAppShell(res.user);
    await syncDB();
    setPage("dashboard");
    showToast(`Welcome back, ${res.user.fullName}!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-right-to-bracket"></i> Sign In`;
  }
}

async function handleLogout() {
  try {
    await apiCall("logout");
  } catch (e) {}
  showLoginScreen();
  showToast("Signed out successfully.", "info");
}

async function syncDB() {
  try {
    const data = await apiCall("get_all");
    db = {
      forests: data.forests || [],
      timber: data.timber || [],
      warehouses: data.warehouses || [],
      transports: data.transports || [],
      customers: data.customers || [],
      sales: data.sales || [],
      users: data.users || [],
      settings: data.settings || { company: "TimberTrack", currency: "RWF" }
    };
  } catch (err) {
    showToast("Database sync error: " + err.message, "error");
  }
}

function money(v) {
  const curr = db.settings?.currency || "RWF";
  return new Intl.NumberFormat("en-RW", {
    style: "currency",
    currency: curr,
    maximumFractionDigits: curr === "USD" ? 2 : 0
  }).format(v || 0);
}

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function statusClass(s) { return "status-" + String(s || "").toLowerCase().replace(/\s+/g, "-"); }
function badge(s) { return `<span class="status ${statusClass(s)}">${esc(s)}</span>`; }

function showToast(message, type = "success") {
  const el = document.createElement("div");
  el.className = "toast " + (type === "error" ? "error" : type === "info" ? "info" : "");
  el.innerHTML = `<i class="fa-solid ${type === "error" ? "fa-circle-exclamation" : type === "info" ? "fa-circle-info" : "fa-circle-check"}"></i>${esc(message)}`;
  document.getElementById("toastStack").append(el);
  setTimeout(() => el.remove(), 3200);
}

function pageHead(title, desc, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow">TIMBER OPERATIONS</div><h1>${title}</h1><p>${desc}</p></div><div class="actions">${actions}</div></div>`;
}

function setPage(page) {
  if (page !== "qr") {
    stopQrRendering();
    window.clearTimeout(qrFilterTimer);
    qrFilterTimer = null;
  }
  currentPage = page;
  document.querySelectorAll(".nav-link").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  const label = document.querySelector(`[data-page="${page}"] span`)?.textContent || "Dashboard";
  document.getElementById("crumb").textContent = label;
  document.getElementById("content").innerHTML = renderPage(page);
  document.getElementById("sidebar").classList.remove("open");
  if (page === "dashboard") renderCharts();
  if (page === "qr") renderQrCards();
  if (page === "reports") renderReportCharts();
}

function renderPage(p) {
  const map = {
    dashboard: dashboardPage,
    forests: forestsPage,
    timber: timberPage,
    qr: qrPage,
    transport: transportPage,
    warehouses: warehousesPage,
    tracking: trackingPage,
    customers: customersPage,
    sales: salesPage,
    reports: reportsPage,
    settings: settingsPage
  };
  return (map[p] || dashboardPage)();
}

function stat(label, value, icon, foot = "Current records") {
  return `<div class="stat-card"><div class="stat-top"><span class="stat-label">${label}</span><span class="stat-icon"><i class="fa-solid ${icon}"></i></span></div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></div>`;
}

function dashboardPage() {
  let total = db.timber.length,
    stock = db.timber.filter(t => t.status === "In Stock").length,
    transit = db.timber.filter(t => t.status === "In Transit").length,
    sold = db.timber.filter(t => t.status === "Sold").length,
    vol = db.timber.filter(t => t.status === "In Stock").reduce((a, t) => a + (+t.volume || 0), 0);
  return `${pageHead("Dashboard", "Here is what's happening across your timber operations.", `<button class="btn" onclick="exportCSV('timber')"><i class="fa-solid fa-download"></i> Export data</button><button class="btn btn-primary" onclick="openTimberForm()"><i class="fa-solid fa-plus"></i> Register timber</button>`)}
<div class="stats-grid">${stat("Total timber registered", total, "fa-tree", `${db.forests.length} registered forests`)}${stat("Timber in stock", stock, "fa-warehouse", `${vol.toFixed(2)} m³ available volume`)}${stat("Currently in transit", transit, "fa-truck", "Across active shipments")}${stat("Total timber sold", sold, "fa-circle-check", "Completed sales")}</div>
<div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>Timber movement overview</h3><p>Registered timber by operational status</p></div><span class="pill">All time</span></div><div class="chart-wrap"><canvas id="movementChart"></canvas></div></section><section class="panel"><div class="panel-head"><div><h3>Timber by species</h3><p>Current inventory distribution</p></div></div><div class="chart-wrap small"><canvas id="speciesChart"></canvas></div></section></div>
<section class="panel table-panel"><div class="panel-head"><div><h3>Recently registered timber</h3><p>Latest records added to the registry</p></div><button class="panel-link" onclick="setPage('timber')">View all timber <i class="fa-solid fa-arrow-right"></i></button></div>${timberTable(db.timber.slice(-5).reverse(), false)}</section>`;
}

function timberTable(rows, actions = true) {
  if (!rows.length) return `<div class="empty-state"><i class="fa-solid fa-box-open"></i>No timber records found.</div>`;
  return `<div class="table-wrap"><table><thead><tr><th>Timber ID</th><th>Species / type</th><th>Forest</th><th>Dimensions (m)</th><th>Volume</th><th>Warehouse</th><th>Status</th>${actions ? "<th>Actions</th>" : ""}</tr></thead><tbody>${rows.map(t => `<tr><td><span class="id-text">${esc(t.id)}</span></td><td><strong>${esc(t.species)}</strong><br><span class="muted">${esc(t.category)}</span></td><td>${esc(t.forest)}</td><td>L ${dimensionValue(t.length)} · W ${dimensionValue(t.width)}<br>H ${dimensionValue(t.height)} · D ${dimensionValue(t.diameter)}</td><td>${(+t.volume || 0).toFixed(3)} m³</td><td>${esc(t.warehouse || "—")}</td><td>${badge(t.status)}</td>${actions ? `<td><div class="row-actions"><button class="mini-action" title="View" onclick="viewTimber('${t.id}')"><i class="fa-regular fa-eye"></i></button><button class="mini-action" title="QR" onclick="showSingleQR('${t.id}')"><i class="fa-solid fa-qrcode"></i></button></div></td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}

function dimensionValue(value) {
  const dimension = Number(value);
  return Number.isFinite(dimension) && dimension > 0 ? dimension.toFixed(3) : "—";
}

function forestsPage() {
  return `${pageHead("Forest management", "Manage forest origins, locations and harvesting areas.", `<button class="btn btn-primary" onclick="openForestForm()"><i class="fa-solid fa-plus"></i> Add forest</button>`)}<div class="stats-grid">${stat("Registered forests", db.forests.length, "fa-mountain-sun")}${stat("Timber items", db.timber.length, "fa-tree")}${stat("Active forests", db.forests.filter(f => f.status === "Active").length, "fa-leaf")}${stat("Total forest area", db.forests.reduce((a, f) => a + (+f.area || 0), 0).toLocaleString() + " ha", "fa-expand")}</div><section class="panel table-panel"><div class="panel-head"><div><h3>Registered forests</h3><p>Forest information and harvesting origins</p></div><div class="search-box"><i class="fa-solid fa-magnifying-glass"></i><input placeholder="Search forests..." oninput="filterTable(this,'forestTable')"></div></div><div id="forestTable">${forestTable()}</div></section>`;
}

function forestTable() {
  return `<div class="table-wrap"><table><thead><tr><th>Forest ID</th><th>Forest name</th><th>Location</th><th>Area</th><th>Main species</th><th>Manager</th><th>Status</th><th>Actions</th></tr></thead><tbody>${db.forests.map(f => `<tr><td class="id-text">${f.id}</td><td><strong>${esc(f.name)}</strong></td><td>${esc(f.location)}</td><td>${f.area} ha</td><td>${esc(f.species)}</td><td>${esc(f.manager)}</td><td>${badge(f.status)}</td><td><button class="mini-action" onclick="editForest('${f.id}')"><i class="fa-solid fa-pen"></i></button></td></tr>`).join("") || `<tr><td colspan="8" class="empty-state">No forests registered.</td></tr>`}</tbody></table></div>`;
}

function timberPage() {
  return `${pageHead("Timber registry", "Register, search and manage every individual timber item.", `<button class="btn" onclick="exportCSV('timber')"><i class="fa-solid fa-file-csv"></i> Export CSV</button><button class="btn btn-primary" onclick="openTimberForm()"><i class="fa-solid fa-plus"></i> Register timber</button>`)}<section class="panel table-panel"><div class="panel-head"><div><h3>All timber records</h3><p>${db.timber.length} unique timber items in the registry</p></div><div class="table-tools"><div class="search-box"><i class="fa-solid fa-magnifying-glass"></i><input placeholder="Search ID, species..." oninput="filterTimber(this.value)"></div><select class="field" style="width:135px" onchange="filterTimberStatus(this.value)"><option value="">All statuses</option>${["Harvested", "In Transit", "In Stock", "Sold", "Damaged"].map(s => `<option>${s}</option>`).join("")}</select></div></div><div id="timberTable">${timberTable(db.timber)}</div></section>`;
}

function qrPage() {
  return `${pageHead("QR code management", "Generate, preview and print unique timber identification labels.", `<button class="btn btn-primary" onclick="printAllQR()"><i class="fa-solid fa-print"></i> Print all labels</button>`)}<div class="panel" style="margin-bottom:16px"><div class="toolbar"><div><h3 style="margin:0;font:700 13px Manrope">QR label centre</h3><p class="muted small-text">Each QR code links directly to the live MySQL record.</p></div><div class="actions"><button class="btn btn-soft" onclick="printSelectedQR()"><i class="fa-solid fa-print"></i> Print selected</button></div></div><div class="toolbar"><div class="search-box"><i class="fa-solid fa-magnifying-glass"></i><input placeholder="Find timber ID..." oninput="filterQr(this.value)"></div><span class="pill">${db.timber.length} QR labels available</span></div></div><div class="qr-grid" id="qrGrid"></div>`;
}

function transportPage() {
  return `${pageHead("Transportation", "Monitor timber shipments from forest to warehouse.", `<button class="btn btn-primary" onclick="openTransportForm()"><i class="fa-solid fa-plus"></i> New shipment</button>`)}<div class="stats-grid">${stat("Total shipments", db.transports.length, "fa-truck")}${stat("In transit", db.transports.filter(x => x.status === "In Transit").length, "fa-route")}${stat("Arrived", db.transports.filter(x => x.status === "Arrived").length, "fa-check-circle")}${stat("Timber in transit", db.timber.filter(t => t.status === "In Transit").length, "fa-box")}</div><section class="panel table-panel"><div class="panel-head"><div><h3>Shipment register</h3><p>Dispatch and arrival records</p></div></div>${transportTable()}</section>`;
}

function transportTable() {
  return `<div class="table-wrap"><table><thead><tr><th>Reference</th><th>Driver</th><th>Vehicle</th><th>Origin</th><th>Destination</th><th>Timber items</th><th>Departure</th><th>Status</th><th>Action</th></tr></thead><tbody>${db.transports.map(t => `<tr><td class="id-text">${t.id}</td><td>${esc(t.driver)}</td><td>${esc(t.vehicle)}</td><td>${esc(t.origin)}</td><td>${esc(t.destination)}</td><td>${t.timberIds.length}</td><td>${fmtDate(t.departure)}</td><td>${badge(t.status)}</td><td><button class="mini-action" onclick="arriveShipment('${t.id}')"><i class="fa-solid fa-check"></i></button></td></tr>`).join("") || `<tr><td colspan="9" class="empty-state">No shipments created.</td></tr>`}</tbody></table></div>`;
}

function warehousesPage() {
  return `${pageHead("Warehouse management", "Manage storage locations and timber reception.", `<button class="btn btn-primary" onclick="openWarehouseForm()"><i class="fa-solid fa-plus"></i> Add warehouse</button>`)}<div class="content-grid">${db.warehouses.map(w => { let count = db.timber.filter(t => t.warehouse === w.name && t.status === "In Stock").length, percent = Math.min(100, Math.round(count / (w.capacity || 1) * 100)); return `<div class="warehouse-card"><div class="warehouse-icon"><i class="fa-solid fa-warehouse"></i></div><h3 style="font:700 14px Manrope;margin:0 0 5px">${esc(w.name)}</h3><p class="muted small-text">${esc(w.location)}</p><div class="progress"><span style="width:${percent}%"></span></div><div style="display:flex;justify-content:space-between" class="small-text"><span>${count} timber items stored</span><strong>${percent}% capacity</strong></div><p class="muted small-text">Manager: ${esc(w.manager)} · Capacity: ${w.capacity}</p></div>`; }).join("") || `<div class="empty-state">No warehouses added.</div>`}</div>`;
}

function trackingPage() {
  return `${pageHead("Timber tracking", "Search by timber ID or scan its QR label to view its journey.")}<div class="content-grid"><section class="panel"><div class="panel-head"><div><h3>Find a timber item</h3><p>Enter a timber ID to retrieve its traceability record.</p></div></div><div class="form-group"><label>Timber identification number</label><input id="trackingSearch" placeholder="e.g. TIM-2026-00001"></div><div class="actions" style="margin-top:12px"><button class="btn btn-primary" onclick="trackTimber(document.getElementById('trackingSearch').value)"><i class="fa-solid fa-magnifying-glass"></i> Track timber</button><button class="btn" onclick="openScanner()"><i class="fa-solid fa-qrcode"></i> Scan QR code</button></div><div id="scannerArea" class="hidden" style="margin-top:16px"><div id="qr-reader"></div><button class="btn" style="margin-top:8px" onclick="stopScanner()">Close scanner</button></div></section><section class="panel"><div class="panel-head"><div><h3>Tracking guidance</h3><p>Follow each timber item through its lifecycle.</p></div></div><div class="timeline"><div class="timeline-item"><strong>Forest harvesting</strong><p>Timber is identified and registered at its origin.</p></div><div class="timeline-item"><strong>Transportation</strong><p>Shipment, driver and vehicle details are recorded.</p></div><div class="timeline-item"><strong>Warehouse reception</strong><p>Items are checked in and added to available stock.</p></div><div class="timeline-item"><strong>Sale and delivery</strong><p>Sold timber is marked and its record is retained.</p></div></div></section></div><div id="trackingResult" style="margin-top:16px"></div>`;
}

function customersPage() {
  return `${pageHead("Customers", "Manage buyers and customer contact information.", `<button class="btn btn-primary" onclick="openCustomerForm()"><i class="fa-solid fa-plus"></i> Add customer</button>`)}<section class="panel table-panel"><div class="panel-head"><div><h3>Customer directory</h3><p>${db.customers.length} registered customers</p></div></div><div class="table-wrap"><table><thead><tr><th>Customer ID</th><th>Name</th><th>Phone</th><th>Email</th><th>Address</th></tr></thead><tbody>${db.customers.map(c => `<tr><td class="id-text">${c.id}</td><td><strong>${esc(c.name)}</strong></td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.address)}</td></tr>`).join("") || `<tr><td colspan="5" class="empty-state">No customers registered.</td></tr>`}</tbody></table></div></section>`;
}

function salesPage() {
  return `${pageHead("Sales management", "Create timber sales and review completed transactions.", `<button class="btn btn-primary" onclick="openSaleForm()"><i class="fa-solid fa-plus"></i> New sale</button>`)}<div class="stats-grid">${stat("Total sales", db.sales.length, "fa-receipt")}${stat("Sales value", money(db.sales.reduce((a, s) => a + (+s.total || 0), 0)), "fa-money-bill-wave")}${stat("Paid invoices", db.sales.filter(s => s.payment === "Paid").length, "fa-circle-check")}${stat("Outstanding", money(db.sales.filter(s => s.payment !== "Paid").reduce((a, s) => a + (+s.total || 0), 0)), "fa-clock")}</div><section class="panel table-panel"><div class="panel-head"><div><h3>Sales register</h3><p>Customer transactions and payment status</p></div></div><div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Timber items</th><th>Date</th><th>Total</th><th>Payment</th><th>Action</th></tr></thead><tbody>${db.sales.map(s => `<tr><td class="id-text">${s.id}</td><td><strong>${esc(s.customer)}</strong></td><td>${s.timberIds.length}</td><td>${fmtDate(s.date)}</td><td>${money(s.total)}</td><td>${badge(s.payment)}</td><td><button class="mini-action" onclick="printInvoice('${s.id}')"><i class="fa-solid fa-print"></i></button></td></tr>`).join("") || `<tr><td colspan="7" class="empty-state">No sales recorded.</td></tr>`}</tbody></table></div></section>`;
}

function reportsPage() {
  return `${pageHead("Reports & analytics", "Review inventory performance and export operational records.", `<button class="btn" onclick="exportCSV('timber')"><i class="fa-solid fa-file-csv"></i> Export timber CSV</button>`)}<div class="report-cards"><div class="report-card"><i class="fa-solid fa-tree"></i><strong>Timber inventory</strong><p>Export timber register with dimensions, volume, origin and status.</p><button class="btn btn-soft" onclick="exportCSV('timber')">Download CSV</button></div><div class="report-card"><i class="fa-solid fa-truck"></i><strong>Transportation report</strong><p>Review shipment references, vehicles, routes and shipment status.</p><button class="btn btn-soft" onclick="exportCSV('transport')">Download CSV</button></div><div class="report-card"><i class="fa-solid fa-file-invoice-dollar"></i><strong>Sales report</strong><p>Review invoices, customers, sales totals and payment status.</p><button class="btn btn-soft" onclick="exportCSV('sales')">Download CSV</button></div></div><div class="dashboard-grid" style="margin-top:16px"><section class="panel"><div class="panel-head"><h3>Stock by species</h3></div><div class="chart-wrap"><canvas id="reportSpecies"></canvas></div></section><section class="panel"><div class="panel-head"><h3>Inventory status</h3></div><div class="chart-wrap"><canvas id="reportStatus"></canvas></div></section></div>`;
}

function settingsPage() {
  return `${pageHead("Settings", "Configure your company information, user accounts and MySQL database.")}
  <section class="panel" style="margin-bottom:16px">
    <div class="panel-head"><div><h3>Company information</h3><p>These details appear in your QR labels and printed documents.</p></div></div>
    <div class="settings-row"><div><strong>Company name</strong><p>Business or organization name</p></div><input id="companyName" value="${esc(db.settings.company)}"></div>
    <div class="settings-row"><div><strong>Currency</strong><p>Currency used in sales records</p></div><select id="currency"><option ${db.settings.currency === "RWF" ? "selected" : ""}>RWF</option><option ${db.settings.currency === "USD" ? "selected" : ""}>USD</option><option ${db.settings.currency === "KES" ? "selected" : ""}>KES</option></select></div>
    <div class="settings-row"><div><strong>Database backend</strong><p>Connected to MySQL (if0_43552829_timberproject)</p></div><span class="pill">MySQL active</span></div>
    <div class="actions" style="margin-top:18px"><button class="btn btn-primary" onclick="saveSettings()">Save settings</button><button class="btn btn-danger" onclick="resetDemo()">Reset demo data</button></div>
  </section>

  <section class="panel" style="margin-bottom:16px">
    <div class="panel-head"><div><h3>Security & Password</h3><p>Update your login password</p></div></div>
    <div class="form-grid">
      <div class="form-group"><label>Current password</label><input type="password" id="currPass" placeholder="••••••••"></div>
      <div class="form-group"><label>New password (min 6 chars)</label><input type="password" id="newPass" placeholder="••••••••"></div>
    </div>
    <div class="actions" style="margin-top:14px"><button class="btn btn-primary" onclick="changePassword()">Update password</button></div>
  </section>

  <section class="panel table-panel">
    <div class="panel-head"><div><h3>System Users</h3><p>Authorized accounts with access to TimberTrack</p></div><button class="btn btn-soft" onclick="openUserForm()"><i class="fa-solid fa-user-plus"></i> Add user</button></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Created</th></tr></thead>
        <tbody>${(db.users || []).map(u => `<tr><td class="id-text">${esc(u.username)}</td><td><strong>${esc(u.fullName)}</strong></td><td>${badge(u.role)}</td><td>${fmtDate((u.createdAt || "").slice(0, 10))}</td></tr>`).join("")}</tbody>
      </table>
    </div>
  </section>`;
}

function renderCharts() {
  charts.forEach(c => c.destroy());
  charts = [];
  const m = document.getElementById("movementChart"), s = document.getElementById("speciesChart");
  if (!m || !s || !window.Chart) return;
  const statuses = ["Harvested", "In Transit", "In Stock", "Sold", "Damaged"];
  charts.push(new Chart(m, { type: "bar", data: { labels: statuses, datasets: [{ label: "Timber items", data: statuses.map(x => db.timber.filter(t => t.status === x).length), backgroundColor: ["#a6c9b2", "#e6bf78", "#38865f", "#7f9fc5", "#d88b86"], borderRadius: 6, maxBarThickness: 42 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: "#edf2ef" } }, x: { grid: { display: false } } } } }));
  let names = [...new Set(db.timber.map(t => t.species))];
  charts.push(new Chart(s, { type: "doughnut", data: { labels: names, datasets: [{ data: names.map(n => db.timber.filter(t => t.species === n).length), backgroundColor: ["#23784f", "#83b99a", "#d5b36d", "#7595b6", "#d48b7f"], borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: "68%", plugins: { legend: { position: "bottom", labels: { boxWidth: 9, font: { size: 10 } } } } } }));
}

function renderReportCharts() {
  charts.forEach(c => c.destroy());
  charts = [];
  if (!window.Chart) return;
  let names = [...new Set(db.timber.map(t => t.species))], statuses = ["Harvested", "In Transit", "In Stock", "Sold", "Damaged"];
  for (const [id, labels, values, type] of [["reportSpecies", names, names.map(n => db.timber.filter(t => t.species === n).length), "bar"], ["reportStatus", statuses, statuses.map(n => db.timber.filter(t => t.status === n).length), "doughnut"]]) {
    let el = document.getElementById(id);
    if (el) charts.push(new Chart(el, { type, data: { labels, datasets: [{ data: values, backgroundColor: ["#23784f", "#83b99a", "#d5b36d", "#7595b6", "#d48b7f"], borderRadius: 5, borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } } }));
  }
}

function filterTable(input, id) {
  let q = input.value.toLowerCase();
  document.querySelectorAll(`#${id} tbody tr`).forEach(r => r.style.display = r.textContent.toLowerCase().includes(q) ? "" : "none");
}
function filterTimber(q, status = "") {
  let rows = db.timber.filter(t => (!status || t.status === status) && [t.id, t.species, t.category, t.forest, t.warehouse, t.status].join(" ").toLowerCase().includes(q.toLowerCase()));
  document.getElementById("timberTable").innerHTML = timberTable(rows);
}
function filterTimberStatus(s) {
  const q = document.querySelector('.table-tools input')?.value || "";
  filterTimber(q, s);
}

function exportCSV(kind) {
  let rows = kind === "transport" ? db.transports : kind === "sales" ? db.sales : db.timber;
  if (!rows.length) { showToast("No records to export.", "info"); return; }
  let headers = [...new Set(rows.flatMap(o => Object.keys(o)))].filter(k => k !== "history");
  let csv = [headers.join(","), ...rows.map(o => headers.map(k => '"' + String(Array.isArray(o[k]) ? o[k].join("; ") : o[k] ?? "").replace(/"/g, '""') + '"').join(","))].join("\n");
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `timbertrack-${kind}-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("CSV export downloaded.");
}

function showModal(title, subtitle, body, footer) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSubtitle").textContent = subtitle;
  document.getElementById("modalBody").innerHTML = `<div class="modal-body">${body}</div>${footer ? `<div class="modal-footer">${footer}</div>` : ""}`;
  document.getElementById("modalBackdrop").classList.add("show");
}
function closeModal() { document.getElementById("modalBackdrop").classList.remove("show"); }
function field(label, name, type = "text", value = "", required = true, extra = "") {
  return `<div class="form-group"><label>${label}${required ? " *" : ""}</label><input class="field" name="${name}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} ${extra}></div>`;
}
function suggestedField(label, name, options) {
  const listId = `timber-${name}-suggestions`;
  const suggestions = [...new Set(options.filter(Boolean))];
  return `<div class="form-group"><label>${label} *</label><input class="field" name="${name}" list="${listId}" required autocomplete="off"><datalist id="${listId}">${suggestions.map(option => `<option value="${esc(option)}"></option>`).join("")}</datalist></div>`;
}
function selectField(label, name, options, required = true) {
  return `<div class="form-group"><label>${label}${required ? " *" : ""}</label><select class="field" name="${name}" ${required ? "required" : ""}>${options.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select></div>`;
}
function formData() {
  const f = document.querySelector("#modalBody form");
  if (!f || !f.reportValidity()) return null;
  return Object.fromEntries(new FormData(f).entries());
}

// Users & Password
function openUserForm() {
  showModal("Add system user", "Create a new login account.", `<form id="userForm" class="form-grid">${field("Username", "username")}${field("Full Name", "fullName")}${selectField("Role", "role", ["System Admin", "Forest Manager", "Warehouse Manager", "Sales Officer"])}${field("Password (min 6 chars)", "password", "password", "", true, 'minlength="6"')}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveUser()">Create user</button>`);
}
async function saveUser() {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("add_user", d);
    await syncDB();
    closeModal();
    setPage("settings");
    showToast("User account created.");
  } catch (e) { showToast(e.message, "error"); }
}
async function changePassword() {
  const currentPassword = document.getElementById("currPass").value;
  const newPassword = document.getElementById("newPass").value;
  if (!currentPassword || !newPassword) { showToast("Enter both current and new password.", "error"); return; }
  try {
    await apiCall("change_password", { currentPassword, newPassword });
    document.getElementById("currPass").value = "";
    document.getElementById("newPass").value = "";
    showToast("Password updated successfully.");
  } catch (e) { showToast(e.message, "error"); }
}

// Forests
function openForestForm() {
  showModal("Register a forest", "Add a forest or harvesting area.", `<form id="forestForm" class="form-grid">${field("Forest name", "name")}${field("Location", "location")}${field("Area (hectares)", "area", "number")}${field("Main tree species", "species")}${field("Responsible manager", "manager")}${selectField("Status", "status", ["Active", "Inactive"])}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveForest()">Save forest</button>`);
}
async function saveForest() {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("add_forest", { id: uid("FOR"), ...d, area: +d.area });
    await syncDB();
    closeModal();
    setPage("forests");
    showToast("Forest registered successfully.");
  } catch (e) { showToast(e.message, "error"); }
}
function editForest(id) {
  let f = db.forests.find(x => x.id === id);
  if (!f) return;
  showModal("Edit forest", "Update forest information.", `<form id="forestForm" class="form-grid">${field("Forest name", "name", "text", f.name)}${field("Location", "location", "text", f.location)}${field("Area (hectares)", "area", "number", f.area)}${field("Main tree species", "species", "text", f.species)}${field("Responsible manager", "manager", "text", f.manager)}${selectField("Status", "status", ["Active", "Inactive"])}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="updateForest('${id}')">Save changes</button>`);
}
async function updateForest(id) {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("update_forest", { id, ...d, area: +d.area });
    await syncDB();
    closeModal();
    setPage("forests");
    showToast("Forest updated.");
  } catch (e) { showToast(e.message, "error"); }
}

// Timber
function openTimberForm() {
  if (!db.forests.length) { showToast("Add a forest first.", "info"); return; }
  let forestOptions = db.forests.map(f => f.name);
  const speciesOptions = ["Eucalyptus", "Pine", "Cypress", "Grevillea", "Other", ...db.timber.map(t => t.species)];
  const categoryOptions = ["Round log", "Processed plank", "Board", "Pole", "Other", ...db.timber.map(t => t.category)];
  showModal("Register timber", "Register one timber item. Type a new species or category, or choose a suggestion.", `<form id="timberForm" class="form-grid">${selectField("Forest of origin", "forest", forestOptions)}${suggestedField("Timber species", "species", speciesOptions)}${suggestedField("Timber category", "category", categoryOptions)}${field("Length (metres)", "length", "number", "", true, 'step="0.01" min="0.01"')}${field("Width (metres)", "width", "number", "", false, 'step="0.01" min="0"')}${field("Height (metres)", "height", "number", "", false, 'step="0.01" min="0"')}${field("Diameter (metres)", "diameter", "number", "", false, 'step="0.01" min="0"')}${field("Harvesting date", "harvestDate", "date", today())}${field("Quantity (individual items)", "quantity", "number", "1", true, 'min="1" max="500"')}${field("Notes", "notes", "text", "", false)}</form><p class="form-note">For round logs, volume is calculated using the diameter. For processed timber, length × width × height is used.</p>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveTimber()">Register & generate QR</button>`);
}
function calcVolume(d) {
  let l = +d.length || 0;
  if (d.category === "Round log" || (+d.diameter > 0)) {
    let r = (+d.diameter || +d.width || 0) / 2;
    return Math.PI * r * r * l;
  }
  return l * (+d.width || 0) * (+d.height || 0);
}
async function saveTimber() {
  let d = formData();
  if (!d) return;
  d.species = d.species.trim();
  d.category = d.category.trim();
  if (!d.species || !d.category) { showToast("Enter both a timber species and category.", "error"); return; }
  let qty = Math.max(1, Math.min(500, +d.quantity || 1)), items = [], created = [];
  for (let i = 0; i < qty; i++) {
    let id = "TIM-" + new Date().getFullYear() + "-" + String(Date.now() + i).slice(-8);
    items.push({
      id, forest: d.forest, species: d.species, category: d.category,
      length: +d.length, width: +d.width || 0, height: +d.height || 0, diameter: +d.diameter || 0,
      volume: calcVolume(d), harvestDate: d.harvestDate, status: "Harvested", warehouse: "", notes: d.notes,
      history: [{ title: "Harvested & registered", place: d.forest, date: d.harvestDate, note: "Timber record created. QR identification generated." }]
    });
    created.push(id);
  }
  try {
    await apiCall("add_timber", { items });
    await syncDB();
    closeModal();
    setPage("timber");
    showToast(`${qty} timber item(s) registered. QR labels are ready.`);
    if (confirm(`Successfully registered ${qty} timber item(s). Print ${qty} QR label(s) now?`)) printQrIds(created);
  } catch (e) { showToast(e.message, "error"); }
}

function viewTimber(id) {
  let t = db.timber.find(x => x.id === id);
  if (!t) return;
  let body = `<div class="detail-grid"><div class="detail-box"><small>Timber ID</small><strong>${esc(t.id)}</strong></div><div class="detail-box"><small>Species</small><strong>${esc(t.species)}</strong></div><div class="detail-box"><small>Category</small><strong>${esc(t.category)}</strong></div><div class="detail-box"><small>Status</small><strong>${esc(t.status)}</strong></div><div class="detail-box"><small>Forest</small><strong>${esc(t.forest)}</strong></div><div class="detail-box"><small>Length</small><strong>${dimensionValue(t.length)} m</strong></div><div class="detail-box"><small>Width</small><strong>${dimensionValue(t.width)} m</strong></div><div class="detail-box"><small>Height</small><strong>${dimensionValue(t.height)} m</strong></div><div class="detail-box"><small>Diameter</small><strong>${dimensionValue(t.diameter)} m</strong></div><div class="detail-box"><small>Volume</small><strong>${(+t.volume).toFixed(3)} m³</strong></div><div class="detail-box"><small>Warehouse</small><strong>${esc(t.warehouse || "—")}</strong></div></div><h4 style="font:700 12px Manrope;margin:22px 0 10px">Movement history</h4><div class="timeline">${(t.history || []).map(h => `<div class="timeline-item"><strong>${esc(h.title)}</strong><p>${esc(h.note)}</p><small>${fmtDate(h.date)} · ${esc(h.place)}</small></div>`).join("")}</div>`;
  showModal("Timber details", t.id, body, `<button class="btn" onclick="closeModal()">Close</button><button class="btn btn-primary" onclick="closeModal();showSingleQR('${id}')"><i class="fa-solid fa-qrcode"></i> View QR</button>`);
}

// QR Management
function showSingleQR(id) {
  const t = db.timber.find(x => x.id === id);
  if (!t) return;
  showModal("Timber QR label", id, `<div style="text-align:center;padding:15px"><div id="singleQr" style="display:inline-block"></div><h3 style="font:800 15px Manrope">${id}</h3><p class="muted small-text">${esc(t.species)} · ${esc(t.forest)}</p></div>`, `<button class="btn" onclick="closeModal()">Close</button><button class="btn btn-primary" onclick="printQrIds(['${id}'])"><i class="fa-solid fa-print"></i> Print label</button>`);
  makeQR(document.getElementById("singleQr"), id);
}
function makeQR(target, id) {
  target.innerHTML = "";
  if (window.QRCode) new QRCode(target, { text: location.href.split("#")[0] + "#timber=" + encodeURIComponent(id), width: 112, height: 112, colorDark: "#142820", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });
  else target.textContent = id;
}
function stopQrRendering() {
  if (qrObserver) {
    qrObserver.disconnect();
    qrObserver = null;
  }
  qrRenderToken++;
}
function renderQrCards(list = db.timber) {
  let root = document.getElementById("qrGrid");
  if (!root) return;
  stopQrRendering();
  const token = qrRenderToken;
  root.innerHTML = list.map(t => `<div class="qr-card"><label style="display:flex;justify-content:flex-end"><input type="checkbox" class="qr-check" value="${t.id}" style="width:auto"></label><div class="qr-image" data-qr-id="${esc(t.id)}"><span class="qr-placeholder">Preview loads when visible</span></div><strong>${t.id}</strong><small>${esc(t.species)} · ${esc(t.status)}</small></div>`).join("") || `<div class="empty-state">No QR labels available.</div>`;

  const pending = [];
  let nextPending = 0, scheduled = false;
  const flush = deadline => {
    scheduled = false;
    if (token !== qrRenderToken) return;
    let generated = 0;
    while (nextPending < pending.length && generated < 3 && (!deadline || deadline.didTimeout || deadline.timeRemaining() > 3)) {
      const target = pending[nextPending++];
      if (root.contains(target)) makeQR(target, target.dataset.qrId);
      generated++;
    }
    if (nextPending < pending.length) schedule();
    else {
      pending.length = 0;
      nextPending = 0;
    }
  };
  const schedule = () => {
    if (scheduled || token !== qrRenderToken) return;
    scheduled = true;
    if (window.requestIdleCallback) window.requestIdleCallback(flush, { timeout: 100 });
    else window.setTimeout(() => flush(null), 0);
  };
  const enqueue = target => {
    pending.push(target);
    schedule();
  };

  const targets = root.querySelectorAll(".qr-image");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (token !== qrRenderToken) return;
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        enqueue(entry.target);
      });
    }, { rootMargin: "160px" });
    qrObserver = observer;
    targets.forEach(target => observer.observe(target));
  } else {
    targets.forEach(enqueue);
  }
}
function filterQr(q) {
  window.clearTimeout(qrFilterTimer);
  qrFilterTimer = window.setTimeout(() => {
    const query = q.trim().toLowerCase();
    renderQrCards(db.timber.filter(t => t.id.toLowerCase().includes(query) || t.species.toLowerCase().includes(query)));
  }, 120);
}
function printAllQR() { printQrIds(db.timber.map(t => t.id)); }
function printSelectedQR() {
  let ids = [...document.querySelectorAll(".qr-check:checked")].map(x => x.value);
  if (!ids.length) { showToast("Select at least one QR label.", "info"); return; }
  printQrIds(ids);
}
function printQrIds(ids) {
  let records = ids.map(id => db.timber.find(t => t.id === id)).filter(Boolean);
  let root = document.getElementById("printRoot");
  root.innerHTML = "";
  const qrJobs = [];
  for (let i = 0; i < records.length; i += 10) {
    let page = document.createElement("div");
    page.className = "qr-print-page";
    records.slice(i, i + 10).forEach(t => {
      let label = document.createElement("div");
      label.className = "qr-print-label";
      let data = location.href.split("#")[0] + "#timber=" + encodeURIComponent(t.id);
      label.innerHTML = `<div class="company">${esc(db.settings.company || "TIMBERTRACK")}</div><div class="qr-slot"></div><div class="timber-id">${esc(t.id)}</div><div class="meta">${esc(t.species)} · ${esc(t.category)}</div><div class="meta">${esc(t.forest)}</div>`;
      page.append(label);
      let slot = label.querySelector(".qr-slot");
      if (window.QRCode) qrJobs.push({ slot, data });
    });
    root.append(page);
  }
  let nextJob = 0;
  const renderBatch = deadline => {
    let generated = 0;
    while (nextJob < qrJobs.length && generated < 3 && (!deadline || deadline.didTimeout || deadline.timeRemaining() > 3)) {
      const { slot, data } = qrJobs[nextJob++];
      new QRCode(slot, { text: data, width: 116, height: 116, correctLevel: QRCode.CorrectLevel.H });
      generated++;
    }
    if (nextJob < qrJobs.length) {
      if (window.requestIdleCallback) window.requestIdleCallback(renderBatch, { timeout: 100 });
      else window.setTimeout(() => renderBatch(null), 0);
    } else {
      setTimeout(() => window.print(), 450);
    }
  };
  if (qrJobs.length) {
    if (window.requestIdleCallback) window.requestIdleCallback(renderBatch, { timeout: 100 });
    else window.setTimeout(() => renderBatch(null), 0);
  } else {
    setTimeout(() => window.print(), 450);
  }
}

// Transport
function openTransportForm() {
  let available = db.timber.filter(t => t.status === "Harvested" || t.status === "In Stock");
  if (!available.length) { showToast("No available timber to dispatch.", "info"); return; }
  showModal("Create shipment", "Assign timber items to a transport operation.", `<form id="transportForm" class="form-grid">${field("Driver name", "driver")}${field("Vehicle registration", "vehicle")}${field("Origin", "origin")}${field("Destination", "destination")}${field("Departure date", "departure", "date", today())}<div class="form-group full"><label>Select timber items *</label><div style="max-height:130px;overflow:auto;border:1px solid var(--line);padding:10px;border-radius:7px">${available.map(t => `<label style="display:flex;gap:8px;padding:6px;font-size:10px"><input type="checkbox" name="timberIds" value="${t.id}" style="width:auto">${t.id} · ${t.species} (${t.status})</label>`).join("")}</div></div></form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveTransport()">Dispatch shipment</button>`);
}
async function saveTransport() {
  let d = formData();
  if (!d) return;
  let ids = [...document.querySelectorAll('#transportForm input[name="timberIds"]:checked')].map(x => x.value);
  if (!ids.length) { showToast("Select timber to dispatch.", "error"); return; }
  try {
    await apiCall("add_transport", { id: uid("TRN"), driver: d.driver, vehicle: d.vehicle, origin: d.origin, destination: d.destination, departure: d.departure, timberIds: ids });
    await syncDB();
    closeModal();
    setPage("transport");
    showToast("Shipment dispatched and timber status updated.");
  } catch (e) { showToast(e.message, "error"); }
}
function arriveShipment(id) {
  let s = db.transports.find(x => x.id === id);
  if (!s || s.status === "Arrived") { showToast("Shipment is already marked as arrived.", "info"); return; }
  let options = db.warehouses.map(w => w.name);
  if (!options.length) { showToast("Add a warehouse first.", "error"); return; }
  showModal("Receive shipment", "Confirm the destination warehouse.", `<form id="arrivalForm" class="form-grid">${selectField("Receiving warehouse", "warehouse", options)}${field("Arrival date", "arrival", "date", today())}</form><p class="form-note">${s.timberIds.length} timber item(s) will be marked as received.</p>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="confirmArrival('${id}')">Confirm arrival</button>`);
}
async function confirmArrival(id) {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("arrive_transport", { id, warehouse: d.warehouse, arrival: d.arrival });
    await syncDB();
    closeModal();
    setPage("transport");
    showToast("Shipment received. Stock updated.");
  } catch (e) { showToast(e.message, "error"); }
}

// Warehouses
function openWarehouseForm() {
  showModal("Add warehouse", "Create a storage location.", `<form id="warehouseForm" class="form-grid">${field("Warehouse name", "name")}${field("Location", "location")}${field("Storage capacity (items)", "capacity", "number")}${field("Warehouse manager", "manager")}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveWarehouse()">Save warehouse</button>`);
}
async function saveWarehouse() {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("add_warehouse", { id: uid("WH"), ...d, capacity: +d.capacity });
    await syncDB();
    closeModal();
    setPage("warehouses");
    showToast("Warehouse added.");
  } catch (e) { showToast(e.message, "error"); }
}

// Tracking & QR Scanner
async function trackTimber(id) {
  let cleanId = String(id || "").trim();
  let root = document.getElementById("trackingResult");
  if (!cleanId) return;

  let t = db.timber.find(x => x.id.toLowerCase() === cleanId.toLowerCase());
  if (!t) {
    try {
      const res = await apiCall("public_track", null, `&id=${encodeURIComponent(cleanId)}`);
      t = res.timber;
    } catch (e) {}
  }

  if (!t) { root.innerHTML = `<div class="panel"><div class="empty-state"><i class="fa-solid fa-magnifying-glass"></i>No timber record found for <strong>${esc(cleanId)}</strong>.</div></div>`; return; }
  let originForest = db.forests.find(f => f.name === t.forest);
  let forestArea = originForest && Number.isFinite(Number(originForest.area)) ? `${Number(originForest.area).toLocaleString()} ha` : "—";
  root.innerHTML = `<section class="panel"><div class="panel-head"><div><h3>Tracking record · ${t.id}</h3><p>Full lifecycle and current timber details</p></div>${badge(t.status)}</div><div class="detail-grid"><div class="detail-box"><small>Species</small><strong>${esc(t.species)}</strong></div><div class="detail-box"><small>Forest of origin</small><strong>${esc(t.forest)}</strong></div><div class="detail-box"><small>Forest area</small><strong>${esc(forestArea)}</strong></div><div class="detail-box"><small>Current location</small><strong>${esc(t.warehouse || (t.status === "In Transit" ? "In transit" : "—"))}</strong></div><div class="detail-box"><small>Length</small><strong>${dimensionValue(t.length)} m</strong></div><div class="detail-box"><small>Width</small><strong>${dimensionValue(t.width)} m</strong></div><div class="detail-box"><small>Height</small><strong>${dimensionValue(t.height)} m</strong></div><div class="detail-box"><small>Volume</small><strong>${(+t.volume).toFixed(3)} m³</strong></div><div class="detail-box"><small>Harvest date</small><strong>${fmtDate(t.harvestDate)}</strong></div><div class="detail-box"><small>Category</small><strong>${esc(t.category)}</strong></div></div><h4 style="font:700 12px Manrope;margin:22px 0 10px">Journey timeline</h4><div class="timeline">${(t.history || []).map(h => `<div class="timeline-item"><strong>${esc(h.title)}</strong><p>${esc(h.note)}</p><small>${fmtDate(h.date)} · ${esc(h.place)}</small></div>`).join("")}</div></section>`;
}
let scanner = null;
async function openScanner() {
  let area = document.getElementById("scannerArea");
  area.classList.remove("hidden");
  if (!window.Html5Qrcode) { showToast("Camera scanner library is not loaded. Use the QR ID search instead.", "info"); return; }
  try {
    if (!scanner) scanner = new Html5Qrcode("qr-reader");
    await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, decoded => {
      let id = decoded.includes("#timber=") ? decodeURIComponent(decoded.split("#timber=")[1]) : decoded;
      document.getElementById("trackingSearch").value = id;
      stopScanner();
      trackTimber(id);
    }, () => {});
  } catch (e) { showToast("Camera unavailable. Allow camera access or use timber ID search.", "error"); }
}
function stopScanner() {
  if (scanner && scanner.isScanning) scanner.stop().catch(() => {});
  document.getElementById("scannerArea")?.classList.add("hidden");
}

// Customers
function openCustomerForm() {
  showModal("Add customer", "Register a timber buyer.", `<form id="customerForm" class="form-grid">${field("Customer name", "name")}${field("Phone number", "phone")}${field("Email address", "email", "email", "", false)}${field("Address", "address")}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveCustomer()">Save customer</button>`);
}
async function saveCustomer() {
  let d = formData();
  if (!d) return;
  try {
    await apiCall("add_customer", { id: uid("CUS"), ...d });
    await syncDB();
    closeModal();
    setPage("customers");
    showToast("Customer registered.");
  } catch (e) { showToast(e.message, "error"); }
}

// Sales
function openSaleForm() {
  let available = db.timber.filter(t => t.status === "In Stock"), customers = db.customers;
  if (!available.length || !customers.length) { showToast("You need available stock and at least one customer.", "info"); return; }
  showModal("Create sales invoice", "Select customer and timber items to sell.", `<form id="saleForm" class="form-grid">${selectField("Customer", "customer", customers.map(c => c.name))}${field("Sale date", "date", "date", today())}${field(`Unit price per timber (${db.settings.currency})`, "price", "number", "", true, 'min="1"')}<div class="form-group full"><label>Select timber items *</label><div style="max-height:140px;overflow:auto;border:1px solid var(--line);padding:10px;border-radius:7px">${available.map(t => `<label style="display:flex;gap:8px;padding:6px;font-size:10px"><input type="checkbox" name="timberIds" value="${t.id}" style="width:auto">${t.id} · ${t.species} · ${t.volume.toFixed(3)} m³</label>`).join("")}</div></div>${selectField("Payment status", "payment", ["Paid", "Pending", "Partially Paid"])}</form>`, `<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" onclick="saveSale()">Complete sale</button>`);
}
async function saveSale() {
  let d = formData();
  if (!d) return;
  let ids = [...document.querySelectorAll('#saleForm input[name="timberIds"]:checked')].map(x => x.value);
  if (!ids.length) { showToast("Select at least one timber item.", "error"); return; }
  let items = ids.map(id => db.timber.find(t => t.id === id));
  if (items.some(t => !t || t.status !== "In Stock")) { showToast("One or more timber items are no longer available.", "error"); return; }
  let saleId = uid("SAL");
  try {
    await apiCall("add_sale", { id: saleId, customer: d.customer, timberIds: ids, date: d.date, total: ids.length * (+d.price), payment: d.payment });
    await syncDB();
    closeModal();
    setPage("sales");
    showToast("Sale completed. Stock has been updated.");
    if (confirm("Sale saved. Print invoice now?")) printInvoice(saleId);
  } catch (e) { showToast(e.message, "error"); }
}

function printInvoice(id) {
  let s = db.sales.find(x => x.id === id);
  if (!s) return;
  let customer = db.customers.find(c => c.name === s.customer);
  let items = s.timberIds.map(id => db.timber.find(t => t.id === id)).filter(Boolean);
  let warehouseName = items.map(item => {
    let receipt = [...(item.history || [])].reverse().find(event => event.title === "Received into stock" && event.place);
    return (receipt?.place || item.warehouse || "").trim();
  }).find(Boolean) || "Warehouse not recorded";
  let pricePerItem = items.length ? (+s.total || 0) / items.length : 0;
  let totalLabel = s.payment === "Paid" ? "TOTAL PAID" : "INVOICE TOTAL";
  let root = document.getElementById("printRoot");
  root.innerHTML = `<article class="sales-invoice">
    <header class="invoice-header">
      <div class="invoice-brand"><span class="invoice-brand-icon"><i class="fa-solid fa-warehouse"></i></span><div><h1>${esc(warehouseName)}</h1><p>Timber sales &amp; supply</p></div></div>
      <div class="invoice-title"><span>INVOICE</span><strong>SALES</strong></div>
    </header>
    <section class="invoice-details">
      <div class="invoice-customer"><span class="invoice-label">BILLED TO</span><h2>${esc(s.customer)}</h2><p>${esc(customer?.phone || "")}</p><p>${esc(customer?.email || "")}</p><p>${esc(customer?.address || "")}</p></div>
      <div class="invoice-meta"><div><span class="invoice-label">INVOICE NUMBER</span><strong>${esc(s.id)}</strong></div><div><span class="invoice-label">DATE ISSUED</span><strong>${esc(fmtDate(s.date))}</strong></div><div><span class="invoice-label">GENERATED BY</span><strong>${esc(currentUser?.username || "Unknown user")}</strong></div></div>
    </section>
    <table class="invoice-table"><thead><tr><th>Timber ID</th><th>Species / type</th><th>Length (m)</th><th>Width (m)</th><th>Height (m)</th><th class="invoice-number">Volume (m³)</th><th class="invoice-number">Price per item</th></tr></thead><tbody>${items.map(t => `<tr><td><strong>${esc(t.id)}</strong></td><td>${esc(t.species)}</td><td>${dimensionValue(t.length)}</td><td>${dimensionValue(t.width)}</td><td>${dimensionValue(t.height)}</td><td class="invoice-number">${(+t.volume || 0).toFixed(3)}</td><td class="invoice-number">${money(pricePerItem)}</td></tr>`).join("")}</tbody><tfoot><tr><td colspan="6">${totalLabel}</td><td class="invoice-number">${money(s.total)}</td></tr></tfoot></table>
    <section class="invoice-summary"><div class="invoice-payment"><span class="invoice-label">PAYMENT STATUS</span><strong>${esc(s.payment)}</strong></div></section>
    <footer class="invoice-footer"><strong>Thank you for your business</strong><span>${esc(warehouseName)} · ${esc(currentUser?.username || "Unknown user")} generated this invoice</span></footer>
  </article>`;
  window.print();
  setTimeout(() => { root.innerHTML = ""; }, 1000);
}

// Settings
async function saveSettings() {
  const company = document.getElementById("companyName").value.trim() || "TimberTrack";
  const currency = document.getElementById("currency").value;
  try {
    await apiCall("save_settings", { company, currency });
    await syncDB();
    showToast("Settings saved.");
  } catch (e) { showToast(e.message, "error"); }
}

async function resetDemo() {
  if (!confirm("This will replace all MySQL database records with the original sample data. Continue?")) return;
  try {
    await apiCall("reset_demo", {});
    await syncDB();
    setPage("dashboard");
    showToast("Demo data has been reset in MySQL.");
  } catch (e) { showToast(e.message, "error"); }
}

// Boot
async function init() {
  document.getElementById("todayDate").textContent = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  document.getElementById("year").textContent = new Date().getFullYear();
  document.querySelectorAll(".nav-link").forEach(b => b.addEventListener("click", () => setPage(b.dataset.page)));
  document.getElementById("mobileMenu").onclick = () => document.getElementById("sidebar").classList.add("open");
  document.getElementById("sidebarClose").onclick = () => document.getElementById("sidebar").classList.remove("open");
  document.getElementById("modalClose").onclick = closeModal;
  document.getElementById("modalBackdrop").addEventListener("click", e => { if (e.target.id === "modalBackdrop") closeModal(); });
  document.getElementById("notificationBtn").onclick = () => showToast("You are all caught up.", "info");

  try {
    const auth = await apiCall("check_auth");
    if (auth.authenticated && auth.user) {
      showAppShell(auth.user);
      await syncDB();
      setPage("dashboard");

      const hash = location.hash;
      if (hash.startsWith("#timber=")) {
        setPage("tracking");
        let id = decodeURIComponent(hash.slice(8));
        setTimeout(() => {
          document.getElementById("trackingSearch").value = id;
          trackTimber(id);
        }, 50);
      }
    } else {
      showLoginScreen();
    }
  } catch (err) {
    showLoginScreen();
  }
}

document.addEventListener("DOMContentLoaded", init);
