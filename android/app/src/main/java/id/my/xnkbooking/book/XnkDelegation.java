package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;

import com.google.androidbrowserhelper.trusted.DelegationService;

// Fase AS Wave 3 (T-3752): the browser hands this app the notifications of our site (Trusted Web Activity). Here they get
// our channel, so they play Pulse; the rest timer (tag xnk-istirahat) becomes a live countdown (XnkRest). The browser's
// own tag and id stay, so it can still close and count them. Anything unexpected falls back to the library's way.
public class XnkDelegation extends DelegationService {
    @Override
    public boolean onNotifyNotificationWithChannel(String tag, int id, Notification n, String channelName) {
        try {
            boolean silent = silent(n);
            Log.i("XNK", "notif " + tag + " silent=" + silent);
            if (String.valueOf(tag).contains(XnkRest.TAG)) return XnkRest.fromBrowser(this, tag, id, n, silent);
            Notification.Builder b = Notification.Builder.recoverBuilder(this, n);
            // Our bell instead of the browser's logo, no web address. The icon names this app's package: the recovered builder
            // works in the browser's, where our number means nothing, and the phone removes a message without a valid icon.
            b.setSmallIcon(Icon.createWithResource(this, R.drawable.ic_notif)).setSubText(null);
            if (Build.VERSION.SDK_INT >= 26) b.setChannelId(XnkChannels.pick(this, tag, silent));
            else XnkChannels.old(this, b, silent);
            if (!XnkPush.enabled(this)) return false;
            getSystemService(NotificationManager.class).notify(tag, id, b.build());
            return true;
        } catch (RuntimeException e) {
            Log.w("XNK", "notif", e);
            return super.onNotifyNotificationWithChannel(tag, id, n, channelName);
        }
    }

    /**
     * Did the page ask for "silent"? With channels (Android 8+) Chrome drops sound, vibration and defaults from every
     * notification; a silent one is told apart by its group alert behaviour (androidx NotificationCompat.setSilent).
     */
    @SuppressWarnings("deprecation")
    private static boolean silent(Notification n) {
        if (Build.VERSION.SDK_INT >= 26) return n.getGroupAlertBehavior() != Notification.GROUP_ALERT_ALL;
        return n.defaults == 0 && n.sound == null && (n.vibrate == null || n.vibrate.length == 0);
    }

    @Override
    public void onCancelNotification(String tag, int id) {
        if (String.valueOf(tag).contains(XnkRest.TAG)) XnkRest.stop(this);
        super.onCancelNotification(tag, id);
    }
}
