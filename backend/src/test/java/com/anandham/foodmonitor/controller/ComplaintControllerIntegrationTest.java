package com.anandham.foodmonitor.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.anandham.foodmonitor.entity.Complaint;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.Role;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.ComplaintRepository;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.repository.RoleRepository;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.security.JwtTokenService;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ComplaintControllerIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ComplaintRepository complaintRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private MemberRepository memberRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtTokenService jwtTokenService;

    private String adminToken;
    private String memberToken;
    private String financeMemberToken;

    @BeforeEach
    void setUp() {
        Role adminRole = roleRepository.findByName(RoleName.ADMIN)
                .orElseGet(() -> roleRepository.save(new Role(RoleName.ADMIN)));
        Role memberRole = roleRepository.findByName(RoleName.MEMBER)
                .orElseGet(() -> roleRepository.save(new Role(RoleName.MEMBER)));

        User admin = userRepository.findByUsernameIgnoreCase("cmpadmin").orElseGet(() -> {
            User u = new User();
            u.setUsername("cmpadmin");
            u.setPasswordHash(passwordEncoder.encode("StrongPass@123"));
            u.setRole(adminRole);
            u.setEnabled(true);
            return userRepository.save(u);
        });
        adminToken = jwtTokenService.generateToken(admin);

        Member m1 = new Member();
        m1.setFullName("Ravi Kumar");
        m1.setMemberCode("C901");
        m1.setPhoneNumber("9840000901");
        m1.setRegistrationDate(LocalDate.now());
        m1.setStatus(MemberStatus.ACTIVE);
        m1 = memberRepository.save(m1);

        User member = new User();
        member.setUsername("C901");
        member.setPasswordHash(passwordEncoder.encode("StrongPass@123"));
        member.setRole(memberRole);
        member.setMember(m1);
        member.setEnabled(true);
        member = userRepository.save(member);
        memberToken = jwtTokenService.generateToken(member);

        Member m2 = new Member();
        m2.setFullName("Fin Mgr");
        m2.setMemberCode("C902");
        m2.setPhoneNumber("9840000902");
        m2.setRegistrationDate(LocalDate.now());
        m2.setStatus(MemberStatus.ACTIVE);
        m2 = memberRepository.save(m2);

        User fm = new User();
        fm.setUsername("C902");
        fm.setPasswordHash(passwordEncoder.encode("StrongPass@123"));
        fm.setRole(memberRole);
        fm.setMember(m2);
        fm.setFinanceManager(true);
        fm.setEnabled(true);
        fm = userRepository.save(fm);
        financeMemberToken = jwtTokenService.generateToken(fm);
    }

    @Test
    void shouldKeepComplaintsStrictlyPrivateToAdminOnly() throws Exception {
        // 1. Member submits a named complaint
        mockMvc.perform(post("/api/complaints")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "FOOD",
                                  "subject": "Dinner salt issue",
                                  "message": "Tonight dinner sambar was very salty.",
                                  "anonymous": false
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.anonymous").value(false));

        // 2. Member submits an anonymous complaint
        mockMvc.perform(post("/api/complaints")
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "CLEANING",
                                  "subject": "Bathroom light broken",
                                  "message": "Second floor light is flickering.",
                                  "anonymous": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.anonymous").value(true));

        // Anonymous complaint must not persist sender user reference
        Complaint anon = complaintRepository.findAllByOrderByCreatedAtDesc().stream()
                .filter(Complaint::isAnonymous)
                .findFirst()
                .orElseThrow();
        assertThat(anon.getSubmittedBy()).isNull();

        Long firstId = complaintRepository.findAllByOrderByCreatedAtDesc().get(0).getId();

        // 3. Regular MEMBER is blocked (403) from reading, counting, updating, deleting
        mockMvc.perform(get("/api/complaints").header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/complaints/open-count").header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/complaints/" + firstId)
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"RESOLVED\",\"adminNote\":\"nope\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/complaints/" + firstId).header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());

        // 4. Finance Manager is ALSO blocked (403) — strictly ADMIN only!
        mockMvc.perform(get("/api/complaints").header("Authorization", "Bearer " + financeMemberToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/complaints/open-count").header("Authorization", "Bearer " + financeMemberToken))
                .andExpect(status().isForbidden());

        // 5. ADMIN can list, count, update, and delete
        mockMvc.perform(get("/api/complaints").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        mockMvc.perform(get("/api/complaints/open-count").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openCount").value(2));

        mockMvc.perform(patch("/api/complaints/" + firstId)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"RESOLVED\",\"adminNote\":\"Fixed by electrician\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"))
                .andExpect(jsonPath("$.adminNote").value("Fixed by electrician"));

        mockMvc.perform(delete("/api/complaints/" + firstId).header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());
    }
}
