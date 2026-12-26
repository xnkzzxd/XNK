package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationManager;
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
            // Chrome turns "silent" into a notification without defaults, sound and vibration.
            boolean silent = silent(n);
            Log.i("XNK", "notif " + tag + " silent=" + silent);
            if (String.valueOf(tag).contains(XnkRest.TAG)) return XnkRest.fromBrowser(this, tag, id, n, silent);
            Notification.Builder b = Notification.Builder.recoverBuilder(this, n);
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

    @SuppressWarnings("deprecation")
    private static boolean silent(Notification n) {
        return n.defaults == 0 && n.sound == null && (n.vibrate == null || n.vibrate.length == 0);
    }

    @Override
    public void onCancelNotification(String tag, int id) {
        if (String.valueOf(tag).contains(XnkRest.TAG)) XnkRest.stop(this);
        super.onCancelNotification(tag, id);
    }
}
