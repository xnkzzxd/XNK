'use strict';
// XNK Konten: reads an exported or copied WhatsApp chat ON THE DEVICE (T-3950). Only the messages of the name the owner picks
// are handed on; what other people wrote is never stored and never sent anywhere. Pure; the build puts it in front of konten.js.
var KONTENWA = (function () {
  // "12/12/26, 10.11 - Name: text" (Android) · "[12/12/26 10.11.12] Name: text" (iPhone) · "[10.11, 12/12/2026] Name: text" (copied on a computer)
  var HEAD = /^(?:\[(?=[^\]]*\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{2,4})[^\]]{8,32}\]|\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]\.?m\.?)?\s+[-–])\s+(.*)$/i;
  var MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
  var EMPTY = /^<[^>]*>$|(?:media|gambar|foto|video|audio|stiker|sticker|gif|image|document|dokumen|contact card|kartu kontak)\s+(?:omitted|tidak disertakan|tidak disertai)|pesan (?:ini )?(?:telah )?dihapus|menghapus pesan ini|message was deleted|deleted this message|panggilan (?:suara|video)|missed (?:voice|video) call/i;
  var EDITED = /\s*<(?:this message was edited|pesan ini diedit|pesan diedit)>\s*$/i;
  var MIN = 6;   // words: "oke siap" teaches nothing
  function count(s) { return (s.match(/[\p{L}\p{N}]+/gu) || []).length; }

  /** → [{name, text}] in order; messages of one person in a row are one text. Lines before the first message are ignored. */
  function read(raw) {
    var out = [], cur = null;
    String(raw || '').replace(/\r\n?/g, '\n').replace(/\u202f|\u00a0/g, ' ').split('\n').forEach(function (line) {
      var l = line.replace(MARKS, ''), m = HEAD.exec(l);
      if (!m) { if (cur) cur.text += '\n' + l; return; }
      var i = m[1].indexOf(': ');
      if (i < 1 || i > 60) { cur = /:\s*$/.test(m[1]) && m[1].length < 62 ? { name: m[1].replace(/:\s*$/, ''), text: '' } : null; if (cur) out.push(cur); return; }   // a notice of WhatsApp itself has no name
      cur = { name: m[1].slice(0, i).trim(), text: m[1].slice(i + 2) }; out.push(cur);
    });
    return out.reduce(function (l, x) {
      var t = x.text.replace(EDITED, '').trim(), last = l[l.length - 1]; if (EMPTY.test(t)) t = '';
      if (last && last.name === x.name) { if (t) last.text += (last.text ? '\n' : '') + t; } else l.push({ name: x.name, text: t });
      return l;
    }, []);
  }
  /** Who is in the chat, most messages first. */
  function names(list) {
    var n = {}; list.forEach(function (x) { n[x.name] = (n[x.name] || 0) + 1; });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; });
  }
  /** The texts of one person that are long enough, the same text once, the most talkative first; 200 at most. */
  function of(list, name) {
    var seen = {};
    return list.filter(function (x) { var k = x.text.toLowerCase(); if (x.name !== name || count(x.text) < MIN || seen[k]) return false; seen[k] = 1; return true; })
      .map(function (x) { return x.text.slice(0, 1500); }).sort(function (a, b) { return Math.min(60, count(b)) - Math.min(60, count(a)); }).slice(0, 200);
  }
  /** Texts pasted together: "---" or two empty lines between them. One empty line belongs to the text (captions have them). */
  function split(raw) {
    return String(raw || '').replace(/\r\n?/g, '\n').split(/\n[ \t]*-{3,}[ \t]*(?=\n|$)|\n[ \t]*\n[ \t]*\n+/).map(function (x) { return x.replace(/^\s*-{3,}\s*\n/, '').trim(); }).filter(function (x) { return count(x) > 2; });
  }
  /** An export as text: a .zip (known by its first bytes, whatever its name) or the .txt itself. A zip with photos can be huge, so only the chat is read. */
  function open(f) { return f.slice(0, 4).arrayBuffer().then(function (b) { return b.byteLength === 4 && new DataView(b).getUint32(0, true) === 0x04034b50 ? unzip(f) : f.text(); }); }
  function unzip(f) {
    f = f instanceof ArrayBuffer ? new Blob([f]) : f;
    var bad = function () { throw new Error('File ini tidak bisa dibaca. Ekspor chat tanpa media.'); }, cut = function (a, z) { return f.slice(a, z).arrayBuffer(); };
    return cut(Math.max(0, f.size - 65557), f.size).then(function (t) {
      var v = new DataView(t), end = t.byteLength - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
      if (end < 0) bad();
      var n = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); return cut(at, v.getUint32(end + 12, true) ? at + v.getUint32(end + 12, true) : f.size).then(function (b) { return [b, n]; });
    }).then(function (x) {
      var v = new DataView(x[0]), l = [];
      for (var n = x[1], p = 0; n-- && p + 46 <= v.byteLength && v.getUint32(p, true) === 0x02014b50;) {
        var len = v.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(x[0], p + 46, Math.min(len, v.byteLength - p - 46)));
        if (/\.txt$/i.test(name) && !/^__MACOSX/.test(name)) l.push({ name: name, way: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
        p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      }
      var e = l.filter(function (y) { return /chat|whatsapp/i.test(y.name); })[0] || l[0]; if (!e || e.at + 30 > f.size) bad();   // a .txt someone sent in the chat is not the chat
      return cut(e.at, e.at + 30).then(function (h) {
        var w = new DataView(h), from = e.at + 30 + w.getUint16(26, true) + w.getUint16(28, true), part = f.slice(from, from + e.size);
        if (e.way === 0) return part.text();
        return e.way === 8 && typeof DecompressionStream === 'function' ? new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : bad();
      });
    });
  }
  return { read: read, names: names, of: of, split: split, unzip: unzip, open: open };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KONTENWA;
