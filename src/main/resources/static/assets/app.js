const state = {
  token: localStorage.getItem('th_token') || '',
  user: JSON.parse(localStorage.getItem('th_user') || 'null'),
  events: [],
};

const $ = (id) => document.getElementById(id);

function showAlert(msg, isError = false) {
  const box = $('alertBox');
  box.textContent = msg;
  box.className = `alert ${isError ? 'alert-err' : 'alert-ok'}`;
  clearTimeout(showAlert._t);
  showAlert._t = setTimeout(() => box.classList.add('hidden'), 5000);
}

/* ---------- API (same origin, so it works on localhost, LAN IP and ngrok) ---------- */
async function api(path, { method = 'GET', body, token = state.token } = {}) {
  const headers = { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
  if (!res.ok) {
    if (res.status === 401 && token === state.token && state.token && !path.startsWith('/api/auth/')) {
      logout('Session expired or token rejected - please log in again.');
    }
    const err = new Error((data && data.message) || ('HTTP ' + res.status));
    err.status = res.status;
    throw err;
  }
  return data;
}

function setSession(auth) {
  state.token = auth.token;
  state.user = { username: auth.username, fullName: auth.fullName, role: auth.role };
  localStorage.setItem('th_token', state.token);
  localStorage.setItem('th_user', JSON.stringify(state.user));
  renderShell();
}

function logout(msg) {
  state.token = '';
  state.user = null;
  localStorage.removeItem('th_token');
  localStorage.removeItem('th_user');
  renderShell();
  if (msg) showAlert(msg, true);
}

function renderShell() {
  const loggedIn = Boolean(state.token && state.user);
  $('authSection').classList.toggle('hidden', loggedIn);
  $('appSection').classList.toggle('hidden', !loggedIn);
  $('userBadge').classList.toggle('hidden', !loggedIn);

  if (!loggedIn) return;

  $('userLabel').textContent = `${state.user.fullName} (${state.user.role})`;
  const isStaff = state.user.role === 'ADMIN' || state.user.role === 'ORGANIZER';
  const isAdmin = state.user.role === 'ADMIN';
  $('newEventBtn').classList.toggle('hidden', !isStaff);
  $('adminNavBtn').classList.toggle('hidden', !isAdmin);

  loadEvents();
  loadReservations();
  if (isAdmin) loadAdmin();
  renderJwtInspector();
}

/* ---------- Events ---------- */
async function loadEvents(keyword = '') {
  try {
    const q = keyword ? `?keyword=${encodeURIComponent(keyword)}` : '';
    state.events = await api('/api/events' + q);
    renderEvents();
  } catch (e) {
    showAlert(e.message, true);
  }
}

function renderEvents() {
  const grid = $('eventsGrid');
  if (!state.events.length) {
    grid.innerHTML = '<div class="card muted">No events found.</div>';
    return;
  }
  const role = state.user.role;
  grid.innerHTML = state.events.map((ev) => {
    const pct = Math.round((ev.availableSeats / ev.totalSeats) * 100);
    const meterCls = ev.availableSeats === 0 ? 'empty' : pct < 25 ? 'low' : '';
    const canEdit = role === 'ADMIN' || (role === 'ORGANIZER' && ev.organizerUsername === state.user.username);
    return `
      <div class="card stack">
        <div>
          <strong>${escapeHtml(ev.name)}</strong>
          <div class="muted">${escapeHtml(ev.venue)} &bull; ${new Date(ev.eventDate).toLocaleString()}</div>
          <div class="muted">${escapeHtml(ev.description || '')}</div>
        </div>
        <div>
          <div class="muted">Seats: <strong>${ev.availableSeats}</strong> / ${ev.totalSeats} &bull; LKR ${ev.ticketPrice}</div>
          <div class="meter"><div class="meter-fill ${meterCls}" style="width:${pct}%"></div></div>
        </div>
        ${role === 'CUSTOMER' ? `
          <form class="book-form row-end" data-id="${ev.id}">
            <input type="number" name="seats" min="1" max="10" value="1" style="width:72px" required />
            <button class="btn btn-primary btn-sm" type="submit">Book</button>
          </form>` : ''}
        <div class="row-end">
          ${canEdit ? `<button class="btn btn-secondary btn-sm edit-event-btn" data-id="${ev.id}" type="button">Edit</button>` : ''}
          ${role === 'ADMIN' ? `<button class="btn btn-danger btn-sm del-event-btn" data-id="${ev.id}" type="button">Delete</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

/* ---------- Reservations ---------- */
async function loadReservations() {
  try {
    const path = state.user.role === 'CUSTOMER' ? '/api/reservations/my' : '/api/reservations';
    const list = await api(path);
    const box = $('reservationsList');
    if (!list.length) {
      box.innerHTML = '<div class="card muted">No reservations yet.</div>';
      return;
    }
    box.innerHTML = list.map((r) => {
      const confirmed = r.status === 'CONFIRMED';
      const canModify = confirmed && (state.user.role === 'ADMIN' || r.customerUsername === state.user.username);
      return `
        <div class="card stack">
          <div>
            <strong>${escapeHtml(r.eventName)}</strong>
            <span class="badge ${confirmed ? 'badge-confirmed' : 'badge-cancelled'}">${r.status}</span>
            <div class="muted">Code: <strong>${r.reservationCode}</strong> &bull; User: ${escapeHtml(r.customerUsername)}</div>
            <div class="muted">Seats: <strong>${r.seats}</strong> &bull; Total: LKR ${r.totalAmount}</div>
          </div>
          ${canModify ? `
            <div class="row-end">
              <form class="update-res-form row-end" data-id="${r.id}">
                <input type="number" name="seats" min="1" max="10" value="${r.seats}" style="width:68px" required />
                <button class="btn btn-secondary btn-sm" type="submit">Update Seats</button>
              </form>
              <button class="btn btn-danger btn-sm cancel-res-btn" data-id="${r.id}" type="button">Cancel</button>
            </div>` : ''}
        </div>
      `;
    }).join('');
  } catch (e) {
    showAlert(e.message, true);
  }
}

/* ---------- Admin ---------- */
async function loadAdmin() {
  try {
    const [stats, users] = await Promise.all([api('/api/admin/stats'), api('/api/admin/users')]);
    $('statsGrid').innerHTML = `
      <div class="stat-card"><div class="muted">Users</div><div class="val">${stats.totalUsers}</div></div>
      <div class="stat-card"><div class="muted">Events</div><div class="val">${stats.totalEvents}</div></div>
      <div class="stat-card"><div class="muted">Confirmed</div><div class="val">${stats.confirmedReservations}</div></div>
      <div class="stat-card"><div class="muted">Tickets Sold</div><div class="val">${stats.totalTicketsSold}</div></div>
      <div class="stat-card"><div class="muted">Revenue (LKR)</div><div class="val">${stats.totalRevenue}</div></div>
    `;
    $('usersList').innerHTML = `
      <table>
        <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Actions</th></tr></thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td>${escapeHtml(u.username)}</td>
              <td>${escapeHtml(u.fullName)}</td>
              <td>${u.role}</td>
              <td>
                <button class="btn btn-secondary btn-sm edit-user-btn" data-user='${escapeAttr(JSON.stringify(u))}' type="button">Edit</button>
                <button class="btn btn-danger btn-sm del-user-btn" data-id="${u.id}" type="button">Delete</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (e) {
    showAlert(e.message, true);
  }
}

/* ---------- JWT Inspector ---------- */
function decodeJwt(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) return { header: 'Invalid JWT format', payload: '' };
  const dec = (s) => JSON.stringify(JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/'))), null, 2);
  try {
    return { header: dec(parts[0]), payload: dec(parts[1]) };
  } catch {
    return { header: 'Cannot decode Base64', payload: '' };
  }
}

function renderJwtInspector() {
  $('jwtInput').value = state.token;
  const d = decodeJwt(state.token);
  $('jwtHeader').textContent = d.header;
  $('jwtPayload').textContent = d.payload;
}

/* ---------- Helpers ---------- */
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

/* ---------- Event Listeners ---------- */
document.addEventListener('DOMContentLoaded', () => {
  // Theme
  const savedTheme = localStorage.getItem('th_theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  $('themeToggle').textContent = savedTheme === 'dark' ? 'Light Mode' : 'Dark Mode';
  $('themeToggle').onclick = () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('th_theme', next);
    $('themeToggle').textContent = next === 'dark' ? 'Light Mode' : 'Dark Mode';
  };

  // Auth tabs & chips
  $('showLoginTab').onclick = () => {
    $('showLoginTab').classList.add('active');
    $('showRegisterTab').classList.remove('active');
    $('loginForm').classList.remove('hidden');
    $('registerForm').classList.add('hidden');
  };
  $('showRegisterTab').onclick = () => {
    $('showRegisterTab').classList.add('active');
    $('showLoginTab').classList.remove('active');
    $('registerForm').classList.remove('hidden');
    $('loginForm').classList.add('hidden');
  };
  document.querySelectorAll('.chip').forEach((btn) => {
    btn.onclick = () => {
      $('loginUsername').value = btn.dataset.user;
      $('loginPassword').value = btn.dataset.pass;
    };
  });

  $('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const auth = await api('/api/auth/login', {
        method: 'POST',
        token: '',
        body: { username: $('loginUsername').value.trim(), password: $('loginPassword').value },
      });
      setSession(auth);
      showAlert(`Welcome, ${auth.fullName}!`);
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  $('registerForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/register', {
        method: 'POST',
        token: '',
        body: {
          username: $('regUsername').value.trim(),
          fullName: $('regFullName').value.trim(),
          password: $('regPassword').value,
          role: 'CUSTOMER',
        },
      });
      showAlert('Registration successful! Please log in.');
      $('loginUsername').value = $('regUsername').value.trim();
      $('showLoginTab').click();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  $('logoutBtn').onclick = () => logout();

  // Nav tabs
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
      btn.classList.add('active');
      $(btn.dataset.view).classList.remove('hidden');
    };
  });

  $('searchForm').onsubmit = (e) => { e.preventDefault(); loadEvents($('searchInput').value.trim()); };
  $('refreshReservationsBtn').onclick = loadReservations;

  // Event CRUD
  $('newEventBtn').onclick = () => {
    $('eventFormTitle').textContent = 'Create Event';
    $('eventIdField').value = '';
    $('eventForm').reset();
    $('eventForm').classList.remove('hidden');
  };
  $('cancelEventBtn').onclick = () => $('eventForm').classList.add('hidden');
  $('eventForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = $('eventIdField').value;
    const body = {
      name: $('eventName').value.trim(),
      venue: $('eventVenue').value.trim(),
      eventDate: $('eventDate').value,
      totalSeats: Number($('eventSeats').value),
      ticketPrice: Number($('eventPrice').value),
      description: $('eventDesc').value.trim(),
    };
    try {
      await api(id ? `/api/events/${id}` : '/api/events', { method: id ? 'PUT' : 'POST', body });
      $('eventForm').classList.add('hidden');
      showAlert(id ? 'Event updated.' : 'Event created.');
      loadEvents();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  $('eventsGrid').onclick = async (e) => {
    if (e.target.classList.contains('edit-event-btn')) {
      const ev = state.events.find((x) => x.id === e.target.dataset.id);
      if (!ev) return;
      $('eventFormTitle').textContent = 'Edit Event';
      $('eventIdField').value = ev.id;
      $('eventName').value = ev.name;
      $('eventVenue').value = ev.venue;
      $('eventDate').value = ev.eventDate.slice(0, 16);
      $('eventSeats').value = ev.totalSeats;
      $('eventPrice').value = ev.ticketPrice;
      $('eventDesc').value = ev.description || '';
      $('eventForm').classList.remove('hidden');
    } else if (e.target.classList.contains('del-event-btn')) {
      try {
        await api(`/api/events/${e.target.dataset.id}`, { method: 'DELETE' });
        showAlert('Event deleted.');
        loadEvents();
      } catch (err) {
        showAlert(err.message, true);
      }
    }
  };

  $('eventsGrid').onsubmit = async (e) => {
    if (!e.target.classList.contains('book-form')) return;
    e.preventDefault();
    const seats = Number(e.target.querySelector('input[name="seats"]').value);
    try {
      const res = await api('/api/reservations', { method: 'POST', body: { eventId: e.target.dataset.id, seats } });
      showAlert(`Booked ${res.seats} seat(s)! Code: ${res.reservationCode}`);
      loadEvents();
      loadReservations();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  // Reservations actions
  $('reservationsList').onsubmit = async (e) => {
    if (!e.target.classList.contains('update-res-form')) return;
    e.preventDefault();
    const seats = Number(e.target.querySelector('input[name="seats"]').value);
    try {
      await api(`/api/reservations/${e.target.dataset.id}`, { method: 'PUT', body: { seats } });
      showAlert('Reservation seats updated.');
      loadEvents();
      loadReservations();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  $('reservationsList').onclick = async (e) => {
    if (!e.target.classList.contains('cancel-res-btn')) return;
    try {
      await api(`/api/reservations/${e.target.dataset.id}`, { method: 'DELETE' });
      showAlert('Reservation cancelled and seats released.');
      loadEvents();
      loadReservations();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  // Admin User CRUD
  $('newUserBtn').onclick = () => {
    $('userFormTitle').textContent = 'Add User';
    $('userIdField').value = '';
    $('userUsername').disabled = false;
    $('userForm').reset();
    $('userForm').classList.remove('hidden');
  };
  $('cancelUserBtn').onclick = () => $('userForm').classList.add('hidden');
  $('userForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = $('userIdField').value;
    try {
      if (id) {
        const body = { fullName: $('userFullName').value.trim(), role: $('userRole').value };
        if ($('userPassword').value) body.password = $('userPassword').value;
        await api(`/api/admin/users/${id}`, { method: 'PUT', body });
        showAlert('User updated.');
      } else {
        await api('/api/auth/register', {
          method: 'POST',
          body: {
            username: $('userUsername').value.trim(),
            fullName: $('userFullName').value.trim(),
            role: $('userRole').value,
            password: $('userPassword').value,
          },
        });
        showAlert('User created.');
      }
      $('userForm').classList.add('hidden');
      loadAdmin();
    } catch (err) {
      showAlert(err.message, true);
    }
  };

  $('usersList').onclick = async (e) => {
    if (e.target.classList.contains('edit-user-btn')) {
      const u = JSON.parse(e.target.dataset.user);
      $('userFormTitle').textContent = `Edit User (${u.username})`;
      $('userIdField').value = u.id;
      $('userUsername').value = u.username;
      $('userUsername').disabled = true;
      $('userFullName').value = u.fullName;
      $('userRole').value = u.role;
      $('userPassword').value = '';
      $('userForm').classList.remove('hidden');
    } else if (e.target.classList.contains('del-user-btn')) {
      try {
        await api(`/api/admin/users/${e.target.dataset.id}`, { method: 'DELETE' });
        showAlert('User deleted.');
        loadAdmin();
      } catch (err) {
        showAlert(err.message, true);
      }
    }
  };

  // JWT Inspector
  $('jwtInput').oninput = () => {
    const d = decodeJwt($('jwtInput').value.trim());
    $('jwtHeader').textContent = d.header;
    $('jwtPayload').textContent = d.payload;
  };
  $('resetJwtBtn').onclick = renderJwtInspector;
  $('testJwtBtn').onclick = async () => {
    try {
      const me = await api('/api/auth/me', { token: $('jwtInput').value.trim() });
      $('jwtTestResult').textContent = `HTTP 200 OK — Authenticated as ${me.username} (${me.role})`;
    } catch (err) {
      $('jwtTestResult').textContent = `Rejected (HTTP ${err.status}): ${err.message}`;
    }
  };

  renderShell();
});
