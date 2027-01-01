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
  /** The iPhone exports a .zip: the text of the first .txt in it. */
  function unzip(buf) {
    var v = new DataView(buf), b = new Uint8Array(buf), end = b.length - 22, bad = function () { return Promise.reject(new Error('File ini tidak bisa dibaca. Ekspor chat tanpa media.')); };
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) return bad();
    for (var n = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); n-- && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50;) {
      var len = v.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)), way = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true);
      if (/\.txt$/i.test(name)) {
        if (at + 30 > b.length) return bad();
        var from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = b.subarray(from, from + size);
        if (way === 0) return Promise.resolve(new TextDecoder().decode(part));
        return way === 8 && typeof DecompressionStream === 'function' ? new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : bad();
      }
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return bad();
  }
  return { read: read, names: names, of: of, split: split, unzip: unzip };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KONTENWA;
