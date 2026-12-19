package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.CreateStoryRequest;
import com.anandham.foodmonitor.dto.MemberStoryDto;
import com.anandham.foodmonitor.entity.MemberStory;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.MemberStoryRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/stories")
@Tag(name = "Member Stories", description = "24-hour compressed hostel stories visible to all members and admins")
public class StoryController {

    private static final int MAX_STORY_DATA_URI_LENGTH = 2_200_000;
    private static final List<String> ALLOWED_MEDIA_PREFIXES = List.of(
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,",
            "data:video/webm;base64,",
            "data:video/mp4;base64,");

    private final MemberStoryRepository storyRepository;
    private final CurrentUserService currentUserService;

    public StoryController(MemberStoryRepository storyRepository, CurrentUserService currentUserService) {
        this.storyRepository = storyRepository;
        this.currentUserService = currentUserService;
    }

    @GetMapping
    @Transactional(readOnly = true)
    @Operation(summary = "List active 24-hour stories")
    public ResponseEntity<List<MemberStoryDto>> listActiveStories() {
        return ResponseEntity.ok()
                .header("Cache-Control", "private, max-age=30")
                .body(storyRepository.findByExpiresAtAfterOrderByCreatedAtDesc(Instant.now())
                        .stream()
                        .map(this::toDto)
                        .toList());
    }

    @PostMapping
    @Transactional
    @Operation(summary = "Post a compressed 24-hour story")
    public ResponseEntity<MemberStoryDto> createStory(@Valid @RequestBody CreateStoryRequest request) {
        User current = currentUserService.requireCurrentUser();
        String normalized = normalizeImage(request.mediaData());

        MemberStory story = new MemberStory();
        story.setUser(current);
        story.setMediaData(normalized);
        story.setCaption(request.caption() != null && !request.caption().isBlank()
                ? request.caption().trim()
                : null);
        story.setSizeBytes(normalized.length());
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(storyRepository.saveAndFlush(story)));
    }

    @DeleteMapping("/{id}")
    @Transactional
    @Operation(summary = "Delete a story (owner or admin)")
    public ResponseEntity<Void> deleteStory(@PathVariable Long id) {
        User current = currentUserService.requireCurrentUser();
        MemberStory story = storyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Story not found"));
        boolean isOwner = story.getUser().getId().equals(current.getId());
        boolean isAdmin = current.getRole().getName() == RoleName.ADMIN;
        if (!isOwner && !isAdmin) {
            throw new AccessDeniedException("Only the story author or admin can delete this story");
        }
        storyRepository.delete(story);
        return ResponseEntity.noContent().build();
    }

    @Scheduled(fixedRate = 3_600_000)
    @Transactional
    public void purgeExpiredStories() {
        storyRepository.deleteExpired(Instant.now());
    }

    private MemberStoryDto toDto(MemberStory story) {
        User author = story.getUser();
        String authorName = author.getMember() != null
                ? author.getMember().getFullName()
                : author.getUsername();
        return new MemberStoryDto(
                story.getId(),
                author.getId(),
                authorName,
                author.getRole().getName().name(),
                author.getProfilePhoto(),
                story.getMediaData(),
                story.getCaption(),
                story.getCreatedAt(),
                story.getExpiresAt());
    }

    private String normalizeImage(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_STORY_DATA_URI_LENGTH) {
            throw new BadRequestException("Invalid or oversized story media (keep videos short / under ~1.5 MB)");
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        String prefix = ALLOWED_MEDIA_PREFIXES.stream()
                .filter(lower::startsWith)
                .findFirst()
                .orElseThrow(() -> new BadRequestException("Story media must be JPEG, PNG, WebP, MP4, or WebM"));
        String base64Part = trimmed.substring(prefix.length());
        try {
            Base64.getDecoder().decode(base64Part);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Story media contains invalid base64 data");
        }
        return trimmed;
    }
}
