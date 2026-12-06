package com.smartbin.web;

import com.smartbin.service.BinService;
import com.smartbin.web.dto.Dtos.BinDetailDto;
import com.smartbin.web.dto.Dtos.BinDto;
import com.smartbin.web.dto.Dtos.ReadingDto;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/bins")
public class BinApiController {

    private final BinService bins;

    public BinApiController(BinService bins) {
        this.bins = bins;
    }

    public record EmptyRequest(Double collectedKg, String note) {
    }

    @GetMapping
    public List<BinDto> list(@RequestParam(required = false) String status,
                             @RequestParam(required = false) String zone,
                             @RequestParam(required = false) String type,
                             @RequestParam(required = false) String q,
                             @RequestParam(required = false) String sort) {
        return bins.list(status, zone, type, q, sort);
    }

    @GetMapping("/zones")
    public List<String> zones() {
        return bins.zones();
    }

    @GetMapping("/{id}")
    public BinDetailDto detail(@PathVariable Long id) {
        return bins.detail(id);
    }

    @GetMapping("/{id}/readings")
    public List<ReadingDto> readings(@PathVariable Long id,
                                     @RequestParam(defaultValue = "24") int hours) {
        return bins.readings(id, Math.max(1, Math.min(168, hours)));
    }

    @PostMapping("/{id}/empty")
    public BinDto empty(@PathVariable Long id, @RequestBody(required = false) EmptyRequest body) {
        return bins.empty(id, body != null ? body.collectedKg() : null);
    }
}
