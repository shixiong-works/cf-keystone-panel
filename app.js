// 节点面板 —— 纯前端，管理带钥匙小口的后端。
// 钥匙只存在浏览器 localStorage；调用后端小口时放在请求头 x-k 里，只发给后端自己的域名。
// 后端小口（挂在订阅路径之下）：/0 看状态 /1 读配置 /2 写配置 /3 回滚。
(function () {
  'use strict';
  var STORE_KEY = 'keystone-panel-backends-v1';
  var META_KEY = 'keystone-panel-entry-meta-v1';
  var POOL_STALE_MS = 7 * 24 * 3600 * 1000; // 家宽池超过 7 天没刷新就标旧
  var backends = load();
  var entryMeta = loadMeta(); // { [后端id]: { parked: [{addr, note}], notes: {addr: note} } } —— 只存本地，不进后端
  var activeId = (function(){ try { var saved = localStorage.getItem('keystone-panel-active-v1'); if (saved && backends.some(function(b){return b.id===saved;})) return saved; } catch(e){} return backends.length ? backends[0].id : null; })();
  function setActive(id){ activeId=id; try{ localStorage.setItem('keystone-panel-active-v1', id||''); }catch(e){} }
  var cfgSnapshot = null; // 上次从后端读到/保存成功的配置：{prefIps: [], relay: [], subName: ''}
  var cfgHasPrev = null; // 后端有没有回滚副本：true/false/null(未知)

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw === null) {
        // 出厂预置：只放公开信息（名字+域名）。钥匙与订阅路径都是凭据，绝不写进公开页面，
        // 由用户本人在编辑里补齐一次，之后存在他自己的浏览器里。删掉后不会再自动出现。
        var seed = [{ id: 'bedrock', name: 'bedrock', domain: 'www.ji-keystone.ccwu.cc', key: '', subpath: '' }];
        localStorage.setItem(STORE_KEY, JSON.stringify(seed));
        return seed;
      }
      return JSON.parse(raw || '[]');
    } catch (e) { return []; }
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(backends)); }
  function loadMeta() { try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { return {}; } }
  function saveMeta() { localStorage.setItem(META_KEY, JSON.stringify(entryMeta)); }
  function metaFor(id) { if (!entryMeta[id]) entryMeta[id] = { parked: [], notes: {} }; return entryMeta[id]; }
  function uid() { return 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function active() { return backends.find(function (b) { return b.id === activeId; }) || null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function splitList(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function ready(b) { return b && b.key && b.subpath; }
  function needReady(b) {
    if (!b) { alert('先添加一个后端。'); return false; }
    if (!ready(b)) { alert('这个后端的钥匙和订阅路径还没补齐：到「后端列表」里点它的「修改」，填上后保存。'); return false; }
    return true;
  }

  // ---------- 后端小口调用 ----------
  function api(b, suffix, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', cache: 'no-store', headers: { 'x-k': b.key } };
    if (opts.body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch('https://' + b.domain + b.subpath + suffix, init).then(function (resp) {
      if (resp.status === 403) throw new Error('钥匙不对，或者这个后端还没升级到带管理口的版本。');
      if (!resp.ok) throw new Error('后端返回 HTTP ' + resp.status);
      return resp.json();
    }).catch(function (e) {
      if (e.message && (e.message.indexOf('钥匙') === 0 || e.message.indexOf('后端返回') === 0)) throw e;
      throw new Error('连不上后端（网络不通或域名不对）。');
    });
  }

  // 观察期倒计时（独享版功能）：后端记录里存了观察截止日才显示。
  function obsChip(b) {
    if (!b.obsUntil) return '';
    var end = new Date(b.obsUntil + 'T23:59:59');
    if (isNaN(end)) return '';
    var days = Math.ceil((end - Date.now()) / 86400000);
    if (days > 0) return '<span class="obs-chip' + (days <= 7 ? ' hot' : '') + '">观察还剩 ' + days + ' 天</span>';
    if (days === 0) return '<span class="obs-chip hot">观察期今天到期</span>';
    return '<span class="obs-chip">观察期已满</span>';
  }

  // ---------- 后端注册表 ----------
  function renderBackends() {
    var box = $('backend-list');
    if (!backends.length) { box.innerHTML = '<p class="muted">还没有后端，先在下面添加一个。</p>'; return; }
    box.innerHTML = '';
    backends.forEach(function (b) {
      var row = document.createElement('div');
      row.className = 'backend-row' + (b.id === activeId ? ' active' : '');
      row.innerHTML =
        '<span class="b-name">' + esc(b.name) + '</span>' +
        '<span class="b-domain">' + esc(b.domain) + '</span>' +
        '<span class="b-key">' + (ready(b) ? '钥匙：已保存（本地）' : '钥匙/订阅路径：待补齐') + '</span>' +
        obsChip(b) +
        '<span class="spacer"></span>' +
        '<button class="btn" data-act="select">' + (b.id === activeId ? '当前后端' : '设为当前') + '</button>' +
        '<button class="btn" data-act="edit">修改</button>' +
        '<button class="btn danger" data-act="del">删除</button>';
      row.querySelector('[data-act="select"]').onclick = function () { setActive(b.id); cfgSnapshot = null; cfgHasPrev = null; renderAll(); resetConfigCard(); };
      row.querySelector('[data-act="del"]').onclick = function () {
        if (!confirm('确定删除后端「' + b.name + '」吗？只删面板里的记录，不动后端。')) return;
        backends = backends.filter(function (x) { return x.id !== b.id; });
        if (activeId === b.id) setActive(backends.length ? backends[0].id : null);
        save(); cfgSnapshot = null; cfgHasPrev = null; renderAll(); resetConfigCard();
      };
      row.querySelector('[data-act="edit"]').onclick = function () { startEdit(row, b); };
      box.appendChild(row);
    });
  }

  // 逐项修改：改完点保存，不想要点取消，原值不动。
  function startEdit(row, b) {
    row.innerHTML =
      '<input data-f="name" value="' + esc(b.name) + '" placeholder="后端名字">' +
      '<input data-f="domain" value="' + esc(b.domain) + '" placeholder="Worker 域名">' +
      '<input data-f="key" type="password" value="' + esc(b.key) + '" placeholder="入口钥匙">' +
      '<input data-f="subpath" value="' + esc(b.subpath) + '" placeholder="订阅路径">' +
      '<input data-f="obsUntil" type="date" value="' + esc(b.obsUntil || '') + '" title="观察截止日（可选，独享版倒计时用）">' +
      '<span class="spacer"></span>' +
      '<button class="btn primary" data-act="save">保存</button>' +
      '<button class="btn" data-act="cancel">取消</button>';
    row.querySelector('[data-act="cancel"]').onclick = renderBackends;
    row.querySelector('[data-act="save"]').onclick = function () {
      var v = {};
      row.querySelectorAll('input').forEach(function (inp) { v[inp.dataset.f] = inp.value.trim(); });
      if (!v.name || !v.domain || !v.key || !v.subpath) { alert('四项都要填。'); return; }
      v.domain = v.domain.replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (v.subpath.charAt(0) !== '/') v.subpath = '/' + v.subpath;
      Object.assign(b, v);
      save(); renderBackends(); renderSubLine();
    };
  }

  $('add-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = {
      id: uid(),
      name: $('f-name').value.trim(),
      domain: $('f-domain').value.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''),
      key: $('f-key').value.trim(),
      subpath: $('f-subpath').value.trim()
    };
    if (!b.name || !b.domain || !b.key || !b.subpath) { alert('四项都要填。'); return; }
    if (b.subpath.charAt(0) !== '/') b.subpath = '/' + b.subpath;
    backends.push(b);
    setActive(b.id);
    save();
    e.target.reset();
    cfgSnapshot = null; cfgHasPrev = null;
    renderAll(); resetConfigCard();
  });

  // ---------- 后端清单备份（导出 / 导入） ----------
  // 钥匙只活在浏览器里：导出成一个文件随身带，换浏览器、换手机导入一次就全回来。
  $('btn-export').onclick = function () {
    if (!backends.length) { alert('还没有后端可备份。'); return; }
    var data = { app: 'keystone-panel', kind: 'backends-backup', version: 1, exportedAt: new Date().toISOString(), backends: backends };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'keystone-panel-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    $('backup-status').textContent = '已导出（' + backends.length + ' 个后端）。这个文件里有钥匙，收好，只放自己的设备里。';
  };

  $('btn-import').onclick = function () { $('import-file').click(); };
  $('import-file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    f.text().then(function (text) {
      var data;
      try { data = JSON.parse(text); } catch (e) { alert('这个文件读不了（不是备份文件）。'); return; }
      var list = Array.isArray(data) ? data : data.backends;
      if (!Array.isArray(list) || !list.length || !list.every(function (b) { return b && b.name && b.domain; })) { alert('备份文件格式不对。'); return; }
      if (!confirm('导入将替换当前后端清单（现有 ' + backends.length + ' 个 → 导入 ' + list.length + ' 个）。继续吗？')) return;
      backends = list.map(function (b) {
        return { id: b.id || uid(), name: String(b.name), domain: String(b.domain), key: b.key || '', subpath: b.subpath || '', chainOn: !!b.chainOn, obsUntil: b.obsUntil || '' };
      });
      setActive(backends[0].id);
      save();
      cfgSnapshot = null; cfgHasPrev = null;
      renderAll(); resetConfigCard();
      $('backup-status').textContent = '已导入 ' + backends.length + ' 个后端。';
    });
  });

  // ---------- 通用链接 ----------
  // 面板不拉订阅、不解析节点：节点是哪几个看配置管理的入口清单就够了。
  // 这里只做一件事——把通用链接亮出来，一键交到主人手里。
  // 订阅地址就由后端域名 + 订阅路径拼成，面板手里两样都有——直接亮出来给主人，不用他去别处找。
  function subUrl(b) { return b ? 'https://' + b.domain + b.subpath : ''; }

  function copyText(text, okMsg) {
    var st = $('copy-status');
    function done() { if (st) st.textContent = okMsg; }
    function fallback() {
      // 老浏览器兜底：临时文本框 + execCommand
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); }
      catch (e) { if (st) st.textContent = '复制没成，手动长按地址复制。'; }
      ta.remove();
    }
    // 复制必须在点按的当下发起：iOS 隔着一次网络请求就写不进剪贴板，所以这里只由按钮直接调用。
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else { fallback(); }
  }

  function renderSubLine() {
    var b = active();
    var line = $('sub-line');
    if (!b || !b.domain || !b.subpath) {
      line.classList.add('hidden');
      $('fmt-lines').classList.add('hidden');
      renderChainRow();
      return;
    }
    $('sub-url').value = subUrl(b);
    line.classList.remove('hidden');
    $('fmt-clash').value = subUrl(b) + '/clash';
    $('fmt-singbox').value = subUrl(b) + '/singbox';
    $('fmt-surge').value = subUrl(b) + '/surge';
    $('fmt-lines').classList.remove('hidden');
    renderChainRow();
  }

  $('btn-copy-sub').onclick = function () {
    var b = active();
    if (!b) return;
    copyText(subUrl(b), '通用链接已复制，去客户端里粘贴更新。');
  };

  // ---------- 通用订阅二维码（浏览器本地生成） ----------
  // 订阅链接带着钥匙，所以二维码只能在这台浏览器里现画，绝不送第三方接口。
  // 编码器自带在下面：字节模式、纠错等级 M、版本 1–10 按长度自动选
  // （M 级字节容量上限 213 字节，常见订阅链接绰绰有余；再长就走复制链接）。
  var QR_EC_PER_BLOCK_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var QR_NUM_BLOCKS_M = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var QR_ALIGN_CENTERS = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  function qrUtf8Bytes(str) {
    if (window.TextEncoder) return Array.from(new TextEncoder().encode(str));
    var bin = unescape(encodeURIComponent(str)), out = [];
    for (var i = 0; i < bin.length; i++) out.push(bin.charCodeAt(i));
    return out;
  }
  function qrRawModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function qrDataCodewords(ver) {
    return Math.floor(qrRawModules(ver) / 8) - QR_EC_PER_BLOCK_M[ver] * QR_NUM_BLOCKS_M[ver];
  }
  function qrByteCapacity(ver) {
    var countBits = ver <= 9 ? 8 : 16;
    return Math.floor((qrDataCodewords(ver) * 8 - 4 - countBits) / 8);
  }
  // GF(256) 运算（本原多项式 0x11D），给 Reed–Solomon 纠错用。
  function qrGfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      if (((y >>> i) & 1) !== 0) z ^= x;
    }
    return z;
  }
  function qrRsDivisor(deg) {
    var result = [], i, j;
    for (i = 0; i < deg - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (i = 0; i < deg; i++) {
      for (j = 0; j < result.length; j++) {
        result[j] = qrGfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = qrGfMul(root, 0x02);
    }
    return result;
  }
  function qrRsRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      divisor.forEach(function (coef, i) { result[i] ^= qrGfMul(coef, factor); });
    });
    return result;
  }
  function qrEncodeBytes(bytes) {
    var ver = 0, v;
    for (v = 1; v <= 10; v++) { if (bytes.length <= qrByteCapacity(v)) { ver = v; break; } }
    if (!ver) return null;
    var bits = [];
    function pushBits(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    pushBits(0x4, 4); // 字节模式
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { pushBits(b, 8); });
    var capacityBits = qrDataCodewords(ver) * 8;
    pushBits(0, Math.min(4, capacityBits - bits.length)); // 终止符
    pushBits(0, (8 - bits.length % 8) % 8); // 对齐到字节
    for (var pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) pushBits(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data.push(byte);
    }
    // 分块 + 纠错 + 交织
    var ecLen = QR_EC_PER_BLOCK_M[ver], numBlocks = QR_NUM_BLOCKS_M[ver];
    var rawCodewords = Math.floor(qrRawModules(ver) / 8);
    var numShort = numBlocks - rawCodewords % numBlocks;
    var shortLen = Math.floor(rawCodewords / numBlocks);
    var divisor = qrRsDivisor(ecLen), blocks = [], k = 0, bi;
    for (bi = 0; bi < numBlocks; bi++) {
      var datLen = shortLen - ecLen + (bi >= numShort ? 1 : 0);
      var block = data.slice(k, k + datLen);
      k += datLen;
      blocks.push({ data: block, ecc: qrRsRemainder(block, divisor) });
    }
    var result = [];
    var maxData = Math.max.apply(null, blocks.map(function (b) { return b.data.length; }));
    for (i = 0; i < maxData; i++) blocks.forEach(function (b) { if (i < b.data.length) result.push(b.data[i]); });
    for (i = 0; i < ecLen; i++) blocks.forEach(function (b) { result.push(b.ecc[i]); });
    return { version: ver, codewords: result };
  }
  function qrBuildMatrix(ver, codewords) {
    var size = ver * 4 + 17, x, y;
    var modules = [], isFunc = [];
    for (y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      isFunc.push(new Array(size).fill(false));
    }
    function setFunc(px, py, val) {
      if (0 <= px && px < size && 0 <= py && py < size) { modules[py][px] = val; isFunc[py][px] = true; }
    }
    // 时序线
    for (var i = 0; i < size; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }
    // 三个定位角（含分隔白边）
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    // 对齐图案
    var centers = QR_ALIGN_CENTERS[ver];
    centers.forEach(function (cy, yi) {
      centers.forEach(function (cx, xi) {
        var corner = (xi === 0 && yi === 0) || (xi === 0 && yi === centers.length - 1) ||
          (xi === centers.length - 1 && yi === 0);
        if (corner) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      });
    });
    // 先占住格式信息位置（内容等选完掩码再填），左下固定黑块一并定下
    function drawFormat(mask) {
      var data = mask; // 纠错 M 的格式指示位是 00，高 2 位为 0
      var rem = data;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      function bit(i) { return ((bits >>> i) & 1) !== 0; }
      for (var i = 0; i <= 5; i++) setFunc(8, i, bit(i));
      setFunc(8, 7, bit(6)); setFunc(8, 8, bit(7)); setFunc(7, 8, bit(8));
      for (var i = 9; i < 15; i++) setFunc(14 - i, 8, bit(i));
      for (var i = 0; i < 8; i++) setFunc(size - 1 - i, 8, bit(i));
      for (var i = 8; i < 15; i++) setFunc(8, size - 15 + i, bit(i));
      setFunc(8, size - 8, true);
    }
    drawFormat(0);
    // 版本信息（7 版以上）
    if (ver >= 7) {
      var rem = ver;
      for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vbits = (ver << 12) | rem;
      for (var i = 0; i < 18; i++) {
        var val = ((vbits >>> i) & 1) !== 0;
        setFunc(size - 11 + i % 3, Math.floor(i / 3), val);
        setFunc(Math.floor(i / 3), size - 11 + i % 3, val);
      }
    }
    // 数据蛇形填入（跳过第 6 列时序线），余位填 0
    var allBits = [];
    codewords.forEach(function (b) { for (var i = 7; i >= 0; i--) allBits.push((b >>> i) & 1); });
    var bitIdx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          x = right - j;
          var upward = ((right + 1) & 2) === 0;
          y = upward ? size - 1 - vert : vert;
          if (!isFunc[y][x]) {
            modules[y][x] = bitIdx < allBits.length ? allBits[bitIdx] === 1 : false;
            bitIdx++;
          }
        }
      }
    }
    // 八种掩码逐个试，按四条罚分规则挑最顺眼（最易扫）的那个
    function maskBit(mask, mx, my) {
      switch (mask) {
        case 0: return (mx + my) % 2 === 0;
        case 1: return my % 2 === 0;
        case 2: return mx % 3 === 0;
        case 3: return (mx + my) % 3 === 0;
        case 4: return (Math.floor(mx / 3) + Math.floor(my / 2)) % 2 === 0;
        case 5: return (mx * my) % 2 + (mx * my) % 3 === 0;
        case 6: return ((mx * my) % 2 + (mx * my) % 3) % 2 === 0;
        default: return ((mx + my) % 2 + (mx * my) % 3) % 2 === 0;
      }
    }
    function applyMask(mask) {
      for (var my = 0; my < size; my++) for (var mx = 0; mx < size; mx++) {
        if (!isFunc[my][mx] && maskBit(mask, mx, my)) modules[my][mx] = !modules[my][mx];
      }
    }
    function penalty() {
      var score = 0, runColor, runLen, dark = 0;
      function runPenalty(line) {
        var s = 0, color = line[0], len = 1;
        for (var i = 1; i <= line.length; i++) {
          if (i < line.length && line[i] === color) len++;
          else { if (len >= 5) s += 3 + (len - 5); color = line[i]; len = 1; }
        }
        return s;
      }
      for (var yy = 0; yy < size; yy++) {
        score += runPenalty(modules[yy]);
        score += runPenalty(modules.map(function (row) { return row[yy]; }));
        for (var xx = 0; xx < size; xx++) {
          if (modules[yy][xx]) dark++;
          if (xx + 1 < size && yy + 1 < size &&
              modules[yy][xx] === modules[yy][xx + 1] &&
              modules[yy][xx] === modules[yy + 1][xx] &&
              modules[yy][xx] === modules[yy + 1][xx + 1]) score += 3;
        }
      }
      var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
      function patternPenalty(line) {
        var s = 0;
        for (var i = 0; i + 11 <= line.length; i++) {
          var m1 = true, m2 = true;
          for (var j = 0; j < 11; j++) {
            if ((line[i + j] ? 1 : 0) !== pat1[j]) m1 = false;
            if ((line[i + j] ? 1 : 0) !== pat2[j]) m2 = false;
          }
          if (m1 || m2) s += 40;
        }
        return s;
      }
      for (var yy = 0; yy < size; yy++) {
        score += patternPenalty(modules[yy]);
        score += patternPenalty(modules.map(function (row) { return row[yy]; }));
      }
      var total = size * size;
      var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      if (k > 0) score += k * 10;
      return score;
    }
    var bestMask = 0, bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      applyMask(mask);
      drawFormat(mask);
      var s = penalty();
      if (s < bestScore) { bestScore = s; bestMask = mask; }
      applyMask(mask); // 掩码是异或，再涂一次就还原
    }
    applyMask(bestMask);
    drawFormat(bestMask);
    return { size: size, modules: modules };
  }
  function qrEncodeText(text) {
    var enc = qrEncodeBytes(qrUtf8Bytes(text));
    if (!enc) return null;
    var built = qrBuildMatrix(enc.version, enc.codewords);
    return { version: enc.version, size: built.size, modules: built.modules };
  }

  $('btn-show-qr').onclick = function () {
    var b = active();
    if (!b) return;
    var qr = qrEncodeText(subUrl(b));
    if (!qr) {
      alert('这个订阅链接太长，二维码装不下。走旁边的「复制链接」粘贴导入，一样能用。');
      return;
    }
    var canvas = $('qr-canvas');
    var cell = Math.max(4, Math.floor(320 / (qr.size + 8)));
    var dim = (qr.size + 8) * cell;
    canvas.width = dim;
    canvas.height = dim;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = '#000000';
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) ctx.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
    }
    $('qr-modal').classList.remove('hidden');
  };
  $('qr-close').onclick = function () { $('qr-modal').classList.add('hidden'); };
  $('qr-modal').addEventListener('click', function (e) {
    if (e.target === this) this.classList.add('hidden');
  });

  document.querySelectorAll('[data-copyfmt]').forEach(function (btn) {
    btn.onclick = function () {
      var inp = $(btn.getAttribute('data-copyfmt'));
      if (inp && inp.value) copyText(inp.value, '链接已复制。');
    };
  });

  // 家宽链：先勾选启用，才亮链接和复制键（学 Joey 的那一手，也是凭据卫生——
  // 这条链里带着钥匙，不用时就该藏着）。勾选状态记在后端记录里，跟浏览器走。
  function renderChainRow() {
    var b = active();
    $('chk-chain').checked = !!(b && b.chainOn);
    if (b && b.chainOn && b.domain && b.subpath) {
      $('chain-url').value = subUrl(b) + '/chain';
      $('chain-line').classList.remove('hidden');
    } else {
      $('chain-line').classList.add('hidden');
    }
  }

  $('chk-chain').addEventListener('change', function () {
    var b = active();
    if (!b) return;
    b.chainOn = $('chk-chain').checked;
    save();
    renderChainRow();
  });

  $('btn-copy-chain').onclick = function () {
    var b = active();
    if (!b) return;
    copyText(subUrl(b) + '/chain', '家宽链已复制，去 Clash 类客户端里导入（记得用全局）。');
  };

  function renderLinkCard() {
    var b = active();
    $('current-backend').textContent = b ? '—— ' + b.name + '（' + b.domain + '）' : '';
    renderSubLine();
  }

  // ---------- 配置管理 ----------
  function setCfgStatus(msg) { $('config-status').textContent = msg; }

  function resetConfigCard() {
    cfgSnapshot = null;
    cfgHasPrev = null;
    setCfgStatus('还没读取。先点「读取配置」。');
    $('config-summary').classList.add('hidden');
    $('config-summary').textContent = '';
    $('entries-editor').innerHTML = '<p class="muted">读取配置后，这里逐条列出当前入口，可以增删改。</p>';
    $('relay-editor').value = '';
    $('name-editor').value = '';
    $('btn-rollback').disabled = true;
    $('rollback-status').textContent = '';
    $('pool-status').classList.add('hidden');
    $('pool-status').textContent = '';
    $('pool-op-status').textContent = '';
    $('btn-rollback-pool').disabled = true;
    $('pool-file-row').classList.add('hidden');
    poolHasPrev = null;
    renderParked();
    var b = active();
    $('config-backend').textContent = b ? '—— ' + b.name : '';
  }

  function renderSummary(st) {
    var el = $('config-summary');
    el.textContent = '当前状态：入口 ' + st.entries + ' 个 · 备用线路 ' + st.relay + ' 条 · ' +
      (st.hasPrev ? '有回滚副本' : '暂无回滚副本') + (st.sub ? ' · 订阅路径 ' + st.sub : '') +
      (typeof st.pool === 'number' ? ' · 家宽池 ' + st.pool + ' 条' : '');
    el.classList.remove('hidden');
    cfgHasPrev = !!st.hasPrev;
    $('btn-rollback').disabled = !cfgHasPrev;
  }

  function renderEditors() {
    var box = $('entries-editor');
    box.innerHTML = '';
    if (!cfgSnapshot) { box.innerHTML = '<p class="muted">读取配置后，这里逐条列出当前入口，可以增删改。</p>'; return; }
    cfgSnapshot.prefIps.forEach(function (ep) { box.appendChild(entryRow(ep)); });
    if (!cfgSnapshot.prefIps.length) box.innerHTML = '<p class="muted">当前没有入口，在下面添加。</p>';
    $('relay-editor').value = cfgSnapshot.relay.join('\n');
    $('name-editor').value = cfgSnapshot.subName;
    renderParked();
  }

  function entryRow(value, note) {
    var b = active();
    var m = b ? metaFor(b.id) : null;
    var row = document.createElement('div');
    row.className = 'entry-row';
    row.innerHTML = '<input type="text" class="addr-inp" value="' + esc(value) + '">' +
      '<input type="text" class="note-inp" placeholder="备注" value="' + esc(note != null ? note : (m && m.notes[value] ? m.notes[value] : '')) + '">' +
      '<button class="btn" type="button" data-a="park">停用</button>' +
      '<button class="btn danger" type="button" data-a="del">删除</button>';
    row.querySelector('[data-a="del"]').onclick = function () {
      if (!confirm('确定删除这一条入口吗？删了就直接没了；只是暂时不用，可以点「停用」放进停车场。')) return;
      row.remove();
    };
    row.querySelector('[data-a="park"]').onclick = function () {
      var bb = active();
      if (!bb) return;
      var addr = row.querySelector('.addr-inp').value.trim();
      if (!addr) { row.remove(); return; }
      var note = row.querySelector('.note-inp').value.trim();
      var mm = metaFor(bb.id);
      mm.parked = mm.parked.filter(function (p) { return p.addr !== addr; });
      mm.parked.push({ addr: addr, note: note });
      if (note) mm.notes[addr] = note;
      saveMeta();
      row.remove();
      renderParked();
    };
    return row;
  }

  var lastCollectedNotes = {};
  function collectEntries() {
    var out = [];
    lastCollectedNotes = {};
    var b = active();
    var m = b ? metaFor(b.id) : null;
    $('entries-editor').querySelectorAll('.entry-row').forEach(function (row) {
      var v = row.querySelector('.addr-inp').value.trim();
      if (!v) return;
      out.push(v);
      if (m) {
        var n = row.querySelector('.note-inp').value.trim();
        if (n) { m.notes[v] = n; lastCollectedNotes[v] = n; } else delete m.notes[v];
      }
    });
    if (m) saveMeta();
    return out;
  }

  // 停车场：停用的入口存本地，不进订阅；想用一键放回。
  function renderParked() {
    var b = active();
    var box = $('parked-box');
    var list = $('parked-list');
    if (!b) { box.classList.add('hidden'); return; }
    var m = metaFor(b.id);
    if (!m.parked.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    list.innerHTML = '';
    m.parked.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'parked-row';
      row.innerHTML = '<span class="p-addr">' + esc(p.addr) + '</span>' +
        (p.note ? '<span class="p-note">' + esc(p.note) + '</span>' : '') +
        '<span class="spacer"></span>' +
        '<button class="btn" type="button" data-a="back">放回</button>' +
        '<button class="btn danger" type="button" data-a="drop">彻底删除</button>';
      row.querySelector('[data-a="back"]').onclick = function () {
        var mm = metaFor(b.id);
        mm.parked = mm.parked.filter(function (x) { return x.addr !== p.addr; });
        saveMeta();
        var eb = $('entries-editor');
        if (eb.querySelector('.muted')) eb.innerHTML = '';
        eb.appendChild(entryRow(p.addr));
        renderParked();
      };
      row.querySelector('[data-a="drop"]').onclick = function () {
        if (!confirm('确定彻底删除停车场里的「' + p.addr + '」吗？')) return;
        var mm = metaFor(b.id);
        mm.parked = mm.parked.filter(function (x) { return x.addr !== p.addr; });
        saveMeta();
        renderParked();
      };
      list.appendChild(row);
    });
  }

  function refreshStatus(b) {
    return api(b, '/0').then(function (st) { renderSummary(st); return st; });
  }

  $('btn-load-config').onclick = function () {
    var b = active();
    if (!needReady(b)) return;
    setCfgStatus('正在读取配置…');
    api(b, '/1').then(function (r) {
      cfgSnapshot = {
        prefIps: splitList(r.config.prefIps),
        relay: splitList(r.config.relay),
        subName: r.config.subName || ''
      };
      var bn = r.config.entryNotes || {};
      var mm = metaFor(b.id);
      for (var a in bn) mm.notes[a] = bn[a];
      saveMeta();
      renderEditors();
      setCfgStatus('已读取。下面改完，记得点本段的保存。');
      refreshPoolStatus(b);
      return refreshStatus(b);
    }).then(function () {
      setCfgStatus('已读取。下面改完，记得点本段的保存。');
    }).catch(function (e) {
      setCfgStatus('读取失败：' + e.message);
    });
  };

  $('btn-entry-add').onclick = function () {
    var v = $('entry-new').value.trim();
    if (!v) { alert('先填新入口的地址。'); return; }
    if (/[\s,]/.test(v)) { alert('一条入口里不能有空格或逗号。'); return; }
    var box = $('entries-editor');
    if (box.querySelector('.muted')) box.innerHTML = '';
    box.appendChild(entryRow(v));
    $('entry-new').value = '';
  };

  // 保存后延迟重读：KV 有传播延迟，存完立刻读会读到旧值、看着像没存上。
  // 等 6 秒再自动读取刷新，期间状态栏倒计时，让人明确知道按上了、正在办。
  var saveRefreshTimer = null;
  function scheduleSaveRefresh(b, okMsg) {
    if (saveRefreshTimer) clearInterval(saveRefreshTimer);
    var left = 6;
    setCfgStatus(okMsg + ' 正在等云端同步，' + left + ' 秒后自动刷新…');
    saveRefreshTimer = setInterval(function () {
      left--;
      if (left > 0) {
        setCfgStatus(okMsg + ' 正在等云端同步，' + left + ' 秒后自动刷新…');
        return;
      }
      clearInterval(saveRefreshTimer);
      saveRefreshTimer = null;
      setCfgStatus('正在刷新最新配置…');
      api(b, '/1').then(function (r) {
        cfgSnapshot = {
          prefIps: splitList(r.config.prefIps),
          relay: splitList(r.config.relay),
          subName: r.config.subName || ''
        };
        var bn = r.config.entryNotes || {};
        var mm = metaFor(b.id);
        for (var a in bn) mm.notes[a] = bn[a];
        saveMeta();
        renderEditors();
        refreshPoolStatus(b);
        return refreshStatus(b);
      }).then(function () {
        setCfgStatus(okMsg + ' 已刷新，界面上就是云端最新配置。');
      }).catch(function (e) {
        setCfgStatus('已保存，但自动刷新没读到（' + e.message + '）。等几秒手动点「读取配置」确认。');
      });
    }, 1000);
  }

  function saveSection(field, payload, okMsg, extra) {
    var b = active();
    if (!needReady(b)) return;
    if (!cfgSnapshot) { alert('先点「读取配置」，拿到当前配置再改。'); return; }
    setCfgStatus('正在保存…');
    var body = {};
    body[field] = payload;
    if (extra) for (var k in extra) body[k] = extra[k];
    api(b, '/2', { method: 'POST', body: body }).then(function (st) {
      if (field === 'prefIps') cfgSnapshot.prefIps = payload.slice();
      if (field === 'relay') cfgSnapshot.relay = payload.slice();
      if (field === 'subName') cfgSnapshot.subName = payload;
      renderEditors();
      renderSummary(st);
      alert('✅ 已保存。\n' + okMsg + '\n\n云端同步要几秒，界面会在 6 秒后自动刷新确认，不用反复点。');
      scheduleSaveRefresh(b, okMsg);
    }).catch(function (e) {
      setCfgStatus('保存失败：' + e.message);
      alert('❌ 保存失败，没有存上。\n原因：' + e.message + '\n\n常见是挂着这个后端自己的节点在配它（它还没通，请求送不出去）——先换其他节点再保存。');
    });
  }

  $('btn-save-entries').onclick = function () {
    var list = collectEntries();
    if (!list.length) { alert('入口清单至少留一条。真要全清，先想清楚——订阅会只剩下后端域名本身。'); return; }
    saveSection('prefIps', list, '入口清单已保存（共 ' + list.length + ' 条，备注 ' + Object.keys(lastCollectedNotes).length + ' 条随行）。客户端重新拉一次订阅，节点名就带备注。', { entryNotes: lastCollectedNotes });
  };
  $('btn-cancel-entries').onclick = function () { renderEditors(); setCfgStatus('入口清单已还原成上次保存的样子。'); };

  $('btn-save-relay').onclick = function () {
    var list = $('relay-editor').value.split(/[\n,，]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    saveSection('relay', list, list.length ? '备用线路已保存（共 ' + list.length + ' 条）。' : '备用线路已清空，主线路送不回数据时将没有备用。');
  };
  $('btn-cancel-relay').onclick = function () { renderEditors(); setCfgStatus('备用线路已还原成上次保存的样子。'); };

  $('btn-save-name').onclick = function () {
    var v = $('name-editor').value.trim();
    if (!v) { alert('订阅名称不能为空。'); return; }
    saveSection('subName', v, '订阅名称已保存。节点名会在客户端下次拉订阅时更新。');
  };
  $('btn-cancel-name').onclick = function () { renderEditors(); setCfgStatus('订阅名称已还原。'); };

  $('btn-rollback').onclick = function () {
    var b = active();
    if (!needReady(b)) return;
    if (!confirm('确定回滚到上一份配置吗？现在的配置会跟上一份对调，随时能再点一次回来。')) return;
    $('rollback-status').textContent = '正在回滚…';
    api(b, '/3', { method: 'POST' }).then(function () {
      $('rollback-status').textContent = '已回滚。';
      return api(b, '/1');
    }).then(function (r) {
      cfgSnapshot = {
        prefIps: splitList(r.config.prefIps),
        relay: splitList(r.config.relay),
        subName: r.config.subName || ''
      };
      renderEditors();
      return refreshStatus(b);
    }).catch(function (e) {
      $('rollback-status').textContent = '回滚失败：' + e.message;
    });
  };

  // ---------- 家宽池 ----------
  // 池子蓄在后端 KV 里，经小口 /4 读、/5 写、/6 回滚。
  // 刷新 = 浏览器去拉公开名单（筑波大学志愿者名单），挑日本的、连材料一起打包，
  // 经门写进后端。名单是公开数据，材料各节点通用，节点只差地址和端口。
  var poolHasPrev = null;
  var VG_LIST_URL = 'https://www.vpngate.net/api/iphone/';

  function setPoolStatus(msg) { $('pool-op-status').textContent = msg; }

  function renderPool(r) {
    var el = $('pool-status');
    el.classList.remove('stale');
    if (!r || !r.pool) {
      el.textContent = '家宽池：还是空的。点「刷新家宽池」，从公开名单里蓄一批日本家宽进来。';
      poolHasPrev = !!(r && r.hasPrev);
    } else {
      var when = r.pool.at ? new Date(r.pool.at).toLocaleString() : '时间不详';
      var stale = r.pool.at && (Date.now() - r.pool.at > POOL_STALE_MS);
      el.textContent = '家宽池：' + r.pool.count + ' 条 · 上次刷新 ' + when + ' · ' +
        (r.hasPrev ? '有回滚副本' : '暂无回滚副本') +
        (stale ? ' · 已超过 7 天没刷新，池子可能掺水了，建议点「刷新家宽池」' : '');
      el.classList.toggle('stale', !!stale);
      poolHasPrev = !!r.hasPrev;
    }
    el.classList.remove('hidden');
    $('btn-rollback-pool').disabled = !poolHasPrev;
  }

  function refreshPoolStatus(b) {
    return api(b, '/4').then(renderPool).catch(function () {
      var el = $('pool-status');
      el.textContent = '家宽池：查不到——这个后端可能还没升级到带池子的版本。';
      el.classList.remove('hidden');
    });
  }

  function pickTag(text, tag) {
    var m = text.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'));
    return m ? m[1].trim() : '';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // 名单是一张大 CSV：每行一个志愿者，最后一列是那台机器的连接文件（base64）。
  // 只挑日本的，最多 25 条；材料从第一条日本节点的文件里取（各节点通用）。
  function parsePoolCsv(text) {
    var lines = String(text || '').split(/\r?\n/);
    var head = null;
    var nodes = [];
    var mat = null;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln || ln.charAt(0) === '*') continue;
      if (ln.charAt(0) === '#') { head = ln.slice(1).split(','); continue; }
      if (!head) continue;
      var cols = ln.split(',');
      var row = {};
      head.forEach(function (h, j) { row[h] = cols[j]; });
      if (row.CountryShort !== 'JP') continue;
      var b64 = row.OpenVPN_ConfigData_Base64;
      if (!b64) continue;
      var ovpn = '';
      try { ovpn = atob(b64); } catch (e) { continue; }
      var m = ovpn.match(/remote\s+\S+\s+(\d+)/);
      var port = m ? parseInt(m[1], 10) : 0;
      var ip = row.IP || '';
      if (!ip || !port) continue;
      if (!mat) {
        mat = { ca: pickTag(ovpn, 'ca'), cert: pickTag(ovpn, 'cert'), key: pickTag(ovpn, 'key') };
        if (!mat.ca || !mat.cert || !mat.key) { mat = null; continue; }
      }
      if (nodes.length < 25) {
        nodes.push({ n: 'JP-家宽-' + pad2(nodes.length + 1), s: ip, p: port });
      }
    }
    if (!mat || !nodes.length) return null;
    return { mat: mat, nodes: nodes };
  }

  function postPool(b, pool, how) {
    setPoolStatus('正在把 ' + pool.nodes.length + ' 条家宽写进池子…');
    api(b, '/5', { method: 'POST', body: pool }).then(function (r) {
      setPoolStatus('已刷新（' + how + '）：池子里现有 ' + r.pool.count + ' 条，家宽链下次拉取就是新池子。');
      return refreshPoolStatus(b);
    }).catch(function (e) {
      setPoolStatus('写池失败：' + e.message);
    });
  }

  $('btn-refresh-pool').onclick = function () {
    var b = active();
    if (!needReady(b)) return;
    setPoolStatus('正在拉公开名单…');
    fetch(VG_LIST_URL, { cache: 'no-store' }).then(function (resp) {
      if (!resp.ok) throw new Error('http ' + resp.status);
      return resp.text();
    }).then(function (text) {
      var pool = parsePoolCsv(text);
      if (!pool) { setPoolStatus('名单拉到了，但没解析出日本家宽——名单格式可能变了。'); return; }
      postPool(b, pool, '直拉名单');
    }).catch(function () {
      setPoolStatus('直拉名单没成（多半是对方站点不让跨域拉）。用下面选文件的方式，效果一样。');
      $('pool-file-row').classList.remove('hidden');
    });
  };

  $('pool-file').addEventListener('change', function () {
    var b = active();
    if (!needReady(b)) return;
    var f = $('pool-file').files && $('pool-file').files[0];
    if (!f) return;
    f.text().then(function (text) {
      var pool = parsePoolCsv(text);
      if (!pool) { setPoolStatus('这个文件里没解析出日本家宽——确认选的是名单文件。'); return; }
      postPool(b, pool, '文件');
    });
  });

  $('btn-rollback-pool').onclick = function () {
    var b = active();
    if (!needReady(b)) return;
    if (!confirm('确定把池子回滚到上一份吗？现在的池子会跟上一份对调，随时能再点一次回来。')) return;
    setPoolStatus('正在回滚池子…');
    api(b, '/6', { method: 'POST' }).then(function () {
      setPoolStatus('池子已回滚。');
      return refreshPoolStatus(b);
    }).catch(function (e) {
      setPoolStatus('回滚失败：' + e.message);
    });
  };

  // ---------- 入口格式校验 + 批量导入 ----------
  // 一条入口只认四种长相：IPv4、IPv4:端口、域名、域名:端口（[IPv6]:端口 也认）。
  function validEntry(v) {
    if (!v || /[\s,]/.test(v)) return false;
    var m = v.match(/^\[([0-9a-fA-F:]+)\](?::(\d{1,5}))?$/);
    if (m) return m[1].indexOf(':') >= 0 && (!m[2] || (+m[2] >= 1 && +m[2] <= 65535));
    var host = v, port = null;
    var ci = v.lastIndexOf(':');
    if (ci >= 0) { host = v.slice(0, ci); port = v.slice(ci + 1); if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return false; }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return host.split('.').every(function (o) { return +o <= 255 && String(+o) === o.replace(/^0+(?=\d)/, ''); });
    }
    return /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/.test(host);
  }

  // 整段文本 → {items:[{addr,note}], bad:[原文]}。一行一个或逗号分隔，地址#备注 带备注。
  function parseBulk(text) {
    var items = [], bad = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line.split(/[,，;；]+/).forEach(function (tok) {
        tok = tok.trim();
        if (!tok) return;
        var hash = tok.indexOf('#');
        var addr = (hash >= 0 ? tok.slice(0, hash) : tok).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        var note = hash >= 0 ? tok.slice(hash + 1).trim() : '';
        if (validEntry(addr)) items.push({ addr: addr, note: note });
        else bad.push(tok);
      });
    });
    return { items: items, bad: bad };
  }

  function appendEntries(list, msg, notes) {
    if (!cfgSnapshot) { alert('先点「读取配置」，再往入口清单里加。'); return 0; }
    var box = $('entries-editor');
    if (box.querySelector('.muted')) box.innerHTML = '';
    var existing = {};
    collectEntries().forEach(function (x) { existing[x] = true; });
    var added = 0;
    list.forEach(function (v) {
      if (!existing[v]) { box.appendChild(entryRow(v, notes && notes[v] ? notes[v] : undefined)); existing[v] = true; added++; }
    });
    $('pick-status').textContent = msg + '（新增 ' + added + ' 条，记得点「保存入口清单」才生效）';
    return added;
  }

  $('btn-bulk-import').onclick = function () {
    if (!cfgSnapshot) { alert('先点「读取配置」，再批量导入。'); return; }
    var parsed = parseBulk($('bulk-editor').value);
    var existing = {};
    collectEntries().forEach(function (x) { existing[x] = true; });
    var seen = {}, notes = {}, toAdd = [], skipped = 0;
    parsed.items.forEach(function (it) {
      if (existing[it.addr] || seen[it.addr]) { skipped++; return; }
      seen[it.addr] = true;
      toAdd.push(it.addr);
      if (it.note) notes[it.addr] = it.note;
    });
    var added = toAdd.length ? appendEntries(toAdd, '批量导入完成', notes) : 0;
    $('bulk-status').textContent = '新增 ' + added + ' 条' +
      (skipped ? '，跳过重复/已存在 ' + skipped + ' 条' : '') +
      (parsed.bad.length ? '，格式不对 ' + parsed.bad.length + ' 条（没进清单）' : '') +
      '。记得点「保存入口清单」才生效。';
    var rep = $('bulk-report');
    if (parsed.bad.length) {
      rep.textContent = '格式不对、已拦下的：\n' + parsed.bad.join('\n');
      rep.classList.remove('hidden');
      // 只把坏行留回输入框，方便改完再导；好行已经进清单了。
      $('bulk-editor').value = parsed.bad.join('\n');
    } else {
      rep.classList.add('hidden');
      $('bulk-editor').value = '';
    }
  };

  // ---------- 优选三件套（做真版） ----------
  // 红线：私有水库段（172.64.229.x）绝不进候选池——它不写在任何版本的页面里。
  var DEFAULT_DOMAIN_POOL = ['cf.877774.xyz', 'ct.877774.xyz', 'cmcc.877774.xyz', 'cf.090227.xyz', 'cloudflare.182682.xyz', 'cloudflare.seeck.cn'];
  var POOL_KEY = 'keystone-panel-domain-pool-v1';
  function loadDomainPool() {
    try {
      var raw = JSON.parse(localStorage.getItem(POOL_KEY) || 'null');
      if (Array.isArray(raw)) {
        var clean = raw.filter(function (d) { return validEntry(String(d)); });
        if (clean.length) return clean;
      }
    } catch (e) {}
    return DEFAULT_DOMAIN_POOL.slice();
  }
  var DOMAIN_POOL = loadDomainPool();
  function renderPoolEditor() { $('domain-pool-editor').value = DOMAIN_POOL.join('\n'); }
  renderPoolEditor();
  $('btn-pool-save').onclick = function () {
    var parsed = parseBulk($('domain-pool-editor').value);
    var pool = [];
    parsed.items.forEach(function (it) { if (pool.indexOf(it.addr) < 0) pool.push(it.addr); });
    if (!pool.length) { $('domain-pool-status').textContent = '池子里至少留一个域名。'; return; }
    DOMAIN_POOL = pool;
    localStorage.setItem(POOL_KEY, JSON.stringify(pool));
    renderPoolEditor();
    $('domain-pool-status').textContent = '已保存，池子里现有 ' + pool.length + ' 个' +
      (parsed.bad.length ? '（拦下格式不对的 ' + parsed.bad.length + ' 个：' + parsed.bad.join('、') + '）' : '') + '。';
  };
  $('btn-pool-reset').onclick = function () {
    DOMAIN_POOL = DEFAULT_DOMAIN_POOL.slice();
    localStorage.removeItem(POOL_KEY);
    renderPoolEditor();
    $('domain-pool-status').textContent = '已恢复出厂六家。';
  };

  // Cloudflare 官方公布的 anycast 段：[第一段, 第二段起, 第二段止, 第三段起, 第三段止]
  var IP_RANGES = [
    [104, 16, 23, 0, 255], [104, 24, 27, 0, 255],
    [172, 64, 71, 0, 255], [172, 67, 67, 0, 255],
    [108, 162, 162, 192, 255], [103, 21, 21, 244, 255],
    [103, 22, 22, 200, 203], [103, 31, 31, 4, 7],
    [141, 101, 101, 64, 127], [190, 93, 93, 240, 255],
    [188, 114, 114, 96, 127], [198, 41, 41, 128, 255]
  ];

  var pendingPick = null;
  function openWarn(fn) { pendingPick = fn; $('warn-modal').classList.remove('hidden'); }
  $('warn-cancel').onclick = function () { pendingPick = null; $('warn-modal').classList.add('hidden'); };
  $('warn-ok').onclick = function () {
    var fn = pendingPick;
    pendingPick = null;
    $('warn-modal').classList.add('hidden');
    if (fn) fn();
  };

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function randIp() {
    for (var tries = 0; tries < 20; tries++) {
      var r = IP_RANGES[Math.floor(Math.random() * IP_RANGES.length)];
      var o2 = r[1] + Math.floor(Math.random() * (r[2] - r[1] + 1));
      var o3 = r[3] + Math.floor(Math.random() * (r[4] - r[3] + 1));
      var o4 = 1 + Math.floor(Math.random() * 254);
      var ip = r[0] + '.' + o2 + '.' + o3 + '.' + o4;
      if (ip.indexOf('172.64.229.') === 0) continue; // 私有水库段，永不抽
      return ip;
    }
    return '104.16.8.8';
  }

  // 验活：浏览器直连 https://IP 证书必然对不上、请求会报错——但报错本身证明
  // 对方在超时前应答了 TLS 握手（活口）；死段则一直挂到超时。先拿池中域名
  // 探一次确认本机网络在线，免得断网时把「秒报错」误判成活口。
  function probeHost(host, timeoutMs) {
    return new Promise(function (resolve) {
      var t0 = performance.now();
      var done = false;
      var ctl = ('AbortController' in window) ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctl) ctl.abort();
        resolve({ host: host, alive: false, ms: Infinity });
      }, timeoutMs);
      fetch('https://' + host + '/cdn-cgi/trace', { mode: 'no-cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
        .then(function () { finish(true); })
        .catch(function () { finish(true); }); // 证书报错 = 对方应答了，算活
      function finish(alive) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ host: host, alive: alive, ms: Math.round(performance.now() - t0) });
      }
    });
  }

  function probeBatch(hosts, timeoutMs) {
    var results = [], idx = 0;
    function worker() {
      if (idx >= hosts.length) return Promise.resolve();
      var h = hosts[idx++];
      return probeHost(h, timeoutMs).then(function (r) { results.push(r); return worker(); });
    }
    var workers = [];
    for (var i = 0; i < Math.min(6, hosts.length); i++) workers.push(worker());
    return Promise.all(workers).then(function () { return results; });
  }

  var pickingIp = false;
  function pickIpVerified() {
    if (!cfgSnapshot) { alert('先点「读取配置」，再做随机优选。'); return; }
    if (pickingIp) return;
    pickingIp = true;
    $('btn-pick-ip').disabled = true;
    var st = $('pick-status');
    st.textContent = '随机优选 IP：先确认本机网络…';
    // 在线探针：池中域名用正常证书，能通才说明网络在线。
    var online = false;
    fetch('https://' + DOMAIN_POOL[0] + '/cdn-cgi/trace', { mode: 'no-cors', cache: 'no-store' })
      .then(function () { online = true; })
      .catch(function () { online = false; })
      .then(function () {
        if (!online) {
          st.textContent = '随机优选 IP：本机网络探不通（或 VPN 还开着），先确认关了 VPN、网络正常再测——不然验活结果全是假的。';
          pickingIp = false;
          $('btn-pick-ip').disabled = false;
          return;
        }
        var alive = [], tried = {}, rounds = 0;
        function round() {
          rounds++;
          var batch = [];
          while (batch.length < 24 && Object.keys(tried).length < 96) {
            var ip = randIp();
            if (!tried[ip]) { tried[ip] = true; batch.push(ip); }
          }
          if (!batch.length) return finish();
          st.textContent = '随机优选 IP：第 ' + rounds + ' 轮验活中（已测 ' + Object.keys(tried).length + ' 个，活口 ' + alive.length + ' 个）…';
          probeBatch(batch, 2500).then(function (res) {
            res.forEach(function (r) { if (r.alive) alive.push(r); });
            if (alive.length >= 14 || Object.keys(tried).length >= 96) finish();
            else round();
          });
        }
        function finish() {
          pickingIp = false;
          $('btn-pick-ip').disabled = false;
          if (!alive.length) {
            st.textContent = '随机优选 IP：测了 ' + Object.keys(tried).length + ' 个，一个活口都没验到——多半是本机网络或 VPN 的问题，没往清单里填任何东西。';
            return;
          }
          alive.sort(function (a, b) { return a.ms - b.ms; });
          var top = alive.slice(0, 14);
          var notes = {};
          top.forEach(function (r) { notes[r.host] = '验活 ' + r.ms + 'ms'; });
          appendEntries(top.map(function (r) { return r.host; }),
            '随机优选 IP 完成：测了 ' + Object.keys(tried).length + ' 个，验到活口 ' + alive.length + ' 个，取最快 ' + top.length + ' 条（最快约 ' + top[0].ms + 'ms）', notes);
        }
        round();
      });
  }

  $('btn-pick-ip').onclick = function () { openWarn(pickIpVerified); };

  // 随机优选域名（真随机外抓版）：候选先去外面抓公开维护的优选域名列表
  // （bestcf 公开列表），抓不到（跨域被拦/网络不通）就落内置大候选池——
  // 几十个公开已知的优选域名，不再只在自家六个里打转。再并上用户池，
  // 随机抽 48 个逐个验活（TLS 应答 = 活、超时 = 死），按快慢取最快 10 条。
  var DOMAIN_SOURCES = [
    'https://bestcf.tools12345.com/domain/all.txt',
    'https://bestcf.tools12345.com/domain/Domain-Asia.txt'
  ];
  var BUILTIN_DOMAIN_CANDIDATES = [
    'cf.877774.xyz', 'ct.877774.xyz', 'cu.877774.xyz', 'cmcc.877774.xyz',
    'cf.090227.xyz', 'ct.090227.xyz', 'cmcc.090227.xyz', 'cloudflare.182682.xyz',
    'cloudflare.seeck.cn', 'saas.sin.fan', 'skk.moe',
    'bestcf.030101.xyz', 'cf.3666888.xyz', 'cf.877771.xyz',
    'cf.0sm.com', 'cfip.cfcdn.vip', 'cloudflare-ip.mofashi.ltd',
    'www.visa.cn', 'www.visa.com.hk', 'www.visa.com.tw', 'www.visa.com.sg',
    'www.visa.co.jp', 'www.visakorea.com', 'icook.hk', 'icook.tw', 'time.is',
    'ip.sb', 'japan.com', 'singapore.com', 'malaysia.com', 'russia.com',
    'www.gov.se', 'www.gov.ua', 'mfa.gov.ua', 'china.mfa.gov.ua',
    'store.ubi.com', 'www.shopify.com', 'shopify.com', 'checkout.shopify.com',
    'www.decathlon.com', 'www.asda.com', 'serviceshub.samsclub.com',
    'www.allianz.com', 'cookiebot.com', 'bluehost.com', 'nexusmods.com',
    'staticdelivery.nexusmods.com', 'glassdoor.com', 'www.jimdo.com',
    'jobsdb.com', 'www.sage.com', 'www.speedtest.net', 'investor.apple.com',
    'markmonitor.com', 'store.epicgames.com', 'mycareer.verizon.com',
    'onetrust.com', 'www.affirm.com', 'www.zendesk.com', 'www.doordash.com',
    'digitalocean.com', 'www.digitalocean.com', 'ringcentral.com',
    'chrono24.com', 'www.wto.org', 'www.broadcom.com',
    'www.nestle.com', 'homecare.stryker.com', 'www.emerson.com',
    'visit.honeywell.com', 'polestar.com', 'auctions.ihg.com.cn',
    'www.transunion.hk', 'www.hongkongairport.com', 'deepin.org',
    'www.police.uk', 'ln.edu.hk', 'www.ntu.edu.sg', 'www.ox.ac.uk',
    'columbia.edu', 'www.udacity.com', 'www.researchgate.net',
    'engage.cloudflareclient.com', 'cloudflare-eth.com', 'cloudflare.dev',
    'cloudflare.net', 'r2.dev', 'pages.dev', 'cdnjs.com',
    'static.cloudflareinsights.com'
  ];
  function parseDomainList(text) {
    var out = [], seen = {};
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var tok = line.trim().split('#')[0].trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
      if (!tok) return;
      var host = tok.replace(/:443$/, '');
      if (/^\d+\.\d+\.\d+\.\d+/.test(host)) return; // 只要域名，不要 IP 行
      if (/dpdns\.org$/i.test(host)) return; // 脏后缀，不进候选
      // 已实测死名：byoip 三件套中国线解析 NXDOMAIN（国外线才有活 IP，
      // 浏览器秒失败会被误判成最快活口）；tencentapp/onecf 全球 NXDOMAIN。
      if (/(^|\.)cloudflare\.byoip\.top$/i.test(host)) return;
      if (host === 'cf.tencentapp.cn' || host === 'bestcf.onecf.eu.org') return;
      if (!validEntry(host) || seen[host]) return;
      seen[host] = true;
      out.push(host);
    });
    return out;
  }
  function fetchDomainCandidates() {
    // 依次试公开源，任一抓到 10 个以上就用；全失败返回 null，调用方落内置池。
    function attempt(i) {
      if (i >= DOMAIN_SOURCES.length) return Promise.resolve(null);
      var ctl = ('AbortController' in window) ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
      return fetch(DOMAIN_SOURCES[i], { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (text) {
          clearTimeout(timer);
          var list = parseDomainList(text);
          return list.length >= 10 ? list : attempt(i + 1);
        })
        .catch(function () { clearTimeout(timer); return attempt(i + 1); });
    }
    return attempt(0);
  }
  // DNS 预筛：验活把「报错」算活口（证书对不上也算对方应答），但 DNS 已死
  // 的域名失败得最快、反而会被排成最快。先用 DoH 查一遍，明确 NXDOMAIN
  // 或无 A 记录的直接剔除；DoH 本身连不上就不拦（落回原验活，不误杀）。
  // 注意分线路解析的域名（如 byoip 中国线死、国外线活）DoH 查的是国外线，
  // 拦不住——那类靠 parseDomainList 的死名黑名单。
  function dnsAlive(host) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
    return fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(host) + '&type=A',
      { headers: { accept: 'application/dns-json' }, cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return true;
        if (d.Status === 3) return false;
        var ans = (d.Answer || []).filter(function (a) { return a.type === 1; });
        return ans.length > 0;
      })
      .catch(function () { clearTimeout(timer); return true; });
  }
  var pickingDomain = false;
  function pickDomainVerified() {
    if (!cfgSnapshot) { alert('先点「读取配置」，再做随机优选。'); return; }
    if (pickingDomain) return;
    pickingDomain = true;
    $('btn-pick-domain').disabled = true;
    var st = $('pick-status');
    st.textContent = '随机优选域名：去外面抓公开优选域名列表…';
    fetchDomainCandidates().then(function (external) {
      var sourceLabel = external
        ? '外抓公开列表 ' + external.length + ' 个'
        : '外抓没通（跨域或网络），用内置大候选池 ' + BUILTIN_DOMAIN_CANDIDATES.length + ' 个';
      var merged = {}, all = [];
      (external || BUILTIN_DOMAIN_CANDIDATES).concat(DOMAIN_POOL).forEach(function (d) {
        if (!merged[d]) { merged[d] = true; all.push(d); }
      });
      var queue = shuffle(all);
      var alive = [], tried = 0;
      function finish() {
        pickingDomain = false;
        $('btn-pick-domain').disabled = false;
        if (!alive.length) {
          st.textContent = '随机优选域名：' + sourceLabel + '，测了 ' + tried + ' 个，一个活口都没验到——多半是本机网络或 VPN 的问题，没往清单里填任何东西。';
          return;
        }
        alive.sort(function (a, b) { return a.ms - b.ms; });
        var top = alive.slice(0, 10);
        var notes = {};
        top.forEach(function (r) { notes[r.host] = '验活 ' + r.ms + 'ms'; });
        appendEntries(top.map(function (r) { return r.host; }),
          '随机优选域名完成：' + sourceLabel + '，随机抽测 ' + tried + ' 个，活口 ' + alive.length + ' 个，取最快 ' + top.length + ' 条（最快 ' + top[0].host + ' 约 ' + top[0].ms + 'ms）', notes);
      }
      function round() {
        // 随机抽满 48 个验活再挑最快 10 条；活口不够 10 个就继续补抽，
        // 候选抽完为止（queue 空就 finish，不死循环）。
        var batch = queue.splice(0, 12);
        if (!batch.length) return finish();
        tried += batch.length;
        st.textContent = '随机优选域名：' + sourceLabel + '，验活中（已抽 ' + tried + ' 个，活口 ' + alive.length + ' 个）…';
        Promise.all(batch.map(function (h) {
          return dnsAlive(h).then(function (ok) { return ok ? h : null; });
        })).then(function (kept) {
          return probeBatch(kept.filter(Boolean), 4000);
        }).then(function (res) {
          res.forEach(function (r) { if (r.alive) alive.push(r); });
          if ((tried >= 48 && alive.length >= 10) || !queue.length) finish();
          else round();
        });
      }
      round();
    });
  }

  $('btn-pick-domain').onclick = function () { openWarn(pickDomainVerified); };

  // 本地优选 = 导入 CFST 本机实测结果。解析 result.csv（带表头）或纯名单，
  // 按平均延迟升序取前 14，延迟记进备注。
  function parseCfst(text) {
    var lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    var delayIdx = -1, rows = [];
    lines.forEach(function (line, i) {
      var cols = line.split(/[,，\t]+/).map(function (c) { return c.trim(); });
      if (i === 0 && /IP/.test(cols[0]) && !validEntry(cols[0].split('#')[0])) {
        cols.forEach(function (c, j) { if (/延迟/.test(c) && delayIdx < 0) delayIdx = j; });
        return;
      }
      var addr = cols[0].split('#')[0].trim();
      if (!validEntry(addr)) return;
      var ms = null;
      if (delayIdx >= 0 && cols[delayIdx] != null) {
        var n = parseFloat(cols[delayIdx]);
        if (isFinite(n)) ms = n;
      }
      if (ms === null) {
        for (var j = 1; j < cols.length; j++) {
          var v = parseFloat(cols[j]);
          if (isFinite(v) && v > 0 && v < 10000 && /^\d+(\.\d+)?$/.test(cols[j])) { ms = v; break; }
        }
      }
      rows.push({ addr: addr, ms: ms });
    });
    rows.sort(function (a, b) {
      if (a.ms === null && b.ms === null) return 0;
      if (a.ms === null) return 1;
      if (b.ms === null) return -1;
      return a.ms - b.ms;
    });
    var seen = {}, out = [];
    rows.forEach(function (r) { if (!seen[r.addr]) { seen[r.addr] = true; out.push(r); } });
    return out;
  }

  function importCfstText(text) {
    if (!cfgSnapshot) { alert('先点「读取配置」，再导入实测结果。'); return; }
    var rows = parseCfst(text);
    if (!rows.length) {
      $('pick-status').textContent = '本地优选：这份内容里没解析出实测地址——确认选的是 CFST 的 result.csv / result.txt，或粘贴的是它的内容。';
      return;
    }
    var top = rows.slice(0, 14);
    var notes = {};
    top.forEach(function (r) { if (r.ms !== null) notes[r.addr] = 'CFST ' + Math.round(r.ms) + 'ms'; });
    appendEntries(top.map(function (r) { return r.addr; }),
      '本地优选完成：实测名单共 ' + rows.length + ' 条，取延迟最低 ' + top.length + ' 条' +
      (top[0].ms !== null ? '（最快 ' + top[0].addr + ' 约 ' + Math.round(top[0].ms) + 'ms）' : ''), notes);
  }

  $('btn-pick-local').onclick = function () {
    var box = $('cfst-box');
    box.open = true;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('pick-status').textContent = '本地优选：把 CFST 实测结果导进来（选文件或粘贴），导进来的才算真测过。';
  };
  $('btn-cfst-import').onclick = function () { importCfstText($('cfst-editor').value); };
  $('cfst-file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    f.text().then(function (text) { $('cfst-editor').value = text; importCfstText(text); });
  });

  // 浏览器辅助测域名：只测域名快慢作参考，不冒充本地优选。
  $('btn-pick-browser').onclick = function () {
    openWarn(function () {
      if (!cfgSnapshot) { alert('先点「读取配置」，再测。'); return; }
      var cands = {};
      DOMAIN_POOL.forEach(function (d) { cands[d] = true; });
      collectEntries().forEach(function (v) {
        if (!/^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(v)) cands[v.split(':')[0]] = true;
      });
      var list = Object.keys(cands);
      $('pick-status').textContent = '浏览器辅助测域名：正在从这台设备测 ' + list.length + ' 个域名…';
      probeBatch(list, 4000).then(function (res) {
        var ok = res.filter(function (r) { return r.alive; }).sort(function (a, b) { return a.ms - b.ms; });
        if (!ok.length) {
          $('pick-status').textContent = '浏览器辅助测域名：一个都没测通——先确认本机 VPN 已关、网络正常。';
          return;
        }
        var top = ok.slice(0, 6);
        var notes = {};
        top.forEach(function (r) { notes[r.host] = '浏览器测 ' + r.ms + 'ms'; });
        appendEntries(top.map(function (r) { return r.host; }),
          '浏览器辅助测域名完成（仅供参考，非本地优选）：最快 ' + ok[0].host + '（约 ' + ok[0].ms + 'ms）', notes);
      });
    });
  };

  function renderAll() { renderBackends(); renderLinkCard(); }
  renderAll();
  resetConfigCard();
})();
