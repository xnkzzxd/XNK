package id.my.xnkbooking.book;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Sends what is waiting once there is a network, and says every 6 hours that this phone still reads (T-4208). */
public class DanaJob extends JobService {
    @Override public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            if (!DanaListener.connected) {
                DanaListener.rebind(this);
                try { Thread.sleep(4000); } catch (InterruptedException e) { /* report as it is */ }
            }
            jobFinished(p, !DanaBox.send(this) && p.getJobId() == DanaBox.JOB_SEND);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return p.getJobId() == DanaBox.JOB_SEND; }
}
