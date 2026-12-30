package com.anandham.foodmonitor.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.Role;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.BillReceiptImageRepository;
import com.anandham.foodmonitor.repository.BillRecordRepository;
import com.anandham.foodmonitor.repository.ExpenseEntryRepository;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.repository.RoleRepository;
import com.anandham.foodmonitor.repository.UserRepository;
import java.time.LocalDate;
import java.time.YearMonth;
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
class BillControllerIntegrationTest {

    private static final String SAMPLE_PNG_DATA_URI =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    private static final String SAMPLE_PNG_DATA_URI_2 =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    private static final String SAMPLE_PNG_DATA_URI_3 =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPjfDwAEfQHz9Y3l3wAAAABJRU5ErkJggg==";
    private static final String SAMPLE_PNG_DATA_URI_4 =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4//8/AwAI/AL+X2zX4QAAAABJRU5ErkJggg==";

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
    private BillReceiptImageRepository billReceiptImageRepository;

    @Autowired
    private BillRecordRepository billRecordRepository;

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

        createMemberUser("ANF-BILL-01", "Suresh Kumar", "9876541001", "suresh_b");
        createMemberUser("ANF-BILL-02", "Vignesh Raj", "9876541002", "vignesh_b");
    }

    @AfterEach
    void tearDown() {
        cleanData();
    }

    @Test
    void shouldUploadListFilterReviewBillsAndComputeMonthlyAnalytics() throws Exception {
        String member1Token = loginAndExtractToken("ANF-BILL-01", "Pass12345!");
        String member2Token = loginAndExtractToken("ANF-BILL-02", "Pass12345!");
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");

        LocalDate today = LocalDate.now();
        String currentMonth = YearMonth.from(today).toString();

        // 1. Member 1 uploads a Vegetables bill for today using own money
        MvcResult bill1Res = mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "Koyambedu Fresh Mart",
                                "category", "VEGETABLES",
                                "totalAmount", 450.50,
                                "paymentSource", "MEMBER_OWN",
                                "itemsSummary", "Tomatoes 3kg, Onions 5kg",
                                "ocrRawText", "Koyambedu Fresh Mart\nTotal Rs. 450.50",
                                "receiptImage", SAMPLE_PNG_DATA_URI))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.paymentSource").value("MEMBER_OWN"))
                .andExpect(jsonPath("$.category").value("VEGETABLES"))
                .andExpect(jsonPath("$.categoryLabel").value("Vegetables"))
                .andExpect(jsonPath("$.uploadedByUsername").value("suresh_b"))
                .andExpect(jsonPath("$.totalAmount").value(450.50))
                .andReturn();
        long bill1Id = objectMapper.readTree(bill1Res.getResponse().getContentAsString()).get("id").asLong();

        // 2. Member 2 uploads a Flour & Grains bill and a Gas bill
        MvcResult bill2Res = mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "Sri Murugan Flour Mill",
                                "category", "FLOUR_GRAINS",
                                "totalAmount", 300.00,
                                "itemsSummary", "Wheat flour 10kg",
                                "receiptImage", SAMPLE_PNG_DATA_URI_2))))
                .andExpect(status().isCreated())
                .andReturn();
        long bill2Id = objectMapper.readTree(bill2Res.getResponse().getContentAsString()).get("id").asLong();

        MvcResult bill3Res = mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "Indane Gas Agency",
                                "category", "GAS_UTILITIES",
                                "totalAmount", 900.00,
                                "receiptImage", SAMPLE_PNG_DATA_URI_3))))
                .andExpect(status().isCreated())
                .andReturn();
        long bill3Id = objectMapper.readTree(bill3Res.getResponse().getContentAsString()).get("id").asLong();

        // 3. GET /api/bills/my isolates each member's own bills
        mockMvc.perform(get("/api/bills/my")
                        .header("Authorization", "Bearer " + member1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].vendorName").value("Koyambedu Fresh Mart"));

        // 4. Member cannot access admin billing endpoints
        mockMvc.perform(get("/api/bills")
                        .header("Authorization", "Bearer " + member1Token))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/bills/analytics")
                        .header("Authorization", "Bearer " + member1Token))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/bills/{id}/review", bill1Id)
                        .header("Authorization", "Bearer " + member1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "VERIFIED"))))
                .andExpect(status().isForbidden());

        // 5. Admin filters bills by month/category/status
        mockMvc.perform(get("/api/bills")
                        .header("Authorization", "Bearer " + adminToken)
                        .param("month", currentMonth)
                        .param("category", "VEGETABLES")
                        .param("status", "PENDING_REVIEW"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(bill1Id));

        // 6. Admin reviews bills (bill1 -> VERIFIED, bill2 -> VERIFIED, bill3 -> REJECTED)
        mockMvc.perform(patch("/api/bills/{id}/review", bill1Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "PENDING_REVIEW",
                                "adminNotes", "Invalid"))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/bills/{id}/review", bill1Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "VERIFIED",
                                "adminNotes", "Receipt matched"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("VERIFIED"))
                .andExpect(jsonPath("$.reviewedByUsername").value("testadmin"))
                .andExpect(jsonPath("$.adminNotes").value("Receipt matched"));

        mockMvc.perform(patch("/api/bills/{id}/review", bill2Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "VERIFIED"))))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/bills/{id}/review", bill3Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "REJECTED",
                                "adminNotes", "Duplicate entry"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"));

        // 7. Admin analytics aggregates only VERIFIED bills (450.50 + 300.00 = 750.50)
        mockMvc.perform(get("/api/bills/analytics")
                        .header("Authorization", "Bearer " + adminToken)
                        .param("month", currentMonth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.month").value(currentMonth))
                .andExpect(jsonPath("$.verifiedTotal").value(750.50))
                .andExpect(jsonPath("$.monthTotal").value(750.50))
                .andExpect(jsonPath("$.todayTotal").value(750.50))
                .andExpect(jsonPath("$.verifiedCount").value(2))
                .andExpect(jsonPath("$.pendingCount").value(0))
                .andExpect(jsonPath("$.rejectedCount").value(1))
                .andExpect(jsonPath("$.categories[0].category").value("VEGETABLES"))
                .andExpect(jsonPath("$.categories[0].totalAmount").value(450.50))
                .andExpect(jsonPath("$.categories[0].percentage").value(60.0))
                .andExpect(jsonPath("$.categories[1].category").value("FLOUR_GRAINS"))
                .andExpect(jsonPath("$.categories[1].totalAmount").value(300.00))
                .andExpect(jsonPath("$.categories[1].percentage").value(40.0))
                .andExpect(jsonPath("$.dailyTotals.length()").value(1))
                .andExpect(jsonPath("$.dailyTotals[0].date").value(today.toString()))
                .andExpect(jsonPath("$.dailyTotals[0].totalAmount").value(750.50));

        // 8. Verified MEMBER_OWN bill automatically appears in Expense summary under Suresh Kumar
        mockMvc.perform(get("/api/expenses/summary")
                        .header("Authorization", "Bearer " + member1Token)
                        .param("month", currentMonth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalSpent").value(750.50))
                .andExpect(jsonPath("$.allocatedSpent").value(300.00))
                .andExpect(jsonPath("$.memberOwnSpent").value(450.50))
                .andExpect(jsonPath("$.memberOwnPending").value(450.50))
                .andExpect(jsonPath("$.memberContributions.length()").value(1))
                .andExpect(jsonPath("$.memberContributions[0].memberName").value("Suresh Kumar"))
                .andExpect(jsonPath("$.memberContributions[0].pendingAmount").value(450.50));
    }

    @Test
    void shouldBlockDuplicateBillUploadsAcrossAllThreeLayersAndAllowAfterReject() throws Exception {
        String member1Token = loginAndExtractToken("ANF-BILL-01", "Pass12345!");
        String member2Token = loginAndExtractToken("ANF-BILL-02", "Pass12345!");
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");
        LocalDate today = LocalDate.now();

        // Upload original bill
        MvcResult origRes = mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "S & S Supermarket",
                                "category", "VEGETABLES",
                                "totalAmount", 68.00,
                                "billNumber", "119",
                                "receiptImage", SAMPLE_PNG_DATA_URI))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.billNumber").value("119"))
                .andReturn();
        long origId = objectMapper.readTree(origRes.getResponse().getContentAsString()).get("id").asLong();

        // Layer 1: Same exact receipt photo hash (even with different vendor/amount) -> 409
        mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "Different Shop",
                                "category", "GROCERIES",
                                "totalAmount", 999.00,
                                "receiptImage", SAMPLE_PNG_DATA_URI))))
                .andExpect(status().isConflict());

        // Layer 2: Same shop (normalized) + same date + same billNumber (even different photo & amount) -> 409
        mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "S&S Supermarket",
                                "category", "VEGETABLES",
                                "totalAmount", 70.00,
                                "billNumber", "119",
                                "receiptImage", SAMPLE_PNG_DATA_URI_2))))
                .andExpect(status().isConflict());

        // Layer 3: Same shop (normalized) + same date + same amount (even different photo & no billNumber) -> 409
        mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "s&s supermarket",
                                "category", "VEGETABLES",
                                "totalAmount", 68.00,
                                "receiptImage", SAMPLE_PNG_DATA_URI_3))))
                .andExpect(status().isConflict());

        // After admin REJECTS the original bill, legitimate re-upload is allowed -> 201
        mockMvc.perform(patch("/api/bills/{id}/review", origId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "REJECTED",
                                "adminNotes", "Blurry photo"))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/bills")
                        .header("Authorization", "Bearer " + member1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "billDate", today.toString(),
                                "vendorName", "S & S Supermarket",
                                "category", "VEGETABLES",
                                "totalAmount", 68.00,
                                "billNumber", "119",
                                "receiptImage", SAMPLE_PNG_DATA_URI_4))))
                .andExpect(status().isCreated());
    }

    private void createMemberUser(String code, String name, String phone, String username) {
        Member member = new Member();
        member.setMemberCode(code);
        member.setFullName(name);
        member.setPhoneNumber(phone);
        member.setRegistrationDate(LocalDate.of(2026, 1, 1));
        member.setStatus(MemberStatus.ACTIVE);
        member = memberRepository.save(member);

        User user = new User();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode("Pass12345!"));
        user.setRole(memberRole);
        user.setMember(member);
        user.setEnabled(true);
        userRepository.save(user);
    }

    private void cleanData() {
        billReceiptImageRepository.deleteAll();
        billRecordRepository.deleteAll();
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
