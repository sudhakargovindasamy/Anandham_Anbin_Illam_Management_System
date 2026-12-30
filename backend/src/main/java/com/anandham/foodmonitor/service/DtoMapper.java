package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.AssignmentHistoryDto;
import com.anandham.foodmonitor.dto.BillRecordDto;
import com.anandham.foodmonitor.dto.CleaningAssignmentDto;
import com.anandham.foodmonitor.dto.CookingAssignmentDto;
import com.anandham.foodmonitor.dto.FoodRecordDto;
import com.anandham.foodmonitor.dto.MemberDto;
import com.anandham.foodmonitor.dto.MemberSummaryDto;
import com.anandham.foodmonitor.dto.NotificationDto;
import com.anandham.foodmonitor.dto.UserProfileDto;
import com.anandham.foodmonitor.entity.AssignmentHistory;
import com.anandham.foodmonitor.entity.BillRecord;
import com.anandham.foodmonitor.entity.CleaningAssignment;
import com.anandham.foodmonitor.entity.CookingAssignment;
import com.anandham.foodmonitor.entity.FoodItem;
import com.anandham.foodmonitor.entity.FoodRecord;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.Notification;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.UserRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

@Component
public class DtoMapper {

    private final UserRepository userRepository;

    public DtoMapper(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public Map<Long, String> loadProfilePhotos(Collection<Long> memberIds) {
        if (memberIds == null || memberIds.isEmpty()) {
            return Map.of();
        }
        Set<Long> cleanIds = memberIds.stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (cleanIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> map = new HashMap<>();
        for (UserRepository.MemberPhotoRow row : userRepository.findProfilePhotosByMemberIds(cleanIds)) {
            if (row.getProfilePhoto() != null && !row.getProfilePhoto().isBlank()) {
                map.put(row.getMemberId(), row.getProfilePhoto());
            }
        }
        return map;
    }

    public String loadProfilePhoto(Long memberId) {
        if (memberId == null) {
            return null;
        }
        return loadProfilePhotos(List.of(memberId)).get(memberId);
    }

    public UserProfileDto toUserProfile(User user) {
        Member member = user.getMember();
        return new UserProfileDto(
                user.getId(),
                user.getUsername(),
                user.getRole().getName().name(),
                member != null ? member.getId() : null,
                member != null ? member.getMemberCode() : null,
                member != null ? member.getFullName() : user.getUsername(),
                member != null ? member.getPhoneNumber() : null,
                user.getProfilePhoto(),
                user.isMustChangePassword(),
                user.isFinanceManager());
    }

    public MemberSummaryDto toMemberSummary(Member member) {
        if (member == null) {
            return null;
        }
        return toMemberSummary(member, loadProfilePhoto(member.getId()));
    }

    public MemberSummaryDto toMemberSummary(Member member, Map<Long, String> profilePhotos) {
        if (member == null) {
            return null;
        }
        String photo = profilePhotos != null ? profilePhotos.get(member.getId()) : null;
        return toMemberSummary(member, photo);
    }

    private MemberSummaryDto toMemberSummary(Member member, String profilePhoto) {
        return new MemberSummaryDto(
                member.getId(),
                member.getMemberCode(),
                member.getFullName(),
                member.getPhoneNumber(),
                member.getStatus(),
                profilePhoto);
    }

    public MemberDto toMemberDto(Member member, User linkedUser) {
        return new MemberDto(
                member.getId(),
                member.getMemberCode(),
                member.getFullName(),
                member.getPhoneNumber(),
                member.getRegistrationDate(),
                member.getStatus(),
                member.getDeactivatedAt(),
                linkedUser != null ? linkedUser.getUsername() : null,
                linkedUser != null,
                linkedUser != null ? linkedUser.getProfilePhoto() : null,
                linkedUser != null && linkedUser.isFinanceManager());
    }

    public CookingAssignmentDto toCookingDto(CookingAssignment assignment) {
        Set<Long> memberIds = assignment.getMembers().stream()
                .map(slot -> slot.getMember().getId())
                .collect(Collectors.toSet());
        return toCookingDto(assignment, loadProfilePhotos(memberIds));
    }

    public CookingAssignmentDto toCookingDto(CookingAssignment assignment, Map<Long, String> profilePhotos) {
        List<CookingAssignmentDto.CookingSlotDto> slots = assignment.getMembers().stream()
                .map(slot -> new CookingAssignmentDto.CookingSlotDto(
                        slot.getSlotOrder(),
                        toMemberSummary(slot.getMember(), profilePhotos)))
                .toList();

        return new CookingAssignmentDto(
                assignment.getId(),
                assignment.getAssignmentDate(),
                assignment.getStatus(),
                assignment.getCompletedAt(),
                assignment.getNotes(),
                slots);
    }

    public List<CookingAssignmentDto> toCookingDtos(List<CookingAssignment> assignments) {
        if (assignments.isEmpty()) {
            return List.of();
        }
        Set<Long> memberIds = assignments.stream()
                .flatMap(a -> a.getMembers().stream())
                .map(slot -> slot.getMember().getId())
                .collect(Collectors.toSet());
        Map<Long, String> profilePhotos = loadProfilePhotos(memberIds);
        return assignments.stream()
                .map(a -> toCookingDto(a, profilePhotos))
                .toList();
    }

    public CleaningAssignmentDto toCleaningDto(CleaningAssignment assignment) {
        return toCleaningDto(assignment, null);
    }

    public CleaningAssignmentDto toCleaningDto(CleaningAssignment assignment, String replacementSummary) {
        Member member = assignment.getMember();
        Map<Long, String> profilePhotos = member != null
                ? loadProfilePhotos(List.of(member.getId()))
                : Map.of();
        return toCleaningDto(assignment, replacementSummary, profilePhotos);
    }

    public CleaningAssignmentDto toCleaningDto(
            CleaningAssignment assignment,
            String replacementSummary,
            Map<Long, String> profilePhotos) {
        return new CleaningAssignmentDto(
                assignment.getId(),
                assignment.getAssignmentDate(),
                assignment.getStatus(),
                assignment.getCompletedAt(),
                assignment.getNotes(),
                toMemberSummary(assignment.getMember(), profilePhotos),
                assignment.getRemovedAt(),
                assignment.getRemovedByUser() != null ? assignment.getRemovedByUser().getUsername() : null,
                assignment.getRemovalReason(),
                replacementSummary);
    }

    public FoodRecordDto toFoodRecordDto(FoodRecord record) {
        Set<Long> memberIds = collectFoodRecordMemberIds(record, record.getCookingAssignment());
        return toFoodRecordDto(record, loadProfilePhotos(memberIds));
    }

    public FoodRecordDto toFoodRecordDto(FoodRecord record, Map<Long, String> profilePhotos) {
        List<MemberSummaryDto> cooks = record.getCookingAssignment() == null
                ? List.of()
                : record.getCookingAssignment().getMembers().stream()
                        .map(slot -> toMemberSummary(slot.getMember(), profilePhotos))
                        .toList();

        List<FoodRecordDto.FoodItemDto> items = record.getItems().stream()
                .map(item -> toFoodItemDto(item, profilePhotos))
                .toList();

        return new FoodRecordDto(
                record.getId(),
                record.getAssignmentDate(),
                record.getCookingAssignment() != null ? record.getCookingAssignment().getId() : null,
                record.getMealInfo(),
                record.getNotes(),
                toMemberSummary(record.getLastUpdatedByMember(), profilePhotos),
                record.getUpdatedAt(),
                cooks,
                items);
    }

    public Set<Long> collectFoodRecordMemberIds(FoodRecord record, CookingAssignment cooking) {
        Set<Long> ids = new java.util.HashSet<>();
        if (record != null) {
            if (record.getLastUpdatedByMember() != null) {
                ids.add(record.getLastUpdatedByMember().getId());
            }
            for (FoodItem item : record.getItems()) {
                if (item.getAddedByMember() != null) {
                    ids.add(item.getAddedByMember().getId());
                }
            }
        }
        if (cooking != null) {
            cooking.getMembers().forEach(slot -> {
                if (slot.getMember() != null) {
                    ids.add(slot.getMember().getId());
                }
            });
        }
        return ids;
    }

    public FoodRecordDto.FoodItemDto toFoodItemDto(FoodItem item) {
        return toFoodItemDto(item, loadProfilePhotos(
                item.getAddedByMember() != null ? List.of(item.getAddedByMember().getId()) : List.of()));
    }

    public FoodRecordDto.FoodItemDto toFoodItemDto(FoodItem item, Map<Long, String> profilePhotos) {
        return new FoodRecordDto.FoodItemDto(
                item.getId(),
                item.getItemName(),
                item.getQuantityOrPortion(),
                item.getNotes(),
                toMemberSummary(item.getAddedByMember(), profilePhotos),
                item.getUpdatedAt());
    }

    public NotificationDto toNotificationDto(Notification notification) {
        return new NotificationDto(
                notification.getId(),
                notification.getRecipientMember().getId(),
                notification.getRecipientMember().getFullName(),
                notification.getRecipientPhone(),
                notification.getType(),
                notification.getChannel(),
                notification.getTitle(),
                notification.getMessage(),
                notification.getReferenceDate(),
                notification.getDeliveryStatus(),
                notification.getProviderName(),
                notification.getErrorMessage(),
                notification.isRead(),
                notification.getSentAt(),
                notification.getCreatedAt());
    }

    public AssignmentHistoryDto toHistoryDto(AssignmentHistory history) {
        Map<Long, String> profilePhotos = history.getMember() != null
                ? loadProfilePhotos(List.of(history.getMember().getId()))
                : Map.of();
        return toHistoryDto(history, profilePhotos);
    }

    public AssignmentHistoryDto toHistoryDto(AssignmentHistory history, Map<Long, String> profilePhotos) {
        return new AssignmentHistoryDto(
                history.getId(),
                history.getAssignmentType(),
                history.getAssignmentDate(),
                toMemberSummary(history.getMember(), profilePhotos),
                history.getAction(),
                history.getPerformedByUser() != null ? history.getPerformedByUser().getUsername() : null,
                history.getDetails(),
                history.getCreatedAt());
    }

    public List<AssignmentHistoryDto> toHistoryDtos(List<AssignmentHistory> entries) {
        if (entries.isEmpty()) {
            return List.of();
        }
        Set<Long> memberIds = entries.stream()
                .map(AssignmentHistory::getMember)
                .filter(Objects::nonNull)
                .map(Member::getId)
                .collect(Collectors.toSet());
        Map<Long, String> profilePhotos = loadProfilePhotos(memberIds);
        return entries.stream()
                .map(entry -> toHistoryDto(entry, profilePhotos))
                .toList();
    }

    public BillRecordDto toBillRecordDto(BillRecord bill) {
        return toBillRecordDto(bill, bill.getReceiptImage());
    }

    public BillRecordDto toBillRecordDto(BillRecord bill, String receiptImageOverride) {
        String uploaderName = bill.getUploadedByMember() != null
                ? bill.getUploadedByMember().getFullName()
                : bill.getUploadedByUser().getUsername();
        String displayCategory = bill.getCategory() == com.anandham.foodmonitor.entity.BillCategory.OTHER
                && bill.getCustomCategory() != null
                && !bill.getCustomCategory().isBlank()
                ? bill.getCustomCategory()
                : bill.getCategory().getLabel();
        com.anandham.foodmonitor.entity.ExpenseEntry linkedExpense = bill.getExpenseEntry();
        return new BillRecordDto(
                bill.getId(),
                bill.getBillDate(),
                bill.getVendorName(),
                bill.getCategory(),
                displayCategory,
                bill.getCustomCategory(),
                bill.getTotalAmount(),
                bill.getItemsSummary(),
                bill.getOcrRawText(),
                receiptImageOverride,
                bill.getBillNumber(),
                bill.getStatus(),
                bill.getPaymentSource() != null
                        ? bill.getPaymentSource()
                        : com.anandham.foodmonitor.entity.ExpensePaymentSource.ALLOCATED,
                linkedExpense != null && linkedExpense.isReimbursed(),
                linkedExpense != null ? linkedExpense.getReimbursedAt() : null,
                linkedExpense != null ? linkedExpense.getId() : null,
                bill.getAdminNotes(),
                bill.getUploadedByUser().getUsername(),
                uploaderName,
                bill.getReviewedByUser() != null ? bill.getReviewedByUser().getUsername() : null,
                bill.getReviewedAt(),
                bill.getCreatedAt(),
                bill.getUpdatedAt());
    }
}
