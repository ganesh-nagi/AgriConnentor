package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;
import com.agriconnentor.trading.TradingController;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class TradingIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired TradingController trading;

    String seller="",buyer="",otherBuyer="",outsider="";
    long sellerId,buyerId,otherBuyerId,listingId;

    @BeforeEach
    void setUp() {
        String suffix=UUID.randomUUID().toString().replace("-","");
        seller="seller."+suffix+"@example.test";buyer="buyer."+suffix+"@example.test";
        otherBuyer="buyer2."+suffix+"@example.test";outsider="outsider."+suffix+"@example.test";
        sellerId=account(seller,"SELLER","BUYER");buyerId=account(buyer,"BUYER");otherBuyerId=account(otherBuyer,"BUYER");account(outsider,"BUYER");
        long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);
        listingId=jdbc.queryForObject("insert into produce_listings(seller_id,commodity_id,title,variety,grade,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,pickup_latitude,pickup_longitude,status) values (?,?,?,'Hybrid','A',100,100,'KG',10,30,?,?,?,'Farm pickup','Andhra Pradesh','Eluru',16.71,81.1,'PUBLISHED') returning id",
            Long.class,sellerId,tomato,"Trading test "+suffix,LocalDate.now().minusDays(1),LocalDate.now(),LocalDate.now().plusDays(5));
    }

    @Test
    void offerReservationAgreementVersioningOrderAndMutualCancellationStayConsistent() throws Exception {
        long firstOffer=offer(buyer,60,35);
        long secondOffer=offer(otherBuyer,70,34);
        mvc.perform(post("/api/v1/listings/{id}/offers",listingId).with(user(seller).roles("SELLER","BUYER")).with(csrf())
                .contentType("application/json").content(offerJson(10,33)))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/listings/{id}/offers",listingId).with(user(seller).roles("SELLER")))
            .andExpect(status().isOk());
        mvc.perform(get("/api/v1/listings/{id}/offers",listingId).with(user(buyer).roles("BUYER")))
            .andExpect(status().isForbidden());

        long reservationId=shortlist(firstOffer,60);
        mvc.perform(post("/api/v1/offers/{id}/shortlist",secondOffer).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content("{\"requestedQuantity\":50}"))
            .andExpect(status().isConflict());
        assertEquals(40,jdbc.queryForObject("select available_quantity from produce_listings where id=?",BigDecimal.class,listingId).intValue());
        assertEquals(60,jdbc.queryForObject("select reserved_quantity from produce_listings where id=?",BigDecimal.class,listingId).intValue());
        assertEquals(new BigDecimal("100.000"),jdbc.queryForObject("select total_quantity from produce_listings where id=?",BigDecimal.class,listingId));

        MvcResult started=mvc.perform(post("/api/v1/offers/{id}/agreements",firstOffer).with(user(buyer).roles("BUYER")).with(csrf()))
            .andExpect(status().isOk()).andReturn();
        long agreementId=number(started.getResponse().getContentAsString(),"\\\"id\\\":(\\d+)");
        mvc.perform(get("/api/v1/agreements/{id}",agreementId).with(user(outsider).roles("BUYER")))
            .andExpect(status().isForbidden());

        String revised="""
            {"negotiatedQuantity":50,"negotiatedUnitPrice":40,"deliveryDate":"%s","deliveryAddress":"Eluru buyer pickup","termsNotes":"Phone-negotiated produce terms"}
            """.formatted(LocalDate.now().plusDays(2));
        mvc.perform(put("/api/v1/agreements/{id}",agreementId).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content(revised)).andExpect(status().isOk());
        assertEquals(2,jdbc.queryForObject("select count(*) from agreement_revisions where agreement_id=?",Integer.class,agreementId));
        mvc.perform(post("/api/v1/agreements/{id}/confirm",agreementId).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content("{\"agreementVersion\":1,\"allocatedQuantity\":50}"))
            .andExpect(status().isConflict());

        String confirm="{\"agreementVersion\":2,\"allocatedQuantity\":50}";
        MvcResult first=mvc.perform(post("/api/v1/agreements/{id}/confirm",agreementId).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content(confirm)).andExpect(status().isOk()).andReturn();
        assertFalse(Boolean.parseBoolean(value(first.getResponse().getContentAsString(),"\\\"orderCreated\\\":(true|false)")));
        MvcResult second=mvc.perform(post("/api/v1/agreements/{id}/confirm",agreementId).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content(confirm)).andExpect(status().isOk()).andReturn();
        long orderId=number(second.getResponse().getContentAsString(),"\\\"order\\\":\\{[^}]*\\\"id\\\":(\\d+)");
        assertTrue(Boolean.parseBoolean(value(second.getResponse().getContentAsString(),"\\\"orderCreated\\\":(true|false)")));
        mvc.perform(post("/api/v1/agreements/{id}/confirm",agreementId).with(user(buyer).roles("BUYER")).with(csrf())
                .contentType("application/json").content(confirm)).andExpect(status().isOk());
        assertEquals(1,jdbc.queryForObject("select count(*) from orders where agreement_id=?",Integer.class,agreementId));
        assertEquals(new BigDecimal("50.000"),jdbc.queryForObject("select committed_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(new BigDecimal("50.000"),jdbc.queryForObject("select available_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(new BigDecimal("40.00"),jdbc.queryForObject("select unit_price from orders where id=?",BigDecimal.class,orderId));
        mvc.perform(get("/api/v1/orders/{id}",orderId).with(user(outsider).roles("BUYER"))).andExpect(status().isForbidden());

        MvcResult requested=mvc.perform(post("/api/v1/orders/{id}/cancel",orderId).with(user(seller).roles("SELLER")).with(csrf()))
            .andExpect(status().isOk()).andReturn();
        assertTrue(Boolean.parseBoolean(value(requested.getResponse().getContentAsString(),"\\\"cancellationPending\\\":(true|false)")));
        mvc.perform(post("/api/v1/orders/{id}/cancel",orderId).with(user(buyer).roles("BUYER")).with(csrf()))
            .andExpect(status().isOk());
        assertEquals("CANCELLED",jdbc.queryForObject("select status from orders where id=?",String.class,orderId));
        assertEquals(new BigDecimal("100.000"),jdbc.queryForObject("select available_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(new BigDecimal("0.000"),jdbc.queryForObject("select committed_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(2,jdbc.queryForObject("select count(*) from order_status_history where order_id=?",Integer.class,orderId));
        assertEquals("CONSUMED",jdbc.queryForObject("select status from inventory_reservations where id=?",String.class,reservationId));
    }

    @Test
    void rejectedPartialAllocationReleasesInventoryExactlyOnce() throws Exception {
        long offer=offer(buyer,30,32);long reservation=shortlist(offer,20);
        assertEquals("PENDING_BUYER",jdbc.queryForObject("select allocation_approval from inventory_reservations where id=?",String.class,reservation));
        mvc.perform(post("/api/v1/offers/{id}/agreements",offer).with(user(buyer).roles("BUYER")).with(csrf()))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/v1/reservations/{id}/allocation/reject",reservation).with(user(buyer).roles("BUYER")).with(csrf()))
            .andExpect(status().isOk());
        mvc.perform(post("/api/v1/reservations/{id}/release",reservation).with(user(seller).roles("SELLER")).with(csrf()))
            .andExpect(status().isOk());
        assertEquals(new BigDecimal("100.000"),jdbc.queryForObject("select available_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(new BigDecimal("0.000"),jdbc.queryForObject("select reserved_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals("RELEASED",jdbc.queryForObject("select status from inventory_reservations where id=?",String.class,reservation));
    }

    @Test
    void expiredReservationReleasesInventoryExactlyOnce() throws Exception {
        long offer=offer(buyer,30,32);long reservation=shortlist(offer,20);
        jdbc.update("update inventory_reservations set expires_at=now()-interval '1 second' where id=?",reservation);
        trading.expireReservations();
        trading.expireReservations();
        assertEquals("EXPIRED",jdbc.queryForObject("select status from inventory_reservations where id=?",String.class,reservation));
        assertEquals("EXPIRED",jdbc.queryForObject("select status from offers where id=?",String.class,offer));
        assertEquals(new BigDecimal("100.000"),jdbc.queryForObject("select available_quantity from produce_listings where id=?",BigDecimal.class,listingId));
        assertEquals(new BigDecimal("0.000"),jdbc.queryForObject("select reserved_quantity from produce_listings where id=?",BigDecimal.class,listingId));
    }

    private long offer(String email,int quantity,int price) throws Exception {
        MvcResult result=mvc.perform(post("/api/v1/listings/{id}/offers",listingId).with(user(email).roles("BUYER")).with(csrf())
            .contentType("application/json").content(offerJson(quantity,price))).andExpect(status().isCreated()).andReturn();
        return number(result.getResponse().getContentAsString(),"\\\"id\\\":(\\d+)");
    }
    private long shortlist(long offer,int quantity) throws Exception {
        MvcResult result=mvc.perform(post("/api/v1/offers/{id}/shortlist",offer).with(user(seller).roles("SELLER")).with(csrf())
            .contentType("application/json").content("{\"requestedQuantity\":"+quantity+"}"))
            .andExpect(status().isOk()).andReturn();
        return number(result.getResponse().getContentAsString(),"\\\"id\\\":(\\d+)");
    }
    private static String offerJson(int quantity,int price){return "{\"requestedQuantity\":"+quantity+",\"offeredPrice\":"+price+"}";}
    private static long number(String json,String regex){return Long.parseLong(value(json,regex));}
    private static String value(String json,String regex){var matcher=java.util.regex.Pattern.compile(regex).matcher(json);if(!matcher.find())throw new AssertionError("Expected JSON field is missing");return matcher.group(1);}
    private long account(String email,String...roles){Long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?, 'test-only-hash','Trading Test') returning id",Long.class,email);jdbc.update("insert into user_profiles(user_id) values (?)",id);for(String role:roles)jdbc.update("insert into user_roles(user_id,role) values (?,?)",id,role);return id;}
}
