package id.my.xnkbooking.book;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.widget.RemoteViews;

import org.json.JSONException;
import org.json.JSONObject;

// Fase AS Wave 3 (T-3752): the rest between two sets on the lock screen. A silent notification with a big countdown the
// phone itself runs (Chronometer, nothing works in the background), and an exact alarm that turns it into "Set
// berikutnya!" with Pulse. Two ways in:
//   - browser (TWA): the page shows a silent notification with tag TAG whose time is the end of the rest; its buttons go
//     back to the page's service worker. Not silent = the page says the rest is over.
//   - WebView: window.XNKRest.start(json) / stop(); the buttons come here (Receiver) and are passed on to the page.
final class XnkRest {
    static final String TAG = "xnk-istirahat", QUIET = TAG + "-diam";   // QUIET: "Suara" is off in the workout settings
    private static final String PREFS = "xnk_rest";
    private static final int ID = 2;
    private static final long MAX = 15 * 60000L;

    private XnkRest() { }

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    private static NotificationManager nm(Context ctx) { return ctx.getSystemService(NotificationManager.class); }

    // ── From the browser ──
    static boolean fromBrowser(Context ctx, String tag, int id, Notification n, boolean silent) {
        String next = text(n, Notification.EXTRA_TEXT);
        long now = System.currentTimeMillis();
        if (!silent) {   // the page's own "rest is over": the alarm was first, or it is not coming
            if (now - prefs(ctx).getLong("done", 0) > 20000) end(ctx, tag, id, text(n, Notification.EXTRA_TITLE), next, n.contentIntent);
            return true;
        }
        if (n.when <= now + 1000 || n.when > now + MAX) return true;
        show(ctx, tag, id, n.when, text(n, Notification.EXTRA_TITLE), next, n.contentIntent, n.actions);
        return true;
    }

    private static String text(Notification n, String key) {
        CharSequence c = n.extras.getCharSequence(key);
        return c == null ? "" : c.toString();
    }

    // ── The countdown ──
    private static void show(Context ctx, String tag, int id, long end, String title, String next, PendingIntent open, Notification.Action[] actions) {
        if (!XnkPush.enabled(ctx)) return;
        String label = title.replaceAll("\\s*·.*$", "");   // "Istirahat · 10.42": the time is for browsers without this app
        Notification.Builder b = XnkChannels.builder(ctx, XnkChannels.ISTIRAHAT);
        XnkChannels.old(ctx, b, true);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(label).setContentText(next).setContentIntent(open)
            .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setCategory(Notification.CATEGORY_STOPWATCH)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCustomContentView(view(ctx, R.layout.istirahat, end, label, next))
            .setCustomBigContentView(view(ctx, R.layout.istirahat_besar, end, label, next))
            .setStyle(new Notification.DecoratedCustomViewStyle());
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(end - System.currentTimeMillis() + 90000);   // alarm refused: it still goes away
        if (actions != null) for (Notification.Action a : actions) b.addAction(a);
        nm(ctx).notify(tag, id, b.build());
        alarm(ctx, tag, id, end, next, open);
    }

