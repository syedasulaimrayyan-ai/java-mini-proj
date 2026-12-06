package com.smartbin.repo;

import com.smartbin.domain.Worker;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface WorkerRepository extends JpaRepository<Worker, Long> {

    List<Worker> findAllByOrderByFullNameAsc();

    long countByStatus(Worker.Status status);
}
