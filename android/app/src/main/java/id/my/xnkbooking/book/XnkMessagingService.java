package id.my.xnkbooking.book;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

// Fase AL Wave 4b: FCM. In the background Android shows the message itself (channel "xnk", icon ic_notif, the tap
// opens MainActivity with the "url" extra). Here: the same notification while the app is open, and a new token
// (the page saves it again on its next open, because XNKPush.token() differs from what it saved).
public class XnkMessagingService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        XnkPush.prefs(this).edit().putString("token", token).apply();
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        RemoteMessage.Notification n = msg.getNotification();
        if (n == null || !XnkPush.enabled(this)) return;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        String url = msg.getData().get("url");
        if (url != null) open.putExtra("url", url);
        String tag = n.getTag() != null ? n.getTag() : "xnk";
        PendingIntent pi = PendingIntent.getActivity(this, tag.hashCode(), open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = android.os.Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, XnkPush.CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_notif).setContentTitle(n.getTitle()).setContentText(n.getBody())
            .setStyle(new Notification.BigTextStyle().bigText(n.getBody()))
            .setAutoCancel(true).setContentIntent(pi);
        getSystemService(NotificationManager.class).notify(tag, 1, b.build());
    }
}
