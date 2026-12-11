/**
 * TEXFINITY — Phase 1 backend (Google Apps Script)
 * Setup, login, sessions, password reset (email OTP), users, permissions, activity log.
 *
 * Run setupTexfinity() once from the editor. Then deploy as Web app:
 *   Execute as: Me   |   Who has access: Anyone
 * No secrets live in this file. IDs are kept in Script Properties.
 */

var SESSION_HOURS = 8;
var MAX_FAILS = 5;
var LOCK_MINUTES = 15;
var OTP_MINUTES = 10;
var OTP_MAX_TRIES = 5;
var HASH_ROUNDS = 2000;

var MODULES = ['orders','products','categories','customers','inventory','purchase','sales',
  'payments','due','returns','courier','reports','settings','activity'];
var LEVELS = ['none','view','edit'];
var ROLES = ['owner','partner','employee'];

var HEADERS = {
  'Users': ['user_id','username','full_name','email','role','permissions','password_hash','salt','status',
    'must_change','failed_count','locked_until','otp_hash','otp_expiry','otp_tries','created_at','updated_at','last_login'],
  'Sessions': ['token_hash','user_id','created_at','expires_at'],
  'Activity Logs': ['log_id','time','user_id','username','action','details'],
  'Settings': ['key','value','updated_at'],
  'Products': ['product_id','name','category_id','subcategory_id','description','cost_price','selling_price','discount_price','fabric','status','low_stock_threshold','created_at','updated_at'],
  'Product Variants': ['variant_id','product_id','sku','size','color','price','stock','availability','created_at','updated_at'],
  'Categories': ['category_id','name','parent_id','status','created_at','updated_at'],
  'Product Images': ['image_id','product_id','slot','drive_file_id','created_at'],
  'Customers': ['customer_id','name','mobile','alt_mobile','email','address','risk_level','blacklisted','notes','created_at','updated_at'],
  'Orders': ['order_id','customer_id','order_date','status','payment_method','payment_status','subtotal','discount','delivery_charge','grand_total','address_json','notes','created_at','updated_at'],
  'Order Items': ['item_id','order_id','product_id','variant_id','name','size','color','qty','unit_price','discount','total'],
  'Payments': ['payment_id','order_id','method','amount','transaction_id','status','verified_by','created_at'],
  'Inventory': ['variant_id','product_id','stock','updated_at'],
  'Stock Ledger': ['ledger_id','variant_id','type','qty','ref','balance','user_id','created_at'],
  'Suppliers': ['supplier_id','name','phone','address','due','created_at'],
  'Purchases': ['purchase_id','supplier_id','date','total','paid','due','created_by','created_at'],
  'Purchase Items': ['item_id','purchase_id','variant_id','qty','unit_cost','total'],
  'Expenses': ['expense_id','date','category','amount','note','created_by','created_at'],
  'Customer Due': ['due_id','customer_id','order_id','amount','paid','balance','created_at'],
  'Due Payments': ['payment_id','due_id','amount','method','collected_by','created_at'],
  'Returns': ['return_id','order_id','variant_id','qty','reason','refund_amount','refund_status','restock','created_by','created_at'],
  'Courier Records': ['record_id','order_id','provider','consignment_id','tracking','status','created_at','updated_at']
};

/* ============================ SETUP ============================ */

