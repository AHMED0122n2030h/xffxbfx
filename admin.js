// ===== لوحة تحكم 7 MILLE =====
const db = window.supabase.createClient(window.SB_URL, window.SB_ANON_KEY);
const ADMIN_USERNAME = '7mille';
const ADMIN_PASSWORD = 'ادمن';
const LOCAL_ADMIN_KEY = '7mille_admin_logged_in';
let chatTimer = null;
let activeThreadId = null;
let chatThreads = [];

const CAT_LABELS = {
  men: 'رجالية', women: 'نسائية', unisex: 'مشتركة',
  oud: 'عود وبخور', musk: 'مسك', gift: 'هدايا'
};

const $ = (id) => document.getElementById(id);
let editingId = null;     // uuid being edited or null

// ---------- helpers ----------
function showMsg(el, text, kind) {
  el.textContent = text;
  el.className = 'msg ' + (kind || '');
}
function num(v) { const n = parseFloat(v); return isNaN(n) ? null : n; }
function adminArgs(extra = {}) { return { _username: ADMIN_USERNAME, _password: ADMIN_PASSWORD, ...extra }; }
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function formatTime(v) {
  try { return new Date(v).toLocaleString('ar-SA', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); }
  catch { return ''; }
}

async function imageFileToDataUrl(file) {
  if (!file) return '';
  if (!file.type.startsWith('image/')) throw new Error('اختر ملف صورة فقط');
  if (file.size > 8 * 1024 * 1024) throw new Error('حجم الصورة كبير، اختر صورة أقل من 8MB');
  const img = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('تعذّر قراءة الصورة'));
      img.src = objectUrl;
    });
    const maxSide = 900;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function updateImagePreview(src) {
  const box = $('f_img_preview');
  if (!box) return;
  const val = src || $('f_img')?.value?.trim();
  box.innerHTML = val ? `<img src="${escapeHtml(val)}" alt="preview" onerror="this.parentElement.textContent='لا يمكن عرض الصورة'">` : 'معاينة';
}

// ---------- auth UI ----------
$('authBtn').onclick = async () => {
  const username = $('username').value.trim();
  const password = $('password').value;
  if (!username || !password) { showMsg($('authMsg'), 'أدخل اسم المستخدم وكلمة المرور', 'err'); return; }
  $('authBtn').disabled = true;
  try {
    if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
      showMsg($('authMsg'), 'بيانات الدخول غير صحيحة', 'err');
      return;
    }
    localStorage.setItem(LOCAL_ADMIN_KEY, '1');
    localStorage.setItem('7mille_admin_username', username);
    await afterLogin();
  } catch (e) {
    showMsg($('authMsg'), 'حدث خطأ غير متوقع', 'err');
  } finally {
    $('authBtn').disabled = false;
  }
};

$('logoutBtn').onclick = async () => {
  localStorage.removeItem(LOCAL_ADMIN_KEY);
  localStorage.removeItem('7mille_admin_username');
  location.reload();
};

function translateErr(m) {
  if (/Invalid login/i.test(m)) return 'بيانات الدخول غير صحيحة';
  if (/already registered/i.test(m)) return 'هذا البريد مسجّل مسبقاً، سجّل الدخول';
  if (/at least 6/i.test(m) || /Password should/i.test(m)) return 'كلمة المرور قصيرة (6 أحرف على الأقل)';
  return m;
}

async function afterLogin() {
  $('authView').classList.add('hidden');
  $('dashView').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');
  await loadRows();
  await loadChats();
  if (!chatTimer) chatTimer = setInterval(loadChats, 6000);
}

