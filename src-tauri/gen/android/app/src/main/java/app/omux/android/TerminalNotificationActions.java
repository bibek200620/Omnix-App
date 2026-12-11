package app.omux.android;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

public final class TerminalNotificationActions extends BroadcastReceiver {
    static final String REPLY = "notificationReply";
    private static final String READ = "app.omux.android.MARK_NOTIFICATION_READ";

    static Notification.Action markRead(Context context, String owner, String event) {
        Intent intent = new Intent(context, TerminalNotificationActions.class).setAction(READ)
                .setData(Uri.parse("omnix-control://read/" + Uri.encode(owner) + "/" + Uri.encode(event)))
                .putExtra(OmuxPush.OWNER, owner).putExtra(OmuxPush.EVENT, event);
        PendingIntent access = PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(null, "Mark as read", access).build();
    }

    @Override public void onReceive(Context context, Intent intent) {
        String event = intent.getStringExtra(OmuxPush.EVENT);
        if (READ.equals(intent.getAction()) && event != null) {
            TerminalNotifications.markRead(context, intent.getStringExtra(OmuxPush.OWNER), event);
        }
    }
}
