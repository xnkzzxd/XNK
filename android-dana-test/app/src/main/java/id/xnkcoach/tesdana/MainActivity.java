package id.xnkcoach.tesdana;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class MainActivity extends Activity {
    private LinearLayout box;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.BLACK);
        ScrollView s = new ScrollView(this);
        s.setFillViewport(true);
        s.setFitsSystemWindows(true);
        s.setBackgroundColor(0xFFFAFAF9);
        box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(16), dp(20), dp(16), dp(32));
        s.addView(box);
        setContentView(s);
    }

    @Override protected void onResume() {
        super.onResume();
        DanaListener.changed = () -> runOnUiThread(this::draw);
        if (allowed() && !DanaListener.connected) {
            // Some phones stop the reader; this asks Android to start it again.
            try { NotificationListenerService.requestRebind(new ComponentName(this, DanaListener.class)); } catch (RuntimeException e) { /* shown as "belum tersambung" */ }
        }
        draw();
    }

    @Override protected void onPause() { super.onPause(); DanaListener.changed = null; }

    boolean allowed() {
        String on = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (on == null) return false;
        ComponentName me = new ComponentName(this, DanaListener.class);
        for (String one : on.split(":")) if (me.equals(ComponentName.unflattenFromString(one))) return true;
        return false;
    }

    private void draw() {
        box.removeAllViews();
        boolean ok = allowed();
        text(box, "Tes DANA", 26, true, Color.BLACK);
        text(box, ok ? (DanaListener.connected ? "Siap membaca notifikasi DANA" : "Izin ada, pembaca belum tersambung") : "Belum ada izin", 15, false, 0xFF444444);
        if (!ok) {
            LinearLayout c = card();
            text(c, "1. Beri izin", 17, true, Color.BLACK);
            text(c, "Pilih Tes DANA XNK, lalu nyalakan.", 15, false, 0xFF444444);
            button(c, "Beri izin", true, v -> go(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
            LinearLayout d = card();
            text(d, "Tidak bisa dinyalakan?", 17, true, Color.BLACK);
            text(d, "Coba langkah 1 dulu. Lalu buka info aplikasi, ketuk ⋮ di kanan atas, pilih \"Izinkan setelan terbatas\", dan ulangi langkah 1.", 15, false, 0xFF444444);
            button(d, "Buka info aplikasi", false, v -> go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        }
        JSONArray a = Catatan.all(this);
        int n = 0;
        for (int i = 0; i < a.length(); i++) if (!a.optJSONObject(i).has("event")) n++;
        LinearLayout h = card();
        text(h, "Notifikasi DANA: " + n, 17, true, Color.BLACK);
        text(h, "Hanya tersimpan di HP ini. Aplikasi ini tidak punya izin internet.", 14, false, 0xFF555555);
        button(h, "Kirim laporan", true, v -> report());
        if (a.length() > 0) button(h, "Hapus catatan", false, v -> new AlertDialog.Builder(this).setMessage("Hapus semua catatan tes?")
            .setPositiveButton("Hapus", (x, y) -> { Catatan.clear(this); draw(); }).setNegativeButton("Batal", null).show());
        for (int i = 0; i < a.length(); i++) row(a.optJSONObject(i));
    }

    private void row(JSONObject o) {
        LinearLayout c = card();
        if (o.has("event")) { text(c, time(o.optLong("at")) + " · " + o.optString("event"), 14, false, 0xFF555555); return; }
        JSONArray m = o.optJSONArray("nominal");
        text(c, m == null || m.length() == 0 ? "Tanpa nominal" : rupiah(m), 22, true, Color.BLACK);
        text(c, time(o.optLong("at")) + " · " + how(o), 14, false, 0xFF555555);
        for (String k : new String[] { "title", "text", "big" }) if (!o.optString(k).isEmpty()) text(c, o.optString(k), 15, k.equals("title"), 0xFF222222);
    }

    private static String how(JSONObject o) {
        long s = Math.max(0, (o.optLong("at") - o.optLong("posted")) / 1000);
        return (o.optBoolean("late") ? "terbaca susulan, " : "") + s + " dtk · layar " + (o.optBoolean("screen") ? "nyala" : "mati");
    }

    private static String rupiah(JSONArray m) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < m.length(); i++) s.append(i > 0 ? " / " : "").append("Rp ").append(String.format(new Locale("in", "ID"), "%,d", m.optLong(i)));
        return s.toString();
    }

    private static String time(long t) { return new SimpleDateFormat("d/M HH:mm:ss", Locale.US).format(new Date(t)); }

    String reportText() {
        StringBuilder s = new StringBuilder("Tes DANA 1.0\n");
        s.append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(", Android ").append(Build.VERSION.RELEASE).append('\n');
        s.append("Izin: ").append(allowed() ? "ya" : "tidak").append(", tersambung: ").append(DanaListener.connected ? "ya" : "tidak").append("\n");
        JSONArray a = Catatan.all(this);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            s.append('\n').append(time(o.optLong("at"))).append(" · ");
            if (o.has("event")) { s.append(o.optString("event")).append('\n'); continue; }
            s.append(how(o)).append(o.optBoolean("group") ? " · ringkasan grup" : "").append(" · ").append(o.optString("pkg")).append('\n');
            s.append("nominal: ").append(o.optJSONArray("nominal")).append('\n');
            s.append("judul: ").append(o.optString("title")).append("\nteks: ").append(o.optString("text")).append('\n');
            if (!o.optString("big").isEmpty()) s.append("panjang: ").append(o.optString("big")).append('\n');
            if (!o.optString("sub").isEmpty()) s.append("sub: ").append(o.optString("sub")).append('\n');
        }
        return s.toString();
    }

    private void report() {
        String t = reportText();
        new AlertDialog.Builder(this).setTitle("Cek dulu isinya").setMessage(t)
            .setPositiveButton("Kirim", (x, y) -> go(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Kirim laporan")))
            .setNegativeButton("Batal", null).show();
    }

    private void go(Intent i) {
        try { startActivity(i); } catch (ActivityNotFoundException | SecurityException e) { Toast.makeText(this, "Halaman ini tidak ada di HP ini.", Toast.LENGTH_LONG).show(); }
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(dp(16), dp(14), dp(16), dp(14));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE); g.setCornerRadius(dp(14)); g.setStroke(dp(1), 0xFFDDDDDD);
        c.setBackground(g);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(12);
        box.addView(c, p);
        return c;
    }

    private void text(LinearLayout to, String s, int sp, boolean bold, int color) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(sp); t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(2), 0, dp(2));
        to.addView(t);
    }

    private void button(LinearLayout to, String s, boolean main, View.OnClickListener f) {
        Button b = new Button(this);
        b.setText(s); b.setAllCaps(false); b.setTextSize(16); b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setStateListAnimator(null); b.setGravity(Gravity.CENTER); b.setMinHeight(dp(48));
        b.setTextColor(main ? Color.WHITE : Color.BLACK);
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(10)); g.setColor(main ? Color.BLACK : Color.WHITE); g.setStroke(dp(1), main ? Color.BLACK : 0xFFCCCCCC);
        b.setBackground(g);
        b.setOnClickListener(f);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(10);
        to.addView(b, p);
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
}
