package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.MyNotificationsResponse;
import com.anandham.foodmonitor.dto.NotificationDto;
import com.anandham.foodmonitor.entity.AssignmentStatus;
import com.anandham.foodmonitor.entity.CleaningAssignment;
import com.anandham.foodmonitor.entity.CookingAssignment;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.Notification;
import com.anandham.foodmonitor.entity.NotificationChannel;
import com.anandham.foodmonitor.entity.NotificationDeliveryStatus;
import com.anandham.foodmonitor.entity.NotificationType;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.notification.SmsDeliveryResult;
import com.anandham.foodmonitor.notification.SmsGateway;
import com.anandham.foodmonitor.repository.CleaningAssignmentRepository;
import com.anandham.foodmonitor.repository.CookingAssignmentRepository;
import com.anandham.foodmonitor.repository.NotificationRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import jakarta.persistence.criteria.Predicate;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final CookingAssignmentRepository cookingAssignmentRepository;
    private final CleaningAssignmentRepository cleaningAssignmentRepository;
    private final SmsGateway smsGateway;
    private final WebPushService webPushService;
    private final CurrentUserService currentUserService;
    private final DtoMapper dtoMapper;

    public NotificationService(
            NotificationRepository notificationRepository,
            CookingAssignmentRepository cookingAssignmentRepository,
            CleaningAssignmentRepository cleaningAssignmentRepository,
            SmsGateway smsGateway,
            WebPushService webPushService,
            CurrentUserService currentUserService,
            DtoMapper dtoMapper) {
        this.notificationRepository = notificationRepository;
        this.cookingAssignmentRepository = cookingAssignmentRepository;
        this.cleaningAssignmentRepository = cleaningAssignmentRepository;
        this.smsGateway = smsGateway;
        this.webPushService = webPushService;
        this.currentUserService = currentUserService;
        this.dtoMapper = dtoMapper;
    }

    @Transactional
    public void notifyCookingAssigned(Member member, Member partner, LocalDate date) {
        List<Member> peers = partner != null ? List.of(partner) : List.of();
        notifyCookingAssigned(member, peers, date);
    }

    @Transactional
    public void notifyCookingAssigned(Member member, List<Member> coCooks, LocalDate date) {
        String partnerText = formatPartnerText(member, coCooks);
        String title = "Cooking Duty Assigned (" + date + ")";
        String message = "Anbin Illam: You are scheduled for night cooking duty on " + date + partnerText + ".";
        dispatchDualChannel(member, NotificationType.COOKING_ASSIGNED, title, message, date);
    }

    private String formatPartnerText(Member member, List<Member> cooks) {
        if (cooks == null || cooks.isEmpty()) {
            return "";
        }
        List<String> partnerNames = cooks.stream()
                .filter(c -> c != null && (member == null || !c.getId().equals(member.getId())))
                .map(Member::getFullName)
                .toList();
        if (partnerNames.isEmpty()) {
            return "";
        }
        return " with " + String.join(" & ", partnerNames);
    }

    @Transactional
    public void notifyCleaningAssigned(Member member, LocalDate date) {
        String title = "Cleaning Duty Assigned (" + date + ")";
        String message = "Anbin Illam: You are scheduled for kitchen cleaning duty on " + date + ".";
        dispatchDualChannel(member, NotificationType.CLEANING_ASSIGNED, title, message, date);
    }

    @Transactional
    public void notifyAssignmentChanged(Member member, String dutyLabel, LocalDate date, String detail) {
        String title = dutyLabel + " Assignment Updated (" + date + ")";
        String message = "Anbin Illam: " + detail;
        dispatchDualChannel(member, NotificationType.ASSIGNMENT_CHANGED, title, message, date);
    }

    @Transactional
    public int dispatchUpcomingReminders(LocalDate targetDate) {
        int created = 0;

        CookingAssignment cooking = cookingAssignmentRepository.findByAssignmentDate(targetDate).orElse(null);
        if (cooking != null) {
            List<Member> cooks = cooking.getMembers().stream().map(s -> s.getMember()).toList();
            for (Member cook : cooks) {
                String title = "Cooking Reminder (" + targetDate + ")";
                boolean alreadySent = notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                        cook.getId(), NotificationType.UPCOMING_REMINDER, targetDate, NotificationChannel.IN_APP, title);
                if (!alreadySent) {
                    String partnerText = formatPartnerText(cook, cooks);
                    dispatchDualChannel(
                            cook,
                            NotificationType.UPCOMING_REMINDER,
                            title,
                            "Reminder: Your night cooking duty is on " + targetDate + partnerText + ".",
                            targetDate);
                    created++;
                }
            }
        }

        CleaningAssignment cleaning = cleaningAssignmentRepository.findByAssignmentDate(targetDate).orElse(null);
        if (cleaning != null) {
            Member cleaner = cleaning.getMember();
            String title = "Cleaning Reminder (" + targetDate + ")";
            boolean alreadySent = notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                    cleaner.getId(), NotificationType.UPCOMING_REMINDER, targetDate, NotificationChannel.IN_APP, title);
            if (!alreadySent) {
                dispatchDualChannel(
                        cleaner,
                        NotificationType.UPCOMING_REMINDER,
                        title,
                        "Reminder: Your kitchen cleaning duty is on " + targetDate + ".",
                        targetDate);
                created++;
            }
        }

        return created;
    }

    @Transactional
    public int dispatchSameDayReminders(LocalDate today) {
        int created = 0;

        CookingAssignment cooking = cookingAssignmentRepository.findByAssignmentDate(today).orElse(null);
        if (cooking != null && cooking.getStatus() == AssignmentStatus.PENDING) {
            List<Member> cooks = cooking.getMembers().stream().map(s -> s.getMember()).toList();
            String title = "Today's Cooking Schedule (" + today + ")";
            for (Member cook : cooks) {
                boolean alreadySent = notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                        cook.getId(), NotificationType.UPCOMING_REMINDER, today, NotificationChannel.IN_APP, title);
                if (!alreadySent) {
                    String partnerText = formatPartnerText(cook, cooks);
                    dispatchDualChannel(
                            cook,
                            NotificationType.UPCOMING_REMINDER,
                            title,
                            "Anbin Illam: Today (" + today + ") is your cooking schedule" + partnerText + ".",
                            today);
                    created++;
                }
            }
        }

        CleaningAssignment cleaning = cleaningAssignmentRepository.findByAssignmentDate(today).orElse(null);
        if (cleaning != null && cleaning.getStatus() == AssignmentStatus.PENDING) {
            Member cleaner = cleaning.getMember();
            String title = "Today's Cleaning Schedule (" + today + ")";
            boolean alreadySent = notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                    cleaner.getId(), NotificationType.UPCOMING_REMINDER, today, NotificationChannel.IN_APP, title);
            if (!alreadySent) {
                dispatchDualChannel(
                        cleaner,
                        NotificationType.UPCOMING_REMINDER,
                        title,
                        "Anbin Illam: Today (" + today + ") is your kitchen cleaning schedule.",
                        today);
                created++;
            }
        }

        return created;
    }

    @Transactional
    public int dispatchSameDayEveningCookingReminders(LocalDate today) {
        int created = 0;

        CookingAssignment cooking = cookingAssignmentRepository.findByAssignmentDate(today).orElse(null);
        if (cooking != null && cooking.getStatus() == AssignmentStatus.PENDING) {
            List<Member> cooks = cooking.getMembers().stream().map(s -> s.getMember()).toList();
            String title = "Evening Cooking Reminder (" + today + ")";
            for (Member cook : cooks) {
                boolean alreadySent = notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                        cook.getId(), NotificationType.UPCOMING_REMINDER, today, NotificationChannel.IN_APP, title);
                if (!alreadySent) {
                    String partnerText = formatPartnerText(cook, cooks);
                    dispatchDualChannel(
                            cook,
                            NotificationType.UPCOMING_REMINDER,
                            title,
                            "Anbin Illam: Evening reminder — today (" + today + ") is your cooking duty" + partnerText + ".",
                            today);
                    created++;
                }
            }
        }

        return created;
    }

    @Transactional
    public MyNotificationsResponse getMyNotifications() {
        User current = currentUserService.requireCurrentUser();
        if (current.getMember() == null) {
            return new MyNotificationsResponse(0, List.of());
        }
        ZonedDateTime nowIst = ZonedDateTime.now(ZoneId.of("Asia/Kolkata"));
        if (nowIst.getHour() >= 8) {
            dispatchSameDayReminders(nowIst.toLocalDate());
        }
        if (nowIst.getHour() >= 18) {
            dispatchSameDayEveningCookingReminders(nowIst.toLocalDate());
        }
        Long memberId = current.getMember().getId();
        List<NotificationDto> items = notificationRepository
                .findByRecipientMemberIdAndChannelOrderByCreatedAtDesc(memberId, NotificationChannel.IN_APP)
                .stream()
                .map(dtoMapper::toNotificationDto)
                .toList();
        long unread = items.stream().filter(n -> !n.read()).count();
        return new MyNotificationsResponse(unread, items);
    }

    @Transactional
    public NotificationDto markAsRead(Long notificationId) {
        User current = currentUserService.requireCurrentUser();
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found"));

        if (current.getMember() == null || !notification.getRecipientMember().getId().equals(current.getMember().getId())) {
            throw new AccessDeniedException("You can only mark your own notifications as read");
        }
        if (notification.getChannel() != NotificationChannel.IN_APP) {
            throw new BadRequestException("Only in-app notifications can be marked read");
        }
        notification.setRead(true);
        return dtoMapper.toNotificationDto(notificationRepository.save(notification));
    }

    @Transactional
    public int purgeReadNotifications() {
        return notificationRepository.deleteReadByChannel(NotificationChannel.IN_APP);
    }

    @Transactional(readOnly = true)
    public List<NotificationDto> getAllNotificationLogs() {
        return getAllNotificationLogs(null, null, null);
    }

    @Transactional(readOnly = true)
    public List<NotificationDto> getAllNotificationLogs(
            NotificationChannel channel,
            NotificationDeliveryStatus deliveryStatus,
            NotificationType type) {
        Specification<Notification> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (channel != null) {
                predicates.add(cb.equal(root.get("channel"), channel));
            }
            if (deliveryStatus != null) {
                predicates.add(cb.equal(root.get("deliveryStatus"), deliveryStatus));
            }
            if (type != null) {
                predicates.add(cb.equal(root.get("type"), type));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };

        return notificationRepository.findAll(spec, Sort.by(Sort.Order.desc("createdAt"))).stream()
                .map(dtoMapper::toNotificationDto)
                .toList();
    }

    private void dispatchDualChannel(
            Member member,
            NotificationType type,
            String title,
            String message,
            LocalDate referenceDate) {
        Instant now = Instant.now();

        Notification inApp = new Notification();
        inApp.setRecipientMember(member);
        inApp.setRecipientPhone(member.getPhoneNumber());
        inApp.setType(type);
        inApp.setChannel(NotificationChannel.IN_APP);
        inApp.setTitle(title);
        inApp.setMessage(message);
        inApp.setReferenceDate(referenceDate);
        inApp.setDeliveryStatus(NotificationDeliveryStatus.SENT);
        inApp.setProviderName("IN_APP");
        inApp.setSentAt(now);
        notificationRepository.save(inApp);

        SmsDeliveryResult smsResult = smsGateway.sendSms(member.getPhoneNumber(), message);
        Notification sms = new Notification();
        sms.setRecipientMember(member);
        sms.setRecipientPhone(member.getPhoneNumber());
        sms.setType(type);
        sms.setChannel(NotificationChannel.SMS);
        sms.setTitle(title);
        sms.setMessage(message);
        sms.setReferenceDate(referenceDate);
        sms.setDeliveryStatus(smsResult.status());
        sms.setProviderName(smsResult.providerName());
        sms.setProviderMessageId(smsResult.providerMessageId());
        sms.setErrorMessage(smsResult.errorMessage());
        if (smsResult.status() == NotificationDeliveryStatus.SENT) {
            sms.setSentAt(Instant.now());
        }
        notificationRepository.save(sms);

        String lowerTitle = title != null ? title.toLowerCase() : "";
        String targetUrl = switch (type) {
            case COOKING_ASSIGNED -> "/cooking";
            case CLEANING_ASSIGNED -> "/cleaning";
            default -> lowerTitle.contains("cooking") ? "/cooking" : lowerTitle.contains("cleaning") ? "/cleaning" : "/notifications";
        };
        String tag = "anbin-" + type.name().toLowerCase() + "-" + referenceDate + "-" + Integer.toHexString(title != null ? title.hashCode() : 0);
        webPushService.sendToMember(member.getId(), title, message, targetUrl, tag);
    }
}
