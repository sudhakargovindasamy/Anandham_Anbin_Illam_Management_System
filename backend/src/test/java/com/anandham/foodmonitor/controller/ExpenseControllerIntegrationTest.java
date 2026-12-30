package com.anandham.foodmonitor.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.Role;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.ExpenseBudgetRepository;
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
class ExpenseControllerIntegrationTest {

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
    private ExpenseBudgetRepository budgetRepository;

    @Autowired
    private ExpenseEntryRepository entryRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private Role memberRole;
    private Member member1;
    private Member member2;

    @BeforeEach
    void setUp() {
        cleanData();
        memberRole = roleRepository.findByName(RoleName.MEMBER)
                .orElseGet(() -> roleRepository.save(new Role(RoleName.MEMBER)));

        member1 = createMemberUser("ANF-EXP-01", "Karthik S", "9876542001", "karthik_e");
        member2 = createMemberUser("ANF-EXP-02", "Arun M", "9876542002", "arun_e");
    }

    @AfterEach
    void tearDown() {
        cleanData();
    }

    @Test
    void shouldAllowMembersViewOnlyAndAdminFullControlOverExpenses() throws Exception {
        String memberToken = loginAndExtractToken("ANF-EXP-01", "Pass12345!");
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");
        String month = "2026-12";

        // 1. Member can view summary, but cannot mutate budget or entries
        mockMvc.perform(get("/api/expenses/summary")
                        .header("Authorization", "Bearer " + memberToken)
                        .param("month", month))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.month").value(month))
                .andExpect(jsonPath("$.allocatedAmount").value(0.00))
                .andExpect(jsonPath("$.weeklyBreakdown.length()").value(5));

        mockMvc.perform(put("/api/expenses/budget/{month}", month)
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocatedAmount", 10000))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-02",
                                "title", "Unauthorized entry",
                                "amount", 500,
                                "paymentSource", "ALLOCATED"))))
                .andExpect(status().isForbidden());

        // 2. Admin sets monthly food budget allocation of Rs. 5000
        mockMvc.perform(put("/api/expenses/budget/{month}", month)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "allocatedAmount", 5000,
                                "notes", "December dinner budget"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allocatedAmount").value(5000.00))
                .andExpect(jsonPath("$.budgetNotes").value("December dinner budget"));

        // 3. Admin adds allocated expense in Week 1 (Rs. 4000)
        MvcResult entry1Res = mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-03",
                                "title", "Rice and Groceries",
                                "amount", 4000,
                                "paymentSource", "ALLOCATED"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paymentSource").value("ALLOCATED"))
                .andReturn();
        long entry1Id = objectMapper.readTree(entry1Res.getResponse().getContentAsString()).get("id").asLong();

        // 4. MEMBER_OWN requires paidByMemberId
        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-10",
                                "title", "Extra vegetables",
                                "amount", 1500,
                                "paymentSource", "MEMBER_OWN"))))
                .andExpect(status().isBadRequest());

        // 5. Admin adds MEMBER_OWN expenses in Week 2 (Rs. 1500 by member1) and Week 5 (Rs. 500 by member2)
        MvcResult entry2Res = mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-10",
                                "title", "Extra vegetables",
                                "amount", 1500,
                                "paymentSource", "MEMBER_OWN",
                                "paidByMemberId", member1.getId(),
                                "notes", "Budget ran low"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paidByMemberName").value("Karthik S"))
                .andExpect(jsonPath("$.reimbursed").value(false))
                .andReturn();
        long entry2Id = objectMapper.readTree(entry2Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-30",
                                "title", "Milk & Spices",
                                "amount", 500,
                                "paymentSource", "MEMBER_OWN",
                                "paidByMemberId", member2.getId(),
                                "reimbursed", true))))
                .andExpect(status().isCreated());

        // 6. Member cannot toggle reimbursed or delete
        mockMvc.perform(patch("/api/expenses/entries/{id}/reimbursed", entry2Id)
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reimbursed", true))))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/expenses/entries/{id}", entry1Id)
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());

        // 7. Member views complete updated summary (Total 6000 vs 5000 budget => 1000 over budget)
        mockMvc.perform(get("/api/expenses/summary")
                        .header("Authorization", "Bearer " + memberToken)
                        .param("month", month))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allocatedAmount").value(5000.00))
                .andExpect(jsonPath("$.allocatedSpent").value(4000.00))
                .andExpect(jsonPath("$.memberOwnSpent").value(2000.00))
                .andExpect(jsonPath("$.memberOwnPending").value(1500.00))
                .andExpect(jsonPath("$.totalSpent").value(6000.00))
                .andExpect(jsonPath("$.remainingAmount").value(-1000.00))
                .andExpect(jsonPath("$.overBudgetAmount").value(1000.00))
                .andExpect(jsonPath("$.weeklyBreakdown[0].totalAmount").value(4000.00))
                .andExpect(jsonPath("$.weeklyBreakdown[1].totalAmount").value(1500.00))
                .andExpect(jsonPath("$.weeklyBreakdown[4].totalAmount").value(500.00))
                .andExpect(jsonPath("$.memberContributions.length()").value(2))
                .andExpect(jsonPath("$.memberContributions[0].memberName").value("Karthik S"))
                .andExpect(jsonPath("$.memberContributions[0].pendingAmount").value(1500.00))
                .andExpect(jsonPath("$.memberContributions[1].memberName").value("Arun M"))
                .andExpect(jsonPath("$.memberContributions[1].reimbursedAmount").value(500.00));

        // 8. Admin marks entry2 as reimbursed and deletes entry1
        mockMvc.perform(patch("/api/expenses/entries/{id}/reimbursed", entry2Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reimbursed", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reimbursed").value(true));

        mockMvc.perform(put("/api/expenses/entries/{id}", entry1Id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-03",
                                "title", "Rice & Groceries Updated",
                                "amount", 3500,
                                "paymentSource", "ALLOCATED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Rice & Groceries Updated"))
                .andExpect(jsonPath("$.amount").value(3500.00));

        mockMvc.perform(delete("/api/expenses/entries/{id}", entry1Id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/expenses/summary")
                        .header("Authorization", "Bearer " + adminToken)
                        .param("month", month))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.memberOwnPending").value(0.00))
                .andExpect(jsonPath("$.totalSpent").value(2000.00));
    }

    @Test
    void shouldDelegateSingleFinanceManagerForBillingAndExpenseOnly() throws Exception {
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");
        String m1Token = loginAndExtractToken("ANF-EXP-01", "Pass12345!");
        String m2Token = loginAndExtractToken("ANF-EXP-02", "Pass12345!");

        // Initially neither member can manage billing/expense
        mockMvc.perform(get("/api/bills")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/expenses/members")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isForbidden());

        // Admin assigns member1 as Finance Manager
        mockMvc.perform(patch("/api/members/{id}/finance-manager", member1.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.financeManager").value(true));

        // Member1 /auth/me reflects financeManager = true immediately
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.financeManager").value(true));

        // Member1 now has admin-equivalent access to Billing & Expense
        mockMvc.perform(put("/api/expenses/budget/{month}", "2026-12")
                        .header("Authorization", "Bearer " + m1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocatedAmount", 8000))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allocatedAmount").value(8000.00));

        mockMvc.perform(get("/api/expenses/members")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        mockMvc.perform(get("/api/bills")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/bills/analytics")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isOk());

        // Member1 is STILL blocked from admin-only endpoints (Members, Database, Storage)
        mockMvc.perform(get("/api/members")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/database/overview")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/bills/storage-status")
                        .header("Authorization", "Bearer " + m1Token))
                .andExpect(status().isForbidden());

        // Admin assigns member2 -> strictly ONE holder: member1 is automatically revoked
        mockMvc.perform(patch("/api/members/{id}/finance-manager", member2.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.financeManager").value(true));

        // Member1 immediately loses access (even with existing JWT)
        mockMvc.perform(put("/api/expenses/budget/{month}", "2026-12")
                        .header("Authorization", "Bearer " + m1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocatedAmount", 9000))))
                .andExpect(status().isForbidden());

        // Member2 now has access
        mockMvc.perform(put("/api/expenses/budget/{month}", "2026-12")
                        .header("Authorization", "Bearer " + m2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocatedAmount", 9000))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allocatedAmount").value(9000.00));

        // Deactivating member2 clears financeManager automatically
        mockMvc.perform(patch("/api/members/{id}/deactivate", member2.getId())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("INACTIVE"))
                .andExpect(jsonPath("$.financeManager").value(false));
    }

    @Test
    void shouldNotAllowReversingMarkedPaidReimbursement() throws Exception {
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");
        String m1Token = loginAndExtractToken("ANF-EXP-01", "Pass12345!");

        // Create member-own pending entry
        MvcResult createResult = mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-20",
                                "title", "Own Money Flour",
                                "amount", 200.00,
                                "paymentSource", "MEMBER_OWN",
                                "paidByMemberId", member1.getId(),
                                "reimbursed", false))))
                .andExpect(status().isCreated())
                .andReturn();
        long entryId = objectMapper.readTree(createResult.getResponse().getContentAsString()).get("id").asLong();

        // Assign member1 as Finance Manager and mark Paid
        mockMvc.perform(patch("/api/members/{id}/finance-manager", member1.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("enabled", true))))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/expenses/entries/{id}/reimbursed", entryId)
                        .header("Authorization", "Bearer " + m1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reimbursed", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reimbursed").value(true));

        // Attempt to reverse via PATCH /reimbursed -> 409 Conflict (Finance Manager & Admin)
        mockMvc.perform(patch("/api/expenses/entries/{id}/reimbursed", entryId)
                        .header("Authorization", "Bearer " + m1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reimbursed", false))))
                .andExpect(status().isConflict());

        mockMvc.perform(patch("/api/expenses/entries/{id}/reimbursed", entryId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("reimbursed", false))))
                .andExpect(status().isConflict());

        // Attempt to reverse via PUT /entries/{id} -> 409 Conflict
        mockMvc.perform(put("/api/expenses/entries/{id}", entryId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-20",
                                "title", "Own Money Flour",
                                "amount", 200.00,
                                "paymentSource", "MEMBER_OWN",
                                "paidByMemberId", member1.getId(),
                                "reimbursed", false))))
                .andExpect(status().isConflict());

        // Attempt to switch payment source away from MEMBER_OWN after Paid -> 409 Conflict
        mockMvc.perform(put("/api/expenses/entries/{id}", entryId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-12-20",
                                "title", "Own Money Flour",
                                "amount", 200.00,
                                "paymentSource", "ALLOCATED",
                                "reimbursed", false))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldPreserveMonthlyExpenseSummaryAfterCleanupForPastMonths() throws Exception {
        String adminToken = loginAndExtractToken("testadmin", "TestAdminPassword123!");
        String memberToken = loginAndExtractToken("ANF-EXP-01", "Pass12345!");
        String oldMonth = "2026-04";

        // Set budget & add 2 entries (allocated + member own)
        mockMvc.perform(put("/api/expenses/budget/{month}", oldMonth)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocatedAmount", 5000))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-04-05",
                                "title", "April Groceries",
                                "amount", 3200.00,
                                "paymentSource", "ALLOCATED"))))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/expenses/entries")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "expenseDate", "2026-04-18",
                                "title", "Extra Vegetables",
                                "amount", 650.00,
                                "paymentSource", "MEMBER_OWN",
                                "paidByMemberId", member1.getId(),
                                "reimbursed", true))))
                .andExpect(status().isCreated());

        // Admin cleans up April expense entries to save storage
        mockMvc.perform(post("/api/database/cleanup")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "target", "EXPENSE_ENTRIES",
                                "fromDate", "2026-04-01",
                                "toDate", "2026-04-30"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.affectedCount").value(2));

        // 8 months later, member or admin picks April on Expense calendar -> full archived summary!
        mockMvc.perform(get("/api/expenses/summary")
                        .header("Authorization", "Bearer " + memberToken)
                        .param("month", oldMonth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.archived").value(true))
                .andExpect(jsonPath("$.archivedEntryCount").value(2))
                .andExpect(jsonPath("$.allocatedAmount").value(5000.00))
                .andExpect(jsonPath("$.totalSpent").value(3850.00))
                .andExpect(jsonPath("$.allocatedSpent").value(3200.00))
                .andExpect(jsonPath("$.memberOwnSpent").value(650.00))
                .andExpect(jsonPath("$.remainingAmount").value(1150.00))
                .andExpect(jsonPath("$.memberContributions.length()").value(1))
                .andExpect(jsonPath("$.memberContributions[0].memberName").value("Karthik S"))
                .andExpect(jsonPath("$.memberContributions[0].reimbursedAmount").value(650.00))
                .andExpect(jsonPath("$.entries.length()").value(0));
    }

    private Member createMemberUser(String code, String name, String phone, String username) {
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
        return member;
    }

    private void cleanData() {
        entryRepository.deleteAll();
        budgetRepository.deleteAll();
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
