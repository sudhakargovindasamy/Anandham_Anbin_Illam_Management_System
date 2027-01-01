package com.anandham.foodmonitor.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.anandham.foodmonitor.entity.AssignmentStatus;
import com.anandham.foodmonitor.entity.CookingAssignment;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.NotificationChannel;
import com.anandham.foodmonitor.entity.NotificationDeliveryStatus;
import com.anandham.foodmonitor.entity.NotificationType;
import com.anandham.foodmonitor.notification.SmsDeliveryResult;
import com.anandham.foodmonitor.notification.SmsGateway;
import com.anandham.foodmonitor.repository.CleaningAssignmentRepository;
import com.anandham.foodmonitor.repository.CookingAssignmentRepository;
import com.anandham.foodmonitor.repository.NotificationRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

class NotificationServiceReminderTest {

    private NotificationRepository notificationRepository;
    private CookingAssignmentRepository cookingAssignmentRepository;
    private CleaningAssignmentRepository cleaningAssignmentRepository;
    private SmsGateway smsGateway;
    private WebPushService webPushService;
    private NotificationService service;

    private final LocalDate today = LocalDate.of(2027, 1, 2);
    private Member cook1;
    private Member cook2;

    @BeforeEach
    void setUp() {
        notificationRepository = mock(NotificationRepository.class);
        cookingAssignmentRepository = mock(CookingAssignmentRepository.class);
        cleaningAssignmentRepository = mock(CleaningAssignmentRepository.class);
        smsGateway = mock(SmsGateway.class);
        webPushService = mock(WebPushService.class);
        service = new NotificationService(
                notificationRepository,
                cookingAssignmentRepository,
                cleaningAssignmentRepository,
                smsGateway,
                webPushService,
                mock(CurrentUserService.class),
                mock(DtoMapper.class));

        cook1 = new Member();
        ReflectionTestUtils.setField(cook1, "id", 1L);
        cook1.setFullName("Arun");
        cook1.setPhoneNumber("9876543210");

        cook2 = new Member();
        ReflectionTestUtils.setField(cook2, "id", 2L);
        cook2.setFullName("Bala");
        cook2.setPhoneNumber("9876543211");

        when(smsGateway.sendSms(anyString(), anyString()))
                .thenReturn(new SmsDeliveryResult(NotificationDeliveryStatus.PROVIDER_NOT_CONFIGURED, "NONE", null, null));
        when(cleaningAssignmentRepository.findByAssignmentDate(today)).thenReturn(Optional.empty());
    }

    private CookingAssignment cookingWithStatus(AssignmentStatus status) {
        CookingAssignment assignment = new CookingAssignment();
        assignment.setAssignmentDate(today);
        assignment.setStatus(status);
        assignment.addMemberSlot(cook1, (short) 1);
        assignment.addMemberSlot(cook2, (short) 2);
        return assignment;
    }

    @Test
    void eveningCookingReminderUsesDistinctTitleAndSendsPushToBothCooks() {
        when(cookingAssignmentRepository.findByAssignmentDate(today))
                .thenReturn(Optional.of(cookingWithStatus(AssignmentStatus.PENDING)));
        String morningTitle = "Today's Cooking Schedule (" + today + ")";
        String eveningTitle = "Evening Cooking Reminder (" + today + ")";

        // Morning reminder already sent, evening not yet sent.
        when(notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                any(), eq(NotificationType.UPCOMING_REMINDER), eq(today), eq(NotificationChannel.IN_APP), eq(morningTitle)))
                .thenReturn(true);
        when(notificationRepository.existsByRecipientMemberIdAndTypeAndReferenceDateAndChannelAndTitle(
                any(), eq(NotificationType.UPCOMING_REMINDER), eq(today), eq(NotificationChannel.IN_APP), eq(eveningTitle)))
                .thenReturn(false);

        int morningCount = service.dispatchSameDayReminders(today);
        int eveningCount = service.dispatchSameDayEveningCookingReminders(today);

        assertThat(morningCount).isZero();
        assertThat(eveningCount).isEqualTo(2);

        ArgumentCaptor<String> tagCaptor = ArgumentCaptor.forClass(String.class);
        verify(webPushService).sendToMember(eq(1L), eq(eveningTitle), anyString(), eq("/cooking"), tagCaptor.capture());
        verify(webPushService).sendToMember(eq(2L), eq(eveningTitle), anyString(), eq("/cooking"), anyString());
        assertThat(tagCaptor.getValue()).startsWith("anbin-upcoming_reminder-" + today);
    }

    @Test
    void eveningCookingReminderSkipsCompletedAssignment() {
        when(cookingAssignmentRepository.findByAssignmentDate(today))
                .thenReturn(Optional.of(cookingWithStatus(AssignmentStatus.COMPLETED)));

        int count = service.dispatchSameDayEveningCookingReminders(today);

        assertThat(count).isZero();
        verify(webPushService, never()).sendToMember(any(), anyString(), anyString(), anyString(), anyString());
    }
}