    private static RemoteViews view(Context ctx, int layout, long end, String label, String next) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), layout);
        v.setChronometer(R.id.waktu, SystemClock.elapsedRealtime() + (end - System.currentTimeMillis()), null, true);
        v.setChronometerCountDown(R.id.waktu, true);
        v.setTextViewText(R.id.label, label);
        v.setTextViewText(R.id.berikut, next);
        v.setViewVisibility(R.id.berikut, next.isEmpty() ? View.GONE : View.VISIBLE);
        return v;
    }

    // ── The end ──
    private static Intent endIntent(Context ctx) { return new Intent(ctx, Receiver.class).setAction("habis"); }

    private static void alarm(Context ctx, String tag, int id, long end, String next, PendingIntent open) {
        // The page's own tap target travels with the alarm, so it still works when this process was closed in between.
        Intent i = endIntent(ctx).putExtra("tag", tag).putExtra("id", id).putExtra("next", next).putExtra("open", open);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, pi);
        }
    }

    private static void end(Context ctx, String tag, int id, String title, String next, PendingIntent open) {
        cancelAlarm(ctx);
        prefs(ctx).edit().putLong("done", System.currentTimeMillis()).apply();
        nm(ctx).cancel(tag, id);   // a new notification, so it may make its sound
        if (!XnkPush.enabled(ctx)) return;
        boolean quiet = tag != null && tag.contains(QUIET);
        Notification.Builder b = XnkChannels.builder(ctx, quiet ? XnkChannels.SENYAP : XnkChannels.SET);
        XnkChannels.old(ctx, b, quiet);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(title == null || title.isEmpty() ? prefs(ctx).getString("selesai", "Set berikutnya!") : title)
            .setContentText(next).setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PUBLIC);
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(3 * 60000);
        nm(ctx).notify(tag, id, b.build());
    }

    private static void cancelAlarm(Context ctx) {
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 1, endIntent(ctx), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (pi != null) { ctx.getSystemService(AlarmManager.class).cancel(pi); pi.cancel(); }
    }

    /** The page is open again, or the rest was stopped. */
    static void stop(Context ctx) { cancelAlarm(ctx); }

    // ── WebView shell: window.XNKRest ──
    static final class Bridge {
        private final Context ctx;
        Bridge(Context ctx) { this.ctx = ctx.getApplicationContext(); }

        /** {akhir: ms, judul, berikut, selesai, tambah, lewati, bunyi}. '1' = the phone counts and sounds the end. */
        @JavascriptInterface public String start(String json) {
            if (!WebActivity.pageOurs || !XnkPush.enabled(ctx)) return "";
            try {
                new JSONObject(json);
                prefs(ctx).edit().putString("web", json).apply();
                return fromWeb(ctx) ? "1" : "";
            } catch (JSONException e) { return ""; }
        }

        @JavascriptInterface public void stop() {
            if (WebActivity.pageOurs) stopWeb(ctx);
        }
    }

    private static String webTag(JSONObject o) { return o.optBoolean("bunyi", true) ? TAG : QUIET; }

    private static void stopWeb(Context ctx) {
        XnkRest.stop(ctx);
        nm(ctx).cancel(TAG, ID);
        nm(ctx).cancel(QUIET, ID);
    }

    private static boolean fromWeb(Context ctx) throws JSONException {
        JSONObject o = new JSONObject(prefs(ctx).getString("web", "{}"));
        long end = o.optLong("akhir"), now = System.currentTimeMillis();
        if (end <= now + 1000 || end > now + MAX) return false;
        prefs(ctx).edit().putString("selesai", o.optString("selesai", "Set berikutnya!")).apply();
        Intent home = new Intent(ctx, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        PendingIntent open = PendingIntent.getActivity(ctx, ID, home, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        show(ctx, webTag(o), ID, end, o.optString("judul"), o.optString("berikut"), open, new Notification.Action[] {
            action(ctx, "tambah", o.optString("tambah", "+15 detik"), 2), action(ctx, "lewati", o.optString("lewati", "Lewati"), 3) });
        return true;
    }

    private static Notification.Action action(Context ctx, String what, String label, int code) {
        PendingIntent pi = PendingIntent.getBroadcast(ctx, code, new Intent(ctx, Receiver.class).setAction(what),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(null, label, pi).build();
    }

    public static final class Receiver extends BroadcastReceiver {
        @SuppressWarnings("deprecation")
        @Override
        public void onReceive(Context ctx, Intent i) {
            String what = String.valueOf(i.getAction());
            if ("habis".equals(what)) {
                end(ctx, i.getStringExtra("tag"), i.getIntExtra("id", ID), "", i.getStringExtra("next"), i.getParcelableExtra("open"));
                return;
            }
            try {
                if ("tambah".equals(what)) {
                    JSONObject o = new JSONObject(prefs(ctx).getString("web", "{}"));
                    o.put("akhir", o.optLong("akhir") + 15000);
                    prefs(ctx).edit().putString("web", o.toString()).apply();
                    fromWeb(ctx);
                } else if ("lewati".equals(what)) stopWeb(ctx);
                else return;
            } catch (JSONException e) { return; }
            WebActivity.js("window.istirahatDari&&window.istirahatDari(" + JSONObject.quote(what) + ")", null);
        }
    }
}
