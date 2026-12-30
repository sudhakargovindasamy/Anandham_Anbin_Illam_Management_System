package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.CookingTeamTemplate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CookingTeamTemplateRepository extends JpaRepository<CookingTeamTemplate, Long> {
    List<CookingTeamTemplate> findAllByOrderByTeamOrderAsc();
}
