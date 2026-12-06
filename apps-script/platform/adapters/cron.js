// Phase V (T-3121): when is a coach's trigger due? Apps Script ran time-driven triggers itself; on Supabase one
// pg_cron job (storage.sql's neighbour cron.sql) asks the engine every 5 minutes per coach, and this decides which
// of the coach's triggers to run, following the schedule the code set with ScriptApp.newTrigger:
//   every N minutes / hours / days (runWarmTick 15 min, runPushTick 10 min, runReminderTick 1 hour …)
//   at a WIB hour, optionally on one weekday (sendDailyReminderEmail 05:00 and 20:00, sendWeeklyReportEmail Monday 07:00)
// last = { key: ms of the last run }, kept per coach in tenant_state.trigger_last.
// Pure, no I/O. Runs in Node and Deno.
'use strict';

const SLACK_MS = 60 * 1000;          // pg_cron and the network can be a little late or early
const AT_WINDOW_H = 3;               // an "at hour" trigger missed during an outage still runs within 3 hours
const WIB_MS = 7 * 3600 * 1000;      // Jakarta = fixed UTC+07:00
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

const specOf = t => (typeof t === 'string' ? { h: t } : t || {});
function keyOf(t) {
  const s = specOf(t);
  return s.h + '@' + (s.at == null ? '' : s.at) + (s.day || '') + (s.every || '');
}
function wib(ms) {
  const d = new Date(ms + WIB_MS);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), weekday: DAYS[d.getUTCDay()] };
}

/** The triggers to run now: [{ key, h }]. A handler name alone (older saves) counts as every 60 minutes. */
function due(triggers, last, now) {
  const L = last || {}, w = wib(now), out = [], seen = {};
  (triggers || []).forEach(t => {
    const s = specOf(t);
    if (!s.h || !/^[A-Za-z_$][\w$]*$/.test(s.h)) return;
    const key = keyOf(s);
    if (seen[key]) return;
    seen[key] = true;
    const prev = Number(L[key]) || 0;
    if (s.at != null) {
      if (s.day && s.day !== w.weekday) return;
      if (w.hour < s.at || w.hour >= s.at + AT_WINDOW_H) return;
      if (prev && wib(prev).day === w.day && wib(prev).hour >= s.at) return;   // already ran in today's window
      out.push({ key, h: s.h });
      return;
    }
    const every = (Number(s.every) || 60) * 60000;
    if (!prev || now - prev >= every - SLACK_MS) out.push({ key, h: s.h });
  });
  return out;
}

module.exports = { due, keyOf, wib, SLACK_MS, AT_WINDOW_H };
