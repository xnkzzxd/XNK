package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

import java.util.Locale;

// Fase AS Wave 3 (T-3752, docs/kabar): the notification channels of our apps, each with its own switch and sound in the
// phone's settings. Every channel that makes a sound plays Pulse (res/raw/pulse). A channel's sound can never change after
// it was created: another sound needs a new id.
final class XnkChannels {
    static final String SESI = "xnk-sesi", KABAR = "xnk-kabar", TAGIHAN = "xnk-tagihan", PENTING = "xnk-penting",
        SENYAP = "xnk-senyap", ISTIRAHAT = "xnk-istirahat", SET = "xnk-set";
    static final long[] BUZZ = { 0, 40, 110, 40 };

    private XnkChannels() { }

    static Uri pulse(Context ctx) { return Uri.parse("android.resource://" + ctx.getPackageName() + "/raw/pulse"); }

    /** Client apps list their types at once; coach apps get two. The rest timer adds its own when it is first used. */
    static void init(Context ctx) {
        if (BuildConfig.USE_TWA) { make(ctx, SESI); make(ctx, KABAR); make(ctx, TAGIHAN); }
        else make(ctx, PENTING);
        make(ctx, SENYAP);
    }

    static String make(Context ctx, String id) {
        if (Build.VERSION.SDK_INT < 26) return id;
        boolean loud = !SENYAP.equals(id) && !ISTIRAHAT.equals(id);
        NotificationChannel c = new NotificationChannel(id, name(id),
            loud ? NotificationManager.IMPORTANCE_HIGH : ISTIRAHAT.equals(id) ? NotificationManager.IMPORTANCE_DEFAULT : NotificationManager.IMPORTANCE_LOW);
        if (loud) {
            c.setSound(pulse(ctx), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            c.enableVibration(true);
            c.setVibrationPattern(BUZZ);
        } else {
            c.setSound(null, null);
            c.enableVibration(false);
        }
        ctx.getSystemService(NotificationManager.class).createNotificationChannel(c);
        return id;
    }

    private static String name(String id) {
        String l = Locale.getDefault().getLanguage();
        boolean ind = "in".equals(l) || "id".equals(l);
        switch (id) {
            case SESI: return ind ? "Sesi latihan" : "Sessions";
            case TAGIHAN: return ind ? "Tagihan" : "Bills";
            case PENTING: return ind ? "Perlu ditindak" : "Needs action";
            case SENYAP: return ind ? "Tanpa suara" : "Silent";
            case ISTIRAHAT: return ind ? "Timer istirahat" : "Rest timer";
            case SET: return ind ? "Istirahat selesai" : "Rest is over";
            default: return ind ? "Kabar dari coach" : "News from the coach";
        }
    }

    /** The channel for one of our messages. mark = the push tag (browser) or its kind (FCM). */
    static String pick(Context ctx, String mark, boolean silent) {
        String m = String.valueOf(mark);
        String id = silent ? SENYAP : !BuildConfig.USE_TWA ? PENTING : m.contains("tagihan") ? TAGIHAN
            : m.contains("sesi") && !m.contains("selesai") ? SESI : KABAR;
        return make(ctx, id);
    }

    /** Before Android 8 there are no channels: sound and vibration sit on the notification itself. */
    @SuppressWarnings("deprecation")
    static void old(Context ctx, Notification.Builder b, boolean silent) {
        if (Build.VERSION.SDK_INT >= 26) return;
        b.setDefaults(0).setSound(silent ? null : pulse(ctx)).setVibrate(silent ? null : BUZZ)
            .setPriority(silent ? Notification.PRIORITY_LOW : Notification.PRIORITY_HIGH);
    }

    static Notification.Builder builder(Context ctx, String channel) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, make(ctx, channel)) : new Notification.Builder(ctx);
    }
}
