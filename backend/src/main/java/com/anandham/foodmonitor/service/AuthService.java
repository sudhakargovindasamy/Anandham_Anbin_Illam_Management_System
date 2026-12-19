package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.ChangePasswordRequest;
import com.anandham.foodmonitor.dto.LoginRequest;
import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.dto.UpdateProfilePhotoRequest;
import com.anandham.foodmonitor.dto.UserProfileDto;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import com.anandham.foodmonitor.security.JwtTokenService;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final String DEFAULT_INITIAL_PASSWORD = "Password@123";
    private static final int MAX_PHOTO_DATA_URI_LENGTH = 350_000;
    private static final List<String> ALLOWED_IMAGE_PREFIXES = List.of(
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,");

    private final UserRepository userRepository;
    private final JwtTokenService jwtTokenService;
    private final CurrentUserService currentUserService;
    private final PasswordEncoder passwordEncoder;
    private final DtoMapper dtoMapper;

    public AuthService(
            UserRepository userRepository,
            JwtTokenService jwtTokenService,
            CurrentUserService currentUserService,
            PasswordEncoder passwordEncoder,
            DtoMapper dtoMapper) {
        this.userRepository = userRepository;
        this.jwtTokenService = jwtTokenService;
        this.currentUserService = currentUserService;
        this.passwordEncoder = passwordEncoder;
        this.dtoMapper = dtoMapper;
    }

    @Transactional
    public LoginResponse login(LoginRequest request) {
        String identifier = request.username().trim();
        User user = userRepository.findByMemberMemberCodeIgnoreCase(identifier)
                .or(() -> userRepository.findByUsernameIgnoreCase(identifier)
                        .filter(found -> found.getMember() == null))
                .orElseThrow(() -> new BadCredentialsException("Invalid username or password"));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new BadCredentialsException("Invalid username or password");
        }

        boolean memberActive = user.getMember() == null || user.getMember().getStatus() == MemberStatus.ACTIVE;
        if (!user.isEnabled() || !memberActive) {
            throw new DisabledException("Account is disabled");
        }

        user = ensureDefaultPasswordFlag(user);
        String token = jwtTokenService.generateToken(user);
        return new LoginResponse(token, "Bearer", jwtTokenService.getExpirationSeconds(), dtoMapper.toUserProfile(user));
    }

    @Transactional
    public UserProfileDto getCurrentUserProfile() {
        User current = ensureDefaultPasswordFlag(currentUserService.requireCurrentUser());
        return dtoMapper.toUserProfile(current);
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        User current = currentUserService.requireCurrentUser();
        if (!passwordEncoder.matches(request.currentPassword(), current.getPasswordHash())) {
            throw new BadRequestException("Current password is incorrect");
        }
        if (DEFAULT_INITIAL_PASSWORD.equals(request.newPassword())) {
            throw new BadRequestException("New password cannot be the default initial password");
        }
        if (passwordEncoder.matches(request.newPassword(), current.getPasswordHash())) {
            throw new BadRequestException("New password must be different from the current password");
        }
        current.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        current.setMustChangePassword(false);
        userRepository.save(current);
    }

    private User ensureDefaultPasswordFlag(User user) {
        if (user.getMember() != null
                && !user.isMustChangePassword()
                && passwordEncoder.matches(DEFAULT_INITIAL_PASSWORD, user.getPasswordHash())) {
            user.setMustChangePassword(true);
            return userRepository.save(user);
        }
        return user;
    }

    @Transactional
    public UserProfileDto updateProfilePhoto(UpdateProfilePhotoRequest request) {
        User current = currentUserService.requireCurrentUser();
        String raw = request != null ? request.profilePhoto() : null;
        String normalized = raw == null ? null : raw.trim();

        if (normalized == null || normalized.isEmpty()) {
            current.setProfilePhoto(null);
            return dtoMapper.toUserProfile(userRepository.save(current));
        }

        if (normalized.length() > MAX_PHOTO_DATA_URI_LENGTH) {
            throw new BadRequestException("Profile photo is too large (max ~250 KB after compression)");
        }

        String lower = normalized.toLowerCase(Locale.ROOT);
        String matchedPrefix = ALLOWED_IMAGE_PREFIXES.stream()
                .filter(lower::startsWith)
                .findFirst()
                .orElseThrow(() -> new BadRequestException(
                        "Unsupported image format. Upload a JPEG, PNG, or WebP photo."));

        String canonicalPrefix = matchedPrefix.equals("data:image/jpg;base64,")
                ? "data:image/jpeg;base64,"
                : matchedPrefix;
        String base64Part = normalized.substring(matchedPrefix.length());
        if (base64Part.isEmpty()) {
            throw new BadRequestException("Profile photo image data is empty");
        }
        try {
            Base64.getDecoder().decode(base64Part);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Profile photo contains invalid base64 image data");
        }

        current.setProfilePhoto(canonicalPrefix + base64Part);
        return dtoMapper.toUserProfile(userRepository.saveAndFlush(current));
    }

    @Transactional
    public UserProfileDto removeProfilePhoto() {
        User current = currentUserService.requireCurrentUser();
        current.setProfilePhoto(null);
        return dtoMapper.toUserProfile(userRepository.save(current));
    }
}
