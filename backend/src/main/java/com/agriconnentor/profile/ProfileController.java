package com.agriconnentor.profile;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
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

    @GetMapping("/dashboard/seller") @PreAuthorize("hasRole('SELLER')") public Map<String,Object> seller(Authentication auth) {
        Long user = id(auth.getName());
        Map<String,Object> listingStats = jdbc.queryForMap(
            "select count(*) filter (where status in ('PUBLISHED','PARTIALLY_SOLD')) as \"activeListings\", count(*) as \"totalListings\" from produce_listings where seller_id=?",
            user);
        Map<String,Object> orderStats = jdbc.queryForMap(
            "select count(*) as \"salesOrders\", coalesce(sum(total_amount) filter (where status <> 'CANCELLED'), 0) as \"grossSalesAmount\" from orders where seller_id=?",
            user);
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("role", "SELLER");
        result.put("activeListings", asLong(listingStats.get("activeListings")));
        result.put("totalListings", asLong(listingStats.get("totalListings")));
        result.put("pendingOffers", count(
            "select count(*) from offers o join produce_listings l on l.id=o.listing_id where l.seller_id=? and o.status='SUBMITTED'",
            user));
        result.put("agreementsToConfirm", count(
            "select count(*) from agreements a where a.seller_id=? and a.status='AWAITING_CONFIRMATION' and not exists (select 1 from agreement_confirmations ac where ac.agreement_id=a.id and ac.agreement_version=a.agreement_version and ac.party_role='SELLER')",
            user));
        result.put("salesOrders", asLong(orderStats.get("salesOrders")));
        result.put("paymentsDue", count(
            "select count(*) from payment_obligations where payer_user_id=? and status='PENDING'",
            user));
        result.put("grossSalesAmount", asBigDecimal(orderStats.get("grossSalesAmount")));
        return result;
    }

    @GetMapping("/dashboard/buyer") @PreAuthorize("hasRole('BUYER')") public Map<String,Object> buyer(Authentication auth) {
        Long user = id(auth.getName());
        Map<String,Object> offerStats = jdbc.queryForMap(
            "select count(*) filter (where status='SUBMITTED') as \"submittedOffers\", count(*) filter (where status in ('RESERVED','ACCEPTED_FOR_AGREEMENT')) as \"activeReservations\" from offers where buyer_id=?",
            user);
        Map<String,Object> orderStats = jdbc.queryForMap(
            "select count(*) as \"purchases\", count(*) filter (where status in ('TRANSPORT_ASSIGNED','IN_TRANSIT')) as \"activeDeliveries\" from orders where buyer_id=?",
            user);
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("role", "BUYER");
        result.put("message", "Your buyer workspace is ready.");
        result.put("availableListings", count(
            "select count(*) from produce_listings where status in ('PUBLISHED','PARTIALLY_SOLD') and available_quantity>0 and (sale_by_date is null or sale_by_date>=current_date) and seller_id<>?",
            user));
        result.put("submittedOffers", asLong(offerStats.get("submittedOffers")));
        result.put("activeReservations", asLong(offerStats.get("activeReservations")));
        result.put("agreementsToConfirm", count(
            "select count(*) from agreements a where a.buyer_id=? and a.status='AWAITING_CONFIRMATION' and not exists (select 1 from agreement_confirmations ac where ac.agreement_id=a.id and ac.agreement_version=a.agreement_version and ac.party_role='BUYER')",
            user));
        result.put("purchases", asLong(orderStats.get("purchases")));
        result.put("activeDeliveries", asLong(orderStats.get("activeDeliveries")));
        result.put("paymentsDue", count(
            "select count(*) from payment_obligations where payer_user_id=? and status='PENDING'",
            user));
        return result;
    }

    @GetMapping("/dashboard/both") @PreAuthorize("hasRole('SELLER') and hasRole('BUYER')") public Map<String,Object> both(Authentication auth) {
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("role", "SELLER_BUYER");
        result.put("seller", seller(auth));
        result.put("buyer", buyer(auth));
        return result;
    }

    @GetMapping("/dashboard/transporter") @PreAuthorize("hasRole('TRANSPORTER')") public Map<String,Object> transporter(Authentication auth) {
        Long user = id(auth.getName());
        Map<String,Object> vehicleStats = jdbc.queryForMap(
            "select count(*) as \"vehicles\", count(*) filter (where active=true and availability_status='AVAILABLE') as \"vehiclesAvailable\" from vehicles where transporter_user_id=?",
            user);
        Map<String,Object> shipmentStats = jdbc.queryForMap(
            "select count(*) filter (where s.status in ('ASSIGNED','PICKED_UP','IN_TRANSIT')) as \"activeDeliveries\", count(*) filter (where s.status='DELIVERED') as \"completedDeliveries\" from shipments s join transport_assignments a on a.id=s.transport_assignment_id where a.transporter_user_id=?",
            user);
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("role", "TRANSPORTER");
        result.put("message", "Transporter profile workspace");
        result.put("availabilityStatus", jdbc.queryForObject("select availability_status from transporter_profiles where user_id=?", String.class, user));
        result.put("vehicles", asLong(vehicleStats.get("vehicles")));
        result.put("vehiclesAvailable", asLong(vehicleStats.get("vehiclesAvailable")));
        result.put("assignmentsToReview", count(
            "select count(*) from transport_assignments where transporter_user_id=? and status='PROPOSED'",
            user));
        result.put("activeDeliveries", asLong(shipmentStats.get("activeDeliveries")));
        result.put("completedDeliveries", asLong(shipmentStats.get("completedDeliveries")));
        result.put("freightDue", count(
            "select count(*) from payment_obligations where payee_user_id=? and kind='TRANSPORT' and status='PENDING'",
            user));
        return result;
    }

    private long count(String sql) {
        Long value = jdbc.queryForObject(sql, Long.class);
        return value != null ? value : 0L;
    }
    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value != null ? value : 0L;
    }
    private static long asLong(Object value) {
        return value instanceof Number number ? number.longValue() : 0L;
    }
    private static BigDecimal asBigDecimal(Object value) {
        if (value instanceof BigDecimal decimal) return decimal;
        if (value instanceof Number number) return BigDecimal.valueOf(number.longValue());
        return BigDecimal.ZERO;
    }
    private Profile read(String email) {
        return jdbc.queryForObject("select u.full_name,u.phone,p.address_line,p.district,p.state,p.pincode,p.latitude,p.longitude,p.business_name,p.business_description from users u join user_profiles p on p.user_id=u.id where u.email=?",
            (rs,n)->new Profile(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5),rs.getString(6),rs.getBigDecimal(7),rs.getBigDecimal(8),rs.getString(9),rs.getString(10)),email);
    }
    private Long id(String email) { return jdbc.queryForObject("select id from users where email=?",Long.class,email); }
    private static String blank(String value) { return value==null||value.isBlank()?null:value.trim(); }
}
