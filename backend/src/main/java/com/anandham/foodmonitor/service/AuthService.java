package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.ChangePasswordRequest;
import com.anandham.foodmonitor.dto.LoginRequest;
import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.dto.UpdateProfilePhotoRequest;
import com.anandham.foodmonitor.dto.UserProfileDto;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import com.anandham.foodmonitor.security.JwtTokenService;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final int MAX_PHOTO_DATA_URI_LENGTH = 350_000;
    private static final List<String> ALLOWED_IMAGE_PREFIXES = List.of(
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,");

    private final AuthenticationManager authenticationManager;
    private final UserRepository userRepository;
    private final JwtTokenService jwtTokenService;
    private final CurrentUserService currentUserService;
    private final PasswordEncoder passwordEncoder;
    private final DtoMapper dtoMapper;

    public AuthService(
            AuthenticationManager authenticationManager,
            UserRepository userRepository,
            JwtTokenService jwtTokenService,
            CurrentUserService currentUserService,
            PasswordEncoder passwordEncoder,
            DtoMapper dtoMapper) {
        this.authenticationManager = authenticationManager;
        this.userRepository = userRepository;
        this.jwtTokenService = jwtTokenService;
        this.currentUserService = currentUserService;
        this.passwordEncoder = passwordEncoder;
        this.dtoMapper = dtoMapper;
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.username().trim(), request.password()));

        User user = userRepository.findByUsernameIgnoreCase(request.username().trim())
                .orElseThrow(() -> new BadRequestException("Invalid credentials"));

        String token = jwtTokenService.generateToken(user);
        return new LoginResponse(token, "Bearer", jwtTokenService.getExpirationSeconds(), dtoMapper.toUserProfile(user));
    }

    @Transactional(readOnly = true)
    public UserProfileDto getCurrentUserProfile() {
        return dtoMapper.toUserProfile(currentUserService.requireCurrentUser());
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        User current = currentUserService.requireCurrentUser();
        if (!passwordEncoder.matches(request.currentPassword(), current.getPasswordHash())) {
            throw new BadRequestException("Current password is incorrect");
        }
        if (passwordEncoder.matches(request.newPassword(), current.getPasswordHash())) {
            throw new BadRequestException("New password must be different from the current password");
        }
        current.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(current);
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