// ---------- products ----------
async function loadRows() {
  const { data, error } = await db.from('products').select('*')
    .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) { console.error(error); return; }
  $('count').textContent = `(${data.length})`;
  $('rows').innerHTML = data.map(p => `
    <tr>
      <td><img src="${p.img || ''}" alt=""/></td>
      <td class="pname">${escapeHtml(p.name)}<div style="font-size:12px;color:#6b7280">${escapeHtml(p.brand || '')}</div></td>
      <td class="hide-sm">${CAT_LABELS[p.cat] || p.cat}</td>
      <td>${p.price} ر.س${p.old_price ? `<div style="font-size:11px;color:#6b7280;text-decoration:line-through">${p.old_price}</div>` : ''}</td>
      <td class="hide-sm">${p.best ? '<span class="badge">مميز</span>' : '—'}</td>
      <td>
        <div class="tbl-actions">
          <button class="btn btn-primary btn-sm" data-edit='${p.id}'>تعديل</button>
          <button class="btn btn-danger btn-sm" data-del='${p.id}'>حذف</button>
        </div>
      </td>
    </tr>`).join('');
  $('rows').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => startEdit(data.find(x => x.id === b.dataset.edit)));
  $('rows').querySelectorAll('[data-del]').forEach(b => b.onclick = () => delProduct(b.dataset.del, data.find(x => x.id === b.dataset.del)));
}

function fillForm(p) {
  $('f_name').value = p?.name || '';
  $('f_brand').value = p?.brand || '';
  $('f_cat').value = p?.cat || 'men';
  $('f_img').value = p?.img || '';
  $('f_price').value = p?.price ?? '';
  $('f_old').value = p?.old_price ?? '';
  $('f_rating').value = p?.rating ?? 5;
  $('f_tag').value = p?.tag || '';
  $('f_sort').value = p?.sort_order ?? 0;
  $('f_best').checked = !!p?.best;
  if ($('f_img_file')) $('f_img_file').value = '';
  updateImagePreview(p?.img || '');
}

