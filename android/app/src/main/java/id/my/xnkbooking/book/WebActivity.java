package id.my.xnkbooking.book;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Bitmap;

import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import java.lang.ref.WeakReference;
import java.util.ArrayList;

// WebView fallback (Fase AL Wave 4): used only when the phone has no browser that can run a Trusted Web Activity
// (MainActivity decides). Thin shell around BuildConfig.HOME or the link that opened the app.
public class WebActivity extends Activity {
    private static final String HOME = BuildConfig.HOME;
    private static final int PICK_FILE = 1;
    static final int ASK_NOTIF = 2;
    /** True while the top page is one of our app sites (isApp): only then do the window.XNK* bridges answer (Wave 4b). */
    static volatile boolean pageOurs;
    static volatile String pageUrl;

    /** The app is on screen (FCM: the page may show the message itself). */
    static volatile boolean front;
    private static WeakReference<WebActivity> open = new WeakReference<>(null);

    /** Runs js in the open page of ours; without one nothing happens (and done is not called). */
    static void js(String code, ValueCallback<String> done) {
        WebActivity a = open.get();
        if (a == null || !pageOurs) return;
        a.runOnUiThread(() -> { if (!a.isDestroyed()) a.web.evaluateJavascript(code, done); });
    }

    private XnkPush.Bridge push;

    private WebView web;
    private XnkUpdatePrompt update;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xFF0B0B0B);
        // Debug builds only (CI's emulator pass, android/tests): lets the test drive the page.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        open = new WeakReference<>(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " XNKAndroid" + (passkeys(s) ? " XNKPasskey" : "")); // the portal hides its on-screen back arrows
        s.setSupportMultipleWindows(false); // target=_blank links come through shouldOverrideUrlLoading
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true); // the portal is a script.google.com iframe

        if (XnkPush.init(this)) {
            push = new XnkPush.Bridge(this, web);
            web.addJavascriptInterface(push, "XNKPush");
        }
        web.addJavascriptInterface(new XnkFiles(this), "XNKFiles"); // share cards: share sheet + save (2026-12-18)
        web.addJavascriptInterface(new XnkRest.Bridge(this), "XNKRest"); // rest timer on the lock screen (T-3752)
        web.addJavascriptInterface(new XnkUpdate(this, web), "XNKApp"); // Perbarui aplikasi (2026-12-18)
        XnkExtra.attach(this, web); // what only one app has (XNK HQ: the DANA reader, T-4208)
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                Uri u = Uri.parse(url);
                String host = u.getHost();
                pageUrl = url;
                pageOurs = "https".equals(u.getScheme()) && host != null && (site(host, "xnkcoach.id") || site(host, "coachvin.my.id"));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (isOurs(uri)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri)); // wa.me, tel:, maps, etc.
                } catch (Exception ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    Intent pick = params.createIntent();
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(pick, PICK_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        if (state != null) web.restoreState(state);
        else web.loadUrl(startUrl(getIntent()));
    }

    /** T-3700: passkeys for our own sites (/.well-known/assetlinks.json, get_login_creds). False = the phone's WebView is too old; the panel then offers only the PIN. */
    private static boolean passkeys(WebSettings s) {
        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) return false;
            WebSettingsCompat.setWebAuthenticationSupport(s, WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
            return WebSettingsCompat.getWebAuthenticationSupport(s) == WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP;
        } catch (RuntimeException e) {
            return false;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        front = true;
        if (update == null) update = new XnkUpdatePrompt(this, null);
        update.onResume();
        if (!update.showIfDue()) update.check(true);
        XnkExtra.resume(this);
    }

    @Override
    protected void onPause() {
        front = false;
        super.onPause();
    }

    // A notification or link may open a page of ours; anything else starts at HOME. An FCM notification tap (Wave 4b)
    // carries its page in the "url" extra.
    static String startUrl(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        return u != null && "https".equals(u.getScheme()) && isOurs(u) ? u.toString() : HOME;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getData() != null) web.loadUrl(startUrl(intent));
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req == ASK_NOTIF && push != null) push.afterPermission();
    }

    /** host is the domain itself or a subdomain of it (never "evil" + domain). */
    static boolean site(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    static boolean isOurs(Uri uri) {
        String scheme = uri.getScheme(), host = uri.getHost();
        if (host == null || !("https".equals(scheme) || "http".equals(scheme))) return false;
        return site(host, "xnkcoach.id") || site(host, "coachvin.my.id")
            || site(host, "xnkbooking.my.id") || site(host, "xnk.my.id") || host.equals("xnk.web.id")
            || site(host, "google.com") || site(host, "googleusercontent.com");
    }

    /** Several files, and on some phones a single one, come back in the clip data, which parseResult does not read on every WebView. */
    private static Uri[] picked(int result, Intent data) {
        ClipData clip = result == RESULT_OK && data != null ? data.getClipData() : null;
        if (clip == null || clip.getItemCount() == 0) return WebChromeClient.FileChooserParams.parseResult(result, data);
        ArrayList<Uri> out = new ArrayList<>();
        for (int i = 0; i < clip.getItemCount(); i++) if (clip.getItemAt(i).getUri() != null) out.add(clip.getItemAt(i).getUri());
        return out.isEmpty() ? null : out.toArray(new Uri[0]);
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        if (req == PICK_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(picked(result, data));
            fileCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    // Back (T-3680): the page decides first (window.xnkBack in the panel and the portal: 1 = it went one step back,
    // 2 = it is on its home screen). Leaving hides the app like the Home button does, so the page stays alive and
    // opens again without loading. Pages without xnkBack (HQ, Konten, start pages) use the WebView's own history.
    private int backTurn;

    @Override
    public void onBackPressed() {
        final int turn = ++backTurn;
        web.evaluateJavascript("(window.xnkBack ? window.xnkBack() : 0)", r -> finishBack(turn, r));
        web.postDelayed(() -> finishBack(turn, "0"), 1500);   // a page that hangs never answers
    }

    private void finishBack(int turn, String answer) {
        if (turn != backTurn) return;
        backTurn++;
        if ("1".equals(answer)) return;
        if (!"2".equals(answer) && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }
}
