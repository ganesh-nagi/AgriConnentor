package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties="agriconnentor.tracking.simulation-enabled=true") @AutoConfigureMockMvc @ActiveProfiles("test")
class TransportationIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    String seller,buyer,transporter,outsider;
    int vehicleSerial;
    long sellerId,buyerId,transporterId,outsiderId,orderId,otherOrderId;

    @BeforeEach void setup() {
        String suffix=UUID.randomUUID().toString().replace("-","");vehicleSerial=(int)(Long.parseLong(suffix.substring(0,8),16)%10_000);
        seller="seller."+suffix+"@test.local";buyer="buyer."+suffix+"@test.local";transporter="transporter."+suffix+"@test.local";outsider="outsider."+suffix+"@test.local";
        sellerId=account(seller,"SELLER");buyerId=account(buyer,"BUYER");transporterId=account(transporter,"TRANSPORTER");outsiderId=account(outsider,"TRANSPORTER");
        orderId=confirmedOrder(sellerId,buyerId,"Primary");
        otherOrderId=confirmedOrder(sellerId,buyerId,"Secondary");
        jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,'Andhra Pradesh','Eluru')",transporterId);
        jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,'Andhra Pradesh','Eluru')",outsiderId);
    }

    @AfterEach void cleanup() {
        if(orderId>0){
            jdbc.update("delete from notifications where user_id in (?,?,?,?)",sellerId,buyerId,transporterId,outsiderId);
            jdbc.update("delete from audit_events where actor_user_id in (?,?,?,?)",sellerId,buyerId,transporterId,outsiderId);
            jdbc.update("delete from payment_transactions where obligation_id in (select id from payment_obligations where order_id in (?,?))",orderId,otherOrderId);
            jdbc.update("delete from payment_obligations where order_id in (?,?)",orderId,otherOrderId);
            jdbc.update("delete from idempotency_keys where user_id in (?,?,?,?)",sellerId,buyerId,transporterId,outsiderId);
        }
        if(orderId>0){jdbc.update("delete from location_pings where shipment_id in (select id from shipments where order_id in (?,?))",orderId,otherOrderId);jdbc.update("delete from otp_challenges where shipment_id in (select id from shipments where order_id in (?,?))",orderId,otherOrderId);jdbc.update("delete from shipment_status_history where shipment_id in (select id from shipments where order_id in (?,?))",orderId,otherOrderId);jdbc.update("delete from shipments where order_id in (?,?)",orderId,otherOrderId);jdbc.update("delete from transport_assignments where order_id in (?,?)",orderId,otherOrderId);jdbc.update("delete from order_status_history where order_id in (?,?)",orderId,otherOrderId);jdbc.update("delete from orders where id in (?,?)",orderId,otherOrderId);jdbc.update("delete from agreement_confirmations where agreement_id in (select id from agreements where offer_id in (select id from offers where listing_id in (select id from produce_listings where seller_id=?)))",sellerId);jdbc.update("delete from agreement_revisions where agreement_id in (select id from agreements where offer_id in (select id from offers where listing_id in (select id from produce_listings where seller_id=?)))",sellerId);jdbc.update("delete from agreements where offer_id in (select id from offers where listing_id in (select id from produce_listings where seller_id=?))",sellerId);jdbc.update("delete from offers where listing_id in (select id from produce_listings where seller_id=?)",sellerId);jdbc.update("delete from produce_listings where seller_id=?",sellerId);}
        if(transporterId>0){jdbc.update("delete from transporter_operating_areas where transporter_user_id in (?,?)",transporterId,outsiderId);jdbc.update("delete from vehicles where transporter_user_id in (?,?)",transporterId,outsiderId);jdbc.update("delete from transporter_profiles where user_id in (?,?)",transporterId,outsiderId);}
        for(long id:new long[]{sellerId,buyerId,transporterId,outsiderId}) if(id>0){jdbc.update("delete from user_roles where user_id=?",id);jdbc.update("delete from user_profiles where user_id=?",id);jdbc.update("delete from users where id=?",id);}
    }

    @Test void transporterOwnsVehiclesAndSellerSearchFiltersServiceAreaAndCapacity() throws Exception {
        long suitable=vehicle(transporterId,"AP01AB1111",500,"KG");
        vehicle(transporterId,"AP01AB2222",10,"KG");
        long foreign=vehicle(outsiderId,"AP01AB3333",1000,"KG");
        mvc.perform(get("/api/v1/transporter/vehicles").with(user(transporter).roles("TRANSPORTER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].capacityKg").exists());
        mvc.perform(put("/api/v1/transporter/vehicles/{id}",foreign).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(vehicleJson("AP01AB3333",1000,"KG")))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/transporters/search").param("orderId",Long.toString(orderId)).with(user(seller).roles("SELLER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$[*].vehicleId").value(org.hamcrest.Matchers.hasItem((int)suitable)));
        mvc.perform(post("/api/v1/orders/{id}/transport-assignment",orderId).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content(assignmentJson(transporterId,foreign,"SELLER",20)))
            .andExpect(status().isNotFound());
        long underCapacity=vehicle(transporterId,"AP01AB4444",5,"KG");
        mvc.perform(post("/api/v1/orders/{id}/transport-assignment",orderId).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content(assignmentJson(transporterId,underCapacity,"SELLER",20)))
            .andExpect(status().isConflict());
    }

    @Test void buyerFreightApprovalAndAllOtpAndTrackingStagesAreEnforced() throws Exception {
        long vehicle=vehicle(transporterId,"AP01AB5555",1,"TONNE");
        long assignment=propose(orderId,transporterId,vehicle,"BUYER",150);
        long shipment=jdbc.queryForObject("select id from shipments where transport_assignment_id=?",Long.class,assignment);
        assertEquals("BUYER",jdbc.queryForObject("select payer_party from transport_assignments where id=?",String.class,assignment));
        assertNull(jdbc.queryForObject("select buyer_freight_approved_at from transport_assignments where id=?",java.sql.Timestamp.class,assignment));
        assertEquals(0,new BigDecimal("150").compareTo(jdbc.queryForObject("select transport_charge from orders where id=?",BigDecimal.class,orderId)));
        assertEquals(0,new BigDecimal("600").compareTo(jdbc.queryForObject("select total_amount from orders where id=?",BigDecimal.class,orderId)));
        mvc.perform(get("/api/v1/shipments/{id}",shipment).with(user(outsider).roles("TRANSPORTER")))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/shipments/{id}/locations",shipment).with(user(outsider).roles("TRANSPORTER")))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/shipments/{id}/transit",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf()))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/v1/shipments/{id}/otp/issue",shipment).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content("{\"stage\":\"DELIVERY\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/shipments/{id}/otp/issue",shipment).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content("{\"stage\":\"PICKUP\"}"))
            .andExpect(status().isForbidden());
        MvcResult issued=issue(shipment,seller,"TRANSPORTER_ASSIGNMENT");
        String code=value(issued,"code");
        String wrongCode=code.equals("000000")?"000001":"000000";
        MvcResult wrongAttempt=mvc.perform(post("/api/v1/shipments/{id}/otp/verify",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("TRANSPORTER_ASSIGNMENT",wrongCode)))
            .andReturn();
        assertEquals(422,wrongAttempt.getResponse().getStatus(),"Wrong OTP response: "+wrongAttempt.getResponse().getContentAsString());
        assertEquals(1,jdbc.queryForObject("select attempts from otp_challenges where shipment_id=? and stage='TRANSPORTER_ASSIGNMENT' and status='ACTIVE'",Integer.class,shipment));
        MvcResult beforeFreightApproval=mvc.perform(post("/api/v1/transport-assignments/{id}/accept",assignment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("TRANSPORTER_ASSIGNMENT",code)))
            .andReturn();
        assertEquals(409,beforeFreightApproval.getResponse().getStatus(),"Pre-approval acceptance response: "+beforeFreightApproval.getResponse().getContentAsString());
        mvc.perform(post("/api/v1/transport-assignments/{id}/buyer-freight-approval",assignment).with(user(outsider).roles("BUYER")).with(csrf())
                .contentType("application/json").content("{\"approvedAmount\":100}"))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/transport-assignments/{id}/buyer-freight-approval",assignment).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content("{\"approvedAmount\":100}"))
            .andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/transport-assignments/{id}/buyer-freight-approval",assignment).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content("{\"approvedAmount\":150}"))
            .andExpect(status().isOk());
        mvc.perform(post("/api/v1/transport-assignments/{id}/accept",assignment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("TRANSPORTER_ASSIGNMENT",code)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.shipmentStatus").value("ASSIGNED"));
        mvc.perform(post("/api/v1/transport-assignments/{id}/accept",assignment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("TRANSPORTER_ASSIGNMENT",code)))
            .andExpect(status().isConflict());
        String pickupCode=value(issue(shipment,seller,"PICKUP"),"code");
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.71,81.1,OffsetDateTime.now())))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/v1/shipments/{id}/otp/verify",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("PICKUP",pickupCode)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.shipmentStatus").value("PICKED_UP"));
        OffsetDateTime t1=OffsetDateTime.now().plusSeconds(1);
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.71,81.1,t1)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.current.source").value("REAL"));
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.72,81.11,t1.plusSeconds(2))))
            .andExpect(status().isOk());
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(outsider).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.72,81.11,t1.plusSeconds(2))))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.715,81.105,t1.plusSeconds(1))))
            .andExpect(status().isOk()).andExpect(jsonPath("$.current.latitude").value(16.72));
        assertEquals(3,jdbc.queryForObject("select count(*) from location_pings where shipment_id=? and source='REAL'",Integer.class,shipment));
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.72,81.11,t1.plusSeconds(2))))
            .andExpect(status().isOk());
        assertEquals(3,jdbc.queryForObject("select count(*) from location_pings where shipment_id=? and source='REAL'",Integer.class,shipment));
        mvc.perform(post("/api/v1/shipments/{id}/simulate-location",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.72,81.11,t1.plusSeconds(1))))
            .andExpect(status().isOk());
        assertEquals(1,jdbc.queryForObject("select count(*) from location_pings where shipment_id=? and source='SIMULATED'",Integer.class,shipment));
        mvc.perform(get("/api/v1/shipments/{id}/locations",shipment).with(user(buyer).roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.simulationEnabled").value(true));
        jdbc.update("update location_pings set received_at=now()-interval '5 minutes' where shipment_id=? and source='REAL' and observed_at=?",shipment,t1.plusSeconds(2));
        mvc.perform(get("/api/v1/shipments/{id}/locations",shipment).with(user(buyer).roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.stale").value(true));
        mvc.perform(post("/api/v1/shipments/{id}/transit",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf()))
            .andExpect(status().isOk());
        String deliveryCode=value(issue(shipment,buyer,"DELIVERY"),"code");
        mvc.perform(post("/api/v1/shipments/{id}/otp/verify",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("DELIVERY",deliveryCode)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.shipmentStatus").value("DELIVERED"));
        mvc.perform(post("/api/v1/shipments/{id}/locations",shipment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(locationJson(16.73,81.12,OffsetDateTime.now())))
            .andExpect(status().isConflict());
        assertEquals("DELIVERED",jdbc.queryForObject("select status from shipments where id=?",String.class,shipment));
        assertEquals(5,jdbc.queryForObject("select count(*) from shipment_status_history where shipment_id=?",Integer.class,shipment));
        assertEquals(3,jdbc.queryForObject("select count(*) from location_pings where shipment_id=? and source='REAL'",Integer.class,shipment));
        assertNotNull(deliveryCode);
    }

    @Test void rejectedAssignmentPreservesHistoryAndAllowsReassignment() throws Exception {
        long vehicle=vehicle(transporterId,"AP01AB6666",500,"KG");
        long first=propose(orderId,transporterId,vehicle,"SELLER",20);
        MvcResult rejected=mvc.perform(post("/api/v1/transport-assignments/{id}/reject",first).with(user(transporter).roles("TRANSPORTER")).with(csrf())).andReturn();
        assertEquals(200,rejected.getResponse().getStatus(),resolvedMessage(rejected));
        assertNull(jdbc.queryForObject("select transport_charge from orders where id=?",BigDecimal.class,orderId));
        long second=propose(orderId,transporterId,vehicle,"SELLER",20);
        assertEquals(0,new BigDecimal("20").compareTo(jdbc.queryForObject("select transport_charge from orders where id=?",BigDecimal.class,orderId)));
        assertEquals(2,jdbc.queryForObject("select count(*) from transport_assignments where order_id=?",Integer.class,orderId));
        assertEquals("REJECTED",jdbc.queryForObject("select status from transport_assignments where id=?",String.class,first));
        assertEquals("PROPOSED",jdbc.queryForObject("select status from transport_assignments where id=?",String.class,second));
        assertEquals(1,jdbc.queryForObject("select count(*) from shipments where order_id=? and status='PENDING'",Integer.class,orderId));
    }

    @Test void expiredOtpCannotConfirmAnAssignment() throws Exception {
        long vehicle=vehicle(transporterId,"AP01AB8888",500,"KG");
        long assignment=propose(orderId,transporterId,vehicle,"SELLER",20);
        long shipment=jdbc.queryForObject("select id from shipments where transport_assignment_id=?",Long.class,assignment);
        String code=value(issue(shipment,seller,"TRANSPORTER_ASSIGNMENT"),"code");
        jdbc.update("update otp_challenges set issued_at=now()-interval '2 minutes',expires_at=now()-interval '1 minute' where shipment_id=? and stage='TRANSPORTER_ASSIGNMENT'",shipment);
        mvc.perform(post("/api/v1/transport-assignments/{id}/accept",assignment).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content(otpJson("TRANSPORTER_ASSIGNMENT",code)))
            .andExpect(status().isUnprocessableEntity());
        assertEquals("EXPIRED",jdbc.queryForObject("select status from otp_challenges where shipment_id=? and stage='TRANSPORTER_ASSIGNMENT'",String.class,shipment));
        assertEquals("PROPOSED",jdbc.queryForObject("select status from transport_assignments where id=?",String.class,assignment));
    }

    @Test void activeVehicleScheduleConflictAndOverdueDeliveryBlockAssignments() throws Exception {
        long vehicle=vehicle(transporterId,"AP01AB7777",500,"KG");
        long first=propose(orderId,transporterId,vehicle,"SELLER",20);
        OffsetDateTime from=OffsetDateTime.now().plusHours(2),to=from.plusHours(4);
        jdbc.update("update transport_assignments set status='ACCEPTED' where id=?",first);
        OffsetDateTime extended=to.plusHours(2);
        mvc.perform(post("/api/v1/transport-assignments/{id}/delay",first).with(user(transporter).roles("TRANSPORTER")).with(csrf())
                .contentType("application/json").content("{\"extendedUntil\":\""+extended+"\",\"reason\":\"Road delay\"}"))
            .andExpect(status().isOk());
        long storedWithinPostgresPrecision=Duration.between(extended.toInstant(),jdbc.queryForObject("select delay_extended_until from transport_assignments where id=?",OffsetDateTime.class,first).toInstant()).abs().toNanos();
        assertTrue(storedWithinPostgresPrecision<=1_000,"The persisted delay extension should match within PostgreSQL timestamp precision");
        String overlap=assignmentJson(transporterId,vehicle,"SELLER",20,from,to);
        mvc.perform(post("/api/v1/orders/{id}/transport-assignment",otherOrderId).with(user(seller).roles("SELLER")).with(csrf()).contentType("application/json").content(overlap))
            .andExpect(status().isConflict());
        jdbc.update("update transport_assignments set status='ACCEPTED',expected_pickup_at=now()-interval '2 hours',delay_extended_until=now()-interval '1 minute' where id=?",first);
        mvc.perform(post("/api/v1/orders/{id}/transport-assignment",otherOrderId).with(user(seller).roles("SELLER")).with(csrf()).contentType("application/json").content(assignmentJson(transporterId,vehicle,"SELLER",20,from,to)))
            .andExpect(status().isConflict());
    }

    @Test void concurrentProposalsCannotOverbookTheSameVehicle() throws Exception {
        long vehicle=vehicle(transporterId,"AP01AB9999",500,"KG");
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        ExecutorService pool=Executors.newFixedThreadPool(2);
        try {
            Future<Integer> first=pool.submit(()->{
                ready.countDown();
                if(!start.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("Concurrent test did not start");
                return mvc.perform(post("/api/v1/orders/{id}/transport-assignment",orderId)
                    .with(user(seller).roles("SELLER")).with(csrf()).contentType("application/json")
                    .content(assignmentJson(transporterId,vehicle,"SELLER",20))).andReturn().getResponse().getStatus();
            });
            Future<Integer> second=pool.submit(()->{
                ready.countDown();
                if(!start.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("Concurrent test did not start");
                return mvc.perform(post("/api/v1/orders/{id}/transport-assignment",otherOrderId)
                    .with(user(seller).roles("SELLER")).with(csrf()).contentType("application/json")
                    .content(assignmentJson(transporterId,vehicle,"SELLER",20))).andReturn().getResponse().getStatus();
            });
            assertTrue(ready.await(10,TimeUnit.SECONDS));
            start.countDown();
            int a=first.get(15,TimeUnit.SECONDS),b=second.get(15,TimeUnit.SECONDS);
            assertTrue((a==200&&b==409)||(a==409&&b==200),"Concurrent proposals must yield one accepted and one conflict response");
            assertEquals(1,jdbc.queryForObject("select count(*) from transport_assignments where vehicle_id=? and status in ('PROPOSED','ACCEPTED')",Integer.class,vehicle));
        } finally { start.countDown();pool.shutdownNow(); }
    }

    private MvcResult issue(long shipment,String issuer,String stage)throws Exception{return mvc.perform(post("/api/v1/shipments/{id}/otp/issue",shipment).with(user(issuer).roles(issuer.equals(buyer)?"BUYER":"SELLER")).with(csrf()).contentType("application/json").content("{\"stage\":\""+stage+"\"}" )).andExpect(status().isOk()).andReturn();}
    private long propose(long order,long transporterId,long vehicle,String payer,int charge)throws Exception{MvcResult r=mvc.perform(post("/api/v1/orders/{id}/transport-assignment",order).with(user(seller).roles("SELLER")).with(csrf()).contentType("application/json").content(assignmentJson(transporterId,vehicle,payer,charge))).andExpect(status().isOk()).andReturn();return number(r,"id");}
    private long vehicle(long owner,String plate,int capacity,String unit){String uniquePlate=plate.substring(0,6)+String.format(java.util.Locale.ROOT,"%04d",vehicleSerial++%10_000);return jdbc.queryForObject("insert into vehicles(transporter_user_id,vehicle_type,registration_number,capacity_quantity,capacity_unit) values (?,'TRUCK',?,?,?) returning id",Long.class,owner,uniquePlate,capacity,unit);}
    private long account(String email,String role){long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,'test-only-hash','Transport Test') returning id",Long.class,email);jdbc.update("insert into user_profiles(user_id) values (?)",id);jdbc.update("insert into user_roles(user_id,role) values (?,?)",id,role);if(role.equals("TRANSPORTER"))jdbc.update("insert into transporter_profiles(user_id,company_name) values (?,'Test Carrier')",id);return id;}
    private long confirmedOrder(long seller,long buyer,String label){long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);LocalDate date=LocalDate.now();long listing=jdbc.queryForObject("insert into produce_listings(seller_id,commodity_id,title,variety,grade,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,pickup_latitude,pickup_longitude,status) values (?,?,?,'Hybrid','A',100,100,'KG',10,30,?,?,?,'Farm pickup','Andhra Pradesh','Eluru',16.71,81.1,'PUBLISHED') returning id",Long.class,seller,tomato,"Transport "+label,date.minusDays(1),date,date.plusDays(7));long offer=jdbc.queryForObject("insert into offers(listing_id,buyer_id,requested_quantity,offered_price,expires_at,status) values (?,?,20,30,now()+interval '1 day','CONVERTED') returning id",Long.class,listing,buyer);long agreement=jdbc.queryForObject("insert into agreements(offer_id,listing_id,seller_id,buyer_id,status,negotiated_quantity,negotiated_unit_price,unit,delivery_date,delivery_address) values (?,?,?,?,'CONFIRMED',20,30,'KG',?,'Buyer destination') returning id",Long.class,offer,listing,seller,buyer,date.plusDays(2));long order=jdbc.queryForObject("insert into orders(order_number,agreement_id,listing_id,seller_id,buyer_id,quantity,unit_price,total_amount,unit,delivery_date,delivery_address,status) values (?,?,?,?,?,20,30,600,'KG',?,'Buyer destination','CONFIRMED') returning id",Long.class,"T"+UUID.randomUUID().toString().replace("-","").substring(0,20),agreement,listing,seller,buyer,date.plusDays(2));jdbc.update("insert into order_status_history(order_id,to_status,changed_by_user_id,reason) values (?,'CONFIRMED',?,'Test setup')",order,seller);return order;}
    private String assignmentJson(long transporterId,long vehicle,String payer,int charge){return assignmentJson(transporterId,vehicle,payer,charge,OffsetDateTime.now().plusHours(2),OffsetDateTime.now().plusHours(6));}
    private String assignmentJson(long transporterId,long vehicle,String payer,int charge,OffsetDateTime from,OffsetDateTime to){return "{\"transporterUserId\":"+transporterId+",\"vehicleId\":"+vehicle+",\"cargoQuantity\":20,\"unit\":\"KG\",\"pickupAddress\":\"Farm\",\"deliveryAddress\":\"Market\",\"pickupLatitude\":16.71,\"pickupLongitude\":81.1,\"deliveryLatitude\":16.8,\"deliveryLongitude\":81.2,\"expectedPickupAt\":\""+from+"\",\"expectedDeliveryAt\":\""+to+"\",\"agreedCharge\":"+charge+",\"payerParty\":\""+payer+"\"}";}
    private static String vehicleJson(String plate,int capacity,String unit){return "{\"vehicleType\":\"TRUCK\",\"registrationNumber\":\""+plate+"\",\"capacityQuantity\":"+capacity+",\"capacityUnit\":\""+unit+"\",\"availabilityStatus\":\"AVAILABLE\"}";}
    private static String otpJson(String stage,String code){return "{\"stage\":\""+stage+"\",\"code\":\""+code+"\"}";}
    private static String locationJson(double lat,double lon,OffsetDateTime time){return "{\"latitude\":"+lat+",\"longitude\":"+lon+",\"accuracyM\":15,\"observedAt\":\""+time+"\"}";}
    private static String value(MvcResult r,String key){return java.util.regex.Pattern.compile("\\\""+key+"\\\":(?:\\\"([^\\\"]+)\\\"|(\\d+))").matcher(safe(r)).results().map(m->m.group(1)!=null?m.group(1):m.group(2)).findFirst().orElseThrow();}
    private static long number(MvcResult r,String key)throws Exception{return Long.parseLong(value(r,key));}
    private static String safe(MvcResult r){try{return r.getResponse().getContentAsString();}catch(Exception e){throw new IllegalStateException(e);}}
    private static String resolvedMessage(MvcResult result){Throwable failure=result.getResolvedException();while(failure!=null&&failure.getCause()!=null)failure=failure.getCause();if(failure!=null&&failure.getMessage()!=null)return failure.getMessage();try{return result.getResponse().getContentAsString();}catch(Exception e){return "Unexpected response";}}
}
