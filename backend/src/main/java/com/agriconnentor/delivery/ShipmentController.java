package com.agriconnentor.delivery;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class ShipmentController {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final SecureRandom random = new SecureRandom();
    private final byte[] hmacKey;
    private final boolean simulationEnabled;
    private final int expiryMinutes;
    private final int maxAttempts;
    private final int otpLength;

    public ShipmentController(JdbcTemplate jdbc, PlatformTransactionManager manager,
        @Value("${agriconnentor.otp.hmac-secret:}") String configuredKey,
        @Value("${agriconnentor.tracking.simulation-enabled:false}") boolean simulationEnabled,
        @Value("${agriconnentor.otp.expiry-minutes:10}") int expiryMinutes,
        @Value("${agriconnentor.otp.max-attempts:5}") int maxAttempts,
        @Value("${agriconnentor.otp.length:6}") int otpLength) {
        this.jdbc=jdbc; this.transaction=new TransactionTemplate(manager);
        this.transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.hmacKey=configuredKey==null||configuredKey.isBlank()?randomKey():configuredKey.getBytes(StandardCharsets.UTF_8);
        this.simulationEnabled=simulationEnabled; this.expiryMinutes=expiryMinutes; this.maxAttempts=maxAttempts; this.otpLength=otpLength;
        if(expiryMinutes<1||expiryMinutes>30||maxAttempts<1||maxAttempts>10||otpLength<4||otpLength>8) throw new IllegalArgumentException("Invalid OTP configuration");
    }

    public record OtpRequest(@NotBlank String stage) {}
    public record OtpVerification(@NotBlank String stage,@NotBlank @Pattern(regexp="^[0-9]{4,8}$") String code) {}
    public record LocationRequest(@NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,
        @DecimalMin("0") @DecimalMax("10000") BigDecimal accuracyM,@NotNull OffsetDateTime observedAt) {}

    @GetMapping("/shipments/{id}") Map<String,Object> shipment(@PathVariable long id,Authentication auth) {
        Map<String,Object> shipment=shipmentRow(id); authorizeParticipant(shipment,userId(auth));
        shipment.put("timeline",jdbc.queryForList("select from_status \"fromStatus\",to_status \"status\",changed_at \"changedAt\",reason from shipment_status_history where shipment_id=? order by changed_at,id",id));
        return shipment;
    }

    @PostMapping("/shipments/{id}/otp/issue") @PreAuthorize("hasAnyRole('SELLER','BUYER')") @org.springframework.transaction.annotation.Transactional
    Map<String,Object> issue(@PathVariable long id,@Valid @RequestBody OtpRequest body,Authentication auth) {
        jdbc.queryForObject("select id from shipments where id=? for update",Long.class,id);
        String stage=normalizeStage(body.stage()); long user=userId(auth); Map<String,Object> s=shipmentRow(id); assertIssueAllowed(s,user,stage);
        Integer recent=jdbc.queryForObject("select count(*) from otp_challenges where shipment_id=? and issued_by_user_id=? and issued_at>now()-interval '10 minutes'",Integer.class,id,user);
        if(recent!=null&&recent>=5) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"OTP issuance is rate limited");
        jdbc.update("update otp_challenges set status='EXPIRED',version=version+1 where shipment_id=? and stage=? and status='ACTIVE'",id,stage);
        String code=randomDigits(otpLength),nonce=randomToken(24),digest=hmac(id,stage,code,nonce);
        Map<String,Object> challenge=jdbc.queryForMap("insert into otp_challenges(shipment_id,stage,otp_hmac,hmac_nonce,issued_by_user_id,expires_at,max_attempts) values (?,?,?,?,?,now()+(? * interval '1 minute'),?) returning id,expires_at \"expiresAt\"",id,stage,digest,nonce,user,expiryMinutes,maxAttempts);
        return Map.of("challengeId",challenge.get("id"),"stage",stage,"code",code,"expiresAt",challenge.get("expiresAt"),"displayOnce",true);
    }

    @PostMapping("/shipments/{id}/otp/verify") @PreAuthorize("hasRole('TRANSPORTER')")
    Map<String,Object> verify(@PathVariable long id,@Valid @RequestBody OtpVerification body,Authentication auth) {
        String stage=normalizeStage(body.stage());long user=userId(auth);Map<String,Object> s=shipmentRow(id);
        if(((Number)s.get("transporterUserId")).longValue()!=user) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        OtpOutcome result=transaction.execute(status->verifyInTransaction(id,stage,body.code(),user));
        if(result==null) throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"OTP verification could not be completed");
        if(result.error()!=null) throw new ResponseStatusException(result.httpStatus(),result.error());
        return Map.of("shipmentId",id,"stage",stage,"verified",true,"shipmentStatus",result.shipmentStatus(),"orderStatus",result.orderStatus());
    }

    @PostMapping("/transport-assignments/{id}/accept") @PreAuthorize("hasRole('TRANSPORTER')")
    Map<String,Object> acceptAssignment(@PathVariable long id,@Valid @RequestBody OtpVerification body,Authentication auth) {
        Long shipmentId=jdbc.queryForObject("select id from shipments where transport_assignment_id=?",Long.class,id);
        return verify(shipmentId,new OtpVerification("TRANSPORTER_ASSIGNMENT",body.code()),auth);
    }

    @PostMapping("/shipments/{id}/transit") @PreAuthorize("hasRole('TRANSPORTER')") @org.springframework.transaction.annotation.Transactional
    Map<String,Object> startTransit(@PathVariable long id,Authentication auth) {
        jdbc.queryForObject("select o.id from orders o join shipments s on s.order_id=o.id where s.id=? for update of o",Long.class,id);
        jdbc.queryForObject("select id from shipments where id=? for update",Long.class,id);
        Map<String,Object> s=shipmentRow(id);long user=userId(auth);
        if(((Number)s.get("transporterUserId")).longValue()!=user) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!"PICKED_UP".equals(s.get("status"))) throw conflict("Shipment must have verified pickup before transit");
        int changed=jdbc.update("update shipments set status='IN_TRANSIT',updated_at=now(),version=version+1 where id=? and status='PICKED_UP'",id);
        if(changed!=1) throw conflict("Shipment must have verified pickup before transit");
        jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,'PICKED_UP','IN_TRANSIT',?,'Transporter started transit')",id,user);
        jdbc.update("update orders set status='IN_TRANSIT',version=version+1 where id=?",s.get("order_id"));
        return Map.of("id",id,"status","IN_TRANSIT");
    }

    @PostMapping("/shipments/{id}/locations") @PreAuthorize("hasRole('TRANSPORTER')")
    Map<String,Object> submitLocation(@PathVariable long id,@Valid @RequestBody LocationRequest body,Authentication auth) {
        return saveLocation(id,body,auth,"REAL");
    }

    @PostMapping("/shipments/{id}/simulate-location") @PreAuthorize("hasRole('TRANSPORTER')")
    Map<String,Object> simulateLocation(@PathVariable long id,@Valid @RequestBody LocationRequest body,Authentication auth) {
        if(!simulationEnabled) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Simulated locations are disabled");
        return saveLocation(id,body,auth,"SIMULATED");
    }

    @GetMapping("/shipments/{id}/locations") Map<String,Object> locations(@PathVariable long id,Authentication auth) {
        Map<String,Object> s=shipmentRow(id); authorizeParticipant(s,userId(auth));
        List<Map<String,Object>> rows=jdbc.queryForList("select id,source,latitude,longitude,accuracy_m \"accuracyM\",observed_at \"observedAt\",received_at \"receivedAt\" from location_pings where shipment_id=? order by observed_at desc,received_at desc limit 100",id);
        Map<String,Object> current=rows.isEmpty()?null:rows.getFirst();boolean stale=current==null||timestamp(current.get("receivedAt")).isBefore(OffsetDateTime.now().minusMinutes(2));
        return Map.of("shipmentId",id,"trackingActive",Set.of("PICKED_UP","IN_TRANSIT").contains(s.get("status")),"simulationEnabled",simulationEnabled,"stale",stale,"current",current==null?Map.of():current,"history",rows);
    }

    private Map<String,Object> saveLocation(long id,LocationRequest body,Authentication auth,String source) {
        long user=userId(auth);Map<String,Object> s=shipmentRow(id);
        if(((Number)s.get("transporterUserId")).longValue()!=user) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!Set.of("PICKED_UP","IN_TRANSIT").contains(s.get("status"))||s.get("trackingStartedAt")==null||s.get("trackingEndedAt")!=null) throw conflict("Location sharing is allowed only after pickup and before delivery or cancellation");
        OffsetDateTime observed=body.observedAt(); OffsetDateTime start=timestamp(s.get("trackingStartedAt"));
        if(observed.isAfter(OffsetDateTime.now().plusMinutes(5))||observed.isBefore(start)) throw bad("Location timestamp must be within the authorized shipment window");
        jdbc.update("insert into location_pings(shipment_id,source,latitude,longitude,accuracy_m,observed_at,recorded_by_user_id) values (?,?,?,?,?,?,?) on conflict(shipment_id,observed_at,latitude,longitude) do nothing",id,source,body.latitude(),body.longitude(),body.accuracyM(),observed,user);
        return locations(id,auth);
    }

    private OtpOutcome verifyInTransaction(long shipmentId,String stage,String code,long user) {
        Map<String,Object> lockedOrder=jdbc.queryForMap("select o.id,o.status from orders o join shipments s on s.order_id=o.id where s.id=? for update of o",shipmentId);
        jdbc.queryForObject("select id from shipments where id=? for update",Long.class,shipmentId);
        jdbc.queryForObject("select a.id from transport_assignments a join shipments s on s.transport_assignment_id=a.id where s.id=? for update of a",Long.class,shipmentId);
        Map<String,Object> s=shipmentRow(shipmentId);
        if(((Number)s.get("transporterUserId")).longValue()!=user) return OtpOutcome.error(HttpStatus.NOT_FOUND,"RESOURCE_NOT_FOUND");
        if("CANCELLED".equals(lockedOrder.get("status"))) return OtpOutcome.error(HttpStatus.CONFLICT,"Order has been cancelled");
        String expectedState=switch(stage){case "TRANSPORTER_ASSIGNMENT"->"PENDING";case "PICKUP"->"ASSIGNED";case "DELIVERY"->"IN_TRANSIT";default->"";};
        if(!expectedState.equals(s.get("status"))) return OtpOutcome.error(HttpStatus.CONFLICT,"OTP stage is not valid for the current shipment state");
        List<Map<String,Object>> rows=jdbc.queryForList("select id,otp_hmac,hmac_nonce,expires_at,max_attempts,attempts,status from otp_challenges where shipment_id=? and stage=? and status='ACTIVE' for update",shipmentId,stage);
        if(rows.isEmpty()) return OtpOutcome.error(HttpStatus.UNPROCESSABLE_ENTITY,"OTP_INVALID");
        Map<String,Object> challenge=rows.getFirst(); OffsetDateTime expires=timestamp(challenge.get("expires_at"));long challengeId=((Number)challenge.get("id")).longValue();
        if(!expires.isAfter(OffsetDateTime.now())) { jdbc.update("update otp_challenges set status='EXPIRED',version=version+1 where id=?",challengeId); return OtpOutcome.error(HttpStatus.UNPROCESSABLE_ENTITY,"OTP_EXPIRED"); }
        String actual=hmac(shipmentId,stage,code,(String)challenge.get("hmac_nonce"));
        if(!MessageDigest.isEqual(actual.getBytes(StandardCharsets.US_ASCII),((String)challenge.get("otp_hmac")).trim().getBytes(StandardCharsets.US_ASCII))) {
            int attempts=((Number)challenge.get("attempts")).intValue()+1,max=((Number)challenge.get("max_attempts")).intValue();String next=attempts>=max?"LOCKED_OUT":"ACTIVE";
            jdbc.update("update otp_challenges set attempts=?,status=?,version=version+1 where id=?",attempts,next,challengeId);
            return OtpOutcome.error(HttpStatus.UNPROCESSABLE_ENTITY,next.equals("LOCKED_OUT")?"OTP_ATTEMPTS_EXCEEDED":"OTP_INVALID");
        }
        if("TRANSPORTER_ASSIGNMENT".equals(stage)&&"BUYER".equals(s.get("payer_party"))&&s.get("buyer_freight_approved_at")==null) return OtpOutcome.error(HttpStatus.CONFLICT,"Buyer freight approval is required before assignment confirmation");
        jdbc.update("update otp_challenges set attempts=attempts+1,status='CONSUMED',consumed_at=now(),consumed_by_user_id=?,version=version+1 where id=?",user,challengeId);
        Map<String,String> states=switch(stage){
            case "TRANSPORTER_ASSIGNMENT" -> {jdbc.update("update transport_assignments set status='ACCEPTED',accepted_at=now(),updated_at=now(),version=version+1 where id=? and status='PROPOSED'",s.get("assignmentId"));jdbc.update("update shipments set status='ASSIGNED',updated_at=now(),version=version+1 where id=?",shipmentId);jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,'PENDING','ASSIGNED',?,'Transport assignment OTP verified')",shipmentId,user);jdbc.update("update orders set status='TRANSPORT_ASSIGNED',version=version+1 where id=?",s.get("order_id"));jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'TRANSPORT_ASSIGNED',?,'Transport assignment OTP verified')",s.get("order_id"),lockedOrder.get("status"),user);yield Map.of("shipment","ASSIGNED","order","TRANSPORT_ASSIGNED");}
            case "PICKUP" -> {jdbc.update("update shipments set status='PICKED_UP',picked_up_at=now(),tracking_started_at=now(),updated_at=now(),version=version+1 where id=?",shipmentId);jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,'ASSIGNED','PICKED_UP',?,'Pickup OTP verified')",shipmentId,user);jdbc.update("update orders set status='IN_TRANSIT',version=version+1 where id=?",s.get("order_id"));jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'IN_TRANSIT',?,'Pickup OTP verified')",s.get("order_id"),lockedOrder.get("status"),user);yield Map.of("shipment","PICKED_UP","order","IN_TRANSIT");}
            case "DELIVERY" -> {jdbc.update("update shipments set status='DELIVERED',delivered_at=now(),tracking_ended_at=now(),updated_at=now(),version=version+1 where id=?",shipmentId);jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,'IN_TRANSIT','DELIVERED',?,'Delivery OTP verified')",shipmentId,user);jdbc.update("update transport_assignments set status='COMPLETED',updated_at=now(),version=version+1 where id=?",s.get("assignmentId"));jdbc.update("update orders set status='DELIVERED',version=version+1 where id=?",s.get("order_id"));jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,'IN_TRANSIT','DELIVERED',?,'Delivery OTP verified')",s.get("order_id"),user);yield Map.of("shipment","DELIVERED","order","DELIVERED");}
            default -> throw new IllegalStateException("Unsupported OTP stage");
        };
        return OtpOutcome.success(states.get("shipment"),states.get("order"));
    }

    private record OtpOutcome(String shipmentStatus,String orderStatus,HttpStatus httpStatus,String error) {
        static OtpOutcome success(String s,String o){return new OtpOutcome(s,o,null,null);} static OtpOutcome error(HttpStatus h,String e){return new OtpOutcome(null,null,h,e);}
    }
    private Map<String,Object> shipmentRow(long id) { return jdbc.queryForMap("select s.id,s.order_id \"orderId\",o.order_number \"orderNumber\",s.status,s.pickup_latitude \"pickupLatitude\",s.pickup_longitude \"pickupLongitude\",s.destination_latitude \"destinationLatitude\",s.destination_longitude \"destinationLongitude\",s.tracking_started_at \"trackingStartedAt\",s.tracking_ended_at \"trackingEndedAt\",s.picked_up_at \"pickedUpAt\",s.delivered_at \"deliveredAt\",a.id \"assignmentId\",a.transporter_user_id \"transporterUserId\",a.payer_party,a.payer_party \"payerParty\",a.agreed_charge \"agreedCharge\",a.buyer_freight_approved_at,a.buyer_freight_approved_at \"buyerFreightApprovedAt\",a.order_id,a.pickup_address \"pickupAddress\",a.delivery_address \"deliveryAddress\",a.expected_pickup_at \"expectedPickupAt\",a.expected_delivery_at \"expectedDeliveryAt\",v.vehicle_type \"vehicleType\",v.registration_number \"registrationNumber\",o.seller_id,o.seller_id \"sellerId\",o.buyer_id,o.buyer_id \"buyerId\" from shipments s join transport_assignments a on a.id=s.transport_assignment_id join vehicles v on v.id=a.vehicle_id join orders o on o.id=s.order_id where s.id=?",id); }
    private void authorizeParticipant(Map<String,Object> s,long user) { if(user!=((Number)s.get("seller_id")).longValue()&&user!=((Number)s.get("buyer_id")).longValue()&&user!=((Number)s.get("transporterUserId")).longValue()) throw new ResponseStatusException(HttpStatus.NOT_FOUND); }
    private void assertIssueAllowed(Map<String,Object> s,long user,String stage) {
        boolean seller=user==((Number)s.get("seller_id")).longValue(),buyer=user==((Number)s.get("buyer_id")).longValue();String state=(String)s.get("status");
        boolean ok=switch(stage){case "TRANSPORTER_ASSIGNMENT"->seller&&state.equals("PENDING");case "PICKUP"->seller&&state.equals("ASSIGNED");case "DELIVERY"->buyer&&state.equals("IN_TRANSIT");default->false;};
        if(!ok) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Only the authorized party may issue this OTP at the current shipment stage");
    }
    private long userId(Authentication auth) { return jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName()); }
    private OffsetDateTime timestamp(Object value) { if(value instanceof OffsetDateTime time)return time;if(value instanceof java.sql.Timestamp time)return time.toInstant().atOffset(java.time.ZoneOffset.UTC);throw new IllegalStateException("Database timestamp could not be read"); }
    private String normalizeStage(String stage) { String s=stage.toUpperCase(Locale.ROOT);if(!Set.of("TRANSPORTER_ASSIGNMENT","PICKUP","DELIVERY").contains(s))throw bad("Unsupported OTP stage");return s; }
    private String randomDigits(int length) { StringBuilder b=new StringBuilder(length);for(int i=0;i<length;i++)b.append(random.nextInt(10));return b.toString(); }
    private String randomToken(int bytes) { byte[] value=new byte[bytes];random.nextBytes(value);return Base64.getUrlEncoder().withoutPadding().encodeToString(value); }
    private String hmac(long shipment,String stage,String code,String nonce) { try {Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(hmacKey,"HmacSHA256"));return HexFormat.of().formatHex(mac.doFinal((shipment+"|"+stage+"|"+code+"|"+nonce).getBytes(StandardCharsets.UTF_8)));}catch(Exception ex){throw new IllegalStateException("OTP verification service unavailable");} }
    private byte[] randomKey() { byte[] key=new byte[32];new SecureRandom().nextBytes(key);return key; }
    private ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT,reason); }
    private ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST,reason); }
}
