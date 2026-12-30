package com.anandham.foodmonitor.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

@Entity
@Table(
    name = "cooking_team_template_members",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_cooking_template_member", columnNames = {"template_id", "member_id"}),
        @UniqueConstraint(name = "uq_cooking_template_slot", columnNames = {"template_id", "slot_order"})
    }
)
public class CookingTeamTemplateMember {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "template_id", nullable = false)
    private CookingTeamTemplate template;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "member_id", nullable = false)
    private Member member;

    @Column(name = "slot_order", nullable = false)
    private Short slotOrder;

    public Long getId() {
        return id;
    }

    public CookingTeamTemplate getTemplate() {
        return template;
    }

    public void setTemplate(CookingTeamTemplate template) {
        this.template = template;
    }

    public Member getMember() {
        return member;
    }

    public void setMember(Member member) {
        this.member = member;
    }

    public Short getSlotOrder() {
        return slotOrder;
    }

    public void setSlotOrder(Short slotOrder) {
        this.slotOrder = slotOrder;
    }
}
