package com.anandham.foodmonitor.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.Role;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.ExpenseEntryRepository;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.repository.RoleRepository;
import com.anandham.foodmonitor.repository.UserRepository;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DatabaseControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private RoleRepository roleRepository;

    @Autowired
    private MemberRepository memberRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ExpenseEntryRepository expenseEntryRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private Role memberRole;

    @BeforeEach
    void setUp() {
        cleanData();
        memberRole = roleRepository.findByName(RoleName.MEMBER)
                .orElseGet(() -> roleRepository.save(new Role(RoleName.MEMBER)));

        Member member = new Member();
        member.setMemberCode("ANF-DB-01");
        member.setFullName("Ravi K");
        member.setPhoneNumber("9876543001");
        member.setRegistrationDate(LocalDate.of(2026, 1, 1));
        member.setStatus(MemberStatus.ACTIVE);
        member = memberRepository.save(member);

        User user = new User();
        user.setUsername("ravi_db");
        user.setPasswordHash(passwordEncoder.encode("Pass12345!"));
        user.setRole(memberRole);
        user.setMember(member);
        user.setEnabled(true);
        userRepository.save(user);
    }

    @AfterEach
    void tearDown() {
        cleanData();
    }

    @Test
    void shouldRestrictDatabaseManagementToAdminAndCleanSelectedRecords() throws Exception {
        String memberToken = loginAndExtractToken("ANF-DB-01", "Pass12345!");
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");

        mockMvc.perform(get("/api/database/overview")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/database/cleanup")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "RECEIPTS",
                                "fromDate", "2026-01-01",
                                "toDate", "2026-01-31"))))
                .andExpect(status().isForbidden());

        // Seed one expense entry so cleanup deletes it cleanly
        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-02-10",
                                "title", "Old groceries",
                                "amount", 250,
                                "paymentSource", "ALLOCATED"))))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/database/overview")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storage.limitMb").value(500))
                .andExpect(jsonPath("$.storage.alertThresholdMb").value(450))
                .andExpect(jsonPath("$.tables.length()").value(10));

        mockMvc.perform(post("/api/database/preview")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "EXPENSE_ENTRIES",
                                "fromDate", "2026-02-01",
                                "toDate", "2026-02-28"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.matchingCount").value(1));

        mockMvc.perform(post("/api/database/preview")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "ALL_OLD",
                                "fromDate", "2026-01-01",
                                "toDate", "2026-12-31"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.matchingCount").value(1))
                .andExpect(jsonPath("$.breakdown.EXPENSE_ENTRIES").value(1));

        mockMvc.perform(post("/api/database/cleanup")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "EXPENSE_ENTRIES",
                                "fromDate", "2026-02-01",
                                "toDate", "2026-02-28"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affectedCount").value(1));

        mockMvc.perform(post("/api/database/cleanup")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "EXPIRED_STORIES"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.target").value("EXPIRED_STORIES"));
    }

    private void cleanData() {
        expenseEntryRepository.deleteAll();
        userRepository.findAll().stream()
                .filter(u -> !"testadmin".equalsIgnoreCase(u.getUsername()))
                .forEach(userRepository::delete);
        memberRepository.deleteAll();
    }

    private String loginAndExtractToken(String username, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("token").asString();
    }
}
