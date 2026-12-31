package com.anandham.foodmonitor.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.dto.UserProfileDto;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.Role;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.entity.WebAuthnCredential;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.repository.WebAuthnCredentialRepository;
import com.anandham.foodmonitor.service.DtoMapper;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.util.ReflectionTestUtils;

class WebAuthnServiceTest {

    private static final String ORIGIN = "http://localhost:5173";
    private static final String RP_ID = "localhost";
    private static final Base64.Encoder B64URL = Base64.getUrlEncoder().withoutPadding();

    private WebAuthnCredentialRepository credentialRepository;
    private UserRepository userRepository;
    private JwtTokenService jwtTokenService;
    private DtoMapper dtoMapper;
    private WebAuthnService service;

    private Map<String, WebAuthnCredential> store;
    private User user;
    private KeyPair ecKeyPair;
    private byte[] credentialId;

    @BeforeEach
    void setUp() throws Exception {
        credentialRepository = mock(WebAuthnCredentialRepository.class);
        userRepository = mock(UserRepository.class);
        jwtTokenService = mock(JwtTokenService.class);
        dtoMapper = mock(DtoMapper.class);
        service = new WebAuthnService(credentialRepository, userRepository, jwtTokenService, dtoMapper, ORIGIN);

        store = new HashMap<>();
        when(credentialRepository.save(any(WebAuthnCredential.class))).thenAnswer(inv -> {
            WebAuthnCredential c = inv.getArgument(0);
            if (c.getId() == null) {
                c.setId((long) (store.size() + 1));
            }
            store.put(c.getCredentialId(), c);
            return c;
        });
        when(credentialRepository.findByCredentialId(any())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.getArgument(0))));
        when(credentialRepository.findByUserIdOrderByCreatedAtDesc(any())).thenAnswer(inv -> {
            Long uid = inv.getArgument(0);
            return store.values().stream()
                    .filter(c -> c.getUser() != null && uid.equals(c.getUser().getId()))
                    .toList();
        });

        Role role = new Role();
        role.setName(RoleName.MEMBER);
        Member member = new Member();
        ReflectionTestUtils.setField(member, "id", 42L);
        member.setMemberCode("ANF-001");
        member.setFullName("Test Member");
        member.setStatus(MemberStatus.ACTIVE);

        user = new User();
        ReflectionTestUtils.setField(user, "id", 7L);
        user.setUsername("ANF-001");
        user.setRole(role);
        user.setMember(member);
        user.setEnabled(true);

        when(userRepository.findByUsernameIgnoreCase("ANF-001")).thenReturn(Optional.of(user));
        when(jwtTokenService.generateToken(user)).thenReturn("mock-jwt-token");
        when(jwtTokenService.getExpirationSeconds()).thenReturn(7200L);
        when(dtoMapper.toUserProfile(user)).thenReturn(
                new UserProfileDto(7L, "ANF-001", "MEMBER", 42L, "ANF-001", "Test Member", "9876543210", null, false, false));

        KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
        kpg.initialize(new ECGenParameterSpec("secp256r1"));
        ecKeyPair = kpg.generateKeyPair();
        credentialId = new byte[] {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16};
    }

    @Test
    void registerThenLoginAssertionSucceeds() throws Exception {
        registerTestPasskey(1L);

        Map<String, Object> loginOpts = service.createLoginOptions("ANF-001", ORIGIN);
        String challenge = (String) loginOpts.get("challenge");
        assertThat(loginOpts.get("rpId")).isEqualTo(RP_ID);
        assertThat(loginOpts).containsKey("allowCredentials");

        String clientDataB64 = buildClientDataJson("webauthn.get", challenge, ORIGIN);
        byte[] authData = buildAuthData(RP_ID, 0x05, 2L, null, null);
        byte[] sig = signAssertion(authData, Base64.getUrlDecoder().decode(clientDataB64), ecKeyPair);

        LoginResponse response = service.verifyLogin(
                B64URL.encodeToString(credentialId),
                clientDataB64,
                B64URL.encodeToString(authData),
                B64URL.encodeToString(sig),
                ORIGIN);

        assertThat(response.token()).isEqualTo("mock-jwt-token");
        assertThat(response.user().username()).isEqualTo("ANF-001");
        WebAuthnCredential updated = store.get(B64URL.encodeToString(credentialId));
        assertThat(updated.getSignCount()).isEqualTo(2L);
        assertThat(updated.getLastUsedAt()).isNotNull();
    }

    @Test
    void loginRejectsReplayedChallenge() throws Exception {
        registerTestPasskey(0L);
        String challenge = (String) service.createLoginOptions("ANF-001", ORIGIN).get("challenge");
        String clientDataB64 = buildClientDataJson("webauthn.get", challenge, ORIGIN);
        byte[] authData = buildAuthData(RP_ID, 0x05, 0L, null, null);
        byte[] sig = signAssertion(authData, Base64.getUrlDecoder().decode(clientDataB64), ecKeyPair);

        service.verifyLogin(
                B64URL.encodeToString(credentialId),
                clientDataB64,
                B64URL.encodeToString(authData),
                B64URL.encodeToString(sig),
                ORIGIN);

        assertThatThrownBy(() -> service.verifyLogin(
                B64URL.encodeToString(credentialId),
                clientDataB64,
                B64URL.encodeToString(authData),
                B64URL.encodeToString(sig),
                ORIGIN))
                .isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void loginRejectsWrongOriginAndBadSignature() throws Exception {
        registerTestPasskey(0L);

        // Wrong origin
        String c1 = (String) service.createLoginOptions("ANF-001", ORIGIN).get("challenge");
        String badOriginClientData = buildClientDataJson("webauthn.get", c1, "https://evil.example");
        byte[] authData = buildAuthData(RP_ID, 0x05, 0L, null, null);
        byte[] sig1 = signAssertion(authData, Base64.getUrlDecoder().decode(badOriginClientData), ecKeyPair);
        assertThatThrownBy(() -> service.verifyLogin(
                B64URL.encodeToString(credentialId),
                badOriginClientData,
                B64URL.encodeToString(authData),
                B64URL.encodeToString(sig1),
                ORIGIN))
                .isInstanceOf(BadCredentialsException.class);

        // Bad signature (wrong key)
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
        kpg.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair attacker = kpg.generateKeyPair();
        String c2 = (String) service.createLoginOptions("ANF-001", ORIGIN).get("challenge");
        String clientData2 = buildClientDataJson("webauthn.get", c2, ORIGIN);
        byte[] badSig = signAssertion(authData, Base64.getUrlDecoder().decode(clientData2), attacker);
        assertThatThrownBy(() -> service.verifyLogin(
                B64URL.encodeToString(credentialId),
                clientData2,
                B64URL.encodeToString(authData),
                B64URL.encodeToString(badSig),
                ORIGIN))
                .isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void loginRejectsMissingUserVerificationAndSignCountRollback() throws Exception {
        registerTestPasskey(5L);

        // Missing UV flag (only UP=0x01)
        String c1 = (String) service.createLoginOptions("ANF-001", ORIGIN).get("challenge");
        String cd1 = buildClientDataJson("webauthn.get", c1, ORIGIN);
        byte[] authDataNoUv = buildAuthData(RP_ID, 0x01, 6L, null, null);
        byte[] sig1 = signAssertion(authDataNoUv, Base64.getUrlDecoder().decode(cd1), ecKeyPair);
        assertThatThrownBy(() -> service.verifyLogin(
                B64URL.encodeToString(credentialId),
                cd1,
                B64URL.encodeToString(authDataNoUv),
                B64URL.encodeToString(sig1),
                ORIGIN))
                .isInstanceOf(BadCredentialsException.class);

        // SignCount rollback (5 -> 4)
        String c2 = (String) service.createLoginOptions("ANF-001", ORIGIN).get("challenge");
        String cd2 = buildClientDataJson("webauthn.get", c2, ORIGIN);
        byte[] authDataRollback = buildAuthData(RP_ID, 0x05, 4L, null, null);
        byte[] sig2 = signAssertion(authDataRollback, Base64.getUrlDecoder().decode(cd2), ecKeyPair);
        assertThatThrownBy(() -> service.verifyLogin(
                B64URL.encodeToString(credentialId),
                cd2,
                B64URL.encodeToString(authDataRollback),
                B64URL.encodeToString(sig2),
                ORIGIN))
                .isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void registrationRejectsDisallowedOrigin() {
        assertThatThrownBy(() -> service.createRegistrationOptions(user, "https://evil.example"))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Origin not permitted");
    }

    private void registerTestPasskey(long initialSignCount) throws Exception {
        Map<String, Object> opts = service.createRegistrationOptions(user, ORIGIN);
        String challenge = (String) opts.get("challenge");
        String clientDataB64 = buildClientDataJson("webauthn.create", challenge, ORIGIN);
        byte[] coseKey = buildEc2CoseKey((ECPublicKey) ecKeyPair.getPublic());
        byte[] authData = buildAuthData(RP_ID, 0x45, initialSignCount, credentialId, coseKey);
        byte[] attObj = buildAttestationObject(authData);

        Map<String, Object> saved = service.verifyRegistration(
                user, clientDataB64, B64URL.encodeToString(attObj), "Pixel Test", ORIGIN);
        assertThat(saved.get("deviceLabel")).isEqualTo("Pixel Test");
        assertThat(store).containsKey(B64URL.encodeToString(credentialId));
    }

    private static String buildClientDataJson(String type, String challenge, String origin) {
        String json = "{\"type\":\"" + type + "\",\"challenge\":\"" + challenge + "\",\"origin\":\"" + origin + "\"}";
        return B64URL.encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] buildAuthData(String rpId, int flags, long signCount, byte[] credId, byte[] coseKey) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(MessageDigest.getInstance("SHA-256").digest(rpId.getBytes(StandardCharsets.UTF_8)));
        out.write(flags);
        out.write(ByteBuffer.allocate(4).putInt((int) signCount).array());
        if (credId != null && coseKey != null) {
            out.write(new byte[16]); // AAGUID
            out.write(ByteBuffer.allocate(2).putShort((short) credId.length).array());
            out.write(credId);
            out.write(coseKey);
        }
        return out.toByteArray();
    }

    private static byte[] buildAttestationObject(byte[] authData) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        cborHead(out, 5, 3);
        cborText(out, "fmt");
        cborText(out, "none");
        cborText(out, "attStmt");
        cborHead(out, 5, 0);
        cborText(out, "authData");
        cborBytes(out, authData);
        return out.toByteArray();
    }

    private static byte[] buildEc2CoseKey(ECPublicKey pub) {
        byte[] x = toFixed32(pub.getW().getAffineX());
        byte[] y = toFixed32(pub.getW().getAffineY());
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        cborHead(out, 5, 5);
        cborInt(out, 1);  cborInt(out, 2);   // kty: EC2
        cborInt(out, 3);  cborInt(out, -7);  // alg: ES256
        cborInt(out, -1); cborInt(out, 1);   // crv: P-256
        cborInt(out, -2); cborBytes(out, x);
        cborInt(out, -3); cborBytes(out, y);
        return out.toByteArray();
    }

    private static byte[] toFixed32(BigInteger value) {
        byte[] raw = value.toByteArray();
        if (raw.length == 32) return raw;
        if (raw.length == 33 && raw[0] == 0) return Arrays.copyOfRange(raw, 1, 33);
        byte[] out = new byte[32];
        System.arraycopy(raw, 0, out, 32 - raw.length, raw.length);
        return out;
    }

    private static byte[] signAssertion(byte[] authData, byte[] clientDataBytes, KeyPair kp) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(clientDataBytes);
        byte[] payload = new byte[authData.length + hash.length];
        System.arraycopy(authData, 0, payload, 0, authData.length);
        System.arraycopy(hash, 0, payload, authData.length, hash.length);
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(kp.getPrivate());
        s.update(payload);
        return s.sign();
    }

    private static void cborHead(ByteArrayOutputStream out, int major, long val) {
        int m = major << 5;
        if (val < 24) {
            out.write(m | (int) val);
        } else if (val <= 0xFF) {
            out.write(m | 24);
            out.write((int) val);
        } else {
            out.write(m | 25);
            out.write((int) ((val >> 8) & 0xFF));
            out.write((int) (val & 0xFF));
        }
    }

    private static void cborInt(ByteArrayOutputStream out, long val) {
        if (val >= 0) cborHead(out, 0, val);
        else cborHead(out, 1, -1 - val);
    }

    private static void cborBytes(ByteArrayOutputStream out, byte[] b) {
        cborHead(out, 2, b.length);
        out.writeBytes(b);
    }

    private static void cborText(ByteArrayOutputStream out, String s) {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        cborHead(out, 3, b.length);
        out.writeBytes(b);
    }
}
