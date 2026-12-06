package com.smartbin.repo;

import com.smartbin.domain.Bin;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface BinRepository extends JpaRepository<Bin, Long> {

    Optional<Bin> findByCode(String code);

    List<Bin> findAllByOrderByCodeAsc();

    long countByStatus(Bin.Status status);

    long countBySensorOnlineFalse();

    List<Bin> findByZoneOrderByCodeAsc(String zone);
}
