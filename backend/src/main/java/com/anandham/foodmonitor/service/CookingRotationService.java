package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.CookingAssignmentDto;
import com.anandham.foodmonitor.dto.GenerateScheduleRequest;
import com.anandham.foodmonitor.dto.ManualBulkCookingAssignmentRequest;
import com.anandham.foodmonitor.dto.ManualCookingAssignmentRequest;
import com.anandham.foodmonitor.dto.PostponeAssignmentRequest;
import com.anandham.foodmonitor.dto.ReassignCookRequest;
import com.anandham.foodmonitor.dto.ScheduleGenerationResponse;
import com.anandham.foodmonitor.dto.UpdateAssignmentStatusRequest;
import com.anandham.foodmonitor.entity.AssignmentStatus;
import com.anandham.foodmonitor.entity.AssignmentType;
import com.anandham.foodmonitor.entity.CleaningAssignment;
import com.anandham.foodmonitor.entity.CookingAssignment;
import com.anandham.foodmonitor.entity.CookingAssignmentMember;
import com.anandham.foodmonitor.entity.CookingTeamTemplate;
import com.anandham.foodmonitor.entity.CookingTeamTemplateMember;
import com.anandham.foodmonitor.entity.FoodRecord;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.BusinessConflictException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.CleaningAssignmentRepository;
import com.anandham.foodmonitor.repository.CookingAssignmentRepository;
import com.anandham.foodmonitor.repository.CookingTeamTemplateRepository;
import com.anandham.foodmonitor.repository.FoodRecordRepository;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CookingRotationService {

    private static final long COOKING_LOCK_KEY = 420101L;

    private final CookingAssignmentRepository cookingAssignmentRepository;
    private final CookingTeamTemplateRepository cookingTeamTemplateRepository;
    private final CleaningAssignmentRepository cleaningAssignmentRepository;
    private final FoodRecordRepository foodRecordRepository;
    private final MemberRepository memberRepository;
    private final AdvisoryLockService advisoryLockService;
    private final RotationCycleService rotationCycleService;
    private final HistoryService historyService;
    private final NotificationService notificationService;
    private final CurrentUserService currentUserService;
    private final DtoMapper dtoMapper;

    public CookingRotationService(
            CookingAssignmentRepository cookingAssignmentRepository,
            CookingTeamTemplateRepository cookingTeamTemplateRepository,
            CleaningAssignmentRepository cleaningAssignmentRepository,
            FoodRecordRepository foodRecordRepository,
            MemberRepository memberRepository,
            AdvisoryLockService advisoryLockService,
            RotationCycleService rotationCycleService,
            HistoryService historyService,
            NotificationService notificationService,
            CurrentUserService currentUserService,
            DtoMapper dtoMapper) {
        this.cookingAssignmentRepository = cookingAssignmentRepository;
        this.cookingTeamTemplateRepository = cookingTeamTemplateRepository;
        this.cleaningAssignmentRepository = cleaningAssignmentRepository;
        this.foodRecordRepository = foodRecordRepository;
        this.memberRepository = memberRepository;
        this.advisoryLockService = advisoryLockService;
        this.rotationCycleService = rotationCycleService;
        this.historyService = historyService;
        this.notificationService = notificationService;
        this.currentUserService = currentUserService;
        this.dtoMapper = dtoMapper;
    }

    @Transactional(readOnly = true)
    public List<CookingAssignmentDto> getAssignments(LocalDate fromDate, LocalDate toDate) {
        LocalDate start = fromDate != null ? fromDate : LocalDate.now().minusDays(7);
        LocalDate end = toDate != null ? toDate : start.plusDays(14);
        return dtoMapper.toCookingDtos(
                cookingAssignmentRepository.findByAssignmentDateBetweenOrderByAssignmentDateAsc(start, end));
    }

    @Transactional(readOnly = true)
    public CookingAssignmentDto getTodayAssignment() {
        return cookingAssignmentRepository.findByAssignmentDate(LocalDate.now())
                .map(dtoMapper::toCookingDto)
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public List<CookingAssignmentDto> getMyAssignments() {
        User current = currentUserService.requireCurrentUser();
        if (current.getMember() == null) {
            return List.of();
        }
        return dtoMapper.toCookingDtos(
                cookingAssignmentRepository.findByMemberIdOrderByDateDesc(current.getMember().getId()));
    }

    @Transactional
    public ScheduleGenerationResponse<CookingAssignmentDto> generateSchedule(GenerateScheduleRequest request) {
        validateDateRange(request.startDate(), request.endDate());
        advisoryLockService.acquireTransactionLock(COOKING_LOCK_KEY);

        User currentUser = currentUserService.requireCurrentUser();
        List<Member> activeMembers = memberRepository.findByStatusOrderByRegistrationDateAscIdAsc(MemberStatus.ACTIVE);
        if (activeMembers.size() < 2) {
            throw new BusinessConflictException(
                    "At least 2 active members are required to generate cooking assignments");
        }

        return generateForRangeInternal(
                request.startDate(),
                request.endDate(),
                request.allowSameDayOverlap(),
                currentUser,
                activeMembers,
                "Assigned to cooking");
    }

    private ScheduleGenerationResponse<CookingAssignmentDto> generateForRangeInternal(
            LocalDate startDate,
            LocalDate endDate,
            boolean allowSameDayOverlap,
            User currentUser,
            List<Member> activeMembers,
            String historyPrefix) {
        RotationCycleService.CycleTracker tracker = rotationCycleService.loadTracker(AssignmentType.COOKING, activeMembers);
        List<LocalDate> skippedDates = new ArrayList<>();
        List<CookingAssignmentDto> createdDtos = new ArrayList<>();

        for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
            if (cookingAssignmentRepository.findByAssignmentDate(date).isPresent()) {
                skippedDates.add(date);
                continue;
            }

            Long cleaningMemberId = cleaningAssignmentRepository.findByAssignmentDate(date)
                    .map(ca -> ca.getMember().getId())
                    .orElse(null);

            List<Member> eligible = activeMembers.stream()
                    .filter(m -> !m.getId().equals(cleaningMemberId))
                    .toList();

            if (eligible.size() < 2) {
                if (allowSameDayOverlap && activeMembers.size() >= 2) {
                    eligible = activeMembers;
                } else {
                    throw new BusinessConflictException(
                            "Insufficient eligible active members for cooking on " + date
                                    + " (need 2 non-cleaning active members, found " + eligible.size() + ")");
                }
            }

            Set<Long> selectedToday = new HashSet<>();
            Member cook1 = rotationCycleService.pickNextMember(tracker, activeMembers, eligible, selectedToday);
            selectedToday.add(cook1.getId());
            Member cook2 = rotationCycleService.pickNextMember(tracker, activeMembers, eligible, selectedToday);

            CookingAssignment assignment = new CookingAssignment();
            assignment.setAssignmentDate(date);
            assignment.setStatus(AssignmentStatus.PENDING);
            assignment.setCreatedByUser(currentUser);
            assignment.addMemberSlot(cook1, (short) 1);
            assignment.addMemberSlot(cook2, (short) 2);

            CookingAssignment saved = cookingAssignmentRepository.save(assignment);

            historyService.record(
                    AssignmentType.COOKING,
                    date,
                    cook1,
                    "ASSIGNED",
                    currentUser,
                    historyPrefix + " (Slot 1) with partner " + cook2.getFullName());
            historyService.record(
                    AssignmentType.COOKING,
                    date,
                    cook2,
                    "ASSIGNED",
                    currentUser,
                    historyPrefix + " (Slot 2) with partner " + cook1.getFullName());

            notificationService.notifyCookingAssigned(cook1, cook2, date);
            notificationService.notifyCookingAssigned(cook2, cook1, date);

            createdDtos.add(dtoMapper.toCookingDto(saved));
        }

        return new ScheduleGenerationResponse<>(createdDtos.size(), skippedDates.size(), skippedDates, createdDtos);
    }

    @Transactional
    public CookingAssignmentDto assignManual(ManualCookingAssignmentRequest request) {
        advisoryLockService.acquireTransactionLock(COOKING_LOCK_KEY);
        User currentUser = currentUserService.requireCurrentUser();
        return assignManualSingleInternal(request, currentUser, true);
    }

    @Transactional
    public List<CookingAssignmentDto> assignManualBulk(ManualBulkCookingAssignmentRequest request) {
        advisoryLockService.acquireTransactionLock(COOKING_LOCK_KEY);
        User currentUser = currentUserService.requireCurrentUser();

        Set<LocalDate> seenDates = new HashSet<>();
        List<ManualCookingAssignmentRequest> sortedEntries = request.entries().stream()
                .sorted(Comparator.comparing(ManualCookingAssignmentRequest::assignmentDate))
                .toList();
        List<CookingAssignmentDto> results = new ArrayList<>(sortedEntries.size());
        for (ManualCookingAssignmentRequest entry : sortedEntries) {
            if (!seenDates.add(entry.assignmentDate())) {
                throw new BadRequestException("Duplicate cooking date in request: " + entry.assignmentDate());
            }
            results.add(assignManualSingleInternal(entry, currentUser, false));
        }
        replaceCookingTeamTemplates(sortedEntries, currentUser);
        return results;
    }

    private CookingAssignmentDto assignManualSingleInternal(
            ManualCookingAssignmentRequest request,
            User currentUser,
            boolean syncTemplate) {
        LocalDate date = request.assignmentDate();
        Set<Long> uniqueIds = new HashSet<>();
        List<Member> selectedMembers = new ArrayList<>(request.memberIds().size());
        for (Long memberId : request.memberIds()) {
            if (!uniqueIds.add(memberId)) {
                throw new BadRequestException("Select distinct members for cooking on " + date);
            }
            Member member = memberRepository.findById(memberId)
                    .orElseThrow(() -> new ResourceNotFoundException("Selected cook member not found"));
            if (member.getStatus() != MemberStatus.ACTIVE) {
                throw new BusinessConflictException(
                        "Cannot assign inactive member " + member.getFullName() + " to cooking");
            }
            selectedMembers.add(member);
        }

        if (!request.allowSameDayOverlap()) {
            CleaningAssignment sameDayCleaning = cleaningAssignmentRepository.findByAssignmentDate(date).orElse(null);
            if (sameDayCleaning != null && uniqueIds.contains(sameDayCleaning.getMember().getId())) {
                throw new BusinessConflictException(
                        sameDayCleaning.getMember().getFullName()
                                + " is already assigned to kitchen cleaning on " + date
                                + ". Choose another cook or allow same-day overlap.");
            }
        }

        String trimmedNotes = null;
        if (request.notes() != null) {
            String trimmed = request.notes().trim();
            trimmedNotes = trimmed.isEmpty() ? null : trimmed;
        }

        CookingAssignment existing = cookingAssignmentRepository.findByAssignmentDate(date).orElse(null);
        Instant now = Instant.now();

        if (existing != null) {
            CookingAssignment locked = cookingAssignmentRepository.findByIdForUpdate(existing.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Cooking assignment not found"));
            if (locked.getStatus() == AssignmentStatus.COMPLETED) {
                throw new BusinessConflictException(
                        "Cooking duty on " + date + " is already COMPLETED. Revert status to PENDING before modifying.");
            }

            List<Member> previousMembers = locked.getMembers().stream()
                    .map(CookingAssignmentMember::getMember)
                    .toList();
            Set<Long> previousIds = previousMembers.stream().map(Member::getId).collect(Collectors.toSet());

            locked.getMembers().clear();
            cookingAssignmentRepository.saveAndFlush(locked);

            for (int i = 0; i < selectedMembers.size(); i++) {
                locked.addMemberSlot(selectedMembers.get(i), (short) (i + 1));
            }
            if (request.notes() != null) {
                locked.setNotes(trimmedNotes);
            }

            CookingAssignment saved = cookingAssignmentRepository.save(locked);

            for (Member prev : previousMembers) {
                if (!uniqueIds.contains(prev.getId())) {
                    historyService.record(
                            AssignmentType.COOKING,
                            date,
                            prev,
                            "MANUALLY_REMOVED",
                            currentUser,
                            "Removed from manual cooking schedule update by admin '"
                                    + currentUser.getUsername() + "' at " + now);
                    notificationService.notifyAssignmentChanged(
                            prev,
                            "Cooking",
                            date,
                            "You were removed from kitchen cooking duty on " + date + " by admin update.");
                }
            }

            for (int i = 0; i < selectedMembers.size(); i++) {
                Member assigned = selectedMembers.get(i);
                String partners = formatOtherNames(assigned, selectedMembers);
                historyService.record(
                        AssignmentType.COOKING,
                        date,
                        assigned,
                        previousIds.contains(assigned.getId()) ? "MANUALLY_UPDATED" : "MANUALLY_ASSIGNED",
                        currentUser,
                        "Manually assigned to cooking (Slot " + (i + 1) + ")"
                                + (partners.isEmpty() ? "" : " with " + partners)
                                + " by admin '" + currentUser.getUsername() + "'");
                if (!previousIds.contains(assigned.getId())) {
                    notificationService.notifyCookingAssigned(assigned, selectedMembers, date);
                }
            }

            List<Member> newlyAddedCooks = selectedMembers.stream()
                    .filter(m -> !previousIds.contains(m.getId()))
                    .toList();
            if (!newlyAddedCooks.isEmpty()) {
                List<Member> activeMembers = memberRepository.findByStatusOrderByRegistrationDateAscIdAsc(MemberStatus.ACTIVE);
                rotationCycleService.recordCookingAssignments(activeMembers, newlyAddedCooks);
            }

            if (syncTemplate) {
                upsertTemplateForSingleAssignment(previousIds, selectedMembers, currentUser);
            }

            return dtoMapper.toCookingDto(saved);
        }

        CookingAssignment assignment = new CookingAssignment();
        assignment.setAssignmentDate(date);
        assignment.setStatus(AssignmentStatus.PENDING);
        assignment.setCreatedByUser(currentUser);
        assignment.setNotes(trimmedNotes);
        for (int i = 0; i < selectedMembers.size(); i++) {
            assignment.addMemberSlot(selectedMembers.get(i), (short) (i + 1));
        }

        CookingAssignment saved = cookingAssignmentRepository.save(assignment);

        for (int i = 0; i < selectedMembers.size(); i++) {
            Member assigned = selectedMembers.get(i);
            String partners = formatOtherNames(assigned, selectedMembers);
            historyService.record(
                    AssignmentType.COOKING,
                    date,
                    assigned,
                    "MANUALLY_ASSIGNED",
                    currentUser,
                    "Manually assigned to cooking (Slot " + (i + 1) + ")"
                            + (partners.isEmpty() ? "" : " with " + partners)
                            + " by admin '" + currentUser.getUsername() + "'");
            notificationService.notifyCookingAssigned(assigned, selectedMembers, date);
        }

        List<Member> activeMembers = memberRepository.findByStatusOrderByRegistrationDateAscIdAsc(MemberStatus.ACTIVE);
        rotationCycleService.recordCookingAssignments(activeMembers, selectedMembers);

        if (syncTemplate) {
            upsertTemplateForSingleAssignment(Set.of(), selectedMembers, currentUser);
        }

        return dtoMapper.toCookingDto(saved);
    }

    private void replaceCookingTeamTemplates(
            List<ManualCookingAssignmentRequest> sortedEntries,
            User currentUser) {
        cookingTeamTemplateRepository.deleteAll();
        cookingTeamTemplateRepository.flush();

        int order = 1;
        for (ManualCookingAssignmentRequest entry : sortedEntries) {
            CookingTeamTemplate template = new CookingTeamTemplate();
            template.setTeamOrder(order++);
            template.setCreatedByUser(currentUser);
            for (int i = 0; i < entry.memberIds().size(); i++) {
                Member member = memberRepository.findById(entry.memberIds().get(i)).orElseThrow();
                template.addMemberSlot(member, (short) (i + 1));
            }
            cookingTeamTemplateRepository.save(template);
        }
    }

    private void upsertTemplateForSingleAssignment(
            Set<Long> previousIds,
            List<Member> selectedMembers,
            User currentUser) {
        List<CookingTeamTemplate> templates = cookingTeamTemplateRepository.findAllByOrderByTeamOrderAsc();
        if (!previousIds.isEmpty()) {
            for (CookingTeamTemplate template : templates) {
                Set<Long> templateIds = template.getMembers().stream()
                        .map(slot -> slot.getMember().getId())
                        .collect(Collectors.toSet());
                if (templateIds.equals(previousIds)) {
                    template.getMembers().clear();
                    cookingTeamTemplateRepository.saveAndFlush(template);
                    for (int i = 0; i < selectedMembers.size(); i++) {
                        template.addMemberSlot(selectedMembers.get(i), (short) (i + 1));
                    }
                    template.setCreatedByUser(currentUser);
                    cookingTeamTemplateRepository.save(template);
                    return;
                }
            }
        }

        int nextOrder = templates.isEmpty()
                ? 1
                : templates.get(templates.size() - 1).getTeamOrder() + 1;
        CookingTeamTemplate template = new CookingTeamTemplate();
        template.setTeamOrder(nextOrder);
        template.setCreatedByUser(currentUser);
        for (int i = 0; i < selectedMembers.size(); i++) {
            template.addMemberSlot(selectedMembers.get(i), (short) (i + 1));
        }
        cookingTeamTemplateRepository.save(template);
    }

    private String formatOtherNames(Member self, List<Member> members) {
        return members.stream()
                .filter(m -> !m.getId().equals(self.getId()))
                .map(Member::getFullName)
                .collect(Collectors.joining(" & "));
    }

    @Transactional
    public CookingAssignmentDto reassignCook(Long assignmentId, ReassignCookRequest request) {
        User currentUser = currentUserService.requireCurrentUser();
        CookingAssignment assignment = cookingAssignmentRepository.findByIdForUpdate(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Cooking assignment not found"));

        Member newMember = memberRepository.findById(request.newMemberId())
                .orElseThrow(() -> new ResourceNotFoundException("Target member not found"));
        if (newMember.getStatus() != MemberStatus.ACTIVE) {
            throw new BusinessConflictException("Cannot assign an inactive member");
        }

        CookingAssignmentMember targetSlot = assignment.getMembers().stream()
                .filter(slot -> slot.getSlotOrder() == request.slotOrder())
                .findFirst()
                .orElseThrow(() -> new BadRequestException("Invalid cooking slot order"));

        boolean alreadyInOtherSlot = assignment.getMembers().stream()
                .anyMatch(slot -> slot.getSlotOrder() != request.slotOrder()
                        && slot.getMember().getId().equals(newMember.getId()));
        if (alreadyInOtherSlot) {
            throw new BusinessConflictException("Member is already assigned to the other cooking slot on this date");
        }

        Member previousMember = targetSlot.getMember();
        if (previousMember.getId().equals(newMember.getId())) {
            throw new BusinessConflictException(
                    "Select a different active member to replace " + previousMember.getFullName());
        }

        targetSlot.setMember(newMember);
        CookingAssignment saved = cookingAssignmentRepository.save(assignment);

        Instant changedAt = Instant.now();
        String reason = request.reason().trim();

        historyService.record(
                AssignmentType.COOKING,
                saved.getAssignmentDate(),
                previousMember,
                "REASSIGNED_FROM",
                currentUser,
                "Replaced by " + newMember.getFullName() + " by admin '" + currentUser.getUsername()
                        + "' at " + changedAt + ". Reason: " + reason);
        historyService.record(
                AssignmentType.COOKING,
                saved.getAssignmentDate(),
                newMember,
                "REASSIGNED_TO",
                currentUser,
                "Replaced " + previousMember.getFullName() + " by admin '" + currentUser.getUsername()
                        + "' at " + changedAt + ". Reason: " + reason);

        notificationService.notifyAssignmentChanged(
                previousMember,
                "Cooking",
                saved.getAssignmentDate(),
                "Your cooking duty on " + saved.getAssignmentDate() + " was reassigned to " + newMember.getFullName() + ".");

        String partners = formatOtherNames(
                newMember,
                saved.getMembers().stream().map(CookingAssignmentMember::getMember).toList());
        String partnerText = partners.isEmpty() ? "" : " with partner " + partners;
        notificationService.notifyAssignmentChanged(
                newMember,
                "Cooking",
                saved.getAssignmentDate(),
                "You have been assigned to cooking duty on " + saved.getAssignmentDate() + partnerText + ".");

        return dtoMapper.toCookingDto(saved);
    }

    @Transactional
    public List<CookingAssignmentDto> postponeAndShiftSchedule(
            Long assignmentId,
            PostponeAssignmentRequest request) {
        advisoryLockService.acquireTransactionLock(COOKING_LOCK_KEY);
        User currentUser = currentUserService.requireCurrentUser();

        CookingAssignment target = cookingAssignmentRepository.findByIdForUpdate(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Cooking assignment not found"));
        if (target.getStatus() != AssignmentStatus.PENDING) {
            throw new BusinessConflictException("Only PENDING cooking duties can be postponed");
        }

        LocalDate originalDate = target.getAssignmentDate();
        LocalDate today = LocalDate.now();
        if (!originalDate.isEqual(today)) {
            throw new BusinessConflictException(
                    "Only today's cooking duty (" + today + ") can be postponed. Selected date is "
                            + originalDate + ".");
        }
        String reason = (request != null && request.reason() != null && !request.reason().isBlank())
                ? request.reason().trim()
                : "Postponed to next day (no cooking today)";

        List<CookingAssignment> toShift = cookingAssignmentRepository
                .findByAssignmentDateGreaterThanEqualAndStatusOrderByAssignmentDateAsc(
                        originalDate, AssignmentStatus.PENDING);
        Set<LocalDate> occupiedCompletedDates = cookingAssignmentRepository
                .findByAssignmentDateGreaterThanEqualAndStatusOrderByAssignmentDateAsc(
                        originalDate.plusDays(1), AssignmentStatus.COMPLETED)
                .stream()
                .map(CookingAssignment::getAssignmentDate)
                .collect(Collectors.toSet());

        List<LocalDate> newDates = new ArrayList<>(toShift.size());
        LocalDate nextCursor = originalDate.plusDays(1);
        for (CookingAssignment row : toShift) {
            LocalDate desired = row.getAssignmentDate().plusDays(1);
            if (desired.isBefore(nextCursor)) {
                desired = nextCursor;
            }
            while (occupiedCompletedDates.contains(desired)) {
                desired = desired.plusDays(1);
            }
            newDates.add(desired);
            nextCursor = desired.plusDays(1);
        }

        // Pass 1: move to far-future temporary dates to prevent UNIQUE(assignment_date) collisions
        LocalDate tempBase = LocalDate.of(2199, 1, 1);
        for (int i = 0; i < toShift.size(); i++) {
            toShift.get(i).setAssignmentDate(tempBase.plusDays(i));
        }
        cookingAssignmentRepository.saveAllAndFlush(toShift);

        // Pass 2: assign final shifted dates preserving exact team order
        for (int i = 0; i < toShift.size(); i++) {
            CookingAssignment row = toShift.get(i);
            row.setAssignmentDate(newDates.get(i));
            if (row.getId().equals(target.getId())) {
                String noteText = "Postponed from " + originalDate + ": " + reason;
                String existingNote = row.getNotes();
                row.setNotes(existingNote == null || existingNote.isBlank()
                        ? noteText
                        : existingNote + " | " + noteText);
            }
        }
        List<CookingAssignment> saved = cookingAssignmentRepository.saveAllAndFlush(toShift);

        for (int i = 0; i < saved.size(); i++) {
            CookingAssignment row = saved.get(i);
            LocalDate newDate = newDates.get(i);
            boolean isPrimary = row.getId().equals(target.getId());
            String detail = isPrimary
                    ? "Postponed from " + originalDate + " to " + newDate + " by admin '"
                            + currentUser.getUsername() + "'. Reason: " + reason
                    : "Shifted forward to " + newDate + " due to postponement on " + originalDate
                            + " (by admin '" + currentUser.getUsername() + "'). Reason: " + reason;
            for (CookingAssignmentMember slot : row.getMembers()) {
                historyService.record(
                        AssignmentType.COOKING,
                        newDate,
                        slot.getMember(),
                        isPrimary ? "POSTPONED" : "SHIFTED",
                        currentUser,
                        detail);
                notificationService.notifyAssignmentChanged(
                        slot.getMember(),
                        "Cooking",
                        newDate,
                        isPrimary
                                ? "Your cooking duty on " + originalDate + " was postponed to " + newDate + " (" + reason + ")."
                                : "Your cooking duty was shifted to " + newDate + " because " + originalDate + " was postponed.");
            }
        }
        return dtoMapper.toCookingDtos(saved);
    }

    @Transactional
    public CookingAssignmentDto updateStatus(Long assignmentId, UpdateAssignmentStatusRequest request) {
        if (request.status() == AssignmentStatus.COMPLETED) {
            advisoryLockService.acquireTransactionLock(COOKING_LOCK_KEY);
        }
        User currentUser = currentUserService.requireCurrentUser();
        CookingAssignment assignment = cookingAssignmentRepository.findByIdForUpdate(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Cooking assignment not found"));

        boolean isAdmin = currentUserService.isAdmin(currentUser);
        boolean isAssignedCook = currentUser.getMember() != null && assignment.getMembers().stream()
                .anyMatch(slot -> slot.getMember().getId().equals(currentUser.getMember().getId()));
        if (!isAdmin && !isAssignedCook) {
            throw new AccessDeniedException("Only an admin or assigned cook can update this cooking status");
        }

        AssignmentStatus previousStatus = assignment.getStatus();
        AssignmentStatus requestedStatus = request.status();
        if (requestedStatus == AssignmentStatus.REMOVED) {
            throw new BadRequestException("Cooking assignments cannot use REMOVED status");
        }

        if (!isAdmin) {
            if (previousStatus == AssignmentStatus.COMPLETED && requestedStatus == AssignmentStatus.PENDING) {
                throw new AccessDeniedException("Completed cooking tasks can only be reversed by an admin");
            }
            if (previousStatus == AssignmentStatus.COMPLETED && requestedStatus == AssignmentStatus.COMPLETED) {
                throw new BusinessConflictException("This cooking assignment is already marked completed");
            }
            LocalDate today = LocalDate.now();
            if (requestedStatus == AssignmentStatus.COMPLETED && !assignment.getAssignmentDate().isEqual(today)) {
                if (assignment.getAssignmentDate().isAfter(today)) {
                    throw new BusinessConflictException(
                            "You can only mark cooking duty completed on its scheduled date ("
                                    + assignment.getAssignmentDate() + ").");
                }
                throw new BusinessConflictException(
                        "This cooking duty is past its scheduled date ("
                                + assignment.getAssignmentDate()
                                + "). Only an admin can mark it completed.");
            }
            if (requestedStatus == AssignmentStatus.COMPLETED && !hasCompleteFoodDetails(assignment.getAssignmentDate())) {
                throw new BusinessConflictException(
                        "Please fill and save the Daily Food details (meal summary, item name, and quantity/portion) for "
                                + assignment.getAssignmentDate() + " before marking cooking as completed.");
            }
        }

        Instant actionTime = Instant.now();
        assignment.setStatus(requestedStatus);
        if (requestedStatus == AssignmentStatus.COMPLETED) {
            if (previousStatus != AssignmentStatus.COMPLETED) {
                assignment.setCompletedAt(actionTime);
                assignment.setCompletedByUser(currentUser);
            }
        } else {
            assignment.setCompletedAt(null);
            assignment.setCompletedByUser(null);
        }

        String trimmedNote = null;
        if (request.notes() != null) {
            String trimmed = request.notes().trim();
            trimmedNote = trimmed.isEmpty() ? null : trimmed;
            assignment.setNotes(trimmedNote);
        }

        CookingAssignment saved = cookingAssignmentRepository.save(assignment);

        String action;
        String detailPrefix;
        if (isAdmin && previousStatus == AssignmentStatus.COMPLETED && requestedStatus == AssignmentStatus.PENDING) {
            action = "REVERTED";
            detailPrefix = "Completion reversed to PENDING by admin '" + currentUser.getUsername() + "' at " + actionTime;
        } else if (isAdmin && previousStatus == AssignmentStatus.COMPLETED && requestedStatus == AssignmentStatus.COMPLETED) {
            action = "ADMIN_CORRECTED";
            detailPrefix = "Completed cooking task updated by admin '" + currentUser.getUsername() + "' at " + actionTime;
        } else if (requestedStatus == AssignmentStatus.COMPLETED) {
            action = "COMPLETED";
            detailPrefix = "Marked COMPLETED by '" + currentUser.getUsername() + "' at " + actionTime;
        } else {
            action = "STATUS_UPDATED";
            detailPrefix = "Status set to " + requestedStatus.name() + " by '" + currentUser.getUsername() + "' at " + actionTime;
        }
        String details = trimmedNote != null ? detailPrefix + ". Notes: " + trimmedNote : detailPrefix;

        for (CookingAssignmentMember slot : saved.getMembers()) {
            historyService.record(
                    AssignmentType.COOKING,
                    saved.getAssignmentDate(),
                    slot.getMember(),
                    action,
                    currentUser,
                    details);
        }

        if (requestedStatus == AssignmentStatus.COMPLETED && previousStatus != AssignmentStatus.COMPLETED) {
            cookingAssignmentRepository.flush();
            autoContinueNextCycleIfAllCompleted(saved, currentUser);
        }

        return dtoMapper.toCookingDto(saved);
    }

    private boolean hasCompleteFoodDetails(LocalDate date) {
        FoodRecord foodRecord = foodRecordRepository.findByAssignmentDate(date).orElse(null);
        if (foodRecord == null
                || foodRecord.getMealInfo() == null
                || foodRecord.getMealInfo().trim().isEmpty()
                || foodRecord.getItems() == null
                || foodRecord.getItems().isEmpty()) {
            return false;
        }
        return foodRecord.getItems().stream().allMatch(item ->
                item.getItemName() != null && !item.getItemName().trim().isEmpty()
                        && item.getQuantityOrPortion() != null && !item.getQuantityOrPortion().trim().isEmpty());
    }

    private void autoContinueNextCycleIfAllCompleted(CookingAssignment completedAssignment, User triggeringUser) {
        long remainingPending = cookingAssignmentRepository.countByStatus(AssignmentStatus.PENDING);
        if (remainingPending > 0) {
            return;
        }

        List<Member> activeMembers = memberRepository.findByStatusOrderByRegistrationDateAscIdAsc(MemberStatus.ACTIVE);
        if (activeMembers.size() < 2) {
            return;
        }

        LocalDate today = LocalDate.now();
        LocalDate latestDate = cookingAssignmentRepository.findMaxAssignmentDate()
                .orElse(completedAssignment.getAssignmentDate());
        LocalDate nextStartDate = latestDate.plusDays(1).isBefore(today) ? today : latestDate.plusDays(1);

        List<CookingTeamTemplate> templates = cookingTeamTemplateRepository.findAllByOrderByTeamOrderAsc();
        if (!templates.isEmpty()) {
            generateFromTemplatesInternal(templates, nextStartDate, triggeringUser, activeMembers);
            return;
        }

        long cycleDays = (activeMembers.size() + 1L) / 2L;
        LocalDate nextEndDate = nextStartDate.plusDays(cycleDays - 1L);

        generateForRangeInternal(
                nextStartDate,
                nextEndDate,
                true,
                triggeringUser,
                activeMembers,
                "Auto-assigned next cooking rotation cycle after all cooking duties completed");
    }

    private void generateFromTemplatesInternal(
            List<CookingTeamTemplate> templates,
            LocalDate startDate,
            User triggeringUser,
            List<Member> activeMembers) {
        Map<Long, Member> activeById = activeMembers.stream()
                .collect(Collectors.toMap(Member::getId, Function.identity()));

        // Track active members already planned across this cycle's template teams to prefer unassigned active members when backfilling
        Set<Long> scheduledInCycle = new HashSet<>();
        for (CookingTeamTemplate template : templates) {
            for (CookingTeamTemplateMember slot : template.getMembers()) {
                Long id = slot.getMember().getId();
                if (activeById.containsKey(id)) {
                    scheduledInCycle.add(id);
                }
            }
        }

        LocalDate cursorDate = startDate;
        List<Member> cycleAssignedCooks = new ArrayList<>();
        boolean generatedAny = false;

        for (CookingTeamTemplate template : templates) {
            List<Member> teamMembers = new ArrayList<>();
            Set<Long> teamMemberIds = new HashSet<>();

            for (CookingTeamTemplateMember slot : template.getMembers()) {
                Member activeMember = activeById.get(slot.getMember().getId());
                if (activeMember != null && teamMemberIds.add(activeMember.getId())) {
                    teamMembers.add(activeMember);
                }
            }

            // Skip a team day completely if none of its members remain active
            if (teamMembers.isEmpty()) {
                continue;
            }

            // If a partner was deactivated leaving only 1 active cook, backfill Slot 2 from active members
            if (teamMembers.size() < 2 && activeMembers.size() >= 2) {
                Member replacement = activeMembers.stream()
                        .filter(m -> !teamMemberIds.contains(m.getId()) && !scheduledInCycle.contains(m.getId()))
                        .findFirst()
                        .orElseGet(() -> activeMembers.stream()
                                .filter(m -> !teamMemberIds.contains(m.getId()))
                                .findFirst()
                                .orElse(null));
                if (replacement != null) {
                    teamMembers.add(replacement);
                    teamMemberIds.add(replacement.getId());
                    scheduledInCycle.add(replacement.getId());
                }
            }

            while (cookingAssignmentRepository.findByAssignmentDate(cursorDate).isPresent()) {
                cursorDate = cursorDate.plusDays(1);
            }

            CookingAssignment assignment = new CookingAssignment();
            assignment.setAssignmentDate(cursorDate);
            assignment.setStatus(AssignmentStatus.PENDING);
            assignment.setCreatedByUser(triggeringUser);
            for (int i = 0; i < teamMembers.size(); i++) {
                assignment.addMemberSlot(teamMembers.get(i), (short) (i + 1));
            }

            CookingAssignment saved = cookingAssignmentRepository.save(assignment);
            for (int i = 0; i < teamMembers.size(); i++) {
                Member assigned = teamMembers.get(i);
                String partners = formatOtherNames(assigned, teamMembers);
                historyService.record(
                        AssignmentType.COOKING,
                        saved.getAssignmentDate(),
                        assigned,
                        "ASSIGNED",
                        triggeringUser,
                        "Auto-assigned next cooking cycle using admin team template (Slot " + (i + 1) + ")"
                                + (partners.isEmpty() ? "" : " with partner " + partners));
                notificationService.notifyCookingAssigned(assigned, teamMembers, saved.getAssignmentDate());
                cycleAssignedCooks.add(assigned);
            }

            generatedAny = true;
            cursorDate = cursorDate.plusDays(1);
        }

        if (generatedAny) {
            rotationCycleService.recordCookingAssignments(activeMembers, cycleAssignedCooks);
        }
    }

    private void validateDateRange(LocalDate startDate, LocalDate endDate) {
        if (endDate.isBefore(startDate)) {
            throw new BadRequestException("End date cannot be before start date");
        }
        if (ChronoUnit.DAYS.between(startDate, endDate) > 90) {
            throw new BadRequestException("Schedule generation range cannot exceed 90 days at once");
        }
    }
}
