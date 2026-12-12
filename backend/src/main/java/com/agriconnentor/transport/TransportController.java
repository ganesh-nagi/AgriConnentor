package com.agriconnentor.transport;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class TransportController {
    private final JdbcTemplate jdbc;
    public TransportController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Area(@NotBlank @Size(max=80) String state, @NotBlank @Size(max=80) String district) {}
    public record TransporterProfile(@Size(max=120) String companyName, @Size(max=2000) String handlingCapabilities,
        @Pattern(regexp="AVAILABLE|BUSY|UNAVAILABLE") String availabilityStatus, @NotNull List<@Valid Area> operatingAreas) {}
    public record VehicleRequest(@NotBlank String vehicleType, @NotBlank @Size(max=20) String registrationNumber,
        @NotNull @DecimalMin(value="0.001") BigDecimal capacityQuantity, @NotBlank String capacityUnit,
        @Pattern(regexp="AVAILABLE|UNAVAILABLE") String availabilityStatus, @Size(max=300) String details) {}
    public record AssignmentRequest(@NotNull Long transporterUserId, @NotNull Long vehicleId,
        @NotNull @DecimalMin(value="0.001") BigDecimal cargoQuantity, @NotBlank String unit,
        @NotBlank @Size(max=300) String pickupAddress, @NotBlank @Size(max=300) String deliveryAddress,
        @DecimalMin("-90") @DecimalMax("90") BigDecimal pickupLatitude,
        @DecimalMin("-180") @DecimalMax("180") BigDecimal pickupLongitude,
        @DecimalMin("-90") @DecimalMax("90") BigDecimal deliveryLatitude,
        @DecimalMin("-180") @DecimalMax("180") BigDecimal deliveryLongitude,
        @NotNull OffsetDateTime expectedPickupAt, @NotNull OffsetDateTime expectedDeliveryAt,
        @NotNull @DecimalMin("0") @Digits(integer=12,fraction=2) BigDecimal agreedCharge,
        @NotBlank String payerParty) {}
    public record FreightApproval(@NotNull @DecimalMin("0") BigDecimal approvedAmount) {}
    public record DelayReport(@NotNull OffsetDateTime extendedUntil, @NotBlank @Size(max=300) String reason) {}

    @GetMapping("/transporter/profile") @PreAuthorize("hasRole('TRANSPORTER')")
    Map<String,Object> profile(Authentication auth) {
        long id=userId(auth);
        Map<String,Object> result=jdbc.queryForMap("select p.company_name \"companyName\",p.handling_capabilities \"handlingCapabilities\",p.availability_status \"availabilityStatus\",u.phone \"contactPhone\" from transporter_profiles p join users u on u.id=p.user_id where p.user_id=?",id);
        result.put("operatingAreas",jdbc.queryForList("select state,district from transporter_operating_areas where transporter_user_id=? order by state,district",id));
        return result;
    }

    @PutMapping("/transporter/profile") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    Map<String,Object> updateProfile(@Valid @RequestBody TransporterProfile body,Authentication auth) {
        long id=userId(auth);
        String status=body.availabilityStatus()==null?"AVAILABLE":body.availabilityStatus();
        jdbc.update("update transporter_profiles set company_name=?,handling_capabilities=?,availability_status=?,updated_at=now(),version=version+1 where user_id=?",blank(body.companyName()),blank(body.handlingCapabilities()),status,id);
        jdbc.update("delete from transporter_operating_areas where transporter_user_id=?",id);
        for(Area area:body.operatingAreas()) jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,?,?) on conflict do nothing",id,area.state().trim(),area.district().trim());
        return profile(auth);
    }

    @GetMapping("/transporter/vehicles") @PreAuthorize("hasRole('TRANSPORTER')")
    List<Map<String,Object>> vehicles(Authentication auth) { return jdbc.queryForList("select id,vehicle_type \"vehicleType\",registration_number \"registrationNumber\",capacity_quantity \"capacityQuantity\",capacity_unit \"capacityUnit\",capacity_kg \"capacityKg\",availability_status \"availabilityStatus\",details,active from vehicles where transporter_user_id=? order by id",userId(auth)); }

    @GetMapping("/transporter/assignments") @PreAuthorize("hasRole('TRANSPORTER')")
    List<Map<String,Object>> incomingAssignments(Authentication auth) {
        long transporter=userId(auth);
        return jdbc.queryForList("select a.id,a.order_id \"orderId\",o.order_number \"orderNumber\",o.quantity,o.unit,o.delivery_address \"deliveryAddress\",a.vehicle_id \"vehicleId\",a.cargo_quantity \"cargoQuantity\",a.agreed_charge \"agreedCharge\",a.payer_party \"payerParty\",a.buyer_freight_approved_at \"buyerFreightApprovedAt\",a.status,s.id \"shipmentId\",s.status \"shipmentStatus\" from transport_assignments a join orders o on o.id=a.order_id join shipments s on s.transport_assignment_id=a.id where a.transporter_user_id=? order by a.created_at desc",transporter);
    }

    @PostMapping("/transporter/vehicles") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    Map<String,Object> addVehicle(@Valid @RequestBody VehicleRequest body,Authentication auth) {
        long id=userId(auth); String registration=body.registrationNumber().replace(" ","").toUpperCase(Locale.ROOT);
        if(!registration.matches("^[A-Z]{2}-?[0-9]{1,2}-?[A-Z]{1,3}-?[0-9]{4}$")) throw bad("Invalid vehicle registration number");
        String type=body.vehicleType().toUpperCase(Locale.ROOT),unit=body.capacityUnit().toUpperCase(Locale.ROOT);
        if(!Set.of("PICKUP","VAN","MINI_TRUCK","TRUCK","TRACTOR_TRAILER","OTHER").contains(type)) throw bad("Unsupported vehicle type");
        if(!Set.of("KG","QUINTAL","TONNE").contains(unit)) throw bad("Capacity unit must be KG, QUINTAL or TONNE");
        String availability=body.availabilityStatus()==null?"AVAILABLE":body.availabilityStatus();
        return jdbc.queryForMap("insert into vehicles(transporter_user_id,vehicle_type,registration_number,capacity_quantity,capacity_unit,availability_status,details) values (?,?,?,?,?,?,?) returning id,vehicle_type \"vehicleType\",registration_number \"registrationNumber\",capacity_quantity \"capacityQuantity\",capacity_unit \"capacityUnit\",capacity_kg \"capacityKg\",availability_status \"availabilityStatus\",details,active",id,type,registration,body.capacityQuantity(),unit,availability,blank(body.details()));
    }

    @PutMapping("/transporter/vehicles/{id}") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    Map<String,Object> updateVehicle(@PathVariable long id,@Valid @RequestBody VehicleRequest body,Authentication auth) {
        long owner=userId(auth); String registration=body.registrationNumber().replace(" ","").toUpperCase(Locale.ROOT);
        String type=body.vehicleType().toUpperCase(Locale.ROOT),unit=body.capacityUnit().toUpperCase(Locale.ROOT);
        if(!Set.of("PICKUP","VAN","MINI_TRUCK","TRUCK","TRACTOR_TRAILER","OTHER").contains(type)||!Set.of("KG","QUINTAL","TONNE").contains(unit)) throw bad("Unsupported vehicle type or capacity unit");
        jdbc.update("update vehicles set vehicle_type=?,registration_number=?,capacity_quantity=?,capacity_unit=?,availability_status=?,details=?,active=true,updated_at=now(),version=version+1 where id=? and transporter_user_id=?",type,registration,body.capacityQuantity(),unit,body.availabilityStatus()==null?"AVAILABLE":body.availabilityStatus(),blank(body.details()),id,owner);
        return jdbc.queryForMap("select id,vehicle_type \"vehicleType\",registration_number \"registrationNumber\",capacity_quantity \"capacityQuantity\",capacity_unit \"capacityUnit\",capacity_kg \"capacityKg\",availability_status \"availabilityStatus\",details,active from vehicles where id=? and transporter_user_id=?",id,owner);
    }

    @DeleteMapping("/transporter/vehicles/{id}") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    void deactivateVehicle(@PathVariable long id,Authentication auth) {
        int changed=jdbc.update("update vehicles set active=false,updated_at=now(),version=version+1 where id=? and transporter_user_id=? and not exists(select 1 from transport_assignments a where a.vehicle_id=vehicles.id and a.status in ('PROPOSED','ACCEPTED'))",id,userId(auth));
        if(changed==0) throw new ResponseStatusException(HttpStatus.CONFLICT,"Vehicle is assigned or not owned by this transporter");
    }

    @GetMapping("/transporters/search") @PreAuthorize("hasRole('SELLER')")
    public List<Map<String,Object>> search(@RequestParam long orderId,Authentication auth) {
        long seller=userId(auth); Map<String,Object> order=order(orderId);
        if(((Number)order.get("seller_id")).longValue()!=seller) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!Set.of("CONFIRMED","TRANSPORT_PENDING").contains(order.get("status"))) throw conflict("Order is not ready for transport");
        BigDecimal cargoKg=toKg((BigDecimal)order.get("quantity"),(String)order.get("unit"));
        String destinationState=blank((String)order.get("destination_state"));
        String destinationDistrict=blank((String)order.get("destination_district"));
        boolean hasDestination=destinationState!=null&&destinationDistrict!=null;
        return jdbc.query("select p.user_id \"transporterUserId\",coalesce(p.company_name,u.full_name) \"transporterName\",u.phone \"contactPhone\",a.state,a.district,v.id \"vehicleId\",v.vehicle_type \"vehicleType\",v.registration_number \"registrationNumber\",v.capacity_quantity \"capacityQuantity\",v.capacity_unit \"capacityUnit\",v.capacity_kg \"capacityKg\",v.details,(? and exists(select 1 from transporter_operating_areas d where d.transporter_user_id=p.user_id and lower(d.state)=lower(cast(? as varchar)) and lower(d.district)=lower(cast(? as varchar)))) \"servesDestination\" from transporter_profiles p join users u on u.id=p.user_id join transporter_operating_areas a on a.transporter_user_id=p.user_id join vehicles v on v.transporter_user_id=p.user_id where p.availability_status='AVAILABLE' and v.availability_status='AVAILABLE' and v.active and lower(a.state)=lower(?) and lower(a.district)=lower(?) and v.capacity_kg>=? and not exists(select 1 from transport_assignments x where x.vehicle_id=v.id and x.status in ('PROPOSED','ACCEPTED') and ((x.status='ACCEPTED' and coalesce(x.delay_extended_until,x.expected_delivery_at)<now()) or (x.status='PROPOSED' and x.expected_pickup_at<now()) or (x.expected_pickup_at<now()+interval '2 hours' and coalesce(x.delay_extended_until,x.expected_delivery_at)>now()))) order by \"servesDestination\" desc,v.capacity_kg asc,p.user_id asc,v.id asc",(rs,n)->{Map<String,Object> m=new LinkedHashMap<>();m.put("transporterUserId",rs.getLong(1));m.put("transporterName",rs.getString(2));m.put("contactPhone",rs.getString(3));m.put("state",rs.getString(4));m.put("district",rs.getString(5));m.put("vehicleId",rs.getLong(6));m.put("vehicleType",rs.getString(7));m.put("registrationNumber",rs.getString(8));m.put("capacityQuantity",rs.getBigDecimal(9));m.put("capacityUnit",rs.getString(10));m.put("capacityKg",rs.getBigDecimal(11));m.put("details",rs.getString(12));m.put("servesDestination",rs.getBoolean(13));return m;},hasDestination,destinationState,destinationDistrict,order.get("pickup_state"),order.get("pickup_district"),cargoKg);
    }

    @PostMapping("/orders/{orderId}/transport-assignment") @PreAuthorize("hasRole('SELLER')") @Transactional
    Map<String,Object> propose(@PathVariable long orderId,@Valid @RequestBody AssignmentRequest body,Authentication auth) {
        long seller=userId(auth); jdbc.queryForObject("select id from orders where id=? for update",Long.class,orderId); Map<String,Object> order=order(orderId);
        if(((Number)order.get("seller_id")).longValue()!=seller) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!Set.of("CONFIRMED","TRANSPORT_PENDING").contains(order.get("status"))) throw conflict("Order is not ready for transport");
        if(body.expectedPickupAt().isBefore(OffsetDateTime.now().plusMinutes(1))||!body.expectedDeliveryAt().isAfter(body.expectedPickupAt())) throw bad("Expected pickup must be in the future and delivery must follow pickup");
        if((body.pickupLatitude()==null)!=(body.pickupLongitude()==null)||(body.deliveryLatitude()==null)!=(body.deliveryLongitude()==null)) throw bad("Each location must include both latitude and longitude");
        String unit=body.unit().toUpperCase(Locale.ROOT),payer=body.payerParty().toUpperCase(Locale.ROOT);
        if(!Set.of("KG","QUINTAL","TONNE").contains(unit)||!Set.of("SELLER","BUYER").contains(payer)) throw bad("Unsupported cargo unit or freight payer");
        if(body.agreedCharge().scale()>2) throw bad("Freight charge must use at most two decimal places");
        List<Map<String,Object>> vehicleRows=jdbc.queryForList("select v.id,v.capacity_kg,v.availability_status,v.active,p.availability_status transporter_status from vehicles v join transporter_profiles p on p.user_id=v.transporter_user_id join user_roles r on r.user_id=p.user_id and r.role='TRANSPORTER' where v.id=? and v.transporter_user_id=? for update of v,p",body.vehicleId(),body.transporterUserId());
        if(vehicleRows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Vehicle does not belong to the selected transporter");
        Map<String,Object> vehicle=vehicleRows.getFirst();
        if(!Boolean.TRUE.equals(vehicle.get("active"))||!"AVAILABLE".equals(vehicle.get("availability_status"))||!"AVAILABLE".equals(vehicle.get("transporter_status"))) throw conflict("Transporter or vehicle is unavailable");
        BigDecimal cargoKg=toKg(body.cargoQuantity(),unit),orderKg=toKg((BigDecimal)order.get("quantity"),(String)order.get("unit"));
        if(cargoKg.compareTo(orderKg)!=0) throw bad("Cargo quantity must equal the confirmed order quantity");
        if(((BigDecimal)vehicle.get("capacity_kg")).compareTo(cargoKg)<0) throw conflict("Vehicle capacity is insufficient");
        if(!areaMatches(body.transporterUserId(),(String)order.get("pickup_state"),(String)order.get("pickup_district"))) throw conflict("Transporter does not serve the pickup area");
        Integer conflict=jdbc.queryForObject("select count(*) from transport_assignments where vehicle_id=? and status in ('PROPOSED','ACCEPTED') and ((status='ACCEPTED' and coalesce(delay_extended_until,expected_delivery_at)<now()) or (status='PROPOSED' and expected_pickup_at<now()) or (expected_pickup_at<? and coalesce(delay_extended_until,expected_delivery_at)>?))",Integer.class,body.vehicleId(),body.expectedDeliveryAt(),body.expectedPickupAt());
        if(conflict!=null&&conflict>0) throw conflict("Vehicle has a conflicting active or overdue assignment");
        try {
            Map<String,Object> assignment=jdbc.queryForMap("insert into transport_assignments(order_id,transporter_user_id,vehicle_id,cargo_quantity,unit,pickup_address,delivery_address,pickup_latitude,pickup_longitude,delivery_latitude,delivery_longitude,expected_pickup_at,expected_delivery_at,agreed_charge,payer_party,status,buyer_freight_approved_at) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?) returning id,status,order_id \"orderId\",transporter_user_id \"transporterUserId\",vehicle_id \"vehicleId\",cargo_quantity \"cargoQuantity\",unit,pickup_address \"pickupAddress\",delivery_address \"deliveryAddress\",expected_pickup_at \"expectedPickupAt\",expected_delivery_at \"expectedDeliveryAt\",agreed_charge \"agreedCharge\",payer_party \"payerParty\",buyer_freight_approved_at \"buyerFreightApprovedAt\",created_at \"createdAt\"",orderId,body.transporterUserId(),body.vehicleId(),body.cargoQuantity(),unit,body.pickupAddress().trim(),body.deliveryAddress().trim(),body.pickupLatitude(),body.pickupLongitude(),body.deliveryLatitude(),body.deliveryLongitude(),body.expectedPickupAt(),body.expectedDeliveryAt(),body.agreedCharge(),payer,null);
            Long shipmentId=jdbc.queryForObject("insert into shipments(transport_assignment_id,order_id,status,pickup_latitude,pickup_longitude,destination_latitude,destination_longitude) values (?,?, 'PENDING',?,?,?,?) returning id",Long.class,assignment.get("id"),orderId,body.pickupLatitude(),body.pickupLongitude(),body.deliveryLatitude(),body.deliveryLongitude());
            jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,null,'PENDING',?,'Transport proposal created')",shipmentId,seller);
            assignment.put("shipmentId",shipmentId);
            jdbc.update("update orders set status='TRANSPORT_PENDING',transport_charge=?,version=version+1 where id=?",body.agreedCharge(),orderId);
            jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'TRANSPORT_PENDING',?,'Transport assignment proposed')",orderId,order.get("status"),seller);
            return assignment;
        } catch (org.springframework.dao.DuplicateKeyException ex) { throw conflict("An active transport assignment already exists"); }
    }

    @GetMapping("/orders/{orderId}/transport-assignments")
    List<Map<String,Object>> assignments(@PathVariable long orderId,Authentication auth) {
        Map<String,Object> order=order(orderId); long user=userId(auth);
        boolean party=participant(order,user);
        if(!party&&!hasRole(user,"TRANSPORTER")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!party&&jdbc.queryForObject("select count(*) from transport_assignments where order_id=? and transporter_user_id=?",Integer.class,orderId,user)==0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return jdbc.queryForList("select a.id,a.order_id \"orderId\",a.transporter_user_id \"transporterUserId\",a.vehicle_id \"vehicleId\",a.cargo_quantity \"cargoQuantity\",a.unit,a.pickup_address \"pickupAddress\",a.delivery_address \"deliveryAddress\",a.expected_pickup_at \"expectedPickupAt\",a.expected_delivery_at \"expectedDeliveryAt\",a.agreed_charge \"agreedCharge\",a.payer_party \"payerParty\",a.buyer_freight_approved_at \"buyerFreightApprovedAt\",a.status,s.id \"shipmentId\",s.status \"shipmentStatus\",a.created_at \"createdAt\" from transport_assignments a join shipments s on s.transport_assignment_id=a.id where a.order_id=? and (? or a.transporter_user_id=?) order by a.created_at",orderId,party,user);
    }

    @GetMapping("/transport-assignments/{id}") Map<String,Object> assignment(@PathVariable long id,Authentication auth) {
        Map<String,Object> a=jdbc.queryForMap("select a.*,s.id shipment_id,s.status shipment_status from transport_assignments a join shipments s on s.transport_assignment_id=a.id where a.id=?",id);
        Map<String,Object> order=order(((Number)a.get("order_id")).longValue()); long user=userId(auth);
        if(!participant(order,user)&&user!=((Number)a.get("transporter_user_id")).longValue()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return a;
    }

    @PostMapping("/transport-assignments/{id}/buyer-freight-approval") @PreAuthorize("hasRole('BUYER')") @Transactional
    Map<String,Object> approveFreight(@PathVariable long id,@Valid @RequestBody FreightApproval body,Authentication auth) {
        long buyer=userId(auth);
        Map<String,Object> a=jdbc.queryForMap("select id,order_id,payer_party,agreed_charge,status from transport_assignments where id=? for update",id);
        Map<String,Object> order=order(((Number)a.get("order_id")).longValue());
        if(((Number)order.get("buyer_id")).longValue()!=buyer) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!"PROPOSED".equals(a.get("status"))) throw conflict("Only a proposed assignment can approve freight");
        if(!"BUYER".equals(a.get("payer_party"))||body.approvedAmount().compareTo((BigDecimal)a.get("agreed_charge"))!=0) throw bad("Freight approval must match the proposed buyer-paid charge");
        jdbc.update("update transport_assignments set buyer_freight_approved_at=coalesce(buyer_freight_approved_at,now()),updated_at=now(),version=version+1 where id=? and status='PROPOSED'",id);
        return assignment(id,auth);
    }

    @PostMapping("/transport-assignments/{id}/reject") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    Map<String,Object> reject(@PathVariable long id,Authentication auth) {
        long transporter=userId(auth);
        Map<String,Object> order=jdbc.queryForMap("select o.id,o.status from orders o join transport_assignments a on a.order_id=o.id where a.id=? for update of o",id);
        Map<String,Object> a=jdbc.queryForMap("select a.order_id,a.transporter_user_id,a.status,a.id from transport_assignments a where a.id=? for update",id);
        if(((Number)a.get("transporter_user_id")).longValue()!=transporter) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if("CANCELLED".equals(order.get("status"))) throw conflict("Order has been cancelled");
        if(!"PROPOSED".equals(a.get("status"))) throw conflict("Only a proposed assignment can be rejected");
        Long shipmentId=jdbc.queryForObject("select id from shipments where transport_assignment_id=?",Long.class,id);
        jdbc.update("update transport_assignments set status='REJECTED',updated_at=now(),version=version+1 where id=?",id);
        jdbc.update("update shipments set status='CANCELLED',cancelled_at=now(),tracking_ended_at=now(),updated_at=now(),version=version+1 where transport_assignment_id=? and status='PENDING'",id);
        jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?, 'PENDING','CANCELLED',?,'Transporter rejected assignment')",shipmentId,transporter);
        invalidateOtps(id);
        jdbc.update("update orders set status='TRANSPORT_PENDING',transport_charge=null,version=version+1 where id=?",a.get("order_id"));
        jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'TRANSPORT_PENDING',?,'Transporter rejected assignment')",a.get("order_id"),order.get("status"),transporter);
        return Map.of("id",id,"status","REJECTED");
    }

    @PostMapping("/transport-assignments/{id}/cancel") @PreAuthorize("hasRole('SELLER')") @Transactional
    Map<String,Object> cancel(@PathVariable long id,Authentication auth) {
        long seller=userId(auth);
        Map<String,Object> order=jdbc.queryForMap("select o.id,o.status,o.seller_id from orders o join transport_assignments a on a.order_id=o.id where a.id=? for update of o",id);
        Map<String,Object> a=jdbc.queryForMap("select order_id,status from transport_assignments where id=? for update",id);
        if(((Number)order.get("seller_id")).longValue()!=seller) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if("CANCELLED".equals(order.get("status"))) throw conflict("Order has been cancelled");
        if(!"PROPOSED".equals(a.get("status"))) throw conflict("Only a proposed assignment can be cancelled before pickup");
        Long shipmentId=jdbc.queryForObject("select id from shipments where transport_assignment_id=?",Long.class,id);
        jdbc.update("update transport_assignments set status='CANCELLED',updated_at=now(),version=version+1 where id=?",id);
        jdbc.update("update shipments set status='CANCELLED',cancelled_at=now(),tracking_ended_at=now(),updated_at=now(),version=version+1 where transport_assignment_id=? and status='PENDING'",id); invalidateOtps(id);
        jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?, 'PENDING','CANCELLED',?,'Seller cancelled assignment')",shipmentId,seller);
        jdbc.update("update orders set status='TRANSPORT_PENDING',transport_charge=null,version=version+1 where id=?",a.get("order_id"));
        jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'TRANSPORT_PENDING',?,'Seller cancelled assignment')",a.get("order_id"),order.get("status"),seller);
        return Map.of("id",id,"status","CANCELLED");
    }

    @PostMapping("/transport-assignments/{id}/delay") @PreAuthorize("hasRole('TRANSPORTER')") @Transactional
    Map<String,Object> delay(@PathVariable long id,@Valid @RequestBody DelayReport body,Authentication auth) {
        long transporter=userId(auth);Map<String,Object> a=jdbc.queryForMap("select transporter_user_id,vehicle_id,status,expected_delivery_at from transport_assignments where id=? for update",id);
        if(((Number)a.get("transporter_user_id")).longValue()!=transporter) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!"ACCEPTED".equals(a.get("status"))||!body.extendedUntil().isAfter(timestamp(a.get("expected_delivery_at")))) throw conflict("An accepted delivery requires an extension beyond its expected delivery time");
        jdbc.queryForObject("select id from vehicles where id=? for update",Long.class,a.get("vehicle_id"));
        jdbc.update("update transport_assignments set delay_extended_until=?,delay_reason=?,updated_at=now(),version=version+1 where id=?",body.extendedUntil(),body.reason().trim(),id);
        return Map.of("id",id,"delayExtendedUntil",body.extendedUntil(),"status","ACCEPTED");
    }

    private Map<String,Object> order(long orderId) { return jdbc.queryForMap("select o.id,o.order_number,o.listing_id,o.seller_id,o.buyer_id,o.quantity,o.unit,o.delivery_address,o.destination_state,o.destination_district,o.status,l.pickup_state,l.pickup_district,l.pickup_address,l.pickup_latitude,l.pickup_longitude from orders o join produce_listings l on l.id=o.listing_id where o.id=?",orderId); }
    private boolean areaMatches(long transporter,String state,String district) { return jdbc.queryForObject("select count(*) from transporter_operating_areas where transporter_user_id=? and lower(state)=lower(?) and lower(district)=lower(?)",Integer.class,transporter,state,district)>0; }
    private boolean participant(Map<String,Object> order,long user) { return ((Number)order.get("seller_id")).longValue()==user||((Number)order.get("buyer_id")).longValue()==user; }
    private boolean hasRole(long user,String role) { return jdbc.queryForObject("select count(*) from user_roles where user_id=? and role=?",Integer.class,user,role)>0; }
    private long userId(Authentication auth) { return jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName()); }
    private OffsetDateTime timestamp(Object value) { if(value instanceof OffsetDateTime time)return time;if(value instanceof java.sql.Timestamp time)return time.toInstant().atOffset(java.time.ZoneOffset.UTC);throw new IllegalStateException("Database timestamp could not be read"); }
    private BigDecimal toKg(BigDecimal quantity,String unit) { return quantity.multiply(switch(unit){case "KG"->BigDecimal.ONE;case "QUINTAL"->BigDecimal.valueOf(100);case "TONNE"->BigDecimal.valueOf(1000);default->throw bad("Unsupported cargo unit");}); }
    private void invalidateOtps(long assignmentId) { jdbc.update("update otp_challenges c set status='EXPIRED',version=c.version+1 from shipments s where c.shipment_id=s.id and s.transport_assignment_id=? and c.status='ACTIVE'",assignmentId); }
    private ResponseStatusException bad(String reason) { return new ResponseStatusException(HttpStatus.BAD_REQUEST,reason); }
    private ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT,reason); }
    private String blank(String value) { return value==null||value.isBlank()?null:value.trim(); }
}
