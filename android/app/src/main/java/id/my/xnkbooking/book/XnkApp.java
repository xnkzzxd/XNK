package id.my.xnkbooking.book;

import android.app.Application;

// Fase AL Wave 4b: Firebase must be ready before FirebaseMessagingService starts (also when the app is closed).
public class XnkApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        XnkChannels.init(this);
        XnkPush.init(this);
    }
}
