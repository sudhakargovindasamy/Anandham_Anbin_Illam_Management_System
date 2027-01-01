package com.anandham.foodmonitor.scheduler;

import com.anandham.foodmonitor.service.ExpenseService;
import com.anandham.foodmonitor.service.NotificationService;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(ReminderScheduler.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final NotificationService notificationService;
    private final ExpenseService expenseService;

    public ReminderScheduler(NotificationService notificationService, ExpenseService expenseService) {
        this.notificationService = notificationService;
        this.expenseService = expenseService;
    }

    @Scheduled(
            cron = "${app.scheduler.reminder-cron:0 0 18 * * *}",
            zone = "${app.jwt.reset-zone:Asia/Kolkata}")
    public void sendNextDayReminders() {
        LocalDate tomorrow = LocalDate.now(IST).plusDays(1);
        int count = notificationService.dispatchUpcomingReminders(tomorrow);
        if (count > 0) {
            log.info("Dispatched {} upcoming duty reminders for {}", count, tomorrow);
        }
    }

    @Scheduled(
            cron = "${app.scheduler.same-day-cron:0 0 8 * * *}",
            zone = "${app.jwt.reset-zone:Asia/Kolkata}")
    public void sendSameDayReminders() {
        LocalDate today = LocalDate.now(IST);
        int count = notificationService.dispatchSameDayReminders(today);
        if (count > 0) {
            log.info("Dispatched {} same-day duty reminders for {}", count, today);
        }
    }

    @Scheduled(
            cron = "${app.scheduler.same-day-evening-cron:0 0 18 * * *}",
            zone = "${app.jwt.reset-zone:Asia/Kolkata}")
    public void sendSameDayEveningCookingReminders() {
        LocalDate today = LocalDate.now(IST);
        int count = notificationService.dispatchSameDayEveningCookingReminders(today);
        if (count > 0) {
            log.info("Dispatched {} same-day evening cooking reminders for {}", count, today);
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

    @Scheduled(cron = "0 5 0 1 * *", zone = "${app.jwt.reset-zone:Asia/Kolkata}")
    public void archivePreviousMonthExpenseSummary() {
        String prevMonth = YearMonth.now(ZoneId.of("Asia/Kolkata")).minusMonths(1).toString();
        expenseService.archiveMonthSummary(prevMonth, "MONTHLY_CLOSE");
        log.info("Archived monthly expense summary snapshot for {}", prevMonth);
    }
}
