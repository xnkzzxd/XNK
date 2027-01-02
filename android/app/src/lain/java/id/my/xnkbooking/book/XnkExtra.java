package id.my.xnkbooking.book;

import android.webkit.WebView;

// What only one app has (android/app/build.gradle picks the folder): src/hq/java has the DANA reader, every other app this.
final class XnkExtra {
    private XnkExtra() { }
    static void attach(WebActivity act, WebView web) { }
    static void resume(WebActivity act) { }
}
