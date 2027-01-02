package id.xnkcoach.tesdana;

import android.app.Notification;
import android.content.Context;
import android.os.Bundle;
import android.os.PowerManager;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class DanaListener extends NotificationListenerService {
    static volatile boolean connected;
    static volatile Runnable changed;

    @Override public void onListenerConnected() {
        connected = true;
        event("Pembaca tersambung");
        // Notifications that came while the reader was off and are still on the phone.
        try {
            StatusBarNotification[] now = getActiveNotifications();
            if (now != null) for (StatusBarNotification n : now) take(n, true);
        } catch (RuntimeException e) { event("Daftar notifikasi tidak terbaca"); }
        tell();
    }

    @Override public void onListenerDisconnected() { connected = false; event("Pembaca terputus"); tell(); }

    @Override public void onNotificationPosted(StatusBarNotification n) { take(n, false); tell(); }

    private void take(StatusBarNotification n, boolean late) {
        if (n == null || !Nominal.isDana(n.getPackageName())) return; // first line: every other app is dropped unread
        try {
            Notification x = n.getNotification();
            Bundle e = x.extras == null ? new Bundle() : x.extras;
            String title = str(e, Notification.EXTRA_TITLE), text = str(e, Notification.EXTRA_TEXT), big = str(e, Notification.EXTRA_BIG_TEXT);
            long now = System.currentTimeMillis();
            String id = n.getKey() + "|" + n.getPostTime() + "|" + (title + "|" + text + "|" + big).hashCode();
            if (Catatan.has(this, id)) return;
            JSONObject o = new JSONObject();
            o.put("id", id).put("at", now).put("posted", n.getPostTime()).put("pkg", n.getPackageName());
            o.put("title", title).put("text", text).put("big", big.equals(text) ? "" : big).put("sub", str(e, Notification.EXTRA_SUB_TEXT));
            o.put("nominal", new JSONArray(Nominal.all(title + "\n" + text + "\n" + big)));
            o.put("late", late).put("group", (x.flags & Notification.FLAG_GROUP_SUMMARY) != 0);
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            o.put("screen", pm == null || pm.isInteractive());
            Catatan.add(this, o);
        } catch (JSONException | RuntimeException ex) { event("Satu notifikasi DANA gagal dibaca"); }
    }

    private static String str(Bundle b, String k) { CharSequence c = b.getCharSequence(k); return c == null ? "" : c.toString(); }

    private void event(String what) {
        try { Catatan.add(this, new JSONObject().put("at", System.currentTimeMillis()).put("event", what)); } catch (JSONException e) { /* plain strings */ }
    }

    private static void tell() { Runnable r = changed; if (r != null) r.run(); }
}