function setupTexfinity() {
  var p = PropertiesService.getScriptProperties();

  var root;
  var rootId = p.getProperty('ROOT_FOLDER_ID');
  if (rootId) {
    root = DriveApp.getFolderById(rootId);
  } else {
    root = DriveApp.createFolder('TEXFINITY');
    p.setProperty('ROOT_FOLDER_ID', root.getId());
  }
  ['Product Images', 'Product Gallery', 'Business Files'].forEach(function (name) {
    var it = root.getFoldersByName(name);
    var f = it.hasNext() ? it.next() : root.createFolder(name);
    p.setProperty('FOLDER_' + name.replace(/ /g, '_').toUpperCase(), f.getId());
  });

  var ss;
  var ssId = p.getProperty('SPREADSHEET_ID');
  if (ssId) {
    ss = SpreadsheetApp.openById(ssId);
  } else {
    ss = SpreadsheetApp.create('TEXFINITY Database');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    p.setProperty('SPREADSHEET_ID', ss.getId());
  }

  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  var def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);

  var users = rows_('Users');
  var hasOwner = users.some(function (u) { return u.role === 'owner'; });
  if (!hasOwner) {
    var temp = randomPassword_();
    var email = Session.getEffectiveUser().getEmail();
    createUserRow_('owner', 'Owner', email, 'owner', null, temp);
    Logger.log('==== OWNER CREATED ====');
    Logger.log('Username: owner');
    Logger.log('Temporary password: ' + temp);
    Logger.log('You must set a new password at first login. Do not share this log.');
  } else {
    Logger.log('Setup already done. Owner exists. Sheets and folders verified.');
  }
  Logger.log('Spreadsheet: ' + ss.getUrl());
  Logger.log('Drive folder: ' + root.getUrl());
}

/** Emergency: run from the editor if the owner is locked out. */
function resetOwnerPassword() {
  var u = rows_('Users').filter(function (x) { return x.role === 'owner'; })[0];
  if (!u) throw new Error('No owner found. Run setupTexfinity first.');
  var temp = randomPassword_();
  setPassword_(u, temp, true);
  u.failed_count = 0;
  u.locked_until = 0;
  update_('Users', u);
  deleteSessionsOf_(u.user_id, null);
  Logger.log('New temporary owner password: ' + temp);
}

/* ============================ HTTP ============================ */

function doGet() {
  return json_({ ok: true, data: { service: 'TEXFINITY API' } });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    out = { ok: true, data: route_(req) };
  } catch (err) {
    if (err && err.userMessage) {
      out = { ok: false, error: err.userMessage, code: err.code || '' };
    } else {
      console.error(err);
      out = { ok: false, error: 'Something went wrong on the server. Try again.' };
    }
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(msg, code) {
  var e = new Error(msg);
  e.userMessage = msg;
  e.code = code || '';
  throw e;
}

function route_(req) {
  var action = String(req.action || '');
  var d = req.data || {};

  var open = { login: login_, requestReset: requestReset_, confirmReset: confirmReset_ };
  if (open[action]) return withLock_(function () { return open[action](d); });

  var ctx = auth_(req.token);
  var secured = {
    me: function () { return { user: pub_(ctx.user) }; },
    logout: function () { deleteSessionByHash_(ctx.hash); return { done: true }; },
    changePassword: function () { return changePassword_(ctx, d); },
    listUsers: function () { requireOwner_(ctx.user); return listUsers_(); },
    createUser: function () { requireOwner_(ctx.user); return createUser_(ctx.user, d); },
    updateUser: function () { requireOwner_(ctx.user); return updateUser_(ctx.user, d); },
    resetUserPassword: function () { requireOwner_(ctx.user); return resetUserPassword_(ctx.user, d); },
    listActivity: function () { requireModule_(ctx.user, 'activity', 'view'); return listActivity_(d); }
  };
  if (!secured[action]) fail_('Unknown action.');
  return withLock_(secured[action]);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ============================ SHEET HELPERS ============================ */

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) fail_('Backend is not set up. Run setupTexfinity first.');
  return SpreadsheetApp.openById(id);
}

function rows_(name) {
  var sh = ss_().getSheetByName(name);
  var v = sh.getDataRange().getValues();
  var h = v[0];
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j];
    out.push(o);
  }
  return out;
}

function toRow_(name, o) {
  return HEADERS[name].map(function (k) { return o[k] === undefined || o[k] === null ? '' : o[k]; });
}

function append_(name, o) {
  ss_().getSheetByName(name).appendRow(toRow_(name, o));
}

function update_(name, o) {
  var h = HEADERS[name];
  ss_().getSheetByName(name).getRange(o._row, 1, 1, h.length).setValues([toRow_(name, o)]);
}

function now_() { return Date.now(); }
function stamp_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'); }
function newId_(prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }

/* ============================ CRYPTO ============================ */

function sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function hashPw_(pw, salt) {
  var saltBytes = Utilities.newBlob(salt).getBytes();
  var d = Utilities.newBlob(salt + pw).getBytes();
  for (var i = 0; i < HASH_ROUNDS; i++) {
    d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, d.concat(saltBytes));
  }
  return Utilities.base64Encode(d);
}

function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function randomPassword_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  var seed = Utilities.getUuid() + Utilities.getUuid() + now_();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
  var out = '';
  for (var i = 0; i < 12; i++) out += chars.charAt((bytes[i] & 0xff) % chars.length);
  return out + '7a';
}

function setPassword_(u, pw, mustChange) {
  u.salt = Utilities.getUuid().replace(/-/g, '');
  u.password_hash = hashPw_(pw, u.salt);
  u.must_change = mustChange ? 1 : 0;
  u.updated_at = stamp_();
}

function checkStrength_(pw) {
  pw = String(pw || '');
  if (pw.length < 8) fail_('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) fail_('Password must include letters and numbers.');
}

/* ============================ USERS & PERMISSIONS ============================ */

function normPerms_(p) {
  var out = { modules: {}, viewCost: false };
  MODULES.forEach(function (m) {
    var lvl = p && p.modules && p.modules[m];
    out.modules[m] = LEVELS.indexOf(lvl) >= 0 ? lvl : 'none';
  });
  out.viewCost = !!(p && p.viewCost);
  return out;
}

function fullPerms_() {
  var out = { modules: {}, viewCost: true };
  MODULES.forEach(function (m) { out.modules[m] = 'edit'; });
  return out;
}

function permsOf_(u) {
  if (u.role === 'owner') return fullPerms_();
  var parsed = null;
  try { parsed = JSON.parse(u.permissions || '{}'); } catch (e) { parsed = null; }
  return normPerms_(parsed);
}

function pub_(u) {
  return {
    user_id: u.user_id, username: u.username, full_name: u.full_name, email: u.email,
    role: u.role, status: u.status, must_change: Number(u.must_change) === 1,
    last_login: u.last_login, permissions: permsOf_(u)
  };
}

function createUserRow_(username, fullName, email, role, perms, tempPw) {
  var u = {
    user_id: newId_('U'), username: username.toLowerCase(), full_name: fullName, email: email || '',
    role: role, permissions: role === 'owner' ? '' : JSON.stringify(normPerms_(perms)),
    status: 'active', failed_count: 0, locked_until: 0, otp_hash: '', otp_expiry: 0, otp_tries: 0,
    created_at: stamp_(), last_login: ''
  };
  setPassword_(u, tempPw, true);
  append_('Users', u);
  return u;
}

function findUserByLogin_(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s) return null;
  var list = rows_('Users');
  for (var i = 0; i < list.length; i++) {
    if (String(list[i].username).toLowerCase() === s) return list[i];
  }
  for (var j = 0; j < list.length; j++) {
    if (list[j].email && String(list[j].email).toLowerCase() === s) return list[j];
  }
  return null;
}

function requireOwner_(u) {
  if (u.role !== 'owner') fail_('Only the owner can do this.', 'forbidden');
}

function requireModule_(u, mod, level) {
  var lvl = permsOf_(u).modules[mod] || 'none';
  var rank = { none: 0, view: 1, edit: 2 };
  if (rank[lvl] < rank[level]) fail_('You do not have permission for this.', 'forbidden');
}

function listUsers_() {
  return { users: rows_('Users').map(pub_) };
}

