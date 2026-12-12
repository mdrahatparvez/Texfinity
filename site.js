/* TEXFINITY customer website — shared script.
   Pages set <body data-page="home|shop|product|cart|page"> and this file does the rest. */
(function () {
'use strict';
var CFG = window.TEXFINITY_CONFIG || {};
var S = { settings: null, cat: null };

function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function taka(n) { return '৳' + Number(n || 0).toLocaleString('en-US'); }
function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
function toast(msg) {
  var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2200);
}

/* ---------- API + catalog ---------- */
async function api(action, data) {
  if (!CFG.API_URL || CFG.API_URL.indexOf('PASTE_') === 0) throw new Error('The shop is not connected yet (API_URL missing in config.js).');
  var res;
  try { res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, data: data || {} }) }); }
  catch (e) { throw new Error('Cannot reach the shop right now. Check your internet and try again.'); }
  var j; try { j = await res.json(); } catch (e) { throw new Error('The shop sent an unexpected reply. Try again in a moment.'); }
  if (!j.ok) throw new Error(j.error || 'Request failed.');
  return j.data;
}

async function catalog(force) {
  if (!force) {
    try {
      var c = JSON.parse(sessionStorage.getItem('tx_cat') || 'null');
      if (c && Date.now() - c.t < 120000) { S.cat = c.d; S.settings = c.d.settings; return c.d; }
    } catch (e) {}
  }
  var d = await api('publicCatalog');
  S.cat = d; S.settings = d.settings;
  try { sessionStorage.setItem('tx_cat', JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
  return d;
}

/* ---------- cart (stored in this browser only) ---------- */
function getCart() { try { return JSON.parse(localStorage.getItem('tx_cart') || '[]'); } catch (e) { return []; } }
function saveCart(c) { try { localStorage.setItem('tx_cart', JSON.stringify(c)); } catch (e) {} badge(); }
function badge() { var n = getCart().reduce(function (s, i) { return s + i.q; }, 0), b = $('cbadge'); if (b) b.textContent = n; }
function addToCart(vid, pid, q, max) {
  var c = getCart(), it = c.filter(function (x) { return x.v === vid; })[0];
  if (it) it.q = Math.min(max, it.q + q); else c.push({ v: vid, p: pid, q: Math.min(max, q) });
  saveCart(c);
}

/* ---------- pricing ---------- */
// A variant with its own price uses it as the final price (no extra discount).
// Otherwise the product discount price applies when set.
function priceInfo(p, v) {
  if (v && v.price != null) return { unit: v.price, orig: v.price };
  return { unit: p.discount_price != null ? p.discount_price : p.selling_price, orig: p.selling_price };
}
function cardPrice(p) {
  var vs = p.variants.filter(function (v) { return v.available; }); if (!vs.length) vs = p.variants;
  var units = vs.map(function (v) { return priceInfo(p, v).unit; });
  if (!units.length) units = [priceInfo(p).unit];
  var min = Math.min.apply(null, units), max = Math.max.apply(null, units);
  var base = priceInfo(p, null);
  if (min !== max) return '<span class="price">From ' + taka(min) + '</span>';
  if (base.unit < base.orig && min === base.unit) return '<span class="price"><s>' + taka(base.orig) + '</s>' + taka(min) + '</span>';
  return '<span class="price">' + taka(min) + '</span>';
}

/* ---------- shared layout ---------- */
function chrome() {
  var s = S.settings || {}, brand = esc(s.brand_name || CFG.BRAND || 'TEXFINITY');
  $('top').innerHTML = '<header class="hd"><div class="wrap hd-in"><a class="brand" href="home.html"><img src="assets/logo.png" alt="" onerror="this.remove()"><span>' + brand + '</span></a>' +
    '<nav class="nav" aria-label="Main"><a href="home.html">Home</a><a href="shop.html">Shop</a><a href="track.html">Track order</a><a href="page.html?p=contact">Contact</a></nav>' +
    '<form class="srch" action="shop.html"><input name="q" type="search" placeholder="Search clothes" aria-label="Search products"></form>' +
    '<a class="cartlink" href="cart.html" aria-label="Cart">Cart <b id="cbadge">0</b></a></div></header>';
  var links = '';
  if (s.phone) links += '<a href="tel:' + esc(s.phone.replace(/[^\d+]/g, '')) + '">Call ' + esc(s.phone) + '</a>';
  if (s.whatsapp) links += '<a href="https://wa.me/' + esc(s.whatsapp.replace(/\D/g, '')) + '" target="_blank" rel="noopener">WhatsApp</a>';
  if (s.email) links += '<a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a>';
  if (s.facebook) links += '<a href="' + esc(s.facebook) + '" target="_blank" rel="noopener">Facebook</a>';
  if (s.instagram) links += '<a href="' + esc(s.instagram) + '" target="_blank" rel="noopener">Instagram</a>';
  $('bottom').innerHTML = '<footer class="ft"><div class="wrap"><div class="ft-in"><div><h4>' + brand + '</h4><p>' + esc(s.address || 'Online clothing store.') + '</p></div>' +
    '<div><h4>Help</h4><a href="page.html?p=about">About us</a><a href="page.html?p=contact">Contact us</a><a href="page.html?p=returns">Return &amp; refund</a><a href="page.html?p=privacy">Privacy policy</a><a href="page.html?p=terms">Terms &amp; conditions</a></div>' +
    '<div><h4>Reach us</h4>' + (links || '<span>Contact details coming soon.</span>') + '</div></div><small>© ' + new Date().getFullYear() + ' ' + brand + '</small></div></footer>';
  badge();
}

function card(p) {
  var img = p.images[0];
  var disc = p.discount_price != null && p.discount_price < p.selling_price;
  return '<a class="card" href="product.html?id=' + encodeURIComponent(p.product_id) + '"><div class="im">' +
    (img ? '<img src="' + esc(img) + '" alt="' + esc(p.name) + '" loading="lazy">' : '<div class="ph">' + esc(p.name.charAt(0)) + '</div>') +
    (!p.in_stock ? '<span class="tagb dark">Sold out</span>' : (disc ? '<span class="tagb">Sale</span>' : '')) + '</div>' +
    '<h3>' + esc(p.name) + '</h3>' + cardPrice(p) + '</a>';
}
function grid(list, emptyText) {
  return list.length ? '<div class="grid">' + list.map(card).join('') + '</div>' : '<p class="empty">' + esc(emptyText) + '</p>';
}
function showError(msg) { $('app').innerHTML = '<div class="wrap"><p class="note err" role="alert" style="margin-top:30px">' + esc(msg) + '</p></div>'; }

/* ---------- Home ---------- */
function pageHome(cat) {
  var s = cat.settings, brand = esc(s.brand_name || 'TEXFINITY');
  var tops = cat.categories.filter(function (c) { return !c.parent_id; });
  var feat = cat.products.filter(function (p) { return p.featured; }).slice(0, 8);
  var fresh = cat.products.slice().sort(function (a, b) { return b.created_ts - a.created_ts; }).slice(0, 8);
  $('app').innerHTML = '<section class="hero"><div class="wrap"><h1>Clothes made to be worn on repeat.</h1><p>New pieces from ' + brand + '. Pick your size and color, order in minutes.</p><a class="btn" href="shop.html">Shop now</a></div></section>' +
    '<div class="wrap">' +
    (tops.length ? '<section class="sec"><div class="sec-h"><h2>Shop by category</h2></div><div class="chips">' + tops.map(function (c) { return '<a class="chip" href="shop.html?cat=' + encodeURIComponent(c.category_id) + '">' + esc(c.name) + '</a>'; }).join('') + '</div></section>' : '') +
    (feat.length ? '<section class="sec"><div class="sec-h"><h2>Featured</h2><a href="shop.html">View all</a></div>' + grid(feat, '') + '</section>' : '') +
    '<section class="sec"><div class="sec-h"><h2>New arrivals</h2><a href="shop.html">View all</a></div>' + grid(fresh, 'Products are coming soon.') + '</section></div>';
}

/* ---------- Shop ---------- */
function pageShop(cat) {
  var qs = new URLSearchParams(location.search);
  var tops = cat.categories.filter(function (c) { return !c.parent_id; });
  var sizes = uniq([].concat.apply([], cat.products.map(function (p) { return p.variants.map(function (v) { return v.size; }); }))).filter(Boolean);
  var colors = uniq([].concat.apply([], cat.products.map(function (p) { return p.variants.map(function (v) { return v.color; }); }))).filter(Boolean);
  function opts(list, sel, all) { return '<option value="">' + all + '</option>' + list.map(function (x) { var v = x.id || x, n = x.name || x; return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join(''); }
  var cid = qs.get('cat') || '', sub = cid && cat.categories.filter(function (c) { return c.category_id === cid; })[0];
  var topSel = sub && sub.parent_id ? sub.parent_id : cid, subSel = sub && sub.parent_id ? cid : '';
  $('app').innerHTML = '<div class="wrap"><h1 style="margin-top:28px;font-size:2.2rem">Shop</h1><div class="filters">' +
    '<input type="search" id="f-q" placeholder="Search" aria-label="Search" value="' + esc(qs.get('q') || '') + '">' +
    '<select id="f-cat" aria-label="Category">' + opts(tops.map(function (c) { return { id: c.category_id, name: c.name }; }), topSel, 'All categories') + '</select>' +
    '<select id="f-sub" aria-label="Subcategory"></select>' +
    '<select id="f-size" aria-label="Size">' + opts(sizes, '', 'Any size') + '</select>' +
    '<select id="f-color" aria-label="Color">' + opts(colors, '', 'Any color') + '</select>' +
    '<select id="f-sort" aria-label="Sort"><option value="new">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select>' +
    '<label class="chk"><input type="checkbox" id="f-stock"> In stock only</label></div>' +
    '<p class="muted" id="f-count" aria-live="polite"></p><div id="f-out"></div></div>';
  function drawSub() {
    var t = $('f-cat').value;
    var subs = cat.categories.filter(function (c) { return c.parent_id === t && t; }).map(function (c) { return { id: c.category_id, name: c.name }; });
    $('f-sub').innerHTML = opts(subs, subSel, 'All subcategories'); $('f-sub').classList.toggle('hidden', !subs.length);
  }
  function minPrice(p) { return Math.min.apply(null, p.variants.map(function (v) { return priceInfo(p, v).unit; }).concat([priceInfo(p).unit])); }
  function draw() {
    var q = $('f-q').value.trim().toLowerCase(), t = $('f-cat').value, s = $('f-sub').value, sz = $('f-size').value, co = $('f-color').value;
    var list = cat.products.filter(function (p) {
      if (q && (p.name + ' ' + (p.description || '') + ' ' + (p.fabric || '') + ' ' + (p.style || '')).toLowerCase().indexOf(q) < 0) return false;
      if (s) { if (p.subcategory_id !== s) return false; } else if (t && p.category_id !== t) return false;
      if ($('f-stock').checked && !p.in_stock) return false;
      if (sz || co) { if (!p.variants.some(function (v) { return (!sz || v.size === sz) && (!co || v.color === co) && v.available; })) return false; }
      return true;
    });
    var so = $('f-sort').value;
    list.sort(function (a, b) { return so === 'low' ? minPrice(a) - minPrice(b) : so === 'high' ? minPrice(b) - minPrice(a) : b.created_ts - a.created_ts; });
    $('f-count').textContent = list.length + ' product' + (list.length === 1 ? '' : 's');
    $('f-out').innerHTML = grid(list, 'No products match. Try clearing a filter.');
  }
  drawSub();
  $('f-cat').onchange = function () { subSel = ''; drawSub(); draw(); };
  ['f-q', 'f-sub', 'f-size', 'f-color', 'f-sort', 'f-stock'].forEach(function (id) { $(id).addEventListener(id === 'f-q' ? 'input' : 'change', draw); });
  draw();
}

/* ---------- Product ---------- */
function pageProduct(cat) {
  var id = new URLSearchParams(location.search).get('id');
  var p = cat.products.filter(function (x) { return x.product_id === id; })[0];
  if (!p) { $('app').innerHTML = '<div class="wrap"><p class="empty" style="padding:50px 0">This product is not available. <a href="shop.html"><b>Back to shop</b></a></p></div>'; return; }
  var brand = cat.settings.brand_name || 'TEXFINITY';
  document.title = p.name + ' — ' + brand;
  var sizes = uniq(p.variants.map(function (v) { return v.size; })), colors = uniq(p.variants.map(function (v) { return v.color; }));
  var hasSize = sizes.some(Boolean), hasColor = colors.some(Boolean);
  var sel = { size: sizes.length === 1 ? sizes[0] : '', color: colors.length === 1 ? colors[0] : '' };
  var qty = 1, shown = 0;

  function current() {
    if ((hasSize && !sel.size) || (hasColor && !sel.color)) return null;
    return p.variants.filter(function (v) { return v.size === sel.size && v.color === sel.color; })[0] || null;
  }
  function ok(v, key, val) {
    var other = key === 'size' ? sel.color : sel.size, ok2 = key === 'size' ? 'color' : 'size';
    return v[key] === val && v.available && (!other || v[ok2] === other);
  }
  function optBtns(key, list) {
    return list.map(function (x) {
      var en = p.variants.some(function (v) { return ok(v, key, x); });
      return '<button type="button" data-k="' + key + '" data-v="' + esc(x) + '" aria-pressed="' + (sel[key] === x) + '"' + (en ? '' : ' disabled') + '>' + esc(x) + '</button>';
    }).join('');
  }
  var imgs = p.images;
  $('app').innerHTML = '<div class="wrap"><div class="pd"><div class="gal"><div class="main" id="g-main"></div><div class="thumbs" id="g-th"></div></div><div id="pd-info"></div></div></div>';
  function drawGallery() {
    $('g-main').innerHTML = imgs.length ? '<img src="' + esc(imgs[shown]) + '" alt="' + esc(p.name) + '">' : '<div class="ph" style="display:grid;place-items:center;height:100%;font-size:4rem;color:#aab0be">' + esc(p.name.charAt(0)) + '</div>';
    $('g-th').innerHTML = imgs.length > 1 ? imgs.map(function (u, i) { return '<button type="button" data-i="' + i + '" aria-label="Image ' + (i + 1) + '" aria-current="' + (i === shown) + '"><img src="' + esc(u) + '" alt=""></button>'; }).join('') : '';
  }
  $('g-th').onclick = function (e) { var b = e.target.closest('[data-i]'); if (b) { shown = Number(b.dataset.i); drawGallery(); } };

  function drawInfo() {
    var v = current(), pr = priceInfo(p, v), stockTxt = '', cls = '';
    if (v) { if (!v.available) { stockTxt = 'Sold out'; cls = 'out'; } else if (v.stock <= 5) { stockTxt = 'Only ' + v.stock + ' left'; cls = 'low'; } else { stockTxt = 'In stock'; cls = 'ok'; } }
    else if (!p.in_stock) { stockTxt = 'Sold out'; cls = 'out'; }
    if (v && qty > v.stock) qty = Math.max(1, v.stock);
    var priceHtml = (pr.unit < pr.orig) ? '<s class="muted">' + taka(pr.orig) + '</s> ' + taka(pr.unit) : taka(pr.unit);
    var can = v && v.available;
    $('pd-info').innerHTML = '<h1>' + esc(p.name) + '</h1><div class="big">' + (v ? '<span class="price">' + priceHtml + '</span>' : cardPrice(p)) + '</div>' +
      (stockTxt ? '<div class="stock ' + cls + '">' + stockTxt + '</div>' : '') +
      (hasSize ? '<div class="opt"><h4>Size</h4><div class="opts" id="o-size">' + optBtns('size', sizes) + '</div></div>' : '') +
      (hasColor ? '<div class="opt"><h4>Color</h4><div class="opts" id="o-color">' + optBtns('color', colors) + '</div></div>' : '') +
      '<div class="opt"><h4>Quantity</h4><div class="qty"><button type="button" id="q-m" aria-label="Less">−</button><input id="q-i" inputmode="numeric" value="' + qty + '" aria-label="Quantity"><button type="button" id="q-p" aria-label="More">+</button></div></div>' +
      '<div class="acts"><button class="btn thread' + (can ? '' : ' off') + '" id="b-buy"' + (can ? '' : ' aria-disabled="true"') + '>Buy now</button><button class="btn ghost' + (can ? '' : ' off') + '" id="b-add"' + (can ? '' : ' aria-disabled="true"') + '>Add to cart</button></div>' +
      '<p class="muted" id="pd-hint" style="font-size:.9rem;margin:8px 0 0">' + (v ? '' : ((hasSize || hasColor) && p.in_stock ? 'Choose ' + [hasSize && !sel.size ? 'a size' : '', hasColor && !sel.color ? 'a color' : ''].filter(Boolean).join(' and ') + ' first.' : '')) + '</p>' +
      '<div class="info">' + [['Fabric', p.fabric], ['Fit', p.fit], ['Style', p.style], ['Unit', p.unit], ['SKU', v ? v.sku : '']].filter(function (r) { return r[1]; }).map(function (r) { return '<div><span class="muted">' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('') + '</div>' +
      (p.description ? '<p class="desc">' + esc(p.description) + '</p>' : '') +
      '<div class="share"><button type="button" id="s-copy">Copy link</button><a href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(location.href) + '" target="_blank" rel="noopener">Share on Facebook</a></div>';
    ['o-size', 'o-color'].forEach(function (oid) {
      var box = $(oid); if (!box) return;
      box.onclick = function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; var k = b.dataset.k; sel[k] = sel[k] === b.dataset.v ? '' : b.dataset.v; drawInfo(); };
    });
    function setQ(n) { var max = v ? v.stock : 99; qty = Math.max(1, Math.min(max, n || 1)); $('q-i').value = qty; }
    $('q-m').onclick = function () { setQ(qty - 1); }; $('q-p').onclick = function () { setQ(qty + 1); };
    $('q-i').onchange = function () { setQ(parseInt($('q-i').value, 10)); };
    function go(buy) {
      var cv = current();
      if (!cv || !cv.available) { toast('Please choose an available size and color.'); return; }
      addToCart(cv.variant_id, p.product_id, qty, cv.stock);
      if (buy) location.href = 'cart.html'; else toast('Added to cart');
    }
    $('b-add').onclick = function () { go(false); }; $('b-buy').onclick = function () { go(true); };
    $('s-copy').onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(function () { toast('Link copied. Paste it in Facebook or your Instagram bio.'); }); };
  }
  drawGallery(); drawInfo();
}

/* ---------- Cart ---------- */
async function pageCart() {
  var cat = await catalog(true);
  var s = cat.settings, zones = s.delivery_zones || [], thr = Number(s.free_delivery_threshold) || 0;
  var zoneIdx = 0; try { zoneIdx = Math.min(zones.length - 1, Math.max(0, Number(localStorage.getItem('tx_zone')) || 0)); } catch (e) {}
  function build() {
    var notes = [], lines = [], cart = getCart(), keep = [];
    cart.forEach(function (it) {
      var p = cat.products.filter(function (x) { return x.product_id === it.p; })[0];
      var v = p && p.variants.filter(function (x) { return x.variant_id === it.v; })[0];
      if (!p || !v) { notes.push('An item is no longer sold and was removed from your cart.'); return; }
      if (v.available && it.q > v.stock) { it.q = v.stock; notes.push('Only ' + v.stock + ' of "' + p.name + '" available. Quantity updated.'); }
      keep.push(it); lines.push({ it: it, p: p, v: v, pr: priceInfo(p, v) });
    });
    if (keep.length !== cart.length || notes.length) saveCart(keep);
    return { lines: lines, notes: uniq(notes) };
  }
  function draw() {
    var b = build(), lines = b.lines;
    if (!lines.length) { $('app').innerHTML = '<div class="wrap"><h1 style="margin-top:28px;font-size:2.2rem">Your cart</h1><p class="empty">Your cart is empty.</p><a class="btn" href="shop.html">Continue shopping</a></div>'; return; }
    var sub = 0, disc = 0, bad = false;
    lines.forEach(function (l) { if (l.v.available) { sub += l.pr.orig * l.it.q; disc += (l.pr.orig - l.pr.unit) * l.it.q; } else bad = true; });
    var net = sub - disc, free = thr > 0 && net >= thr, z = zones[zoneIdx], ship = zones.length ? (free ? 0 : z.charge) : 0, grand = net + ship;
    $('app').innerHTML = '<div class="wrap"><h1 style="margin-top:28px;font-size:2.2rem">Your cart</h1>' +
      b.notes.map(function (n) { return '<p class="note" role="alert">' + esc(n) + '</p>'; }).join('') +
      '<div class="cart"><div>' + lines.map(function (l) {
        var img = l.p.images[0], opt = [l.v.size, l.v.color].filter(Boolean).join(' / ');
        return '<div class="line">' + (img ? '<img src="' + esc(img) + '" alt="">' : '<div class="ph"></div>') + '<div><h3><a href="product.html?id=' + encodeURIComponent(l.p.product_id) + '">' + esc(l.p.name) + '</a></h3>' +
          '<div class="muted">' + esc(opt) + '</div><div class="price">' + (l.pr.unit < l.pr.orig ? '<s>' + taka(l.pr.orig) + '</s>' : '') + taka(l.pr.unit) + '</div>' +
          (l.v.available ? '<div class="row"><div class="qty"><button data-m="' + esc(l.v.variant_id) + '" aria-label="Less">−</button><input value="' + l.it.q + '" readonly aria-label="Quantity"><button data-p="' + esc(l.v.variant_id) + '" aria-label="More">+</button></div><button class="linkbtn" data-r="' + esc(l.v.variant_id) + '">Remove</button></div>'
            : '<p class="note err">Sold out. <button class="linkbtn" data-r="' + esc(l.v.variant_id) + '">Remove</button></p>') + '</div></div>';
      }).join('') + '</div>' +
      '<aside class="sum" aria-label="Order summary"><h2 style="font-size:1.3rem;margin-bottom:10px">Summary</h2>' +
      (zones.length ? '<label for="z-sel"><b>Delivery area</b></label><select id="z-sel">' + zones.map(function (zz, i) { return '<option value="' + i + '"' + (i === zoneIdx ? ' selected' : '') + '>' + esc(zz.name) + ' — ' + taka(zz.charge) + '</option>'; }).join('') + '</select>' : '') +
      '<div class="r"><span>Subtotal</span><span>' + taka(sub) + '</span></div>' +
      '<div class="r"><span>Discount</span><span>' + (disc ? '−' + taka(disc) : taka(0)) + '</span></div>' +
      '<div class="r"><span>Delivery</span><span>' + (zones.length ? (free ? 'Free' : taka(ship)) : 'At checkout') + '</span></div>' +
      (thr > 0 && !free && zones.length ? '<p class="muted" style="font-size:.85rem;margin:2px 0">Free delivery on orders of ' + taka(thr) + ' or more.</p>' : '') +
      '<div class="r t"><span>Total</span><span>' + taka(grand) + '</span></div>' +
      (bad ? '<p class="note err">Remove sold-out items to continue.</p>' : '') +
      (bad ? '<button class="btn block off" disabled style="margin-top:14px">Checkout</button>' : '<a class="btn block" href="checkout.html" style="margin-top:14px">Checkout</a>') +
      '<a class="btn ghost block" href="shop.html" style="margin-top:10px">Continue shopping</a></aside></div></div>';
    var zs = $('z-sel'); if (zs) zs.onchange = function () { zoneIdx = Number(zs.value); try { localStorage.setItem('tx_zone', zoneIdx); } catch (e) {} draw(); };
    $('app').onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var c = getCart();
      function find(id) { return c.filter(function (x) { return x.v === id; })[0]; }
      if (t.dataset.r) { saveCart(c.filter(function (x) { return x.v !== t.dataset.r; })); draw(); }
      else if (t.dataset.m) { var a = find(t.dataset.m); if (a && a.q > 1) { a.q--; saveCart(c); draw(); } }
      else if (t.dataset.p) {
        var bb = find(t.dataset.p), ln = lines.filter(function (l) { return l.v.variant_id === t.dataset.p; })[0];
        if (bb && ln && bb.q < ln.v.stock) { bb.q++; saveCart(c); draw(); } else toast('No more stock available.');
      }
    };
  }
  draw();
}

/* ---------- Info pages (edit the text below to match your business) ---------- */
function pagesText(s) {
  var b = esc(s.brand_name || 'TEXFINITY');
  return {
    about: ['About us', '<p>' + b + ' is an online clothing brand. We design and sell everyday clothes and deliver them across Bangladesh.</p><p>Every piece is listed with real sizes and colors, so you can see what is in stock before you order.</p>'],
    contact: ['Contact us', '<p>Questions about an order or a size? Reach us here.</p><ul>' + (s.phone ? '<li>Call: <a href="tel:' + esc(s.phone.replace(/[^\d+]/g, '')) + '">' + esc(s.phone) + '</a></li>' : '') +
      (s.whatsapp ? '<li>WhatsApp: <a href="https://wa.me/' + esc(s.whatsapp.replace(/\D/g, '')) + '" target="_blank" rel="noopener">' + esc(s.whatsapp) + '</a></li>' : '') +
      (s.email ? '<li>Email: <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></li>' : '') + (s.address ? '<li>Address: ' + esc(s.address) + '</li>' : '') + '</ul>'],
    privacy: ['Privacy policy', '<p>We collect only what we need to deliver your order: your name, phone number, address and order details.</p><h3>How we use it</h3><p>To confirm and deliver orders, contact you about them, and handle returns. We pass your name, phone and address to our courier only for delivery.</p><h3>What we do not do</h3><p>We do not sell your information. We do not store card details.</p><h3>Your choices</h3><p>Contact us any time to correct or delete your details.</p>'],
    terms: ['Terms &amp; conditions', '<p>By ordering from ' + b + ' you agree to these terms.</p><h3>Orders</h3><p>An order is confirmed when we contact you or send a confirmation. We may cancel an order if an item is out of stock or the details cannot be verified.</p><h3>Prices</h3><p>Prices are in Bangladeshi Taka. Delivery charges are shown before you order.</p><h3>Payment</h3><p>You can pay by the methods shown at checkout. Mobile payments are checked by our team before the order is processed.</p>'],
    returns: ['Return &amp; refund policy', '<p>If something is wrong with your order, tell us as soon as you receive it.</p><h3>Returns</h3><p>Contact us within 3 days of delivery. Items must be unused, unwashed and in their original condition.</p><h3>Exchanges</h3><p>If the size or color does not suit, we can exchange it when stock is available.</p><h3>Refunds</h3><p>After we receive and check the item, we refund the product price by the same method you paid. Delivery charges are not refunded unless the mistake is ours.</p>']
  };
}
function pageInfo(cat) {
  var key = new URLSearchParams(location.search).get('p') || 'about', t = pagesText(cat.settings)[key] || pagesText(cat.settings).about;
  document.title = t[0].replace(/&amp;/g, '&') + ' — ' + (cat.settings.brand_name || 'TEXFINITY');
  $('app').innerHTML = '<div class="wrap"><article class="page"><h1>' + t[0] + '</h1>' + t[1] + '</article></div>';
}


/* ---------- Checkout ---------- */
var DIVISIONS = ['Barishal', 'Chattogram', 'Dhaka', 'Khulna', 'Mymensingh', 'Rajshahi', 'Rangpur', 'Sylhet'];
var MOBILE_PAY = ['bkash', 'nagad', 'rocket', 'upay'];

function field(id, label, val, opt) {
  opt = opt || {};
  return '<div><label for="' + id + '">' + label + (opt.optional ? ' <span class="muted">(optional)</span>' : '') + '</label><input id="' + id + '" type="' + (opt.type || 'text') + '" value="' + esc(val || '') + '"' +
    (opt.inputmode ? ' inputmode="' + opt.inputmode + '"' : '') + (opt.auto ? ' autocomplete="' + opt.auto + '"' : '') + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : '') + '></div>';
}

async function pageCheckout() {
  var cat = await catalog(true);
  var s = cat.settings, zones = s.delivery_zones || [], thr = Number(s.free_delivery_threshold) || 0;
  var methods = (s.payment_methods || []).filter(function (m) { return m.enabled; });
  var lines = [], bad = false;
  getCart().forEach(function (it) {
    var p = cat.products.filter(function (x) { return x.product_id === it.p; })[0];
    var v = p && p.variants.filter(function (x) { return x.variant_id === it.v; })[0];
    if (!p || !v || !v.available || it.q > v.stock) { bad = true; return; }
    lines.push({ it: it, p: p, v: v, pr: priceInfo(p, v) });
  });
  if (!lines.length || bad) {
    $('app').innerHTML = '<div class="wrap"><h1 style="margin-top:28px;font-size:2.2rem">Checkout</h1><p class="empty">' + (bad ? 'Some items in your cart changed or sold out.' : 'Your cart is empty.') + '</p><a class="btn" href="cart.html">Go to cart</a></div>';
    return;
  }
  if (!methods.length) { showError('No payment method is available right now. Please call us to order.'); return; }
  var zoneIdx = 0; try { zoneIdx = Math.min(Math.max(zones.length - 1, 0), Math.max(0, Number(localStorage.getItem('tx_zone')) || 0)); } catch (e) {}
  var saved = {}; try { saved = JSON.parse(localStorage.getItem('tx_cust') || '{}'); } catch (e) {}
  var payId = methods[0].id;

  function totals() {
    var sub = 0, disc = 0;
    lines.forEach(function (l) { sub += l.pr.orig * l.it.q; disc += (l.pr.orig - l.pr.unit) * l.it.q; });
    var net = sub - disc, free = thr > 0 && net >= thr, z = zones[zoneIdx], ship = zones.length ? (free ? 0 : z.charge) : 0;
    return { sub: sub, disc: disc, ship: ship, free: free, grand: net + ship };
  }
  function summary() {
    var t = totals();
    $('co-sum').innerHTML = '<h2 style="font-size:1.3rem;margin-bottom:10px">Order summary</h2>' +
      lines.map(function (l) { return '<div class="r"><span>' + esc(l.p.name) + ' <span class="muted">' + esc([l.v.size, l.v.color].filter(Boolean).join(' / ')) + ' × ' + l.it.q + '</span></span><span>' + taka(l.pr.unit * l.it.q) + '</span></div>'; }).join('') +
      '<div class="r" style="border-top:1px solid var(--line);margin-top:8px"><span>Subtotal</span><span>' + taka(t.sub) + '</span></div>' +
      '<div class="r"><span>Discount</span><span>' + (t.disc ? '−' + taka(t.disc) : taka(0)) + '</span></div>' +
      '<div class="r"><span>Delivery</span><span>' + (t.free ? 'Free' : taka(t.ship)) + '</span></div>' +
      '<div class="r t"><span>Total</span><span>' + taka(t.grand) + '</span></div>';
    payInfo();
  }
  function payInfo() {
    var m = methods.filter(function (x) { return x.id === payId; })[0], t = totals(), box = $('pay-info');
    if (MOBILE_PAY.indexOf(m.id) >= 0) {
      box.innerHTML = '<p>Send <b>' + taka(t.grand) + '</b> to <b>' + esc(m.label) + ' ' + esc(m.number) + '</b>' + (m.note ? ' (' + esc(m.note) + ')' : '') + ', then enter the Transaction ID below. We check it before confirming your order.</p>' +
        '<div class="two">' + field('c-txn', 'Transaction ID', '', { ph: 'e.g. 8N7A6D5C' }) + field('c-payer', 'Number you paid from', '', { optional: true, type: 'tel', inputmode: 'tel' }) + '</div>';
    } else {
      box.innerHTML = '<p class="muted">' + (m.id === 'cod' ? 'Pay in cash when your order is delivered.' : 'Pay in cash when you pick up your order.') + (m.note ? ' ' + esc(m.note) : '') + '</p>';
    }
  }
  $('app').innerHTML = '<div class="wrap"><h1 style="margin-top:28px;font-size:2.2rem">Checkout</h1><form id="co" class="cart" novalidate><div>' +
    '<fieldset><legend>Your details</legend><div class="two">' + field('c-name', 'Full name', saved.name, { auto: 'name' }) + field('c-mobile', 'Mobile number', saved.mobile, { type: 'tel', inputmode: 'tel', auto: 'tel', ph: '01XXXXXXXXX' }) +
    field('c-alt', 'Alternative mobile', saved.alt_mobile, { optional: true, type: 'tel', inputmode: 'tel' }) + field('c-mail', 'Email', saved.email, { optional: true, type: 'email', auto: 'email' }) + '</div></fieldset>' +
    '<fieldset><legend>Delivery address</legend><div class="two"><div><label for="c-div">Division</label><select id="c-div"><option value="">Choose…</option>' + DIVISIONS.map(function (d) { return '<option' + (d === saved.division ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></div>' +
    field('c-dist', 'District', saved.district) + field('c-upz', 'Upazila / Thana', saved.upazila) + field('c-area', 'Area / Locality', saved.area) +
    field('c-road', 'Road / Street', saved.road) + field('c-house', 'House / Building / Flat', saved.house) + field('c-postal', 'Postal code', saved.postal, { optional: true, inputmode: 'numeric' }) +
    field('c-map', 'Google Maps location link', '', { optional: true, type: 'url', ph: 'https://maps.google.com/…' }) + '</div>' +
    '<label for="c-ins">Delivery instructions <span class="muted">(optional)</span></label><input id="c-ins" type="text" maxlength="300"></fieldset>' +
    '<fieldset><legend>Payment</legend>' + methods.map(function (m, i) { return '<label class="payopt"><input type="radio" name="pay" value="' + esc(m.id) + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(m.label) + '</label>'; }).join('') + '<div id="pay-info"></div></fieldset>' +
    '<div class="hp" aria-hidden="true"><label>Leave empty<input id="c-web" tabindex="-1" autocomplete="off"></label></div></div>' +
    '<aside class="sum"><div id="co-sum"></div>' + (zones.length ? '<label for="z-sel"><b>Delivery area</b></label><select id="z-sel">' + zones.map(function (z, i) { return '<option value="' + i + '"' + (i === zoneIdx ? ' selected' : '') + '>' + esc(z.name) + ' — ' + taka(z.charge) + '</option>'; }).join('') + '</select>' : '') +
    '<p class="note err hidden" id="co-msg" role="alert"></p><button class="btn block thread" type="submit" id="co-go" style="margin-top:12px">Place order</button>' +
    '<a class="btn ghost block" href="cart.html" style="margin-top:10px">Back to cart</a></aside></form></div>';
  summary();
  var zs = $('z-sel'); if (zs) zs.onchange = function () { zoneIdx = Number(zs.value); try { localStorage.setItem('tx_zone', zoneIdx); } catch (e) {} summary(); };
  [].forEach.call(document.querySelectorAll('input[name=pay]'), function (r) { r.onchange = function () { payId = r.value; payInfo(); }; });

  $('co').onsubmit = async function (e) {
    e.preventDefault();
    var msg = $('co-msg'), btn = $('co-go'); msg.classList.add('hidden');
    function v(id) { var x = $(id); return x ? x.value.trim() : ''; }
    var cust = { name: v('c-name'), mobile: v('c-mobile'), alt_mobile: v('c-alt'), email: v('c-mail'), division: v('c-div'), district: v('c-dist'), upazila: v('c-upz'), area: v('c-area'), road: v('c-road'), house: v('c-house'), postal: v('c-postal'), map_link: v('c-map'), instructions: v('c-ins') };
    btn.disabled = true; btn.textContent = 'Placing order…';
    try {
      var r = await api('placeOrder', { customer: cust, zone: zones.length ? zones[zoneIdx].name : '', payment_method: payId, transaction_id: v('c-txn'), payer_number: v('c-payer'), website: v('c-web'),
        items: lines.map(function (l) { return { variant_id: l.v.variant_id, qty: l.it.q }; }) });
      try { sessionStorage.setItem('tx_last_order', JSON.stringify(r)); localStorage.setItem('tx_cust', JSON.stringify(Object.assign({}, cust, { instructions: '', map_link: '' }))); } catch (er) {}
      saveCart([]);
      location.href = 'order.html';
    } catch (err) {
      msg.textContent = err.message; msg.classList.remove('hidden'); msg.scrollIntoView({ block: 'center' });
      btn.disabled = false; btn.textContent = 'Place order';
    }
  };
}

/* ---------- Order confirmation + tracking ---------- */
function orderBlock(o) {
  return '<div class="sum" style="margin-top:18px"><h2 style="font-size:1.2rem;margin-bottom:8px">Order ' + esc(o.order_id) + '</h2>' +
    o.items.map(function (i) { return '<div class="r"><span>' + esc(i.name) + ' <span class="muted">' + esc([i.size, i.color].filter(Boolean).join(' / ')) + ' × ' + i.qty + '</span></span><span>' + taka(i.total) + '</span></div>'; }).join('') +
    '<div class="r" style="border-top:1px solid var(--line);margin-top:8px"><span>Subtotal</span><span>' + taka(o.subtotal) + '</span></div>' +
    '<div class="r"><span>Discount</span><span>' + (o.discount ? '−' + taka(o.discount) : taka(0)) + '</span></div>' +
    '<div class="r"><span>Delivery</span><span>' + (o.delivery_charge ? taka(o.delivery_charge) : 'Free') + '</span></div>' +
    '<div class="r t"><span>Total</span><span>' + taka(o.grand_total) + '</span></div>' +
    '<p class="muted" style="margin:10px 0 0">Payment: ' + esc(o.payment_label) + ' · ' + esc(o.payment_status) + '<br>Deliver to: ' + esc(o.customer_name) + ', ' + esc(o.address) + '</p></div>';
}

function pageOrder() {
  var r = null; try { r = JSON.parse(sessionStorage.getItem('tx_last_order') || 'null'); } catch (e) {}
  if (!r) { $('app').innerHTML = '<div class="wrap"><p class="empty" style="padding:50px 0">Looking for your order? <a href="track.html"><b>Track an order</b></a></p></div>'; return; }
  var o = r.order, mobilePay = MOBILE_PAY.indexOf(o.payment_method) >= 0;
  $('app').innerHTML = '<div class="wrap"><div class="page" style="max-width:640px"><p class="muted" style="margin-bottom:6px">Thank you</p><h1>Your order is placed</h1>' +
    '<p>Your order number is <span class="oid">' + esc(o.order_id) + '</span>. Keep it to track your order.</p>' +
    '<p>' + (mobilePay ? 'We will check your payment, then confirm your order.' : 'We will call or message you to confirm your order.') + '</p>' + orderBlock(o) +
    '<p style="margin-top:18px"><a class="btn" href="track.html?id=' + encodeURIComponent(o.order_id) + '">Track this order</a> <a class="btn ghost" href="shop.html">Keep shopping</a></p></div></div>';
}

function pageTrack() {
  var qs = new URLSearchParams(location.search), saved = {}, last = null;
  try { saved = JSON.parse(localStorage.getItem('tx_cust') || '{}'); last = JSON.parse(sessionStorage.getItem('tx_last_order') || 'null'); } catch (e) {}
  var id = qs.get('id') || (last && last.order.order_id) || '';
  $('app').innerHTML = '<div class="wrap"><div class="page" style="max-width:640px"><h1>Track your order</h1><p>Enter your order number and the mobile number you used when ordering.</p>' +
    '<form id="tk" class="two" style="margin-top:12px">' + field('t-id', 'Order number', id, { ph: 'TX261212-ABCD' }) + field('t-mob', 'Mobile number', saved.mobile, { type: 'tel', inputmode: 'tel' }) +
    '<div style="grid-column:1/-1"><button class="btn" type="submit" id="t-go">Track order</button></div></form><p class="note err hidden" id="t-msg" role="alert"></p><div id="t-out"></div></div></div>';
  $('tk').onsubmit = async function (e) {
    e.preventDefault();
    var msg = $('t-msg'), btn = $('t-go'); msg.classList.add('hidden'); $('t-out').innerHTML = '';
    btn.disabled = true; btn.textContent = 'Checking…';
    try {
      var r = await api('trackOrder', { order_id: $('t-id').value, mobile: $('t-mob').value });
      var o = r.order, steps = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered'], at = steps.indexOf(o.status);
      var stop = o.status === 'Cancelled' || o.status === 'Returned';
      $('t-out').innerHTML = '<div style="margin-top:20px">' + (stop ? '<p class="note err">This order is ' + esc(o.status.toLowerCase()) + '.</p>' :
        '<ol class="steps">' + steps.map(function (st, i) { return '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '">' + st + '</li>'; }).join('') + '</ol>') +
        orderBlock(o) + (r.timeline.length ? '<h3 style="margin-top:20px">Updates</h3><ul>' + r.timeline.map(function (t) { return '<li>' + esc(t.time) + ' — ' + esc(t.label) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    } catch (err) { msg.textContent = err.message; msg.classList.remove('hidden'); }
    btn.disabled = false; btn.textContent = 'Track order';
  };
  if (id && saved.mobile) $('tk').dispatchEvent(new Event('submit', { cancelable: true }));
}

/* ---------- boot ---------- */
(async function () {
  var page = document.body.dataset.page;
  chrome();
  try {
    var cat = await catalog(false);
    chrome();
    if (page === 'cart') return pageCart();
    if (page === 'checkout') return pageCheckout();
    ({ home: pageHome, shop: pageShop, product: pageProduct, page: pageInfo, order: pageOrder, track: pageTrack }[page] || pageHome)(cat);
  } catch (e) { showError(e.message); }
})();
})();
