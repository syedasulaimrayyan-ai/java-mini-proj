package com.smartbin.repo;

import com.smartbin.domain.Vehicle;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface VehicleRepository extends JpaRepository<Vehicle, Long> {

    List<Vehicle> findAllByOrderByLabelAsc();

    long countByStatus(Vehicle.Status status);

    List<Vehicle> findByStatusOrderByLabelAsc(Vehicle.Status status);
}
