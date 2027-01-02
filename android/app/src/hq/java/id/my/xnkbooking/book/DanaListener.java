package id.my.xnkbooking.book;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

// T-4208: Android hands every notification to a listener. The first line drops everything that is not the DANA app, unread.
// From DANA only the amount and the time are kept; the text is never stored, shown or sent.
public class DanaListener extends NotificationListenerService {
    static volatile boolean connected;

    static boolean allowed(Context c) {
        String on = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (on == null) return false;
        ComponentName me = new ComponentName(c, DanaListener.class);
        for (String s : on.split(":")) if (me.equals(ComponentName.unflattenFromString(s))) return true;
        return false;
    }

    /** Some phones drop the listener after an update or a restart; this asks for it again. */
    static void rebind(Context c) {
        if (!connected && allowed(c)) try { requestRebind(new ComponentName(c, DanaListener.class)); } catch (RuntimeException e) { /* the next ping tries again */ }
    }

    @Override public void onListenerConnected() {
        connected = true;
        try {   // came in while the reader was off and still on the phone
            StatusBarNotification[] now = getActiveNotifications();
            if (now != null) for (StatusBarNotification n : now) take(n);
        } catch (RuntimeException e) { /* only new ones then */ }
        DanaBox.sendSoon(this);
    }

    @Override public void onListenerDisconnected() { connected = false; }

    @Override public void onNotificationPosted(StatusBarNotification n) { if (take(n)) DanaBox.sendSoon(this); }

    private boolean take(StatusBarNotification n) {
        if (n == null || !"id.dana".equals(n.getPackageName())) return false;
        Notification x = n.getNotification();
        if (x == null || x.extras == null || (x.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return false;
        long amount = DanaText.amount(str(x.extras, Notification.EXTRA_TITLE), str(x.extras, Notification.EXTRA_TEXT));
        if (amount == DanaText.NONE) return false;
        return DanaBox.add(this, n.getKey(), n.getPostTime(), amount);
    }

    private static String str(Bundle b, String k) { CharSequence c = b.getCharSequence(k); return c == null ? "" : c.toString(); }
}