function createUser_(actor, d) {
  var username = String(d.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) fail_('Username must be 3–30 characters: letters, numbers, dot, dash or underscore.');
  if (findUserByLogin_(username)) fail_('This username is already taken.');
  var role = String(d.role || '');
  if (role !== 'partner' && role !== 'employee') fail_('Role must be Partner or Employee.');
  var name = String(d.full_name || '').trim();
  if (!name) fail_('Enter the full name.');
  var email = String(d.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail_('Enter a valid email address.');
  var temp = randomPassword_();
  var u = createUserRow_(username, name, email, role, d.permissions, temp);
  log_(actor, 'user.create', username + ' (' + role + ')');
  return { user: pub_(u), temp_password: temp };
}

function updateUser_(actor, d) {
  var u = rows_('Users').filter(function (x) { return x.user_id === d.user_id; })[0];
  if (!u) fail_('User not found.');
  if (u.role === 'owner') fail_('The owner account cannot be changed here.');
  if (d.full_name !== undefined) {
    var n = String(d.full_name).trim();
    if (!n) fail_('Enter the full name.');
    u.full_name = n;
  }
  if (d.email !== undefined) {
    var em = String(d.email).trim();
    if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) fail_('Enter a valid email address.');
    u.email = em;
  }
  if (d.role !== undefined) {
    if (d.role !== 'partner' && d.role !== 'employee') fail_('Role must be Partner or Employee.');
    u.role = d.role;
  }
  if (d.permissions !== undefined) u.permissions = JSON.stringify(normPerms_(d.permissions));
  if (d.status !== undefined) {
    if (d.status !== 'active' && d.status !== 'disabled') fail_('Invalid status.');
    u.status = d.status;
    if (d.status === 'disabled') deleteSessionsOf_(u.user_id, null);
  }
  u.updated_at = stamp_();
  update_('Users', u);
  log_(actor, 'user.update', u.username);
  return { user: pub_(u) };
}

function resetUserPassword_(actor, d) {
  var u = rows_('Users').filter(function (x) { return x.user_id === d.user_id; })[0];
  if (!u) fail_('User not found.');
  if (u.role === 'owner') fail_('Use the account page to change the owner password.');
  var temp = randomPassword_();
  setPassword_(u, temp, true);
  u.failed_count = 0;
  u.locked_until = 0;
  update_('Users', u);
  deleteSessionsOf_(u.user_id, null);
  log_(actor, 'user.password_reset', u.username);
  return { temp_password: temp };
}

/* ============================ SESSIONS ============================ */

function createSession_(userId) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  append_('Sessions', {
    token_hash: sha256hex_(token), user_id: userId,
    created_at: now_(), expires_at: now_() + SESSION_HOURS * 3600 * 1000
  });
  return token;
}

function auth_(token) {
  if (!token) fail_('Please sign in.', 'auth');
  var hash = sha256hex_(String(token));
  var s = rows_('Sessions').filter(function (x) { return safeEq_(x.token_hash, hash); })[0];
  if (!s || Number(s.expires_at) < now_()) fail_('Your session has expired. Please sign in again.', 'auth');
  var u = rows_('Users').filter(function (x) { return x.user_id === s.user_id; })[0];
  if (!u || u.status !== 'active') fail_('This account is not active.', 'auth');
  return { user: u, hash: hash };
}

function deleteSessionByHash_(hash) {
  var sh = ss_().getSheetByName('Sessions');
  var list = rows_('Sessions');
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i].token_hash === hash) sh.deleteRow(list[i]._row);
  }
}

function deleteSessionsOf_(userId, keepHash) {
  var sh = ss_().getSheetByName('Sessions');
  var list = rows_('Sessions');
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i].user_id === userId && list[i].token_hash !== keepHash) sh.deleteRow(list[i]._row);
  }
}

function purgeExpired_() {
  var sh = ss_().getSheetByName('Sessions');
  var list = rows_('Sessions');
  for (var i = list.length - 1; i >= 0; i--) {
    if (Number(list[i].expires_at) < now_()) sh.deleteRow(list[i]._row);
  }
}

/* ============================ AUTH ACTIONS ============================ */

