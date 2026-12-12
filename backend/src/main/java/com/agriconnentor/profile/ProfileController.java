package com.agriconnentor.profile;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;

@RestController
@RequestMapping("/api/v1")
public class ProfileController {
    private final JdbcTemplate jdbc;
    public ProfileController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Profile(String fullName, String phone, String addressLine, String district, String state,
                          String pincode, BigDecimal latitude, BigDecimal longitude, String businessName,
                          String businessDescription) {}
    public record ProfileUpdate(@NotBlank @Size(min=2,max=120) String fullName,
        @Pattern(regexp="^$|^\\+?[0-9]{10,15}$") String phone, @Size(max=300) String addressLine,
        @NotBlank @Size(min=2,max=80) String district, @NotBlank @Size(min=2,max=80) String state,
        @NotBlank @Pattern(regexp="^[0-9]{6}$") String pincode,
        @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
        @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,
        @Size(max=120) String businessName, @Size(max=600) String businessDescription) {}

    @GetMapping("/profile") Profile profile(Authentication auth) { return read(auth.getName()); }

    @PatchMapping("/profile") @Transactional Profile update(@Valid @RequestBody ProfileUpdate body, Authentication auth) {
        if ((body.latitude()==null) != (body.longitude()==null)) throw new IllegalArgumentException("Latitude and longitude must both be provided");
        Long id = id(auth.getName());
        jdbc.update("update users set full_name=?,phone=?,updated_at=now() where id=?",body.fullName().trim(),blank(body.phone()),id);
        jdbc.update("update user_profiles set address_line=?,district=?,state=?,pincode=?,latitude=?,longitude=?,business_name=case when ? is null then business_name else ? end,business_description=case when ? is null then business_description else ? end,updated_at=now() where user_id=?",
                blank(body.addressLine()),blank(body.district()),blank(body.state()),blank(body.pincode()),body.latitude(),body.longitude(),blank(body.businessName()),blank(body.businessName()),blank(body.businessDescription()),blank(body.businessDescription()),id);
        return read(auth.getName());
    }

    @GetMapping("/dashboard/seller") @PreAuthorize("hasRole('SELLER')") Map<String,Object> seller(Authentication auth) {
        return dashboard(auth.getName(), "select count(*) filter (where status in ('PUBLISHED','PARTIALLY_SOLD')) active, count(*) total from produce_listings where seller_id=?");
    }
    @GetMapping("/dashboard/buyer") @PreAuthorize("hasRole('BUYER')") Map<String,Object> buyer(Authentication auth) {
        return Map.of("role","BUYER","message","Your buyer workspace is ready.","availableListings", count("select count(*) from produce_listings where status in ('PUBLISHED','PARTIALLY_SOLD') and available_quantity>0 and (sale_by_date is null or sale_by_date>=current_date)"));
    }
    @GetMapping("/dashboard/both") @PreAuthorize("hasRole('SELLER') and hasRole('BUYER')") Map<String,Object> both(Authentication auth) {
        return Map.of("role","SELLER_BUYER","seller",seller(auth),"buyer",buyer(auth));
    }
    @GetMapping("/dashboard/transporter") @PreAuthorize("hasRole('TRANSPORTER')") Map<String,Object> transporter(Authentication auth) {
        return Map.of("role","TRANSPORTER","message","Transporter profile workspace","availabilityStatus",jdbc.queryForObject("select availability_status from transporter_profiles where user_id=?",String.class,id(auth.getName())));
    }

    private Map<String,Object> dashboard(String email,String sql) {
        Long user=id(email);
        return jdbc.queryForObject(sql,(rs,n)->Map.of("role","SELLER","activeListings",rs.getLong("active"),"totalListings",rs.getLong("total")),user);
    }
    private long count(String sql) { return jdbc.queryForObject(sql,Long.class); }
    private Profile read(String email) {
        return jdbc.queryForObject("select u.full_name,u.phone,p.address_line,p.district,p.state,p.pincode,p.latitude,p.longitude,p.business_name,p.business_description from users u join user_profiles p on p.user_id=u.id where u.email=?",
            (rs,n)->new Profile(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),rs.getString(6),rs.getBigDecimal(7),rs.getBigDecimal(8),rs.getString(9),rs.getString(10)),email);
    }
    private Long id(String email) { return jdbc.queryForObject("select id from users where email=?",Long.class,email); }
    private static String blank(String value) { return value==null||value.isBlank()?null:value.trim(); }
}
