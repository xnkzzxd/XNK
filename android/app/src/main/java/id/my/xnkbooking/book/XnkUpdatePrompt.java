package id.my.xnkbooking.book;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

// "Versi baru tersedia" when the app opens (T-3550; Zan: everyone can update from the app itself). Native, so every
// Android app has it: also the client apps that open in Chrome, and people who are not signed in.
//   MainActivity asks before it opens the page (a Trusted Web Activity would cover a later dialog), from the version
//   it saved at the last check. WebActivity also asks while the app is open. "Nanti" keeps quiet for a day.
final class XnkUpdatePrompt {
    private static final long CHECK_EVERY = 6 * 3600_000L;
    private static final long SNOOZE = 24 * 3600_000L;

    private final Activity act;
    private final Runnable go;          // run once the person is done with the prompt; may be null
    private AlertDialog box;
    private boolean waitingPerm, installing;

    XnkUpdatePrompt(Activity act, Runnable go) { this.act = act; this.go = go; }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("xnk", Context.MODE_PRIVATE); }

    private int latest() { return prefs(act).getInt("updLatest", 0); }

    private boolean due() {
        int latest = latest();
        if (BuildConfig.APK_NAME.isEmpty() || latest <= BuildConfig.VERSION_CODE) return false;
        SharedPreferences p = prefs(act);
        return p.getInt("updNoCode", 0) != latest || System.currentTimeMillis() - p.getLong("updNoAt", 0) > SNOOZE;
    }

    /** Look for a newer version at most every few hours and remember it; show = also ask now when there is one. */
    void check(boolean show) {
        SharedPreferences p = prefs(act);
        if (BuildConfig.APK_NAME.isEmpty() || System.currentTimeMillis() - p.getLong("updAt", 0) < CHECK_EVERY) return;
        new Thread(() -> {
            try {
                int latest = XnkUpdate.latest();
                p.edit().putInt("updLatest", latest).putLong("updAt", System.currentTimeMillis()).apply();
                if (show) act.runOnUiThread(this::showIfDue);
            } catch (Exception ignored) { /* no signal: try again next time */ }
        }).start();
    }

    /** Ask now if a newer version is known. True while the dialog (or an update it started) is on screen. */
    boolean showIfDue() {
        if (act.isFinishing() || waitingPerm || installing || (box != null && box.isShowing())) return true;
        if (!due()) return false;
        show("Versi baru tersedia.", "Perbarui", this::update);
        return true;
    }

    private void show(String text, String yes, Runnable onYes) {
        if (act.isFinishing()) return;
        if (box != null) box.dismiss();
        AlertDialog.Builder b = new AlertDialog.Builder(act, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(act.getApplicationInfo().loadLabel(act.getPackageManager()))
            .setMessage(text)
            .setCancelable(false)
            .setNegativeButton("Nanti", (d, w) -> {
                prefs(act).edit().putInt("updNoCode", latest()).putLong("updNoAt", System.currentTimeMillis()).apply();
                done();
            });
        if (yes != null) b.setPositiveButton(yes, (d, w) -> onYes.run());
        box = b.show();
        box.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(0xFFBDBDBD);
        if (yes != null) box.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(0xFFFFFFFF);
    }

    private void done() {
        waitingPerm = false;
        installing = false;
        if (go != null) go.run();
    }

    private void update() {
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            try {
                waitingPerm = true;
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
            } catch (Exception e) { done(); }
            return;
        }
        show("Mengunduh… 0%", null, null);
        new Thread(() -> {
            try {
                Intent install = XnkUpdate.download(act, pct -> act.runOnUiThread(() -> {
                    if (box != null && box.isShowing()) box.setMessage("Mengunduh… " + pct + "%");
                }));
                act.runOnUiThread(() -> {
                    if (box != null) box.dismiss();
                    try {
                        installing = true;
                        act.startActivity(install);
                    } catch (Exception e) { done(); }
                });
            } catch (Exception e) {
                act.runOnUiThread(() -> show("Unduhan gagal.", "Coba lagi", this::update));
            }
        }).start();
    }

    /** Back from Android's permission or install screen (also when the person cancelled there). */
    void onResume() {
        if (waitingPerm) {
            waitingPerm = false;
            if (Build.VERSION.SDK_INT >= 26 && act.getPackageManager().canRequestPackageInstalls()) update();
            else done();
        } else if (installing) {
            done();
        }
    }
}
