package com.smartbin.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class PageController {

    @GetMapping({"/map", "/map/"})
    public String map() {
        return "forward:/map.html";
    }

    @GetMapping({"/dashboard", "/dashboard/"})
    public String dashboard() {
        return "forward:/dashboard.html";
    }

    @GetMapping({"/bins", "/bins/"})
    public String bins() {
        return "forward:/bins.html";
    }

    @GetMapping({"/collections", "/collections/"})
    public String collections() {
        return "forward:/collections.html";
    }

    @GetMapping({"/fleet", "/fleet/"})
    public String fleet() {
        return "forward:/fleet.html";
    }

    @GetMapping({"/analytics", "/analytics/"})
    public String analytics() {
        return "forward:/analytics.html";
    }
}
