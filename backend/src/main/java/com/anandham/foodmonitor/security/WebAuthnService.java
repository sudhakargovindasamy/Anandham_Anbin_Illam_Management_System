package com.anandham.foodmonitor.security;

import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.entity.WebAuthnCredential;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.repository.WebAuthnCredentialRepository;
import com.anandham.foodmonitor.service.DtoMapper;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.math.BigInteger;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dependency-free WebAuthn (Passkey / Face ID / Face Unlock / Fingerprint) service
 * supporting ES256 (-7) and RS256 (-257) platform authenticators.
 */
@Service
public class WebAuthnService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long CHALLENGE_TTL_MS = 2L * 60L * 1000L;
    private static final Base64.Encoder B64URL = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64URL_DEC = Base64.getUrlDecoder();
    private static final ObjectMapper JSON = new ObjectMapper();

    private final WebAuthnCredentialRepository credentialRepository;
    private final UserRepository userRepository;
    private final JwtTokenService jwtTokenService;
    private final DtoMapper dtoMapper;
    private final Set<String> allowedOrigins;

    private record ChallengeEntry(String type, Long userId, String rpId, String origin, long expiresAt) {}

    private final ConcurrentHashMap<String, ChallengeEntry> challenges = new ConcurrentHashMap<>();

    public WebAuthnService(
            WebAuthnCredentialRepository credentialRepository,
            UserRepository userRepository,
            JwtTokenService jwtTokenService,
            DtoMapper dtoMapper,
            @Value("${app.cors.allowed-origins:http://localhost:5173,http://127.0.0.1:5173}") String allowedOriginsRaw) {
        this.credentialRepository = credentialRepository;
        this.userRepository = userRepository;
        this.jwtTokenService = jwtTokenService;
        this.dtoMapper = dtoMapper;
        this.allowedOrigins = Arrays.stream((allowedOriginsRaw == null ? "" : allowedOriginsRaw).split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> s.replaceAll("/+$", ""))
                .collect(Collectors.toSet());
    }

    public Map<String, Object> createRegistrationOptions(User user, String requestOrigin) {
        String origin = validateOrigin(requestOrigin);
        String rpId = extractRpId(origin);
        String challenge = issueChallenge("webauthn.create", user.getId(), rpId, origin);

        List<Map<String, Object>> exclude = credentialRepository.findByUserIdOrderByCreatedAtDesc(user.getId())
                .stream()
                .map(c -> Map.<String, Object>of("type", "public-key", "id", c.getCredentialId()))
                .toList();

        String displayName = user.getMember() != null ? user.getMember().getFullName() : user.getUsername();
        String userHandle = B64URL.encodeToString(("anbin-user-" + user.getId()).getBytes(StandardCharsets.UTF_8));

        Map<String, Object> opts = new LinkedHashMap<>();
        opts.put("challenge", challenge);
        opts.put("rp", Map.of("name", "Anbin Illam", "id", rpId));
        opts.put("user", Map.of("id", userHandle, "name", user.getUsername(), "displayName", displayName));
        opts.put("pubKeyCredParams", List.of(
                Map.of("type", "public-key", "alg", -7),   // ES256 (Android/iOS default)
                Map.of("type", "public-key", "alg", -257)  // RS256 fallback
        ));
        opts.put("timeout", 60000);
        opts.put("attestation", "none");
        opts.put("authenticatorSelection", Map.of(
                "authenticatorAttachment", "platform",
                "userVerification", "required",
                "residentKey", "preferred"));
        if (!exclude.isEmpty()) {
            opts.put("excludeCredentials", exclude);
        }
        return opts;
    }

    @Transactional
    public Map<String, Object> verifyRegistration(
            User user,
            String clientDataJsonB64,
            String attestationObjectB64,
            String deviceLabel,
            String requestOrigin) {
        try {
            byte[] clientDataBytes = B64URL_DEC.decode(clientDataJsonB64);
            JsonNode clientData = JSON.readTree(clientDataBytes);
            String type = clientData.path("type").asText("");
            String challenge = clientData.path("challenge").asText("");
            String origin = clientData.path("origin").asText("").replaceAll("/+$", "");

            ChallengeEntry entry = consumeChallenge(challenge, "webauthn.create", user.getId());
            if (!"webauthn.create".equals(type) || !origin.equals(entry.origin())) {
                throw new BadRequestException("Invalid WebAuthn registration origin or type");
            }
            if (requestOrigin != null && !requestOrigin.isBlank()
                    && !requestOrigin.trim().replaceAll("/+$", "").equals(origin)) {
                throw new BadRequestException("Origin mismatch during biometric registration");
            }

            byte[] attObjBytes = B64URL_DEC.decode(attestationObjectB64);
            @SuppressWarnings("unchecked")
            Map<Object, Object> attObj = (Map<Object, Object>) decodeCbor(new ByteArrayInputStream(attObjBytes));
            byte[] authData = (byte[]) attObj.get("authData");
            if (authData == null || authData.length < 55) {
                throw new BadRequestException("Invalid authenticator data");
            }

            verifyRpIdHashAndFlags(authData, entry.rpId());

            int flags = authData[32] & 0xFF;
            if ((flags & 0x40) == 0) {
                throw new BadRequestException("Authenticator did not return a public key");
            }

            long signCount = Integer.toUnsignedLong(ByteBuffer.wrap(authData, 33, 4).getInt());
            int credIdLen = ByteBuffer.wrap(authData, 53, 2).getShort() & 0xFFFF;
            if (authData.length < 55 + credIdLen) {
                throw new BadRequestException("Corrupted credential ID");
            }
            byte[] credIdBytes = Arrays.copyOfRange(authData, 55, 55 + credIdLen);
            String credIdB64 = B64URL.encodeToString(credIdBytes);

            int coseStart = 55 + credIdLen;
            ByteArrayInputStream coseStream = new ByteArrayInputStream(authData, coseStart, authData.length - coseStart);
            @SuppressWarnings("unchecked")
            Map<Object, Object> coseKey = (Map<Object, Object>) decodeCbor(coseStream);
            int alg = ((Number) coseKey.get(3L)).intValue();
            PublicKey publicKey = coseToPublicKey(coseKey, alg);

            if (credentialRepository.findByCredentialId(credIdB64).isPresent()) {
                throw new BadRequestException("This device is already registered for biometric unlock");
            }

            WebAuthnCredential cred = new WebAuthnCredential();
            cred.setUser(user);
            cred.setCredentialId(credIdB64);
            cred.setPublicKeySpki(Base64.getEncoder().encodeToString(publicKey.getEncoded()));
            cred.setAlgorithm(alg);
            cred.setSignCount(signCount);
            String safeLabel = (deviceLabel == null || deviceLabel.isBlank()) ? "Mobile Device" : deviceLabel.trim();
            cred.setDeviceLabel(safeLabel.length() > 120 ? safeLabel.substring(0, 120) : safeLabel);
            WebAuthnCredential saved = credentialRepository.save(cred);

            return toDeviceDto(saved);
        } catch (BadRequestException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BadRequestException("Unable to verify Face / Fingerprint registration: " + ex.getMessage());
        }
    }

    public Map<String, Object> createLoginOptions(String username, String requestOrigin) {
        String origin = validateOrigin(requestOrigin);
        String rpId = extractRpId(origin);
        String challenge = issueChallenge("webauthn.get", null, rpId, origin);

        Map<String, Object> opts = new LinkedHashMap<>();
        opts.put("challenge", challenge);
        opts.put("rpId", rpId);
        opts.put("timeout", 60000);
        opts.put("userVerification", "required");

        if (username != null && !username.isBlank()) {
            userRepository.findByUsernameIgnoreCase(username.trim()).ifPresent(u -> {
                List<Map<String, Object>> allow = credentialRepository.findByUserIdOrderByCreatedAtDesc(u.getId())
                        .stream()
                        .map(c -> Map.<String, Object>of("type", "public-key", "id", c.getCredentialId()))
                        .toList();
                if (!allow.isEmpty()) {
                    opts.put("allowCredentials", allow);
                }
            });
        }
        return opts;
    }

    @Transactional
    public LoginResponse verifyLogin(
            String credentialIdB64,
            String clientDataJsonB64,
            String authenticatorDataB64,
            String signatureB64,
            String requestOrigin) {
        try {
            byte[] clientDataBytes = B64URL_DEC.decode(clientDataJsonB64);
            JsonNode clientData = JSON.readTree(clientDataBytes);
            String type = clientData.path("type").asText("");
            String challenge = clientData.path("challenge").asText("");
            String origin = clientData.path("origin").asText("").replaceAll("/+$", "");

            ChallengeEntry entry = consumeChallenge(challenge, "webauthn.get", null);
            if (!"webauthn.get".equals(type) || !origin.equals(entry.origin())) {
                throw new BadCredentialsException("Invalid biometric login origin or type");
            }
            if (requestOrigin != null && !requestOrigin.isBlank()
                    && !requestOrigin.trim().replaceAll("/+$", "").equals(origin)) {
                throw new BadCredentialsException("Origin mismatch during biometric login");
            }

            WebAuthnCredential cred = credentialRepository.findByCredentialId(credentialIdB64)
                    .orElseThrow(() -> new BadCredentialsException("Passkey not registered on this server"));

            byte[] authData = B64URL_DEC.decode(authenticatorDataB64);
            if (authData.length < 37) {
                throw new BadCredentialsException("Invalid authenticator data");
            }
            verifyRpIdHashAndFlags(authData, entry.rpId());

            byte[] clientDataHash = MessageDigest.getInstance("SHA-256").digest(clientDataBytes);
            byte[] signedPayload = new byte[authData.length + clientDataHash.length];
            System.arraycopy(authData, 0, signedPayload, 0, authData.length);
            System.arraycopy(clientDataHash, 0, signedPayload, authData.length, clientDataHash.length);

            byte[] spki = Base64.getDecoder().decode(cred.getPublicKeySpki());
            String keyAlg = cred.getAlgorithm() == -257 ? "RSA" : "EC";
            String sigAlg = cred.getAlgorithm() == -257 ? "SHA256withRSA" : "SHA256withECDSA";
            PublicKey pubKey = KeyFactory.getInstance(keyAlg).generatePublic(new X509EncodedKeySpec(spki));

            Signature verifier = Signature.getInstance(sigAlg);
            verifier.initVerify(pubKey);
            verifier.update(signedPayload);
            byte[] sigBytes = B64URL_DEC.decode(signatureB64);
            if (!verifier.verify(sigBytes)) {
                throw new BadCredentialsException("Biometric signature verification failed");
            }

            long newCount = Integer.toUnsignedLong(ByteBuffer.wrap(authData, 33, 4).getInt());
            if ((cred.getSignCount() > 0 || newCount > 0) && newCount <= cred.getSignCount()) {
                throw new BadCredentialsException("Passkey counter check failed — please sign in with password");
            }

            User user = cred.getUser();
            boolean memberActive = user.getMember() == null || user.getMember().getStatus() == MemberStatus.ACTIVE;
            if (!user.isEnabled() || !memberActive) {
                throw new DisabledException("Account is disabled");
            }

            cred.setSignCount(newCount);
            cred.setLastUsedAt(Instant.now());
            credentialRepository.save(cred);

            String token = jwtTokenService.generateToken(user);
            long expiresIn = jwtTokenService.getExpirationSeconds();
            return new LoginResponse(token, "Bearer", expiresIn, dtoMapper.toUserProfile(user));
        } catch (BadCredentialsException | DisabledException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BadCredentialsException("Biometric unlock failed");
        }
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listForUser(User user) {
        return credentialRepository.findByUserIdOrderByCreatedAtDesc(user.getId())
                .stream()
                .map(this::toDeviceDto)
                .toList();
    }

    @Transactional
    public void deleteForUser(User user, Long credentialRowId) {
        WebAuthnCredential cred = credentialRepository.findById(credentialRowId)
                .orElseThrow(() -> new ResourceNotFoundException("Registered device not found"));
        if (!cred.getUser().getId().equals(user.getId())) {
            throw new AccessDeniedException("You can only remove your own registered devices");
        }
        credentialRepository.delete(cred);
    }

    private Map<String, Object> toDeviceDto(WebAuthnCredential c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", c.getId());
        m.put("deviceLabel", c.getDeviceLabel());
        m.put("createdAt", c.getCreatedAt());
        m.put("lastUsedAt", c.getLastUsedAt());
        return m;
    }

    private String issueChallenge(String type, Long userId, String rpId, String origin) {
        long now = System.currentTimeMillis();
        challenges.entrySet().removeIf(e -> e.getValue().expiresAt() < now);
        byte[] buf = new byte[32];
        RANDOM.nextBytes(buf);
        String challenge = B64URL.encodeToString(buf);
        challenges.put(challenge, new ChallengeEntry(type, userId, rpId, origin, now + CHALLENGE_TTL_MS));
        return challenge;
    }

    private ChallengeEntry consumeChallenge(String challenge, String expectedType, Long expectedUserId) {
        ChallengeEntry entry = challenges.remove(challenge);
        if (entry == null || entry.expiresAt() < System.currentTimeMillis()) {
            throw new BadRequestException("Biometric challenge expired — please try again");
        }
        if (!entry.type().equals(expectedType)) {
            throw new BadRequestException("Biometric challenge type mismatch");
        }
        if (expectedUserId != null && !expectedUserId.equals(entry.userId())) {
            throw new BadRequestException("Biometric challenge user mismatch");
        }
        return entry;
    }

    private void verifyRpIdHashAndFlags(byte[] authData, String rpId) throws Exception {
        byte[] expectedHash = MessageDigest.getInstance("SHA-256").digest(rpId.getBytes(StandardCharsets.UTF_8));
        byte[] actualHash = Arrays.copyOfRange(authData, 0, 32);
        if (!MessageDigest.isEqual(expectedHash, actualHash)) {
            throw new BadRequestException("Authenticator RP ID mismatch");
        }
        int flags = authData[32] & 0xFF;
        boolean userPresent = (flags & 0x01) != 0;
        boolean userVerified = (flags & 0x04) != 0;
        if (!userPresent || !userVerified) {
            throw new BadRequestException("Device biometric verification (Face / Fingerprint) was not completed");
        }
    }

    private String validateOrigin(String requestOrigin) {
        if (requestOrigin == null || requestOrigin.isBlank()) {
            throw new BadRequestException("Origin header is required for biometric unlock");
        }
        String normalized = requestOrigin.trim().replaceAll("/+$", "");
        if (!allowedOrigins.contains(normalized)) {
            throw new BadRequestException("Origin not permitted for WebAuthn: " + normalized);
        }
        return normalized;
    }

    private String extractRpId(String origin) {
        URI uri = URI.create(origin);
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new BadRequestException("Invalid WebAuthn origin host");
        }
        return host;
    }

    private PublicKey coseToPublicKey(Map<Object, Object> cose, int alg) throws Exception {
        if (alg == -7) {
            byte[] x = (byte[]) cose.get(-2L);
            byte[] y = (byte[]) cose.get(-3L);
            if (x == null || y == null) {
                throw new BadRequestException("Incomplete EC2 COSE public key");
            }
            AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
            params.init(new ECGenParameterSpec("secp256r1"));
            ECParameterSpec ecSpec = params.getParameterSpec(ECParameterSpec.class);
            ECPoint point = new ECPoint(new BigInteger(1, x), new BigInteger(1, y));
            return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, ecSpec));
        }
        if (alg == -257) {
            byte[] n = (byte[]) cose.get(-1L);
            byte[] e = (byte[]) cose.get(-2L);
            if (n == null || e == null) {
                throw new BadRequestException("Incomplete RSA COSE public key");
            }
            return KeyFactory.getInstance("RSA").generatePublic(
                    new RSAPublicKeySpec(new BigInteger(1, n), new BigInteger(1, e)));
        }
        throw new BadRequestException("Unsupported biometric key algorithm: " + alg);
    }

    // Minimal strict RFC 8949 CBOR decoder sufficient for WebAuthn attestationObject & COSE keys.
    static Object decodeCbor(ByteArrayInputStream in) {
        int initial = in.read();
        if (initial < 0) throw new IllegalArgumentException("Unexpected EOF in CBOR");
        int major = (initial >> 5) & 0x07;
        int info = initial & 0x1F;
        long len = readCborLength(in, info);
        return switch (major) {
            case 0 -> len;
            case 1 -> -1L - len;
            case 2 -> readExact(in, (int) len);
            case 3 -> new String(readExact(in, (int) len), StandardCharsets.UTF_8);
            case 4 -> {
                List<Object> list = new ArrayList<>((int) len);
                for (int i = 0; i < len; i++) list.add(decodeCbor(in));
                yield list;
            }
            case 5 -> {
                Map<Object, Object> map = new HashMap<>();
                for (int i = 0; i < len; i++) {
                    Object k = decodeCbor(in);
                    Object v = decodeCbor(in);
                    map.put(k, v);
                }
                yield map;
            }
            case 7 -> info == 20 ? Boolean.FALSE : info == 21 ? Boolean.TRUE : null;
            default -> throw new IllegalArgumentException("Unsupported CBOR major type: " + major);
        };
    }

    private static long readCborLength(ByteArrayInputStream in, int info) {
        if (info < 24) return info;
        if (info == 24) return in.read() & 0xFFL;
        if (info == 25) return ((in.read() & 0xFFL) << 8) | (in.read() & 0xFFL);
        if (info == 26) {
            return ((in.read() & 0xFFL) << 24) | ((in.read() & 0xFFL) << 16)
                    | ((in.read() & 0xFFL) << 8) | (in.read() & 0xFFL);
        }
        if (info == 27) {
            long val = 0;
            for (int i = 0; i < 8; i++) val = (val << 8) | (in.read() & 0xFFL);
            return val;
        }
        throw new IllegalArgumentException("Unsupported CBOR length encoding: " + info);
    }

    private static byte[] readExact(ByteArrayInputStream in, int len) {
        if (len < 0 || len > 1_048_576) throw new IllegalArgumentException("Invalid CBOR byte length");
        byte[] buf = new byte[len];
        int read = 0;
        while (read < len) {
            int r = in.read(buf, read, len - read);
            if (r < 0) throw new IllegalArgumentException("Truncated CBOR bytes");
            read += r;
        }
        return buf;
    }
}
