package id.my.xnkbooking.book;

import static org.junit.Assert.*;

import android.app.Application;
import android.app.Notification;
import android.os.Process;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, application = Application.class)
public class DanaTest {
    private static final String KEY = new String(new char[64]).replace('\0', 'a'), URL = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/hq";
    private Application app;
    private DanaListener reader;

    @Before public void start() {
        app = RuntimeEnvironment.getApplication();
        DanaBox.forget(app);
        reader = Robolectric.buildService(DanaListener.class).create().get();
    }

    private StatusBarNotification note(String pkg, int id, long at, String title, String text, int flags) {
        Notification n = new Notification.Builder(app, "x").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(text).build();
        n.flags |= flags;
        return new StatusBarNotification(pkg, pkg, id, null, 1, 1, 0, n, Process.myUserHandle(), at);
    }

    @Test public void amounts() {
        String t = "Pembayaran Masuk";
        assertEquals(1L, DanaText.amount(t, "Rp1 diterima di XNK Coach, Komputer."));
        assertEquals(1037L, DanaText.amount(t, "Rp1.037 diterima di XNK Coach, Komputer."));
        assertEquals(2489633L, DanaText.amount(t, "Rp 2.489.633,00 diterima di Toko"));
        assertEquals(DanaText.ODD, DanaText.amount(t, "Ada uang baru Rp1.037"));
        assertEquals(DanaText.ODD, DanaText.amount(t, "Rp1.03 diterima di Toko"));
        for (String s : new String[] { "", null, "Cashback Rp10.000 menunggu", "Dapatkan Rp1.037 diterima di Toko" }) assertEquals(DanaText.NONE, DanaText.amount("Promo", s));
        assertEquals("the group line", DanaText.NONE, DanaText.amount("", ""));
    }

    @Test public void onlyOurServerAndKey() {
        assertFalse(DanaBox.connect(app, "short", URL));
        for (String u : new String[] { null, "http://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/hq", "https://evil.example/functions/v1/xnk-engine/hq", URL + "?x=1", "https://evil.example/#" + URL }) assertFalse(DanaBox.connect(app, KEY, u));
        assertFalse(DanaBox.ready(app));
        assertTrue(DanaBox.connect(app, KEY, URL));
        assertTrue(DanaBox.ready(app));
    }

    @Test public void queuesEachPaymentOnce() {
        long now = System.currentTimeMillis();
        String text = "Rp1.037 diterima di Toko.";
        reader.onNotificationPosted(note("id.dana", 1, now, "Pembayaran Masuk", text, 0));
        assertEquals("not connected yet: nothing is kept", 0, DanaBox.waiting(app));
        assertTrue(DanaBox.connect(app, KEY, URL));
        reader.onNotificationPosted(note("com.whatsapp", 1, now, "Pembayaran Masuk", text, 0));
        reader.onNotificationPosted(note("id.dana.palsu", 1, now, "Pembayaran Masuk", text, 0));
        reader.onNotificationPosted(note("id.dana", 2, now, "", "", Notification.FLAG_GROUP_SUMMARY));
        reader.onNotificationPosted(note("id.dana", 3, now - 86400000L, "Pembayaran Masuk", text, 0));   // from before the connection
        assertEquals(0, DanaBox.waiting(app));
        StatusBarNotification n = note("id.dana", 1, now, "Pembayaran Masuk", text, 0);
        reader.onNotificationPosted(n);
        reader.onNotificationPosted(n);
        assertEquals(1, DanaBox.waiting(app));
        reader.onNotificationPosted(note("id.dana", 1, now + 5000, "Pembayaran Masuk", text, 0));
        assertEquals("the same amount a second time is a second payment", 2, DanaBox.waiting(app));
        assertTrue(DanaBox.connect(app, KEY.replace('a', 'b'), URL));
        assertEquals("a new key keeps what was not sent", 2, DanaBox.waiting(app));
        DanaBox.forget(app);
        assertEquals(0, DanaBox.waiting(app));
    }

    @Test public void permission() {
        assertFalse(DanaListener.allowed(app));
        Settings.Secure.putString(app.getContentResolver(), "enabled_notification_listeners", "a.b/a.b.C:" + app.getPackageName() + "/id.my.xnkbooking.book.DanaListener");
        assertTrue(DanaListener.allowed(app));
    }
}
