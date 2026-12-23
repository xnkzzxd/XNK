package id.my.xnkbooking.book;

import android.Manifest;
import android.app.Activity;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import com.google.androidbrowserhelper.trusted.TwaLauncher;
import com.google.androidbrowserhelper.trusted.TwaProviderPicker;

// Fase AL Wave 4 (T-3304): the app's front door. The launcher component keeps its old name, so icons on the home
// screen stay after the update.
//   - A browser that can run a Trusted Web Activity (Chrome, Samsung Internet, Edge, ...) → the site opens full
//     screen in it, with that browser's real Web Push. Notifications come under this app's name (DelegationService
//     in the manifest). app.xnkcoach.id/.well-known/assetlinks.json proves the site and this app belong together.
//   - No such browser → WebActivity (the old WebView shell).
public class MainActivity extends Activity {
    private static final int INK = 0xFF0B0B0B;

    private static final int ASK_NOTIF = 7;

    private TwaLauncher launcher;
    private boolean launched;
    private String pendingUrl;
    private XnkUpdatePrompt update;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = startUrl(getIntent());
        update = new XnkUpdatePrompt(this, () -> open(url));
        if (update.showIfDue()) return;   // "Versi baru tersedia": the page opens after the answer
        open(url);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (update != null) update.onResume();
    }

    private void open(String url) {
        TwaProviderPicker.Action pick = TwaProviderPicker.pickProvider(getPackageManager());
        if (!BuildConfig.USE_TWA || pick.launchMode != TwaProviderPicker.LaunchMode.TRUSTED_WEB_ACTIVITY) {
            openWebView(url);   // WebActivity looks for a newer version itself
            return;
        }
        update.check(false);    // the Chrome window would cover a later question: remembered for the next opening
        // Owner 2026-12-17: pushes showed with the Chrome icon. The browser hands notifications to this app only when
        // the app itself may show them (Android 13+). A site that already had Chrome's permission never asks again, so
        // ask once here, before the site opens.
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences prefs = getSharedPreferences("xnk", MODE_PRIVATE);
            if (!prefs.getBoolean("notifAsked", false)) {
                prefs.edit().putBoolean("notifAsked", true).apply();
                pendingUrl = url;
                requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK_NOTIF);
                return;
            }
        }
        launchTwa(url);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code != ASK_NOTIF || pendingUrl == null) return;
        String url = pendingUrl;
        pendingUrl = null;
        launchTwa(url);
    }

    private void launchTwa(String url) {
        try {
            CustomTabColorSchemeParams ink = new CustomTabColorSchemeParams.Builder()
                .setToolbarColor(INK).setNavigationBarColor(INK).build();
            TrustedWebActivityIntentBuilder b = new TrustedWebActivityIntentBuilder(Uri.parse(url))
                .setDefaultColorSchemeParams(ink);
            launcher = new TwaLauncher(this);
            launcher.launch(b, null, null, null);
            launched = true;
        } catch (Exception e) {
            openWebView(url);
        }
    }

    // A tapped FCM notification (Wave 4b) brings its page as the "url" extra.
    private String startUrl(Intent intent) {
        String fromPush = intent == null ? null : XnkPush.resolve(this, intent.getStringExtra("url"));
        return fromPush != null ? fromPush : WebActivity.startUrl(intent);
    }

    private void openWebView(String url) {
        Intent i = new Intent(this, WebActivity.class);
        i.setData(Uri.parse(url));
        startActivity(i);
        finish();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        if (launcher == null) {   // WebView phone: hand the page to WebActivity (singleTask, so it reuses the open one)
            if (intent.getData() != null || intent.getStringExtra("url") != null) openWebView(startUrl(intent));
            return;
        }
        if (intent.getData() == null && intent.getStringExtra("url") == null) return;
        try {
            launcher.launch(new TrustedWebActivityIntentBuilder(Uri.parse(startUrl(intent))), null, null, null);
        } catch (Exception ignored) { }
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        if (launched) finish();   // back from the browser closes the app instead of showing an empty screen
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (launcher != null) launcher.destroy();
    }
}
