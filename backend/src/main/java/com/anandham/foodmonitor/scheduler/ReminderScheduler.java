package com.anandham.foodmonitor.scheduler;

import com.anandham.foodmonitor.service.NotificationService;
import java.time.LocalDate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(ReminderScheduler.class);

    private final NotificationService notificationService;

    public ReminderScheduler(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Scheduled(cron = "${app.scheduler.reminder-cron:0 0 18 * * *}")
    public void sendNextDayReminders() {
        LocalDate tomorrow = LocalDate.now().plusDays(1);
        int count = notificationService.dispatchUpcomingReminders(tomorrow);
        if (count > 0) {
            log.info("Dispatched {} upcoming duty reminders for {}", count, tomorrow);
        }
    }

    @Scheduled(cron = "${app.scheduler.same-day-cron:0 0 8 * * *}")
    public void sendSameDayReminders() {
        LocalDate today = LocalDate.now();
        int count = notificationService.dispatchSameDayReminders(today);
        if (count > 0) {
            log.info("Dispatched {} same-day duty reminders for {}", count, today);
        }
    }

    @Scheduled(
            cron = "${app.scheduler.read-notification-cleanup-cron:0 30 2 */5 * *}",
            zone = "${app.jwt.reset-zone:Asia/Kolkata}")
    public void cleanupReadNotifications() {
        int deleted = notificationService.purgeReadNotifications();
        if (deleted > 0) {
            log.info("Cleaned up {} read IN_APP notification(s)", deleted);
        }
    }
}
