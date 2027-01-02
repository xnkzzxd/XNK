package id.xnkcoach.tesdana;

import static org.junit.Assert.*;

import android.app.Notification;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Process;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import android.view.View;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.Collections;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, qualifiers = "w390dp-h844dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class TesTest {
    private static StatusBarNotification note(MainActivity a, String pkg, int id, String title, String text) {
        Notification n = new Notification.Builder(a, "x").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(text).build();
        return new StatusBarNotification(pkg, pkg, id, null, 1, 1, 0, n, Process.myUserHandle(), System.currentTimeMillis());
    }

    @Test public void amounts() {
        assertEquals(Collections.singletonList(1037L), Nominal.all("Rp1.037 masuk"));
        assertEquals(Collections.singletonList(1037L), Nominal.all("Rp1037"));
        assertEquals(Collections.singletonList(1037L), Nominal.all("Rp\u00a01.037,00 diterima"));
        assertEquals(Collections.singletonList(248963L), Nominal.all("Kamu terima Rp 248.963."));
        assertEquals(Collections.singletonList(1248963L), Nominal.all("IDR 1,248,963"));
        assertEquals(Arrays.asList(1037L, 500L), Nominal.all("Rp1.037, biaya Rp500"));
        assertTrue(Nominal.all("Kode 1037, diskon 20%").isEmpty());
        assertTrue(Nominal.isDana("id.dana"));
        for (String p : new String[] { "com.whatsapp", "id.danamon", "com.fake.id.dana", null }) assertFalse(Nominal.isDana(p));
    }

    @Test public void readsOnlyDanaAndShowsIt() throws Exception {
        MainActivity a = Robolectric.buildActivity(MainActivity.class).setup().get();
        shot(a, "1-izin");
        assertFalse(a.allowed());
        Settings.Secure.putString(a.getContentResolver(), "enabled_notification_listeners", "id.xnkcoach.tesdana/id.xnkcoach.tesdana.DanaListener");
        assertTrue(a.allowed());
        DanaListener.connected = true;
        DanaListener l = Robolectric.buildService(DanaListener.class).create().get();
        l.onNotificationPosted(note(a, "com.whatsapp", 1, "Ibu", "Rp1.037 sudah kukirim"));
        assertEquals(0, Catatan.all(a).length());
        StatusBarNotification n = note(a, "id.dana", 2, "Rp1.037", "Pembayaran QRIS diterima");
        l.onNotificationPosted(n);
        l.onNotificationPosted(n); // the same one again: written once
        l.onNotificationPosted(note(a, "id.dana", 3, "Promo", "Ada voucher baru"));
        assertEquals(2, Catatan.all(a).length());
        JSONObject o = Catatan.all(a).getJSONObject(1);
        assertEquals("[1037]", o.getJSONArray("nominal").toString());
        org.robolectric.shadows.ShadowLooper.idleMainLooper();
        shot(a, "2-hasil");
        assertTrue(a.reportText().contains("teks: Pembayaran QRIS diterima"));
        assertFalse(a.reportText().contains("Ibu"));
    }

    private static void shot(MainActivity a, String name) throws Exception {
        String dir = System.getenv("SHOTS");
        View v = a.getWindow().getDecorView();
        int w = a.getResources().getDisplayMetrics().widthPixels, h = a.getResources().getDisplayMetrics().heightPixels;
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, h);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        if (dir != null) try (FileOutputStream f = new FileOutputStream(dir + "/" + name + ".png")) { b.compress(Bitmap.CompressFormat.PNG, 100, f); }
    }
}
