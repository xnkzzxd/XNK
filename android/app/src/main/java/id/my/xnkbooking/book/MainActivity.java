package id.my.xnkbooking.book;

import android.app.Activity;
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

    private TwaLauncher launcher;
    private boolean launched;
    private XnkUpdatePrompt update;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // The icon, while the app is still open but was started another way (a notification, the installer's Open):
        // Android puts a second front door on top. Step aside, so the open page shows as it was (T-3680).
        Intent from = getIntent();
        if (!isTaskRoot() && from != null && Intent.ACTION_MAIN.equals(from.getAction()) && from.hasCategory(Intent.CATEGORY_LAUNCHER)) {
            finish();
            return;
        }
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
        // Notifications are asked for by the page, in the coach's words (T-3750); the browser then opens this app's question.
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
        // Only a link or a tapped notification names a page. A plain launch brings the open page back as it was (T-3680).
        if (!BuildConfig.HOME.equals(url)) i.setData(Uri.parse(url));
        startActivity(i);
        finish();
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