function startEdit(p) {
  editingId = p.id;
  fillForm(p);
  $('formTitle').textContent = 'تعديل المنتج';
  $('cancelBtn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('cancelBtn').onclick = resetForm;
$('f_img')?.addEventListener('input', () => updateImagePreview());
$('f_img_file')?.addEventListener('change', async () => {
  const file = $('f_img_file').files?.[0];
  if (!file) return;
  try {
    showMsg($('formMsg'), 'جاري تجهيز الصورة...', 'ok');
    const dataUrl = await imageFileToDataUrl(file);
    $('f_img').value = dataUrl;
    updateImagePreview(dataUrl);
    showMsg($('formMsg'), 'تم رفع الصورة وتجهيزها ✓', 'ok');
  } catch (e) {
    showMsg($('formMsg'), e.message || 'تعذّر تجهيز الصورة', 'err');
  }
});

function resetForm() {
  editingId = null;
  fillForm(null);
  $('formTitle').textContent = 'إضافة منتج جديد';
  $('cancelBtn').classList.add('hidden');
  showMsg($('formMsg'), '', '');
}

$('saveBtn').onclick = async () => {
  const payload = {
    _id: editingId,
    _name: $('f_name').value.trim(),
    _brand: $('f_brand').value.trim(),
    _cat: $('f_cat').value,
    _img: $('f_img').value.trim(),
    _price: num($('f_price').value) ?? 0,
    _old_price: num($('f_old').value),
    _rating: parseInt($('f_rating').value) || 5,
    _tag: $('f_tag').value.trim() || null,
    _sort_order: parseInt($('f_sort').value) || 0,
    _best: $('f_best').checked
  };
  if (!payload._name) { showMsg($('formMsg'), 'اسم المنتج مطلوب', 'err'); return; }
  $('saveBtn').disabled = true;
  try {
    const { error } = await db.rpc('admin_save_product', adminArgs(payload));
    if (error) { showMsg($('formMsg'), 'تعذّر الحفظ: ' + error.message, 'err'); return; }
    const successText = editingId ? 'تم تحديث المنتج ✓' : 'تمت إضافة المنتج ✓';
    resetForm();
    showMsg($('formMsg'), successText, 'ok');
    await loadRows();
  } finally {
    $('saveBtn').disabled = false;
  }
};

async function delProduct(id, p) {
  if (!confirm(`حذف المنتج: ${p?.name || ''}؟`)) return;
  const { error } = await db.rpc('admin_delete_product', adminArgs({ _id: id }));
  if (error) { alert('تعذّر الحذف: ' + error.message); return; }
  await loadRows();
}

// ---------- dashboard tabs ----------
function setDashTab(tab) {
  const products = tab === 'products';
  $('productsTab').classList.toggle('active', products);
  $('chatsTab').classList.toggle('active', !products);
  $('productsSection').classList.toggle('hidden', !products);
  $('chatsSection').classList.toggle('hidden', products);
  if (!products) loadChats();
}
$('productsTab').onclick = () => setDashTab('products');
$('chatsTab').onclick = () => setDashTab('chats');

// ---------- internal chat ----------
async function loadChats() {
  const { data, error } = await db.rpc('admin_list_chats', adminArgs());
  if (error) {
    showMsg($('chatMsg'), 'تعذّر تحميل المحادثات: ' + error.message, 'err');
    return;
  }
  chatThreads = data || [];
  $('chatCount').textContent = `(${chatThreads.length})`;
  $('chatTotal').textContent = chatThreads.length ? `(${chatThreads.length})` : '';
  if (!chatThreads.length) {
    $('chatList').innerHTML = '<div class="muted-note">لا توجد محادثات بعد</div>';
    return;
  }
  $('chatList').innerHTML = chatThreads.map((t, i) => `
    <button class="chat-item ${t.id === activeThreadId || (!activeThreadId && i === 0) ? 'active' : ''}" data-thread="${t.id}" type="button">
      <strong>${escapeHtml(t.visitor_name || 'زائر')} ${Number(t.unread_count || 0) ? `<span class="unread">${t.unread_count}</span>` : ''}</strong>
      <span>${escapeHtml(t.last_message || 'بدون رسائل')}</span>
      <span>${formatTime(t.updated_at)}</span>
    </button>`).join('');
  $('chatList').querySelectorAll('[data-thread]').forEach(b => b.onclick = () => selectChat(b.dataset.thread));
  if (!activeThreadId && chatThreads[0]) await selectChat(chatThreads[0].id);
}

async function selectChat(threadId) {
  activeThreadId = threadId;
  const thread = chatThreads.find(t => t.id === threadId);
  $('activeChatTitle').textContent = thread ? (thread.visitor_name || 'زائر') : 'محادثة';
  document.querySelectorAll('.chat-item').forEach(x => x.classList.toggle('active', x.dataset.thread === threadId));
  const { data, error } = await db.rpc('admin_get_chat', adminArgs({ _thread_id: threadId }));
  if (error) {
    showMsg($('chatMsg'), 'تعذّر تحميل الرسائل: ' + error.message, 'err');
    return;
  }
  renderAdminMessages(data || []);
}

function renderAdminMessages(messages) {
  const box = $('adminChatMessages');
  if (!messages.length) {
    box.innerHTML = '<div class="muted-note">لا توجد رسائل في هذه المحادثة</div>';
    return;
  }
  box.innerHTML = messages.map(m => `
    <div class="chat-msg ${m.sender === 'admin' ? 'admin' : 'visitor'}">
      ${escapeHtml(m.body)}
      <small>${m.sender === 'admin' ? 'الإدارة' : 'الزائر'} · ${formatTime(m.created_at)}</small>
    </div>`).join('');
  box.scrollTop = box.scrollHeight;
}

$('refreshChatsBtn').onclick = loadChats;
$('adminChatForm').onsubmit = async (e) => {
  e.preventDefault();
  const input = $('adminChatInput');
  const body = input.value.trim();
  if (!activeThreadId || !body) return;
  const btn = $('adminChatForm').querySelector('button');
  btn.disabled = true;
  try {
    const { error } = await db.rpc('admin_send_message', adminArgs({ _thread_id: activeThreadId, _body: body }));
    if (error) { showMsg($('chatMsg'), 'تعذّر إرسال الرد: ' + error.message, 'err'); return; }
    input.value = '';
    await selectChat(activeThreadId);
    await loadChats();
  } finally {
    btn.disabled = false;
    input.focus();
  }
};

// ---------- init ----------
(async function init() {
  if (localStorage.getItem(LOCAL_ADMIN_KEY) === '1') {
    await afterLogin();
  }
})();