function login_(d) {
  var BAD = 'Wrong username or password.';
  var u = findUserByLogin_(d.username);
  var pw = String(d.password || '');
  if (!u) fail_(BAD);
  if (u.status !== 'active') fail_('This account is disabled. Contact the owner.');

  var t = now_();
  if (Number(u.locked_until) > t) {
    var mins = Math.ceil((Number(u.locked_until) - t) / 60000);
    fail_('Too many wrong attempts. Try again in ' + mins + ' minute' + (mins === 1 ? '' : 's') + '.');
  }

  if (!safeEq_(hashPw_(pw, u.salt), u.password_hash)) {
    u.failed_count = Number(u.failed_count || 0) + 1;
    if (u.failed_count >= MAX_FAILS) {
      u.locked_until = t + LOCK_MINUTES * 60000;
      u.failed_count = 0;
      update_('Users', u);
      log_(u, 'login.locked', 'Locked for ' + LOCK_MINUTES + ' minutes');
      fail_('Too many wrong attempts. Account locked for ' + LOCK_MINUTES + ' minutes.');
    }
    update_('Users', u);
    log_(u, 'login.failed', 'Wrong password');
    fail_(BAD);
  }

  u.failed_count = 0;
  u.locked_until = 0;
  u.last_login = stamp_();
  update_('Users', u);
  purgeExpired_();
  var token = createSession_(u.user_id);
  log_(u, 'login.success', '');
  return { token: token, user: pub_(u) };
}

function changePassword_(ctx, d) {
  var u = ctx.user;
  if (!safeEq_(hashPw_(String(d.current || ''), u.salt), u.password_hash)) fail_('Current password is wrong.');
  checkStrength_(d.next);
  if (String(d.next) === String(d.current)) fail_('Choose a password different from the current one.');
  setPassword_(u, String(d.next), false);
  update_('Users', u);
  deleteSessionsOf_(u.user_id, ctx.hash);
  log_(u, 'password.change', '');
  return { user: pub_(u) };
}

function requestReset_(d) {
  var generic = { sent: true, message: 'If this account has an email address, a code has been sent.' };
  var u = findUserByLogin_(d.username);
  if (!u || u.status !== 'active' || !u.email) return generic;

  var t = now_();
  var issuedAt = Number(u.otp_expiry || 0) - OTP_MINUTES * 60000;
  if (issuedAt > t - 60000) return generic; // one code per minute

  var otp = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 900000 + 100000);
  u.otp_hash = sha256hex_(u.salt + ':' + otp);
  u.otp_expiry = t + OTP_MINUTES * 60000;
  u.otp_tries = 0;
  update_('Users', u);
  MailApp.sendEmail({
    to: u.email,
    subject: 'TEXFINITY password reset code',
    body: 'Your TEXFINITY reset code is ' + otp + '.\nIt expires in ' + OTP_MINUTES +
      ' minutes and works once.\nIf you did not ask for this, ignore this email.'
  });
  log_(u, 'password.reset_requested', '');
  return generic;
}

function confirmReset_(d) {
  var BAD = 'The code is wrong or has expired.';
  var u = findUserByLogin_(d.username);
  if (!u || !u.otp_hash) fail_(BAD);
  if (Number(u.otp_expiry) < now_() || Number(u.otp_tries) >= OTP_MAX_TRIES) {
    u.otp_hash = ''; u.otp_expiry = 0; update_('Users', u);
    fail_(BAD);
  }
  var given = sha256hex_(u.salt + ':' + String(d.otp || '').trim());
  if (!safeEq_(given, u.otp_hash)) {
    u.otp_tries = Number(u.otp_tries || 0) + 1;
    update_('Users', u);
    fail_(BAD);
  }
  checkStrength_(d.next);
  setPassword_(u, String(d.next), false);
  u.otp_hash = ''; u.otp_expiry = 0; u.otp_tries = 0;
  u.failed_count = 0; u.locked_until = 0;
  update_('Users', u);
  deleteSessionsOf_(u.user_id, null);
  log_(u, 'password.reset_done', '');
  return { done: true };
}

/* ============================ ACTIVITY LOG ============================ */

function log_(user, action, details) {
  try {
    append_('Activity Logs', {
      log_id: newId_('L'), time: stamp_(), user_id: user.user_id,
      username: user.username, action: action, details: details || ''
    });
  } catch (e) { console.error(e); }
}

function listActivity_(d) {
  var limit = Math.min(Number(d.limit) || 200, 500);
  var list = rows_('Activity Logs').reverse().slice(0, limit).map(function (r) {
    return { time: r.time, username: r.username, action: r.action, details: r.details };
  });
  return { logs: list };
}
